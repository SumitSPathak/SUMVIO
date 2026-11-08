import { Prisma } from '@prisma/client';
import { randomBytes } from 'node:crypto';

import { prisma } from '../lib/prisma.js';
import type {
  DepositInput,
  WithdrawalInput,
  TransferInput,
} from './transaction.schemas.js';

export class TransactionError extends Error {
  constructor(message: string, public statusCode: number) {
    super(message);
    this.name = 'TransactionError';
  }
}

function createReference(): string {
  return `SVTX${randomBytes(12).toString('hex').toUpperCase()}`;
}

function decimalAmount(value: string): Prisma.Decimal {
  let amount: Prisma.Decimal;

  try {
    amount = new Prisma.Decimal(value);
  } catch {
    throw new TransactionError('Invalid transaction amount', 400);
  }

  if (!amount.isFinite() || amount.lte(0)) {
    throw new TransactionError(
      'Transaction amount must be greater than zero',
      400,
    );
  }

  // Keep monetary amounts to two decimal places.
  if (amount.decimalPlaces() > 2) {
    throw new TransactionError(
      'Transaction amount cannot have more than two decimal places',
      400,
    );
  }

  return amount;
}

async function runSerializableTransaction<T>(
  operation: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  const maxAttempts = 3;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await prisma.$transaction(operation, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });
    } catch (error) {
      const isSerializationConflict =
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2034';

      if (!isSerializationConflict || attempt === maxAttempts) {
        if (isSerializationConflict) {
          throw new TransactionError(
            'Transaction conflict. Please try again.',
            409,
          );
        }

        throw error;
      }
    }
  }

  throw new TransactionError('Transaction could not be completed', 409);
}

export async function depositMoney(
  input: DepositInput,
  userId: string,
) {
  const amount = decimalAmount(input.amount);
  const reference = createReference();

  return runSerializableTransaction(async (tx) => {
    const account = await tx.account.findFirst({
      where: {
        id: input.accountId,
        userId,
      },
    });

    if (!account) {
      throw new TransactionError('Account not found', 404);
    }

    if (account.status !== 'ACTIVE') {
      throw new TransactionError('Account is not active', 400);
    }

    const before = new Prisma.Decimal(account.balance);
    const after = before.plus(amount);

    await tx.account.update({
      where: { id: account.id },
      data: { balance: after },
    });

    const transaction = await tx.transaction.create({
      data: {
        reference,
        type: 'DEPOSIT',
        amount,
        balanceBefore: before,
        balanceAfter: after,
        description: input.description ?? 'Demo deposit',
        accountId: account.id,
      },
    });

    return {
      reference,
      transaction,
      balance: after.toFixed(2),
      message: 'Demo deposit completed successfully',
    };
  });
}

export async function withdrawMoney(
  input: WithdrawalInput,
  userId: string,
) {
  const amount = decimalAmount(input.amount);
  const reference = createReference();

  return runSerializableTransaction(async (tx) => {
    const account = await tx.account.findFirst({
      where: {
        id: input.accountId,
        userId,
      },
    });

    if (!account) {
      throw new TransactionError('Account not found', 404);
    }

    if (account.status !== 'ACTIVE') {
      throw new TransactionError('Account is not active', 400);
    }

    const before = new Prisma.Decimal(account.balance);

    if (before.lt(amount)) {
      throw new TransactionError('Insufficient balance', 400);
    }

    const after = before.minus(amount);

    await tx.account.update({
      where: { id: account.id },
      data: { balance: after },
    });

    const transaction = await tx.transaction.create({
      data: {
        reference,
        type: 'WITHDRAWAL',
        amount,
        balanceBefore: before,
        balanceAfter: after,
        description: input.description ?? 'Demo withdrawal',
        accountId: account.id,
      },
    });

    return {
      reference,
      transaction,
      balance: after.toFixed(2),
      message: 'Demo withdrawal completed successfully',
    };
  });
}

export async function transferMoney(
  input: TransferInput,
  userId: string,
) {
  const amount = decimalAmount(input.amount);
  const reference = createReference();

  return runSerializableTransaction(async (tx) => {
    const sender = await tx.account.findFirst({
      where: {
        id: input.fromAccountId,
        userId,
      },
    });

    if (!sender) {
      throw new TransactionError('Sender account not found', 404);
    }

    if (sender.status !== 'ACTIVE') {
      throw new TransactionError('Sender account is not active', 400);
    }

    const receiver = await tx.account.findUnique({
      where: {
        accountNumber: input.toAccountNumber,
      },
    });

    if (!receiver || receiver.status !== 'ACTIVE') {
      throw new TransactionError(
        'Receiver account not found or inactive',
        404,
      );
    }

    if (sender.id === receiver.id) {
      throw new TransactionError(
        'Cannot transfer to the same account',
        400,
      );
    }

    if (sender.currency !== receiver.currency) {
      throw new TransactionError(
        'Account currencies do not match',
        400,
      );
    }

    const senderBefore = new Prisma.Decimal(sender.balance);

    if (senderBefore.lt(amount)) {
      throw new TransactionError('Insufficient balance', 400);
    }

    const receiverBefore = new Prisma.Decimal(receiver.balance);

    const senderAfter = senderBefore.minus(amount);
    const receiverAfter = receiverBefore.plus(amount);

    // Both account updates and both ledger entries are atomic.
    await tx.account.update({
      where: { id: sender.id },
      data: { balance: senderAfter },
    });

    await tx.account.update({
      where: { id: receiver.id },
      data: { balance: receiverAfter },
    });

    await tx.transaction.createMany({
      data: [
        {
          reference,
          type: 'TRANSFER_OUT',
          amount,
          balanceBefore: senderBefore,
          balanceAfter: senderAfter,
          description:
            input.description ??
            `Transfer to ${receiver.accountNumber}`,
          accountId: sender.id,
        },
        {
          reference,
          type: 'TRANSFER_IN',
          amount,
          balanceBefore: receiverBefore,
          balanceAfter: receiverAfter,
          description:
            input.description ??
            `Transfer from ${sender.accountNumber}`,
          accountId: receiver.id,
        },
      ],
    });

    return {
      reference,
      amount: amount.toFixed(2),
      senderBalance: senderAfter.toFixed(2),
      receiverAccount: receiver.accountNumber,
      message: 'Transfer completed successfully',
    };
  });
}

export async function getTransactionHistory(
  accountId: string,
  userId: string,
) {
  const account = await prisma.account.findFirst({
    where: {
      id: accountId,
      userId,
    },
    select: {
      id: true,
    },
  });

  if (!account) {
    throw new TransactionError('Account not found', 404);
  }

  return prisma.transaction.findMany({
    where: {
      accountId: account.id,
    },
    orderBy: {
      createdAt: 'desc',
    },
    take: 100,
  });
}