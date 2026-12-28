import { terms, invite } from '../accounts/products.js';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { createHash, randomBytes } from 'node:crypto';
import { Prisma } from '@prisma/client';

import { prisma } from '../lib/prisma.js';
import type { RegisterInput, LoginInput } from './auth.schemas.js';

export class AuthError extends Error {
  constructor(
    message: string,
    public statusCode: number,
  ) {
    super(message);
    this.name = 'AuthError';
  }
}

function getAccessSecret(): string {
  const secret = process.env.JWT_ACCESS_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error('JWT_ACCESS_SECRET must be at least 32 characters');
  }

  return secret;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function generateAccountNumber(): string {
  return `SV${randomBytes(8).toString('hex').slice(0, 14).toUpperCase()}`;
}

function isUniqueConstraintError(error: unknown): error is Prisma.PrismaClientKnownRequestError {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

export async function registerUser(
  input: RegisterInput,
  opening?: {
    type: import('@prisma/client').AccountType;
    partner?: string;
    nominee?: string;
    verificationId: string;
  },
) {
  const email = normalizeEmail(input.email);
  const fullName = input.fullName.trim();

  const existingUser = await prisma.user.findUnique({
    where: { email },
    select: { id: true },
  });

  if (existingUser) {
    throw new AuthError('An account with this email already exists', 409);
  }

  const passwordHash = await bcrypt.hash(input.password, 12);

  try {
    return await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          fullName,
          email,
          phone: input.phone?.trim() || null,
          passwordHash,
        },
        select: {
          id: true,
          fullName: true,
          email: true,
          phone: true,
          role: true,
          createdAt: true,
        },
      });

      const type = opening?.type ?? 'SAVINGS';
      let invitationId: string | undefined;
      if (opening?.partner) {
        const partner = await tx.user.findUnique({
          where: { email: opening.partner },
          select: { id: true, role: true },
        });
        if (!partner || partner.role !== 'CUSTOMER' || partner.id === user.id)
          throw new AuthError('Choose another registered simulator customer for the invitation.', 400);
        invitationId = (await invite(tx, user, partner.id, type)).id;
      }
      const account = await tx.account.create({
        data: {
          accountNumber: generateAccountNumber(),
          type,
          ...terms(type),
          nominee: opening?.nominee,
          verificationId: opening?.verificationId,
          invitationId,
          status: invitationId ? 'PENDING' : 'ACTIVE',
          currency: 'INR',
          balance: 0,
          userId: user.id,
        },
        select: {
          id: true,
          accountNumber: true,
          type: true,
          status: true,
          currency: true,
          balance: true,
          createdAt: true,
        },
      });

      if (!opening) return { user, account, session: undefined };
      await tx.item.create({
        data: { userId: user.id, kind: 'audit', label: 'public opening', value: account.id },
      });
      const refresh = randomBytes(48).toString('hex');
      const session = await tx.session.create({
        data: { userId: user.id, digest: digest(refresh), expires: new Date(Date.now() + 604800000) },
      });
      return { user, account, session: issue(user, session.id, refresh) };
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      const target = error.meta?.target;
      const targetText = Array.isArray(target) ? target.join(',') : String(target ?? '');

      if (targetText.toLowerCase().includes('email')) {
        throw new AuthError('An account with this email already exists', 409);
      }
    }

    throw error;
  }
}

export async function loginUser(input: LoginInput) {
  const email = normalizeEmail(input.email);

  const user = await prisma.user.findUnique({
    where: { email },
  });

  if (!user) {
    throw new AuthError('Invalid email or password', 401);
  }

  const passwordMatches = await bcrypt.compare(input.password, user.passwordHash);

  if (!passwordMatches) {
    throw new AuthError('Invalid email or password', 401);
  }

  if (!['ADMIN', 'CUSTOMER'].includes(user.role)) {
    throw new AuthError('This account cannot access customer login', 403);
  }

  const refresh = randomBytes(48).toString('hex');
  const session = await prisma.session.create({
    data: { userId: user.id, digest: digest(refresh), expires: new Date(Date.now() + 604800000) },
  });
  return issue(user, session.id, refresh);
}
export const digest = (token: string) => createHash('sha256').update(token).digest('hex');
export async function rotate(token: string) {
  const refresh = randomBytes(48).toString('hex');
  const session = await prisma.session.findUnique({
    where: { digest: digest(token) },
    include: { user: true },
  });
  if (!session || !['CUSTOMER', 'ADMIN'].includes(session.user.role)) return null;
  const changed = await prisma.session.updateMany({
    where: { id: session.id, digest: session.digest, expires: { gt: new Date() } },
    data: { digest: digest(refresh) },
  });
  return changed.count ? issue(session.user, session.id, refresh) : null;
}
function issue(
  user: Pick<import('@prisma/client').User, 'id' | 'role' | 'fullName' | 'email' | 'phone'>,
  sid: string,
  refresh: string,
) {
  const accessToken = jwt.sign(
    {
      sub: user.id,
      sid,
      role: user.role,
    },
    getAccessSecret(),
    {
      expiresIn: '15m',
      issuer: 'sumvio-api',
      audience: 'sumvio-client',
    },
  );

  return {
    accessToken,
    refresh,
    tokenType: 'Bearer',
    expiresIn: 900,
    user: {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      role: user.role,
    },
  };
}
