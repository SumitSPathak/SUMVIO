
import type { Request, Response, NextFunction } from 'express';
import {
  getUserAccounts,
  getAccountById,
} from './account.service.js';

export async function listAccounts(
  _req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const userId = res.locals.authUser?.userId;

    if (!userId) {
      res.status(401).json({
        error: { code: 'UNAUTHORIZED', message: 'Login required' },
      });
      return;
    }

    const accounts = await getUserAccounts(userId);

    res.status(200).json({
      message: 'Accounts retrieved successfully',
      accounts,
    });
  } catch (error) {
    next(error);
  }
}

export async function accountDetails(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const userId = res.locals.authUser?.userId;

    if (!userId) {
      res.status(401).json({
        error: { code: 'UNAUTHORIZED', message: 'Login required' },
      });
      return;
    }
const account = await getAccountById(userId, String(req.params.id));

    res.status(200).json({
      message: 'Account retrieved successfully',
      account,
    });
  } catch (error) {
    next(error);
  }
}
