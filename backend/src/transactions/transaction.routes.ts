
import { Router } from 'express';
import { authenticateToken } from '../auth/auth.middleware.js';
import {
  depositController,
  withdrawalController,
  transferController,
  historyController,
} from './transaction.controller.js';

const transactionRouter = Router();

transactionRouter.use(authenticateToken);

transactionRouter.post('/deposit', depositController);
transactionRouter.post('/withdraw', withdrawalController);
transactionRouter.post('/transfer', transferController);
transactionRouter.get('/history', historyController);

export default transactionRouter;
