import type { Request, Response, NextFunction } from 'express';

import { depositSchema, withdrawalSchema, transferSchema, historySchema } from './transaction.schemas.js';

import {
  depositMoney,
  withdrawMoney,
  transferMoney,
  getTransactionHistory,
  TransactionError,
} from './transaction.service.js';

function getUserId(res: Response): string | undefined {
  return res.locals.authUser?.userId;
}

function handleError(error: unknown, res: Response, next: NextFunction): void {
  if (error instanceof TransactionError) {
    res.status(error.statusCode).json({
      error: {
        code: 'TRANSACTION_ERROR',
        message: error.message,
      },
    });
    return;
  }

  next(error);
}

export async function depositController(req: Request, res: Response, next: NextFunction) {
  const parsed = depositSchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({
      error: { message: parsed.error.issues[0]?.message },
    });
    return;
  }

  const userId = getUserId(res);

  if (!userId) {
    res.status(401).json({
      error: { message: 'Unauthorized' },
    });
    return;
  }

  try {
    const result = await depositMoney(parsed.data, userId);

    res.status(201).json(result);
  } catch (error) {
    handleError(error, res, next);
  }
}

export async function withdrawalController(req: Request, res: Response, next: NextFunction) {
  const parsed = withdrawalSchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({
      error: { message: parsed.error.issues[0]?.message },
    });
    return;
  }

  const userId = getUserId(res);

  if (!userId) {
    res.status(401).json({
      error: { message: 'Unauthorized' },
    });
    return;
  }

  try {
    const result = await withdrawMoney(parsed.data, userId);

    res.status(200).json(result);
  } catch (error) {
    handleError(error, res, next);
  }
}

export async function transferController(req: Request, res: Response, next: NextFunction) {
  const parsed = transferSchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({
      error: { message: parsed.error.issues[0]?.message },
    });
    return;
  }

  const userId = getUserId(res);

  if (!userId) {
    res.status(401).json({
      error: { message: 'Unauthorized' },
    });
    return;
  }

  try {
    const result = await transferMoney(parsed.data, userId);

    res.status(200).json(result);
  } catch (error) {
    handleError(error, res, next);
  }
}

export async function historyController(req: Request, res: Response, next: NextFunction) {
  const parsed = historySchema.safeParse(req.query);

  if (!parsed.success) {
    res.status(400).json({
      error: { message: parsed.error.issues[0]?.message },
    });
    return;
  }

  const userId = getUserId(res);

  if (!userId) {
    res.status(401).json({
      error: { message: 'Unauthorized' },
    });
    return;
  }

  try {
    const transactions = await getTransactionHistory(parsed.data.accountId, userId, parsed.data.page);

    res.status(200).json({
      message: 'Transaction history retrieved successfully',
      transactions,
    });
  } catch (error) {
    handleError(error, res, next);
  }
}
