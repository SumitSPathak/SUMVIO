import { randomUUID } from 'node:crypto';
import { type Account, type Prisma, type Installment } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { notify } from '../notifications.js';
import { operable } from '../accounts/account.service.js';
import { runSerializableTransaction, TransactionError } from '../transactions/transaction.service.js';
import { anniversary, completed, coupon, D, day, earned, estimate, policy, type Plan } from './math.js';

type Tx = Prisma.TransactionClient;
export type Booking = {
  kind: 'FD' | 'RD';
  months: number;
  amount: string;
  rate: string;
  payout: 'CUMULATIVE' | 'MONTHLY';
  automatic: boolean;
  nominee: string | null;
};
export function fail(message: string): never {
  throw new TransactionError(message, 400);
}
export const include = { schedule: { orderBy: { period: 'asc' as const } } };
export function quote(a: Account, c: Booking, now: Date) {
  const rules = policy(a.type);
  if (!rules.kinds.includes(c.kind) || c.months < rules.minMonths)
    fail('This product or tenure is unavailable for this account.');
  if (c.kind === 'RD' && c.payout !== 'CUMULATIVE') fail('RD interest is paid at maturity.');
  const rate = new D(c.rate).plus(rules.bonus);
  const amount = new D(c.amount);
  return {
    ...estimate(amount, rate, c.months, c.kind, c.payout),
    monthly: c.payout === 'MONTHLY' ? coupon(amount, rate) : null,
    rate,
    maturity: anniversary(now, c.months),
    rules,
  };
}

// The caller owns a serializable transaction. Keep its local balance current across multiple entries.
async function move(
  tx: Tx,
  a: Account,
  change: Prisma.Decimal,
  eventKey: string,
  label: string,
  now: Date,
  userId: string,
  opts: {
    depositId?: string;
    requestId?: string;
    interest?: Prisma.Decimal;
    fee?: Prisma.Decimal;
    renewal?: boolean;
    legacy?: boolean;
  } = {},
) {
  const balance = a.balance.plus(change);
  if (balance.lt(0) || (change.lt(0) && !opts.renewal && balance.lt(a.minimum)))
    fail('Insufficient available balance after the account minimum.');
  if (balance.gte('100000000000000000')) fail('Balance limit exceeded.');
  const reference = randomUUID();
  const category = opts.legacy ? 'LEGACY' : opts.depositId ? 'TERM' : 'INTEREST';
  await tx.account.update({ where: { id: a.id }, data: { balance } });
  await tx.transaction.create({
    data: {
      reference,
      accountId: a.id,
      amount: change.abs(),
      balanceBefore: a.balance,
      balanceAfter: balance,
      createdAt: now,
      type: change.gt(0) ? 'DEPOSIT' : 'WITHDRAWAL',
      description: label,
      eventKey,
      category,
      depositId: opts.depositId,
      requestId: opts.requestId,
    },
  });
  if (category === 'TERM') {
    // Separate earnings and late fees from the principal liability.
    for (const [ledger, value] of [
      ['interest-expense', opts.interest],
      ['late-fees', opts.fee?.negated()],
    ] as const) {
      if (value && !value.isZero())
        await tx.posting.createMany({
          data: [
            { reference, ledger, delta: value.negated() },
            { reference, ledger: 'term:' + opts.depositId, delta: value },
          ],
        });
    }
  }
  await tx.item.create({ data: { kind: 'audit', label, userId, value: reference } });
  await notify(tx, a, label, change.abs());
  a.balance = balance;
  return reference;
}

export async function eligibleAccount(tx: Tx, id: string, userId: string) {
  const a = await tx.account.findFirst({ where: { id, status: 'ACTIVE', ...operable(userId) } });
  if (!a) fail('Choose an active account you can operate.');
  return a;
}
export async function book(tx: Tx, a: Account, c: Booking, userId: string, now: Date, requestId: string) {
  const { rules, rate, maturity, interest } = quote(a, c, now);
  const amount = new D(c.amount);
  const term = await tx.deposit.create({
    data: {
      accountId: a.id,
      kind: c.kind,
      months: c.months,
      principal: amount,
      installment: amount,
      rate,
      interest,
      payout: c.payout,
      penalty: rules.penalty,
      graceDays: rules.graceDays,
      lateFee: rules.lateFee,
      nominee: c.nominee,
      automatic: c.automatic,
      authorizedBy: c.automatic ? userId : null,
      createdAt: now,
      maturity,
    },
  });
  if (c.kind === 'RD')
    await tx.installment.createMany({
      data: Array.from({ length: c.months }, (_, index) => ({
        depositId: term.id,
        period: index + 1,
        due: anniversary(now, index),
        paidAt: index === 0 ? now : null,
      })),
    });
  await move(
    tx,
    a,
    amount.negated(),
    term.id + ':open',
    c.kind === 'RD' ? 'RD installment 1' : 'FD funded',
    now,
    userId,
    { depositId: term.id, requestId },
  );
  return term;
}
export function missed(d: Plan, row: Installment, now: Date) {
  return !row.paidAt && (now >= d.maturity || now.getTime() >= row.due.getTime() + (d.graceDays + 1) * day);
}
async function pay(tx: Tx, a: Account, d: Plan, row: Installment, now: Date, userId: string) {
  if (d.closed || now >= d.maturity || row.paidAt || row.due > now) fail('This installment is not due.');
  const fee = missed(d, row, now) ? d.lateFee : new D(0);
  const claimed = await tx.installment.updateMany({
    where: { id: row.id, paidAt: null },
    data: { paidAt: now, fee },
  });
  if (!claimed.count) fail('Installment already paid.');
  await move(
    tx,
    a,
    d.installment.plus(fee).negated(),
    d.id + ':pay:' + row.period,
    'RD installment ' + row.period + (fee.gt(0) ? ' · fee INR ' + fee.toFixed(2) : ''),
    now,
    userId,
    { depositId: d.id, fee },
  );
  await tx.deposit.update({ where: { id: d.id }, data: { principal: { increment: d.installment } } });
}
export function settlement(d: Plan, now: Date) {
  const early = now < d.maturity;
  const gross = earned(d, now);
  // Rounding of tiny monthly coupons must never make a term impossible to close.
  const adjusted = early
    ? D.max(earned(d, now, true), d.paidInterest.minus(d.principal).plus('0.01'))
    : gross;
  const outstanding = adjusted.minus(d.paidInterest);
  return {
    gross,
    adjusted,
    penaltyAmount: gross.minus(adjusted),
    outstanding,
    net: d.principal.plus(outstanding),
  };
}
async function settle(tx: Tx, a: Account, d: Plan, now: Date, userId: string, renew: boolean) {
  const early = now < d.maturity;
  const { net, outstanding, adjusted } = settlement(d, now);
  if (net.lte(0)) fail('Payout must be positive.');
  const outcome = early ? 'CLOSED' : 'MATURED';
  const result = await tx.deposit.updateMany({
    where: { id: d.id, closed: false },
    data: { closed: true, outcome, paidInterest: adjusted, settledAt: now },
  });
  if (!result.count) fail('Deposit already settled.');
  await move(
    tx,
    a,
    net,
    d.id + ':settle',
    d.kind + (early ? ' early closure' : ' maturity payout'),
    now,
    userId,
    { depositId: d.id, interest: outstanding, legacy: !d.months },
  );
  if (renew && !early && d.kind === 'FD' && d.months) {
    const principal = d.payout === 'MONTHLY' ? d.principal : net;
    const next = await tx.deposit.create({
      data: {
        accountId: a.id,
        kind: 'FD',
        months: d.months,
        principal,
        installment: principal,
        rate: d.rate,
        penalty: d.penalty,
        payout: d.payout,
        nominee: d.nominee,
        automatic: true,
        authorizedBy: userId,
        renewedFrom: d.id,
        createdAt: now,
        maturity: anniversary(now, d.months),
        interest: estimate(principal, d.rate, d.months, 'FD', d.payout).interest,
      },
    });
    await move(tx, a, principal.negated(), next.id + ':renew', 'FD automatic renewal', now, userId, {
      depositId: next.id,
      renewal: true,
    });
  }
  return { outcome, net };
}
export type Change =
  | { action: 'pay'; period: number }
  | { action: 'close' }
  | { action: 'settings'; nominee: string | null; automatic: boolean };
export async function change(tx: Tx, a: Account, id: string, c: Change, userId: string, now: Date) {
  const d = await tx.deposit.findFirst({ where: { id, accountId: a.id, closed: false }, include });
  if (!d) fail('Deposit unavailable or already settled.');
  if (c.action === 'close') return settle(tx, a, d, now, userId, false);
  if (c.action === 'settings') {
    if (now >= d.maturity || (!d.months && c.automatic)) fail('Automation unavailable for this deposit.');
    await tx.item.create({
      data: {
        userId,
        kind: 'audit',
        label: c.automatic ? 'Authorized ' + d.kind + ' automation' : 'Manual ' + d.kind,
        value: id,
      },
    });
    return tx.deposit.update({
      where: { id },
      data: { nominee: c.nominee, automatic: c.automatic, authorizedBy: c.automatic ? userId : null },
    });
  }
  const row = d.schedule.find((r) => r.period === c.period);
  if (!row) fail('Unknown installment.');
  await pay(tx, a, d, row, now, userId);
  return { paid: c.period };
}

export async function processTerm(id: string, now: Date) {
  return runSerializableTransaction(async (tx) => {
    const d = await tx.deposit.findUnique({ where: { id }, include });
    if (!d || d.closed) return;
    const a = await tx.account.findFirst({ where: { id: d.accountId, status: 'ACTIVE' } });
    if (!a) return;
    const authorized =
      d.automatic &&
      d.authorizedBy &&
      (a.userId === d.authorizedBy || (a.type === 'JOINT' && a.partnerId === d.authorizedBy))
        ? d.authorizedBy
        : null;
    const actor = authorized || a.userId;
    if (now >= d.maturity) return settle(tx, a, d, now, actor, !!authorized);
    if (d.kind === 'FD' && d.payout === 'MONTHLY') {
      const periods = completed(d.createdAt, now);
      if (periods <= d.periodsPaid) return;
      const credit = coupon(d.principal, d.rate).mul(periods - d.periodsPaid);
      if (credit.gt(0))
        await move(
          tx,
          a,
          credit,
          d.id + ':coupon:' + periods,
          'FD monthly interest through month ' + periods,
          now,
          actor,
          { depositId: id, interest: credit },
        );
      await tx.deposit.update({
        where: { id },
        data: { periodsPaid: periods, paidInterest: { increment: credit } },
      });
    }
    if (d.kind === 'RD' && authorized) {
      for (const row of d.schedule) {
        if (row.due > now || row.paidAt || missed(d, row, now)) continue;
        if (a.balance.minus(d.installment).lt(a.minimum)) break;
        await pay(tx, a, d, row, now, authorized);
      }
    }
  });
}

// Pay once per completed UTC day. Reverse later entries to recover the closing balance on catch-up.
export async function savingsDay(id: string, now: Date) {
  return runSerializableTransaction(async (tx) => {
    const a = await tx.account.findFirst({
      where: { id, status: 'ACTIVE', rate: { gt: 0 }, type: { notIn: ['CURRENT', 'BUSINESS'] } },
    });
    if (!a) return false;
    const boundary = new Date(a.interestFrom);
    boundary.setUTCHours(24, 0, 0, 0);
    if (boundary > now) return false;
    const totals = await tx.transaction.groupBy({
      by: ['type'],
      where: {
        accountId: id,
        createdAt: { gte: boundary },
        OR: [{ category: null }, { category: { not: 'INTEREST' } }],
      },
      _sum: { amount: true },
    });
    let closing = a.balance;
    for (const t of totals)
      closing = closing.plus(
        ['DEPOSIT', 'TRANSFER_IN'].includes(t.type) ? t._sum.amount!.negated() : t._sum.amount!,
      );
    const raw = closing.mul(a.rate).div(36500).plus(a.interestCarry);
    const credit = raw.toDecimalPlaces(2, D.ROUND_DOWN);
    // Previous daily credits already belong to this closing balance. Record catch-up at actual posting time.
    if (credit.gt(0))
      await move(
        tx,
        a,
        credit,
        id + ':daily:' + boundary.toISOString(),
        'Daily simulator interest through ' + new Date(boundary.getTime() - 1).toISOString().slice(0, 10),
        now,
        a.userId,
      );
    await tx.account.update({
      where: { id },
      data: { interestFrom: boundary, interestCarry: raw.minus(credit).toDecimalPlaces(10) },
    });
    return true;
  });
}
export async function processDue(now = new Date(), accountId?: string) {
  const failures: string[] = [];
  const due = await prisma.deposit.findMany({
    where: {
      accountId,
      closed: false,
      account: { status: 'ACTIVE' },
      OR: [
        { maturity: { lte: now } },
        { payout: 'MONTHLY' },
        { automatic: true, kind: 'RD', schedule: { some: { paidAt: null, due: { lte: now } } } },
      ],
    },
    select: { id: true },
  });
  for (const { id } of due)
    try {
      await processTerm(id, now);
    } catch {
      failures.push(id);
    }
  const midnight = new Date(now);
  midnight.setUTCHours(0, 0, 0, 0);
  const accounts = await prisma.account.findMany({
    where: {
      status: 'ACTIVE',
      type: { notIn: ['CURRENT', 'BUSINESS'] },
      rate: { gt: 0 },
      id: accountId,
      interestFrom: { lt: midnight },
    },
    select: { id: true },
  });
  for (const { id } of accounts)
    try {
      for (let i = 0; i < 31 && (await savingsDay(id, now)); i++) {}
    } catch {
      failures.push(id);
    }
  if (failures.length) throw Error('Deferred ' + failures.length + ' simulator operations');
}
export function startWorker() {
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      await processDue();
    } catch {
      console.error('Deposit processing incomplete. Retrying next cycle.');
    } finally {
      busy = false;
    }
  };
  void tick();
  setInterval(tick, 60000).unref();
}
