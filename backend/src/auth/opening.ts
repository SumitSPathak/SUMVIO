import { Router } from 'express';
import { AccountType } from '@prisma/client';
import { randomUUID, randomInt } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { terms } from '../accounts/products.js';
import { registerSchema } from './auth.schemas.js';
import { AuthError, registerUser } from './auth.service.js';
import { setRefresh } from './auth.controller.js';

export const opening = Router();
const identity = registerSchema
  .pick({ fullName: true, email: true })
  .extend({ type: z.nativeEnum(AccountType) })
  .strict();
const proof = z.object({ id: z.string().uuid(), code: z.string().regex(/^SIM-[0-9]{6}$/) });
const application = identity
  .extend({
    password: registerSchema.shape.password,
    nominee: registerSchema.shape.fullName.optional(),
    partner: registerSchema.shape.email.optional(),
    verification: z.string().max(1200),
    accepted: z.literal(true),
  })
  .strict();
function verify(token: string, audience: string) {
  try {
    return jwt.verify(token, process.env.JWT_ACCESS_SECRET!, {
      algorithms: ['HS256'],
      issuer: 'sumvio-api',
      audience,
    });
  } catch {
    return null;
  }
}
function sign(payload: object, audience: string) {
  return jwt.sign(payload, process.env.JWT_ACCESS_SECRET!, {
    issuer: 'sumvio-api',
    audience,
    expiresIn: '15m',
  });
}
opening.get('/products', (_req, res) =>
  res.json(Object.values(AccountType).map((type) => ({ type, ...terms(type) }))),
);
// Educational matching exercise only. No real identity documents or messaging provider.
opening.post('/challenge', (req, res) => {
  const parsed = identity.safeParse(req.body);
  if (!parsed.success) {
    res
      .status(400)
      .json({
        error: {
          message: 'Check the fictional name and email.',
          details: parsed.error.flatten().fieldErrors,
        },
      });
    return;
  }
  const code = 'SIM-' + randomInt(100000, 1000000);
  res.json({ code, challenge: sign({ ...parsed.data, id: randomUUID(), code }, 'opening-challenge') });
});
opening.post('/verify', (req, res) => {
  const body = z
    .object({ challenge: z.string().max(1200), code: z.string().trim().toUpperCase() })
    .strict()
    .safeParse(req.body);
  const parsed = proof
    .merge(identity.strip())
    .safeParse(body.success ? verify(body.data.challenge, 'opening-challenge') : null);
  if (!body.success || !parsed.success || parsed.data.code !== body.data.code) {
    res
      .status(400)
      .json({ error: { message: 'Enter the displayed SIM code. If it expired, go back to refresh it.' } });
    return;
  }
  const { id, type, email, fullName } = parsed.data;
  res.json({ verification: sign({ id, type, email, fullName }, 'opening-verified') });
});
opening.post('/', async (req, res, next) => {
  try {
    const parsed = application.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({
          error: { message: 'Check your application details.', details: parsed.error.flatten().fieldErrors },
        });
      return;
    }
    const data = parsed.data;
    const checked = identity
      .strip()
      .extend({ id: z.string().uuid() })
      .safeParse(verify(data.verification, 'opening-verified'));
    if (
      !checked.success ||
      checked.data.type !== data.type ||
      checked.data.email !== data.email ||
      checked.data.fullName !== data.fullName
    )
      throw new AuthError('Repeat the synthetic identity step to verify these details.', 400);
    const shared = ['JOINT', 'MINOR'].includes(data.type);
    if (shared !== !!data.partner || data.email === data.partner || (data.type === 'MINOR' && data.nominee))
      throw new AuthError('Check the second customer details.', 400);
    const result = await registerUser(
      { fullName: data.fullName, email: data.email, password: data.password },
      { type: data.type, partner: data.partner, nominee: data.nominee, verificationId: checked.data.id },
    );
    if (!result.session) throw Error('Missing session');
    const { refresh, ...session } = result.session;
    setRefresh(res, refresh);
    res.status(201).json({ ...session, account: result.account });
  } catch (e) {
    if (e instanceof AuthError) {
      res.status(e.statusCode).json({ error: { message: e.message } });
      return;
    }
    next(e);
  }
});
