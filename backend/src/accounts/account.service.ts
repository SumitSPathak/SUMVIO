import { prisma } from '../lib/prisma.js';
import { AuthError } from '../auth/auth.service.js';

export const visible = (userId: string) => ({ OR: [{ userId }, { partnerId: userId }] });
// Guardian opens and operates a minor account. The named minor may view only.
export const operable = (userId: string) => ({
  OR: [{ userId }, { partnerId: userId, type: 'JOINT' as const }],
});
export async function getUserAccounts(userId: string) {
  return prisma.account.findMany({
    where: visible(userId),
    omit: {
      interestCarry: true,
      interestFrom: true,
      nominee: true,
      verificationId: true,
      invitationId: true,
    },
    include: {
      user: { select: { fullName: true } },
      partner: { select: { fullName: true } },
    },
    orderBy: {
      createdAt: 'desc',
    },
  });
}

export async function getAccountById(userId: string, accountId: string) {
  const account = await prisma.account.findFirst({
    where: {
      id: accountId,
      ...visible(userId),
    },
    select: {
      id: true,
      accountNumber: true,
      type: true,
      status: true,
      currency: true,
      balance: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  if (!account) {
    throw new AuthError('Account not found', 404);
  }

  return account;
}
