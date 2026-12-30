import { notify } from '../notifications.js';
import { operable, visible } from '../accounts/account.service.js';

import { Prisma } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { randomBytes } from 'node:crypto';

import { prisma } from '../lib/prisma.js';

import type { DepositInput, WithdrawalInput, TransferInput } from './transaction.schemas.js';

export class TransactionError extends Error {
  constructor(
    message: string,
    public statusCode: number,
  ) {
    super(message);
    this.name = 'TransactionError';
  }
}

function classify(type: string, direction: 'credit' | 'debit', requested?: string) {
  if (type === 'NRE' && direction === 'credit') {
    if (requested !== 'OVERSEAS') throw new TransactionError('NRE requires a simulated overseas credit', 400);
    return requested;
  }
  if (type === 'SALARY' && direction === 'credit' && requested === 'SALARY') return requested;
  if (['BUSINESS', 'CURRENT'].includes(type)) {
    if (requested && !['SALES', 'PAYROLL', 'SUPPLIES', 'SERVICES', 'OTHER'].includes(requested))
      throw new TransactionError('Invalid business category', 400);
    return requested ?? 'OTHER';
  }
  if (requested) throw new TransactionError('Category unavailable on this product', 400);
  return type === 'NRO' && direction === 'credit' ? 'DOMESTIC' : null;
}
function createReference(): string {
  return `SVTX${randomBytes(12).toString('hex').toUpperCase()}`;
}

function decimalAmount(value: string): Decimal {
  let amount: Decimal;

  try {
    amount = new Decimal(value);
  } catch {
    throw new TransactionError('Invalid transaction amount', 400);
  }

  if (!amount.isFinite() || amount.lte(0)) {
    throw new TransactionError('Transaction amount must be greater than zero', 400);
  }

  if (amount.decimalPlaces() > 2) {
    throw new TransactionError('Transaction amount cannot have more than two decimal places', 400);
  }

  return amount;
}

export async function runSerializableTransaction<T>(
  operation: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  const maxAttempts = 3;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await prisma.$transaction(operation, {
        isolationLevel: 'Serializable',
      });
    } catch (error: unknown) {
      const isSerializationConflict =
        typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2034';

      if (!isSerializationConflict || attempt === maxAttempts) {
        if (isSerializationConflict) {
          throw new TransactionError('Transaction conflict. Please try again.', 409);
        }

        throw error;
      }
      // Randomized bounded backoff avoids synchronized retry storms.
      await new Promise((resolve) => setTimeout(resolve, 10 * 2 ** (attempt - 1) + Math.random() * 20));
    }
  }

  throw new TransactionError('Transaction could not be completed', 409);
}

export async function depositMoney(input: DepositInput, userId: string) {
  const amount = decimalAmount(input.amount);
  const reference = createReference();

  return runSerializableTransaction(async (tx) => {
    const account = await tx.account.findFirst({
      where: {
        id: input.accountId,
        ...operable(userId),
      },
    });

    if (!account) {
      throw new TransactionError('Account not found', 404);
    }

    if (account.status !== 'ACTIVE') {
      throw new TransactionError('Account is not active', 400);
    }

    const before = new Decimal(account.balance);
    const after = before.plus(amount);

    await tx.item.create({
      data: { userId, kind: 'audit', label: after.gt(before) ? 'deposit' : 'withdrawal', value: reference },
    });
    await tx.account.update({
      where: { id: account.id },
      data: { balance: after },
    });

    await notify(tx, account, after.gt(before) ? 'Deposit' : 'Withdrawal', amount);
    const transaction = await tx.transaction.create({
      data: {
        reference,
        requestId: input.requestId,
        type: 'DEPOSIT',
        category: classify(account.type, 'credit', input.category),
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

export async function withdrawMoney(input: WithdrawalInput, userId: string) {
  const amount = decimalAmount(input.amount);
  const reference = createReference();

  return runSerializableTransaction(async (tx) => {
    const account = await tx.account.findFirst({
      where: {
        id: input.accountId,
        ...operable(userId),
      },
    });

    if (!account) {
      throw new TransactionError('Account not found', 404);
    }

    if (account.status !== 'ACTIVE') {
      throw new TransactionError('Account is not active', 400);
    }

    const before = new Decimal(account.balance);

    if (before.lt(amount) || (!before.eq(amount) && before.minus(amount).lt(account.minimum))) {
      throw new TransactionError('Insufficient balance after required minimum', 400);
    }

    const after = before.minus(amount);

    await tx.item.create({
      data: { userId, kind: 'audit', label: after.gt(before) ? 'deposit' : 'withdrawal', value: reference },
    });
    await tx.account.update({
      where: { id: account.id },
      data: { balance: after },
    });

    await notify(tx, account, after.gt(before) ? 'Deposit' : 'Withdrawal', amount);
    const transaction = await tx.transaction.create({
      data: {
        reference,
        requestId: input.requestId,
        type: 'WITHDRAWAL',
        category: classify(account.type, 'debit', input.category),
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

export async function transferMoney(input: TransferInput, userId: string) {
  const amount = decimalAmount(input.amount);
  const reference = createReference();

  return runSerializableTransaction(async (tx) => {
    if (await tx.transaction.findUnique({ where: { requestId: input.requestId } }))
      throw new TransactionError('Transfer already submitted. Check history.', 409);
    const sender = await tx.account.findFirst({
      where: {
        id: input.fromAccountId,
        ...operable(userId),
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
      throw new TransactionError('Receiver account not found or inactive', 404);
    }

    if (receiver.type === 'NRE' && sender.type !== 'NRE')
      throw new TransactionError('Only simulated NRE transfers can credit an NRE account', 400);
    if (sender.id === receiver.id) {
      throw new TransactionError('Cannot transfer to the same account', 400);
    }

    if (sender.currency !== receiver.currency) {
      throw new TransactionError('Account currencies do not match', 400);
    }

    const senderBefore = new Decimal(sender.balance);

    if (senderBefore.minus(amount).lt(sender.minimum)) {
      throw new TransactionError('Insufficient balance after required minimum', 400);
    }

    const receiverBefore = new Decimal(receiver.balance);

    const senderAfter = senderBefore.minus(amount);
    const receiverAfter = receiverBefore.plus(amount);

    // Consistent lock acquisition order reduces deadlocks for A -> B and B -> A.
    const updates = [
      { id: sender.id, balance: senderAfter },
      { id: receiver.id, balance: receiverAfter },
    ].sort((a, b) => a.id.localeCompare(b.id));
    for (const update of updates) {
      await tx.account.update({ where: { id: update.id }, data: { balance: update.balance } });
    }

    await tx.item.create({ data: { userId, kind: 'audit', label: input.rail, value: reference } });
    await notify(tx, sender, input.rail + ' sent', amount);
    await notify(tx, receiver, input.rail + ' received', amount);
    await tx.transaction.createMany({
      data: [
        {
          reference,
          type: 'TRANSFER_OUT',
          category: classify(sender.type, 'debit', input.category),
          requestId: input.requestId,
          amount,
          balanceBefore: senderBefore,
          balanceAfter: senderAfter,
          description: (input.rail + ' to ' + receiver.accountNumber + ' ' + (input.description || '')).slice(
            0,
            255,
          ),
          accountId: sender.id,
        },
        {
          reference,
          type: 'TRANSFER_IN',
          category: ['BUSINESS', 'CURRENT'].includes(receiver.type) ? 'RECEIPT' : null,
          amount,
          balanceBefore: receiverBefore,
          balanceAfter: receiverAfter,
          description: (input.rail + ' from ' + sender.accountNumber + ' ' + (input.description || '')).slice(
            0,
            255,
          ),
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

export async function getTransactionHistory(accountId: string, userId: string, page = 0) {
  const account = await prisma.account.findFirst({
    where: {
      id: accountId,
      ...visible(userId),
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
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    skip: page * 100,
    take: 100,
  });
}

