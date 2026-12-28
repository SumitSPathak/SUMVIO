import { Router } from 'express';
import { z } from 'zod';
import { authenticateToken } from '../auth/auth.middleware.js';
import { visible } from '../accounts/account.service.js';
import { prisma } from '../lib/prisma.js';
import { TransactionError, runSerializableTransaction } from '../transactions/transaction.service.js';
import { earned, policy, estimate, coupon } from './math.js';
import { book, change, eligibleAccount, missed, quote, settlement } from './service.js';

export const deposits = Router();
deposits.use(authenticateToken);
const uuid = z.string().uuid();
const nominee = z
  .string()
  .trim()
  .min(2)
  .max(80)
  .regex(/^[\p{L}\p{M} .'-]+$/u)
  .nullable();
const booking = z
  .object({
    accountId: uuid,
    kind: z.enum(['FD', 'RD']),
    amount: z
      .string()
      .regex(/^\d{1,12}(\.\d{1,2})?$/)
      .refine((v) => Number(v) > 0),
    rate: z
      .string()
      .regex(/^\d{1,2}(\.\d{1,2})?$/)
      .refine((v) => Number(v) <= 20),
    months: z.number().int().min(1).max(120),
    payout: z.enum(['CUMULATIVE', 'MONTHLY']),
    nominee,
    automatic: z.boolean(),
  })
  .strict();
const command = z.discriminatedUnion('action', [
  booking.extend({ action: z.literal('quote') }),
  booking.extend({ action: z.literal('open'), requestId: uuid }),
  z
    .object({ action: z.literal('pay'), accountId: uuid, id: uuid, period: z.number().int().min(1).max(120) })
    .strict(),
  z.object({ action: z.literal('close'), accountId: uuid, id: uuid }).strict(),
  z
    .object({ action: z.literal('settings'), accountId: uuid, id: uuid, nominee, automatic: z.boolean() })
    .strict(),
]);
deposits.get('/:id', async (req, res, next) => {
  const id = uuid.safeParse(req.params.id);
  if (!id.success) {
    res.status(400).json({ error: { message: 'Invalid account' } });
    return;
  }
  const userId = res.locals.authUser!.userId;
  try {
    const a = await prisma.account.findFirst({
      where: { id: id.data, ...visible(userId) },
      select: {
        type: true,
        userId: true,
        status: true,
        deposits: {
          orderBy: { createdAt: 'desc' },
          include: {
            schedule: { orderBy: { period: 'asc' } },
            entries: {
              orderBy: { createdAt: 'desc' },
              select: {
                amount: true,
                reference: true,
                type: true,
                createdAt: true,
                description: true,
                balanceAfter: true,
              },
            },
          },
        },
      },
    });
    if (!a) {
      res.status(404).json({ error: { message: 'Account unavailable' } });
      return;
    }
    const now = new Date();
    const canManage = a.status === 'ACTIVE' && (a.userId === userId || a.type === 'JOINT');
    const plans = a.deposits.map((d) => {
      const { authorizedBy, nominee, ...rest } = d;
      const asOf = d.settledAt ?? now;
      return {
        ...rest,
        nominee: a.userId === userId || a.type === 'JOINT' ? nominee : null,
        status: d.outcome ?? (d.closed ? 'CLOSED' : d.maturity <= now ? 'MATURED' : 'ACTIVE'),
        earned: d.closed ? d.paidInterest : earned(d, now),
        fundedMaturity: d.payout === 'MONTHLY' ? d.principal : d.principal.plus(earned(d, d.maturity)),
        monthly: d.payout === 'MONTHLY' ? coupon(d.principal, d.rate) : null,
        closing: d.closed ? null : settlement(d, now),
        projection: d.months ? estimate(d.installment, d.rate, d.months, d.kind, d.payout) : null,
        schedule: d.schedule.map((row) => ({
          ...row,
          status: row.paidAt ? 'PAID' : missed(d, row, asOf) ? 'MISSED' : d.closed ? 'CANCELLED' : 'PENDING',
          canPay: canManage && !d.closed && row.due <= now && !row.paidAt && now < d.maturity,
        })),
      };
    });
    res.json({ canManage, worker: process.env.SIMULATOR_WORKER === 'true', rules: policy(a.type), plans });
  } catch (e) {
    next(e);
  }
});
deposits.post('/', async (req, res, next) => {
  const parsed = command.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: {
        message: 'Check the amount, rate (0–20%), term (1–120 months), nominee and selected deposit.',
      },
    });
    return;
  }
  const c = parsed.data;
  const userId = res.locals.authUser!.userId;
  try {
    const result = await runSerializableTransaction(async (tx) => {
      const a = await eligibleAccount(tx, c.accountId, userId);
      const now = new Date();
      if (c.action === 'quote') return quote(a, c, now);
      if (c.action === 'open') return book(tx, a, c, userId, now, c.requestId);
      return change(tx, a, c.id, c, userId, now);
    });
    res.json(result);
  } catch (e) {
    if (e instanceof TransactionError) {
      res.status(e.statusCode).json({ error: { message: e.message } });
      return;
    }
    next(e);
  }
});
