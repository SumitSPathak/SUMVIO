
import { prisma } from '../lib/prisma.js';
import { AuthError } from '../auth/auth.service.js';

export async function getUserAccounts(userId: string) {
  return prisma.account.findMany({
    where: {
      userId,
      status: { not: 'CLOSED' },
    },
    select: {
      id: true,
      accountNumber: true,
      type: true,
      status: true,
      currency: true,
      balance: true,
      createdAt: true,
    },
    orderBy: {
      createdAt: 'desc',
    },
  });
}

export async function getAccountById(
  userId: string,
  accountId: string,
) {
  const account = await prisma.account.findFirst({
    where: {
      id: accountId,
      userId,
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
