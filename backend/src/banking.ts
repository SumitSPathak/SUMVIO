import { terms, invite as createInvite } from './accounts/products.js';
import { notify } from './notifications.js';
import { Router } from 'express';
import { AccountType, Prisma } from '@prisma/client';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { prisma } from './lib/prisma.js';
import { authenticateToken } from './auth/auth.middleware.js';
import { generateAccountNumber } from './auth/auth.service.js';
import { operable } from './accounts/account.service.js';
import { runSerializableTransaction, TransactionError } from './transactions/transaction.service.js';

export const banking = Router();
banking.use(authenticateToken);
const uuid = z.string().uuid();
const amount = z
  .string()
  .regex(/^\d{1,14}(\.\d{1,2})?$/)
  .refine((v) => Number(v) > 0);
const rail = z.enum(['DEBIT', 'CREDIT']);
// Actual/365 simple interest for each contribution, rounded to paise at booking.
function projected(amount: Prisma.Decimal, rate: Prisma.Decimal, maturity: Date) {
  return amount
    .mul(rate)
    .mul(Math.max(0, maturity.getTime() - Date.now()))
    .div(365 * 86400000 * 100)
    .toDecimalPlaces(2);
}
const commands = z.discriminatedUnion('action', [
  z.object({ action: z.literal('respond'), id: uuid, accept: z.boolean() }).strict(),
  z
    .object({
      action: z.literal('open'),
      type: z.nativeEnum(AccountType),
      partner: z.string().email().optional(),
    })
    .strict(),
  z
    .object({ action: z.literal('status'), id: uuid, status: z.enum(['ACTIVE', 'FROZEN', 'CLOSED']) })
    .strict(),
  z
    .object({
      action: z.literal('term'),
      id: uuid,
      kind: z.enum(['FD', 'RD']),
      amount,
      months: z.number().int().min(1).max(120),
    })
    .strict(),
  z.object({ action: z.literal('pay'), id: uuid }).strict(),
  z.object({ action: z.literal('redeem'), id: uuid }).strict(),
  z.object({ action: z.literal('card'), id: uuid, kind: rail }).strict(),
  z
    .object({
      action: z.literal('beneficiary'),
      label: z.string().trim().min(1).max(60),
      value: z.string().regex(/^[A-Z0-9]{5,24}$/),
    })
    .strict(),
  z.object({ action: z.literal('goal'), label: z.string().trim().min(1).max(60), value: amount }).strict(),
  z.object({ action: z.literal('ticket'), value: z.string().trim().min(3).max(1000) }).strict(),
  z.object({ action: z.literal('toggle'), id: uuid }).strict(),
  z
    .object({
      action: z.literal('profile'),
      fullName: z
        .string()
        .trim()
        .min(2)
        .max(80)
        .regex(/^[\p{L} .'-]+$/u),
    })
    .strict(),
]);
function fail(message: string): never {
  throw new TransactionError(message, 400);
}
banking.get('/notifications', async (_req, res, next) => {
  try {
    const userId = res.locals.authUser!.userId;
    const messages = await prisma.item.findMany({
      where: { userId, kind: 'notice', active: true },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
    res.json(messages.map((m) => ({ id: m.id, title: m.label, message: m.value, createdAt: m.createdAt })));
  } catch (e) {
    next(e);
  }
});
banking.delete('/notifications', async (_req, res, next) => {
  try {
    const userId = res.locals.authUser!.userId;
    await prisma.item.updateMany({
      where: { userId, kind: 'notice', active: true },
      data: { active: false },
    });
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});
banking.get('/', async (_req, res, next) => {
  try {
    const userId = res.locals.authUser!.userId;
    const items = await prisma.item.findMany({
      where: { userId, kind: { notIn: ['audit', 'notice'] } },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ items });
  } catch (e) {
    next(e);
  }
});
banking.get('/admin', async (_req, res, next) => {
  if (res.locals.authUser!.role !== 'ADMIN') {
    res.sendStatus(403);
    return;
  }
  try {
    const [users, accounts, events] = await Promise.all([
      prisma.user.count(),
      prisma.account.count(),
      prisma.item.findMany({
        where: { kind: { in: ['ticket', 'audit'] } },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
    ]);
    res.json({ users, accounts, events });
  } catch (e) {
    next(e);
  }
});
banking.post('/', async (req, res, next) => {
  const result = commands.safeParse(req.body);
  if (!result.success) {
    res.status(400).json({ error: { message: result.error.issues[0]?.message } });
    return;
  }
  const c = result.data;
  const { userId, role } = res.locals.authUser!;
  try {
    const data = await runSerializableTransaction(async (tx) => {
      const item = (kind: string, label: string, value: string) =>
        tx.item.create({ data: { userId, kind, label, value } });
      await item('audit', c.action, 'id' in c ? c.id : '');
      switch (c.action) {
        case 'respond': {
          const invite = await tx.item.findFirst({
            where: { id: c.id, userId, kind: { in: ['JOINT', 'MINOR'] }, active: true },
          });
          if (!invite) fail('Invitation expired');
          await tx.item.update({ where: { id: c.id }, data: { active: false } });
          const reserved = await tx.account.findUnique({ where: { invitationId: invite.id } });
          if (reserved) {
            if (
              reserved.status !== 'PENDING' ||
              reserved.userId !== invite.value ||
              reserved.type !== invite.kind
            )
              fail('Invitation unavailable');
            const activated = await tx.account.update({
              where: { id: reserved.id },
              data: { status: c.accept ? 'ACTIVE' : 'CLOSED', partnerId: c.accept ? userId : null },
            });
            await tx.item.create({
              data: {
                userId: reserved.userId,
                kind: 'notice',
                label: invite.kind + ' invitation',
                value: c.accept
                  ? 'Accepted. Your account is active.'
                  : 'Declined. The reservation is closed.',
              },
            });
            return c.accept ? { id: activated.id } : { declined: true };
          }
          if (!c.accept) return { declined: true };
          return tx.account.create({
            data: {
              type: invite.kind as AccountType,
              userId: invite.value,
              partnerId: userId,
              accountNumber: generateAccountNumber(),
              rate: Number(process.env['RATE_' + invite.kind] ?? 3),
            },
          });
        }
        case 'open': {
          const shared = ['JOINT', 'MINOR'].includes(c.type);
          if (shared !== !!c.partner) fail('Check the second holder email');
          const partner = c.partner
            ? await tx.user.findUnique({ where: { email: c.partner.toLowerCase() } })
            : null;
          if (shared && (!partner || partner.id === userId || partner.role !== 'CUSTOMER'))
            fail('Enter another registered simulator customer');
          if (partner) {
            const owner = await tx.user.findUniqueOrThrow({ where: { id: userId } });
            return createInvite(tx, owner, partner.id, c.type);
          }
          return tx.account.create({
            data: { type: c.type, userId, ...terms(c.type), accountNumber: generateAccountNumber() },
          });
        }
        case 'status': {
          const account = await tx.account.findFirst({
            where: { id: c.id, ...operable(userId) },
            include: { deposits: { where: { closed: false } } },
          });
          if (!account || account.status === 'CLOSED' || account.status === 'PENDING')
            fail('Account unavailable');
          if (
            c.status === 'CLOSED' &&
            (account.status !== 'ACTIVE' || !account.balance.isZero() || account.deposits.length)
          )
            fail('Activate, redeem deposits and empty the account first');
          if (c.status === 'CLOSED')
            await tx.item.updateMany({
              where: { kind: { in: ['DEBIT', 'CREDIT'] }, value: account.accountNumber },
              data: { active: false },
            });
          return tx.account.update({ where: { id: c.id }, data: { status: c.status } });
        }
        case 'profile':
          return tx.user.update({
            where: { id: userId },
            data: { fullName: c.fullName },
            select: { fullName: true },
          });
        case 'ticket':
          return item('ticket', 'Support', c.value);
        case 'beneficiary':
          if (!(await tx.account.findFirst({ where: { accountNumber: c.value, status: 'ACTIVE' } })))
            fail('Unknown simulator account');
          return item(c.action, c.label, c.value);
        case 'goal':
          return item(c.action, c.label, c.value);
        case 'toggle': {
          const i = await tx.item.findFirst({
            where: { id: c.id, OR: [{ userId }, ...(role === 'ADMIN' ? [{ kind: 'ticket' }] : [])] },
          });
          if (!i || ['audit', 'JOINT', 'MINOR'].includes(i.kind)) fail('Unavailable');
          if (
            ['DEBIT', 'CREDIT'].includes(i.kind) &&
            !(await tx.account.findFirst({
              where: { accountNumber: i.value, status: 'ACTIVE', ...operable(userId) },
            }))
          )
            fail('Account inactive');
          return tx.item.update({ where: { id: c.id }, data: { active: !i.active } });
        }
        case 'card': {
          const account = await tx.account.findFirst({
            where: { id: c.id, ...operable(userId), status: 'ACTIVE' },
          });
          if (!account) fail('Account unavailable');
          return item(c.kind, 'SIM-' + randomUUID().slice(0, 8), account.accountNumber);
        }
        default: {
          const term =
            c.action === 'term' ? null : await tx.deposit.findFirst({ where: { id: c.id, closed: false } });
          if (c.action !== 'term' && !term) fail('Deposit unavailable');
          const account = await tx.account.findFirst({
            where: { id: term?.accountId ?? c.id, status: 'ACTIVE', ...operable(userId) },
          });
          if (!account) fail('Account unavailable');
          const credit = c.action === 'redeem';
          if (c.action === 'pay' && (term?.kind !== 'RD' || term.maturity <= new Date()))
            fail('Only open recurring deposits accept installments');
          const amount =
            c.action === 'term'
              ? new Prisma.Decimal(c.amount)
              : credit
                ? term!.principal.plus(term!.maturity <= new Date() ? term!.interest : 0)
                : term!.installment;
          const balance = credit ? account.balance.plus(amount) : account.balance.minus(amount);
          if (!credit && balance.lt(account.minimum)) fail('Insufficient balance after required minimum');
          await tx.account.update({ where: { id: account.id }, data: { balance } });
          await notify(tx, account, credit ? 'Deposit redeemed' : 'Deposit funded', amount);
          await tx.transaction.create({
            data: {
              accountId: account.id,
              amount,
              balanceBefore: account.balance,
              balanceAfter: balance,
              type: credit ? 'DEPOSIT' : 'WITHDRAWAL',
              description: (term?.kind ?? 'Term deposit') + ' ' + c.action,
              reference: randomUUID(),
            },
          });
          if (c.action === 'term') {
            const maturity = new Date();
            const day = maturity.getUTCDate();
            maturity.setUTCDate(1);
            maturity.setUTCMonth(maturity.getUTCMonth() + c.months);
            maturity.setUTCDate(
              Math.min(
                day,
                new Date(Date.UTC(maturity.getUTCFullYear(), maturity.getUTCMonth() + 1, 0)).getUTCDate(),
              ),
            );
            const rate = new Prisma.Decimal(process.env['RATE_' + c.kind] ?? 6);
            return tx.deposit.create({
              data: {
                accountId: account.id,
                kind: c.kind,
                principal: amount,
                installment: amount,
                maturity,
                rate,
                interest: projected(amount, rate, maturity),
              },
            });
          }
          return tx.deposit.update({
            where: { id: c.id },
            data: credit
              ? { closed: true }
              : {
                  principal: { increment: amount },
                  interest: { increment: projected(amount, term!.rate, term!.maturity) },
                },
          });
        }
      }
    });
    res.json(data);
  } catch (e) {
    if (e instanceof TransactionError) {
      res.status(e.statusCode).json({ error: { message: e.message } });
      return;
    }
    next(e);
  }
});
