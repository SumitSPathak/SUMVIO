import { AccountType, type Prisma } from '@prisma/client';
export function terms(type: AccountType) {
  const minimum =
    ({ CURRENT: 1000, BUSINESS: 5000, NRE: 1000, NRO: 1000 } as Record<string, number>)[type] ?? 0;
  const rate = Number(
    process.env['RATE_' + type] ??
      (['CURRENT', 'BUSINESS'].includes(type) ? 0 : type === 'SENIOR_CITIZEN' ? 4 : 3),
  );
  return { minimum, rate };
}
export async function invite(
  tx: Prisma.TransactionClient,
  owner: { id: string; email: string },
  partnerId: string,
  type: AccountType,
) {
  await tx.item.create({
    data: {
      userId: partnerId,
      kind: 'notice',
      label: type + ' invitation',
      value: 'Open Accounts to review the invitation from ' + owner.email,
    },
  });
  return tx.item.create({ data: { kind: type, userId: partnerId, label: owner.email, value: owner.id } });
}
