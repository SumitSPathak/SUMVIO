import { expect, test } from 'vitest';
import { csv, totalAmount } from './statement';
test('statement retains decimal strings, quotes and neutralizes spreadsheet formulas', () => {
  const text = csv([
    {
      reference: '=1+"2"',
      amount: '12345678901234567.23',
      createdAt: '2026-11-01',
      balanceAfter: '0.01',
      type: 'TRANSFER_OUT',
    },
  ]);
  expect(text).toContain('12345678901234567.23');
  expect(text).toContain('\'=1+""2""');
});
test('empty statement still has headings', () => expect(csv([])).toContain('Balance INR'));

test('business exports keep categories and exact paise', () => {
  const entry = {
    type: 'DEPOSIT',
    reference: 'simulation',
    amount: '10000000000000000.11',
    category: 'SALES',
    balanceAfter: '10000000000000000.11',
    createdAt: '2026-11-01',
  };
  expect(csv([entry])).toContain('"SALES"');
  expect(totalAmount([entry, entry])).toBe('20000000000000000.22');
});
