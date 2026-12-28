import { opening } from './opening.js';
import { digest, rotate } from './auth.service.js';
import { setRefresh } from './auth.controller.js';
import { prisma } from '../lib/prisma.js';
import rateLimit from 'express-rate-limit';

import { Router } from 'express';

import { registerController, loginController } from './auth.controller.js';

const authRouter = Router();

authRouter.use(rateLimit({ limit: 40, windowMs: 900000 }) as unknown as import('express').RequestHandler);
authRouter.post(['/refresh', '/logout'], async (req, res, next) => {
  try {
    if (!req.is('application/json')) {
      res.sendStatus(415);
      return;
    }
    const token = req.cookies.sv_refresh;
    if (req.path === '/logout' && !token) {
      res.json({ ok: true });
      return;
    }
    if (typeof token !== 'string') {
      res.sendStatus(401);
      return;
    }
    if (req.path === '/logout') {
      await prisma.session.deleteMany({ where: { digest: digest(token) } });
      setRefresh(res, '');
      res.json({ ok: true });
      return;
    }
    const result = await rotate(token);
    if (!result) {
      res.sendStatus(401);
      return;
    }
    const { refresh, ...data } = result;
    setRefresh(res, refresh);
    res.json(data);
  } catch (e) {
    next(e);
  }
});
authRouter.use('/opening', opening);
authRouter.post('/register', registerController);
authRouter.post('/login', loginController);

export default authRouter;
