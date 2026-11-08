
import { Router } from 'express';
import { authenticateToken } from '../auth/auth.middleware.js';
import {
  listAccounts,
  accountDetails,
} from './account.controller.js';

const accountRouter = Router();

accountRouter.use(authenticateToken);

accountRouter.get('/', listAccounts);
accountRouter.get('/:id', accountDetails);

export default accountRouter;
