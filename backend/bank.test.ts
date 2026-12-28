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
  const source = (await post('banking', { action: 'open', type: 'ZERO_BALANCE' })).body;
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
test('deposit lifecycle and freeze', async () => {
  const id = two.account.id;
  await post('transactions/deposit', { accountId: id, amount: '25' }, two).expect(201);
  for (const kind of ['FD', 'RD']) {
    const r = await post('banking', { action: 'term', id, amount: '5', kind, months: 3 }, two).expect(200);
    await post('banking', { action: 'pay', id: r.body.id }, two).expect(kind === 'FD' ? 400 : 200);
    expect(Number(r.body.interest)).toBeGreaterThan(0);
    await post('banking', { action: 'redeem', id: r.body.id }, two).expect(200);
  }
  await post('banking', { action: 'status', id, status: 'FROZEN' }, two).expect(200);
  await post('transactions/withdraw', { accountId: id, amount: '1' }, two).expect(400);
});
test('consent, isolation, closure, CORS and input constraints', async () => {
  const o = await post('banking', { action: 'open', type: 'STUDENT' }).expect(200);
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
