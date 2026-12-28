import { Prisma, type Deposit, type Installment, type AccountType } from '@prisma/client';
export const D = Prisma.Decimal;
const Precise = D.clone({ precision: 42 });
export type Plan = Deposit & { schedule: Installment[] };
export const day = 86400000;
export function anniversary(start: Date, n: number) {
  const date = new Date(start);
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + n);
  date.setUTCDate(
    Math.min(
      start.getUTCDate(),
      new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate(),
    ),
  );
  return date;
}
export function completed(start: Date, date: Date) {
  const n = 12 * (date.getUTCFullYear() - start.getUTCFullYear()) + date.getUTCMonth() - start.getUTCMonth();
  return Math.max(0, n - Number(anniversary(start, n) > date));
}
function position(start: Date, date: Date) {
  const n = completed(start, date);
  const from = anniversary(start, n).getTime();
  return new Precise(n).plus(
    new Precise(date.getTime() - from).div(anniversary(start, n + 1).getTime() - from),
  );
}
// Capitalize at each calendar anniversary. Partial periods earn proportional simple interest.
function growth(start: Date, from: Date, to: Date, rate: Prisma.Decimal) {
  if (from >= to) return new Precise(0);
  const a = position(start, from),
    b = position(start, to),
    r = new Precise(rate).div(1200);
  const first = a.ceil(),
    last = b.floor();
  if (first.gt(last)) return b.minus(a).mul(r);
  return first
    .minus(a)
    .mul(r)
    .plus(1)
    .mul(r.plus(1).pow(last.minus(first)))
    .mul(b.minus(last).mul(r).plus(1))
    .minus(1);
}
export function coupon(principal: Prisma.Decimal, rate: Prisma.Decimal) {
  return new D(new Precise(principal).mul(rate).div(1200).toFixed(2));
}
export function estimate(
  amount: Prisma.Decimal,
  rate: Prisma.Decimal,
  months: number,
  kind: string,
  payout: string,
) {
  const principal = amount.mul(kind === 'RD' ? months : 1);
  const factor = new Precise(rate).div(1200).plus(1);
  let gain = new Precise(0);
  if (payout === 'MONTHLY') gain = new Precise(coupon(amount, rate)).mul(months);
  else if (kind === 'FD') gain = factor.pow(months).minus(1).mul(amount);
  else for (let n = 1; n <= months; n++) gain = gain.plus(factor.pow(n).minus(1).mul(amount));
  const interest = new D(gain.toFixed(2));
  return {
    principal,
    interest,
    total: principal.plus(interest),
    atMaturity: payout === 'MONTHLY' ? principal : principal.plus(interest),
  };
}
export function earned(plan: Plan, asOf: Date, early = false) {
  const end = asOf > plan.maturity ? plan.maturity : asOf;
  if (!plan.months) return end >= plan.maturity ? plan.interest : new D(0);
  const rate = early ? D.max(0, plan.rate.minus(plan.penalty)) : plan.rate;
  let value = new Precise(0);
  if (plan.payout === 'MONTHLY') {
    const n = completed(plan.createdAt, end);
    value = new Precise(coupon(plan.principal, rate))
      .mul(n)
      .plus(position(plan.createdAt, end).minus(n).mul(rate).mul(plan.principal).div(1200));
  } else if (plan.kind === 'FD')
    value = growth(plan.createdAt, plan.createdAt, end, rate).mul(plan.principal);
  else
    for (const row of plan.schedule)
      if (row.paidAt) value = value.plus(growth(plan.createdAt, row.paidAt, end, rate).mul(plan.installment));
  return new D(value.toFixed(2));
}
export function setting(key: string, fallback: number, max: number) {
  const n = Number(process.env[key] ?? fallback);
  if (!Number.isFinite(n) || n < 0 || n > max) throw Error('Invalid simulator setting ' + key);
  return new D(n).toDecimalPlaces(2);
}
export function policy(type: AccountType) {
  const bonus =
    type === 'SENIOR_CITIZEN'
      ? setting('SENIOR_BONUS', 0.75, 5)
      : type === 'STUDENT'
        ? setting('STUDENT_BONUS', 0.25, 5)
        : new D(0);
  const kinds = ['BUSINESS', 'CURRENT', 'NRE'].includes(type) ? ['FD'] : ['FD', 'RD'];
  return {
    kinds,
    minMonths: type === 'NRE' ? 12 : 1,
    bonus,
    fd: setting('RATE_FD', 6, 20),
    rd: setting('RATE_RD', 6, 20),
    penalty: setting('EARLY_RATE_PENALTY', 1, 10),
    lateFee: type === 'STUDENT' ? setting('STUDENT_LATE_FEE', 0, 500) : setting('RD_LATE_FEE', 5, 500),
    graceDays: setting('RD_GRACE_DAYS', 5, 27).floor().toNumber(),
  };
}
