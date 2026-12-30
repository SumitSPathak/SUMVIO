import { prisma } from '../lib/prisma.js';

import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

export interface AuthUser {
  userId: string;
  role: string;
}

declare global {
  namespace Express {
    interface Locals {
      authUser?: AuthUser;
    }
  }
}

// Cache only within this request; session revocation and role are still checked in PostgreSQL.
const verified = new WeakMap<object, jwt.JwtPayload>();
export function verifiedAccessToken(req: Pick<Request, 'headers'>): jwt.JwtPayload | undefined {
  const cached = verified.get(req);
  if (cached) return cached;
  const header = req.headers.authorization;
  const secret = process.env.JWT_ACCESS_SECRET;
  if (!header?.startsWith('Bearer ') || !secret || secret.length < 32) return;
  const decoded = jwt.verify(header.slice(7).trim(), secret, {
    issuer: 'sumvio-api', audience: 'sumvio-client', algorithms: ['HS256'],
  });
  if (typeof decoded !== 'string' && typeof decoded.sub === 'string' && decoded.sub &&
      typeof decoded.sid === 'string' && ['ADMIN', 'CUSTOMER'].includes(decoded.role)) {
    verified.set(req, decoded);
    return decoded;
  }
}

function unauthorized(res: Response, message: string): void {
  res.status(401).json({
    error: {
      code: 'INVALID_TOKEN',
      message,
    },
  });
}

export async function authenticateToken(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authorization = req.headers.authorization;

  if (!authorization?.startsWith('Bearer ')) {
    res.status(401).json({
      error: {
        code: 'UNAUTHORIZED',
        message: 'Authentication token is required',
      },
    });
    return;
  }

  const token = authorization.slice(7).trim();
  const secret = process.env.JWT_ACCESS_SECRET;

  if (!token) {
    unauthorized(res, 'Authentication token is invalid');
    return;
  }

  if (!secret || secret.length < 32) {
    next(new Error('JWT_ACCESS_SECRET is missing or invalid'));
    return;
  }

  try {
    const decoded = verifiedAccessToken(req);
    if (!decoded || typeof decoded.sub !== 'string') {
      unauthorized(res, 'Invalid authentication token');
      return;
    }

    if (
      typeof decoded.sid !== 'string' ||
      !(await prisma.session.findFirst({
        where: {
          id: decoded.sid,
          userId: decoded.sub,
          expires: { gt: new Date() },
          user: { role: decoded.role },
        },
        select: { id: true },
      }))
    ) {
      unauthorized(res, 'Session ended');
      return;
    }
    res.locals.authUser = {
      userId: decoded.sub,
      role: decoded.role,
    };

    next();
  } catch (error) {
    if (!(error instanceof jwt.JsonWebTokenError)) {
      next(error);
      return;
    }
    unauthorized(res, 'Token is invalid or expired');
  }
}

