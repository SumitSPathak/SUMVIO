import type { Prisma, Account } from '@prisma/client';
export function notify(
  tx: Prisma.TransactionClient,
  account: Account,
  label: string,
  amount: Prisma.Decimal,
) {
  const ids = account.partnerId ? [account.userId, account.partnerId] : [account.userId];
  return tx.item.createMany({
    data: ids.map((userId) => ({
      userId,
      kind: 'notice',
      label,
      value: 'INR ' + amount.toFixed(2) + ' · ' + account.accountNumber,
    })),
  });
}
