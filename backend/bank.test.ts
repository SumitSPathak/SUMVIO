import { test, expect, afterAll } from 'vitest';
import { randomUUID as uuid } from 'node:crypto';
import request from 'supertest';
import dotenv from 'dotenv';
dotenv.config({ path: '../.env.local' });
const url = new URL(process.env.TEST_DATABASE_URL || '');
if (
  !['localhost', '127.0.0.1'].includes(url.hostname) ||
  url.pathname !== '/sumvio_test' ||
  url.search ||
  new URL(process.env.DATABASE_URL!).pathname === url.pathname
)
  throw Error('Require separate local sumvio_test');
process.env.DATABASE_URL = process.env.DIRECT_URL = url.href;
process.env.JWT_ACCESS_SECRET = uuid();
const { app } = await import('./src/app.js');
const { prisma } = await import('./src/lib/prisma.js');
const api = request(app);
const password = uuid() + 'A!2';
const login = (email: string, p = password) => api.post('/api/auth/login').send({ email, password: p });
async function customer() {
  const email = uuid() + '@example.invalid';
  const r = await api
    .post('/api/auth/register')
    .send({ email, password, fullName: 'Test Person' })
    .expect(201);
  const l = await login(email).expect(200);
  return {
    email,
    auth: { Authorization: 'Bearer ' + l.body.accessToken },
    cookie: l.headers['set-cookie'][0].split(';')[0],
    ...r.body.user,
  };
}
const one = await customer(),
  two = await customer();
afterAll(() => prisma.$disconnect());
const post = (path: string, data: object, who = one) =>
  api
    .post('/api/' + path)
    .set(who.auth)
    .send(data);
test('credentials and JWT required', async () => {
  await login(one.email, uuid()).expect(401);
  await api.get('/api/accounts').set('Authorization', 'Bearer invalid').expect(401);
  await api.get('/api/banking/admin').set(one.auth).expect(403);
  await api.post('/api/auth/register').send({ role: 'ADMIN' }).expect(400);
});
test('concurrent opening retries create only one additional account', async () => {
  const data = { action: 'open', type: 'STUDENT', requestId: uuid() };
  const count = () => prisma.account.count({ where: { userId: one.user.id } });
  const before = await count();
  const attempts = await Promise.all([post('banking', data), post('banking', data)]);
  expect(attempts.map((r) => r.status).sort()).toEqual([200, 409]);
  expect(await count()).toBe(before + 1);
});
test('all products and permissions', async () => {
  for (const type of [
    'SAVINGS',
    'CURRENT',
    'SALARY',
    'ZERO_BALANCE',
    'STUDENT',
    'SENIOR_CITIZEN',
    'BUSINESS',
    'NRE',
    'NRO',
    'JOINT',
    'MINOR',
  ]) {
    const shared = ['JOINT', 'MINOR'].includes(type);
    let { body } = await post('banking', {
      action: 'open',
      requestId: uuid(),
      type,
      partner: shared ? two.email : undefined,
    }).expect(200);
    if (shared) {
      await post('banking', { action: 'respond', id: body.id, accept: true }).expect(400);
      body = (await post('banking', { action: 'respond', id: body.id, accept: true }, two).expect(200)).body;
    }
    expect(body.type).toBe(type);
    await post('transactions/deposit', { accountId: body.id, amount: '10' }, two).expect(
      type === 'JOINT' ? 201 : 404,
    );
    await api
      .get('/api/transactions/history?accountId=' + body.id)
      .set(two.auth)
      .expect(shared ? 200 : 404);
  }
});
test('concurrent duplicate transfers post once with exact balanced entries', async () => {
  const accountId = one.account.id;
  const transfer = {
    fromAccountId: accountId,
    toAccountNumber: two.account.accountNumber,
    amount: '10.01',
    requestId: uuid(),
  };
  await post('transactions/deposit', { accountId, amount: '0.001' }).expect(400);
  await post('transactions/transfer', transfer).expect(400);
  await post('transactions/deposit', { accountId, amount: '100.02' }).expect(201);
  const responses = await Promise.all([
    post('transactions/transfer', transfer),
    post('transactions/transfer', transfer),
  ]);
  expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
  const reference = responses.find((r) => r.status === 200)!.body.reference;
  const rows = await prisma.posting.findMany({ where: { reference } });
  expect(rows.map((r) => r.delta.toFixed(2)).sort()).toEqual(['-10.01', '10.01']);
  expect((await prisma.account.findUniqueOrThrow({ where: { id: accountId } })).balance.toString()).toBe(
    '90.01',
  );
});
test('ledger is immutable and unilateral postings roll back', async () => {
  const reference = uuid();
  await expect(
    prisma.posting.create({ data: { reference, ledger: 'clearing', delta: 1 } }),
  ).rejects.toThrow();
  expect(await prisma.posting.count({ where: { reference } })).toBe(0);
  await expect(
    prisma.$transaction(async (tx) => {
      await tx.transaction.createMany({
        data: [
          {
            reference,
            type: 'TRANSFER_OUT',
            accountId: one.account.id,
            amount: 1,
            balanceBefore: 1,
            balanceAfter: 0,
          },
          {
            reference,
            type: 'TRANSFER_IN',
            accountId: one.account.id,
            amount: 1,
            balanceBefore: 0,
            balanceAfter: 1,
          },
        ],
      });
    }),
  ).rejects.toThrow();
  expect(await prisma.transaction.count({ where: { reference } })).toBe(0);
  const entry = await prisma.transaction.findFirstOrThrow({ where: { accountId: one.account.id } });
  await expect(
    prisma.transaction.update({ where: { id: entry.id }, data: { amount: entry.amount } }),
  ).rejects.toThrow();
});
test('incoming notifications are private and can be dismissed', async () => {
  const path = '/api/banking/notifications';
  const r = await api.get(path).set(two.auth).expect(200);
  expect(r.body.some((m: { title: string }) => m.title === 'INTERNAL received')).toBe(true);
  await api.delete(path).set(one.auth).expect(200);
  expect((await api.get(path).set(one.auth)).body).toHaveLength(0);
  expect((await api.get(path).set(two.auth)).body).toEqual(r.body);
});
test('transfer rails enforce ownership and balance for both parties', async () => {
  const source = (await post('banking', { action: 'open', requestId: uuid(), type: 'ZERO_BALANCE' })).body;
  await post('transactions/deposit', { accountId: source.id, amount: '10' }).expect(201);
  for (const rail of ['UPI', 'NEFT', 'RTGS', 'IMPS']) {
    const data = {
      fromAccountId: source.id,
      toAccountNumber: two.account.accountNumber,
      rail,
      requestId: uuid(),
      amount: '1.25',
    };
    await post('transactions/transfer', data, two).expect(404);
    const r = await post('transactions/transfer', data).expect(200);
    const rows = await prisma.transaction.findMany({ where: { reference: r.body.reference } });
    expect(rows.map((row) => row.accountId).sort()).toEqual([source.id, two.account.id].sort());
    expect(rows.every((row) => row.description?.startsWith(rail))).toBe(true);
  }
  expect((await prisma.account.findUniqueOrThrow({ where: { id: source.id } })).balance.toString()).toBe('5');
});
const { anniversary, D, estimate, earned, day } = await import('./src/deposits/math.js');
const { processDue, processTerm, savingsDay, settlement, change, include } =
  await import('./src/deposits/service.js');
function booking(accountId: string) {
  return {
    action: 'open',
    kind: 'FD',
    rate: '12',
    months: 3,
    automatic: false,
    payout: 'CUMULATIVE',
    nominee: 'Demo Nominee',
    amount: '1000',
    requestId: uuid(),
    accountId,
  };
}
async function fund(type = 'SAVINGS', amount = '5000') {
  const account = (await post('banking', { action: 'open', requestId: uuid(), type }).expect(200)).body;
  await post('transactions/deposit', {
    accountId: account.id,
    amount,
    category: type === 'NRE' ? 'OVERSEAS' : undefined,
  }).expect(201);
  return account.id;
}
async function balance(id: string) {
  return (await prisma.account.findUniqueOrThrow({ where: { id } })).balance.toFixed(2);
}
test('monthly compounding, leap day and anchored RD calendar', () => {
  const start = new Date('2028-01-31T00:00:00Z');
  expect(anniversary(start, 1).toISOString().slice(0, 10)).toBe('2028-02-29');
  expect(anniversary(start, 2).getUTCDate()).toBe(31);
  expect(estimate(new D(1000), new D(12), 12, 'FD', 'CUMULATIVE').total.toFixed(2)).toBe('1126.83');
  expect(estimate(new D(1000), new D(12), 3, 'RD', 'CUMULATIVE').total.toFixed(2)).toBe('3060.40');
});
test('one booking and renewal under retries, no cross-customer access', async () => {
  const accountId = await fund(),
    input = { ...booking(accountId), automatic: true };
  const pair = await Promise.all([post('deposits', input), post('deposits', input)]);
  expect(pair.map((r) => r.status).sort()).toEqual([200, 409]);
  const d = pair.find((r) => r.status === 200)!.body;
  expect(await balance(accountId)).toBe('4000.00');
  await api
    .get('/api/deposits/' + accountId)
    .set(two.auth)
    .expect(404);
  await post('deposits', { action: 'close', id: d.id, accountId }, two).expect(400);
  const due = new Date(d.maturity);
  await Promise.all([processTerm(d.id, due), processTerm(d.id, due)]);
  const next = await prisma.deposit.findUniqueOrThrow({ where: { renewedFrom: d.id } });
  expect(next.principal.toFixed(2)).toBe('1030.30');
  expect(await balance(accountId)).toBe('4000.00');
  expect(await prisma.transaction.count({ where: { eventKey: d.id + ':settle' } })).toBe(1);
  const net = await prisma.posting.aggregate({ where: { ledger: 'term:' + d.id }, _sum: { delta: true } });
  expect(net._sum.delta?.toString()).toBe('0');
});
test('periodic coupons post once and early settlement deducts prior payments', async () => {
  const accountId = await fund();
  const d = (await post('deposits', { ...booking(accountId), payout: 'MONTHLY' }).expect(200)).body;
  const due = anniversary(new Date(d.createdAt), 1);
  await processTerm(d.id, due);
  await processTerm(d.id, due);
  expect(await balance(accountId)).toBe('4010.00');
  const term = await prisma.deposit.findUniqueOrThrow({ where: { id: d.id }, include });
  expect(settlement(term, due).net.toFixed(2)).toBe('999.17');
  await prisma.$transaction(async (tx) =>
    change(
      tx,
      await tx.account.findUniqueOrThrow({ where: { id: accountId } }),
      d.id,
      { action: 'close' },
      one.user.id,
      due,
    ),
  );
  expect(await balance(accountId)).toBe('5009.17');
});
test('RD debits only authorized dues and charges late fee on manual catch-up', async () => {
  const accountId = await fund();
  const d = (await post('deposits', { ...booking(accountId), kind: 'RD', automatic: true }).expect(200)).body;
  const start = new Date(d.createdAt),
    second = anniversary(start, 1),
    third = anniversary(start, 2);
  await Promise.all([processTerm(d.id, second), processTerm(d.id, second)]);
  expect(await balance(accountId)).toBe('3000.00');
  await post('deposits', {
    action: 'settings',
    accountId,
    id: d.id,
    nominee: 'Updated Nominee',
    automatic: false,
  }).expect(200);
  await processTerm(d.id, third);
  expect(await balance(accountId)).toBe('3000.00');
  const late = new Date(third.getTime() + 7 * day);
  await prisma.$transaction(async (tx) =>
    change(
      tx,
      await tx.account.findUniqueOrThrow({ where: { id: accountId } }),
      d.id,
      { action: 'pay', period: 3 },
      one.user.id,
      late,
    ),
  );
  expect(await balance(accountId)).toBe('1995.00');
  const full = await prisma.deposit.findUniqueOrThrow({ where: { id: d.id }, include });
  expect(full.nominee).toBe('Updated Nominee');
  const interest = earned(full, full.maturity);
  expect(interest.lt('60.4') && interest.gt(55)).toBe(true);
  await processTerm(d.id, full.maturity);
  await processTerm(d.id, full.maturity);
  expect(await balance(accountId)).toBe(interest.plus(4995).toFixed(2));
});
test('frozen accounts defer payout and insufficient RD balance never overdrafts', async () => {
  const accountId = await fund('SAVINGS', '1000');
  const d = (await post('deposits', { ...booking(accountId), kind: 'RD', automatic: true }).expect(200)).body;
  await processTerm(d.id, anniversary(new Date(d.createdAt), 1));
  expect(await balance(accountId)).toBe('0.00');
  await post('banking', { action: 'status', id: accountId, status: 'FROZEN' }).expect(200);
  await processTerm(d.id, new Date(d.maturity));
  expect(await balance(accountId)).toBe('0.00');
  await post('banking', { action: 'status', id: accountId, status: 'ACTIVE' }).expect(200);
  await processTerm(d.id, new Date(d.maturity));
  expect(await balance(accountId)).toBe('1030.30');
});
test('product restrictions, salary category, savings interest and benefits', async () => {
  const id = await fund('SAVINGS', '36500');
  const a = await prisma.account.findUniqueOrThrow({ where: { id } });
  const tomorrow = new Date(a.createdAt.getTime() + day);
  await savingsDay(id, tomorrow);
  await savingsDay(id, tomorrow);
  expect(await balance(id)).toBe('36503.00');
  const current = await fund('CURRENT');
  await post('deposits', { ...booking(current), kind: 'RD' }).expect(400);
  const nre = await fund('NRE');
  await post('deposits', booking(nre)).expect(400);
  await post('transactions/deposit', { accountId: nre, amount: '2' }).expect(400);
  const nro = await fund('NRO');
  const dest = await prisma.account.findUniqueOrThrow({ where: { id: nre } });
  await post('transactions/transfer', {
    fromAccountId: nro,
    toAccountNumber: dest.accountNumber,
    requestId: uuid(),
    amount: '1',
  }).expect(400);
  for (const [type, rate] of [
    ['STUDENT', '12.25'],
    ['SENIOR_CITIZEN', '12.75'],
  ]) {
    const r = await post('deposits', booking(await fund(type))).expect(200);
    expect(r.body.rate).toBe(rate);
  }
  const salary = await fund('SALARY');
  const result = await post('transactions/deposit', {
    accountId: salary,
    amount: '100',
    category: 'SALARY',
  }).expect(201);
  expect(result.body.transaction.category).toBe('SALARY');
});
test('replaying FD maturity leaves one payout and balanced journal entries', async () => {
  const accountId = await fund();
  const d = (await post('deposits', { ...booking(accountId), automatic: false }).expect(200)).body;
  const due = new Date(d.maturity);
  await processTerm(d.id, due);
  await processTerm(d.id, due);
  expect(await balance(accountId)).toBe('5030.30');
  const entries = await prisma.transaction.findMany({ where: { depositId: d.id } });
  expect(entries).toHaveLength(2);
  for (const { reference } of entries) {
    const journal = await prisma.posting.aggregate({ where: { reference }, _sum: { delta: true } });
    expect(journal._sum.delta?.toString()).toBe('0');
  }
});
test('scheduler finds due RD installments and credits maturity exactly once', async () => {
  const accountId = await fund();
  await prisma.account.update({ where: { id: accountId }, data: { rate: 0 } });
  const d = (await post('deposits', { ...booking(accountId), kind: 'RD', automatic: true }).expect(200)).body;
  const start = new Date(d.createdAt);
  for (const n of [1, 2, 3]) {
    const now = anniversary(start, n);
    await processDue(now, accountId);
    await processDue(now, accountId);
  }
  const row = await prisma.deposit.findUniqueOrThrow({ where: { id: d.id }, include });
  expect(row.schedule.every((r) => r.paidAt !== null)).toBe(true);
  expect(row.outcome).toBe('MATURED');
  expect(await balance(accountId)).toBe('5060.40');
  const txs = await prisma.transaction.findMany({ where: { depositId: d.id } });
  expect(txs).toHaveLength(4);
  for (const t of txs) {
    const ledger = await prisma.posting.aggregate({
      where: { reference: t.reference },
      _sum: { delta: true },
    });
    expect(ledger._sum.delta?.toString()).toBe('0');
  }
});
test('business category persistence, duplicate withdrawals and unsupported credits', async () => {
  const accountId = await fund('BUSINESS', '9000');
  const data = { accountId, amount: '200', requestId: uuid(), category: 'SUPPLIES' };
  const response = await post('transactions/withdraw', data).expect(200);
  expect(response.body.transaction.category).toBe('SUPPLIES');
  await post('transactions/withdraw', data).expect(409);
  await post('transactions/deposit', { accountId, amount: '200', category: 'SALARY' }).expect(400);
  expect(await balance(accountId)).toBe('8800.00');
});
test('deposit lifecycle and freeze', async () => {
  const id = two.account.id;
  await post('transactions/deposit', { accountId: id, amount: '25' }, two).expect(201);
  for (const kind of ['FD', 'RD']) {
    const r = await post('deposits', { ...booking(id), kind, amount: '5' }, two).expect(200);
    await post('deposits', { action: 'pay', accountId: id, id: r.body.id, period: 2 }, two).expect(400);
    expect(Number(r.body.interest)).toBeGreaterThan(0);
    await post('deposits', { action: 'close', accountId: id, id: r.body.id }, two).expect(200);
    await post('deposits', { action: 'close', accountId: id, id: r.body.id }, two).expect(400);
  }
  await post('banking', { action: 'status', id, status: 'FROZEN' }, two).expect(200);
  await post('transactions/withdraw', { accountId: id, amount: '1', requestId: uuid() }, two).expect(400);
});
test('consent, isolation, closure, CORS and input constraints', async () => {
  const o = await post('banking', { action: 'open', requestId: uuid(), type: 'STUDENT' }).expect(200);
  await api
    .get('/api/accounts/' + o.body.id)
    .set(two.auth)
    .expect(404);
  await api.get('/api/accounts/bad-id').set(two.auth).expect(400);
  await api.get('/api/health').set('Origin', 'https://example.invalid').expect(403);
  await post('banking', { action: 'status', id: o.body.id, status: 'CLOSED' }).expect(200);
  await post('banking', { action: 'status', id: o.body.id, status: 'ACTIVE' }).expect(400);
});
test('public opening binds verification to the requested type and creates exactly one account', async () => {
  const path = '/api/auth/opening';
  const products = await api.get(path + '/products').expect(200);
  expect(products.body).toHaveLength(11);
  for (const type of ['CURRENT', 'MINOR', 'JOINT']) {
    const identity = { type, email: uuid() + '@example.invalid', fullName: 'Synthetic Customer' };
    const { body: challenge } = await api
      .post(path + '/challenge')
      .send(identity)
      .expect(200);
    await api
      .post(path + '/verify')
      .send({ ...challenge, code: 'invalid' })
      .expect(400);
    const { body: proof } = await api
      .post(path + '/verify')
      .send(challenge)
      .expect(200);
    const shared = type !== 'CURRENT';
    const data = {
      ...identity,
      ...proof,
      password,
      accepted: true,
      partner: shared ? one.email : undefined,
      nominee: shared ? undefined : 'Demo Nominee',
    };
    await api
      .post(path)
      .send({ ...data, type: 'SAVINGS' })
      .expect(400);
    if (shared) {
      await api
        .post(path)
        .send({ ...data, partner: uuid() + '@example.invalid' })
        .expect(400);
      expect(await prisma.user.count({ where: { email: identity.email } })).toBe(0);
    }
    const response = await api.post(path).send(data).expect(201);
    const { account, user, accessToken } = response.body;
    expect(account.type).toBe(type);
    expect(account.accountNumber).toMatch(/^SV[A-F0-9]{14}$/);
    expect(response.headers['set-cookie'][0]).toContain('HttpOnly');
    const auth = { Authorization: 'Bearer ' + accessToken };
    const accounts = await api.get('/api/accounts').set(auth).expect(200);
    expect(accounts.body.accounts).toHaveLength(1);
    const row = await prisma.account.findUniqueOrThrow({ where: { id: account.id } });
    expect(row.verificationId).toBeTruthy();
    expect(row.userId).toBe(user.id);
    if (!shared) {
      expect(row.nominee).toBe('Demo Nominee');
      expect(row.minimum.toString()).toBe('1000');
      await api.post(path).send(data).expect(409);
    } else {
      expect(row.status).toBe('PENDING');
      await post('banking', { action: 'status', id: row.id, status: 'ACTIVE' }, { auth }).expect(400);
      await post('transactions/deposit', { accountId: row.id, amount: '5' }, { auth }).expect(400);
      await post('banking', { action: 'respond', id: row.invitationId, accept: true }, one).expect(200);
      const active = await prisma.account.findUniqueOrThrow({ where: { id: row.id } });
      expect(active.status).toBe('ACTIVE');
      expect(active.accountNumber).toBe(row.accountNumber);
      await post('transactions/deposit', { accountId: row.id, amount: '5' }, one).expect(
        type === 'MINOR' ? 404 : 201,
      );
    }
  }
}, 20000);
// Independent fixture accounts: no assumptions about balances from earlier tests.
test('simultaneous distinct transfers cannot overspend and conserve balances', async () => {
  const a = await prisma.account.create({ data: { accountNumber: 'SV' + uuid().replaceAll('-', '').slice(0, 14).toUpperCase(), userId: one.user.id, type: 'ZERO_BALANCE' } });
  const b = await prisma.account.create({ data: { accountNumber: 'SV' + uuid().replaceAll('-', '').slice(0, 14).toUpperCase(), userId: two.user.id, type: 'ZERO_BALANCE' } });
  await post('transactions/deposit', { accountId: a.id, amount: '100' }).expect(201);
  const attempts = await Promise.all(Array.from({ length: 5 }, () => post('transactions/transfer', {
    fromAccountId: a.id, toAccountNumber: b.accountNumber, amount: '60', requestId: uuid(),
  })));
  expect(attempts.filter(r => r.status === 200)).toHaveLength(1);
  expect(attempts.every(r => [200, 400, 409].includes(r.status))).toBe(true);
  const balances = await prisma.account.findMany({ where: { id: { in: [a.id, b.id] } } });
  expect(balances.find(x => x.id === a.id)!.balance.toFixed(2)).toBe('40.00');
  expect(balances.find(x => x.id === b.id)!.balance.toFixed(2)).toBe('60.00');
  const ref = attempts.find(r => r.status === 200)!.body.reference;
  expect(await prisma.transaction.count({ where: { reference: ref } })).toBe(2);
  expect((await prisma.posting.aggregate({ where: { reference: ref }, _sum: { delta: true } }))._sum.delta!.isZero()).toBe(true);
});

test('opposite direction transfers conserve total and cannot deadlock permanently', async () => {
  const a = await prisma.account.create({ data: { accountNumber: 'SV' + uuid().replaceAll('-', '').slice(0, 14).toUpperCase(), userId: one.user.id, type: 'ZERO_BALANCE' } });
  const b = await prisma.account.create({ data: { accountNumber: 'SV' + uuid().replaceAll('-', '').slice(0, 14).toUpperCase(), userId: two.user.id, type: 'ZERO_BALANCE' } });
  await post('transactions/deposit', { accountId: a.id, amount: '100' }).expect(201);
  await post('transactions/deposit', { accountId: b.id, amount: '100' }, two).expect(201);
  const [first, second] = await Promise.all([
    post('transactions/transfer', { fromAccountId: a.id, toAccountNumber: b.accountNumber, amount: '10', requestId: uuid() }),
    post('transactions/transfer', { fromAccountId: b.id, toAccountNumber: a.accountNumber, amount: '10', requestId: uuid() }, two),
  ]);
  expect([first.status, second.status]).toEqual([200, 200]);
  for (const id of [a.id, b.id]) expect((await prisma.account.findUniqueOrThrow({ where: { id } })).balance.toFixed(2)).toBe('100.00');
});

test('rotation and logout', async () => {
  const r = await api.post('/api/auth/refresh').set('Cookie', one.cookie).send({}).expect(200);
  await api.post('/api/auth/refresh').set('Cookie', one.cookie).send({}).expect(401);
  await api
    .post('/api/auth/logout')
    .set('Cookie', r.headers['set-cookie'][0].split(';')[0])
    .send({})
    .expect(200);
  await api.get('/api/accounts').set(one.auth).expect(401);
});
test('admin access', async () => {
  await prisma.user.update({ where: { id: two.user.id }, data: { role: 'ADMIN' } });
  const r = await login(two.email).expect(200);
  await api
    .get('/api/banking/admin')
    .set('Authorization', 'Bearer ' + r.body.accessToken)
    .expect(200);
});
