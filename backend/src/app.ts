import './env.js';
import { deposits } from './deposits/routes.js';
import { banking } from './banking.js';

import { prisma } from './lib/prisma.js';
import cookieParser from 'cookie-parser';

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';

import { verifiedAccessToken } from './auth/auth.middleware.js';
import authRouter from './auth/auth.routes.js';
import accountRouter from './accounts/account.routes.js';
import transactionRouter from './transactions/transaction.routes.js';

export const app = express();

app.use(cookieParser() as unknown as express.RequestHandler);
app.disable('x-powered-by');
if (process.env.TRUST_PROXY_HOPS === '1') app.set('trust proxy', 1);

// Security headers
app.use(helmet());

// CORS configuration
const allowedOrigins = (process.env.FRONTEND_URL ?? 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      // Allow requests without Origin, such as local PowerShell tests.
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }

      callback(new Error('Origin not allowed by CORS'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  }),
);

// Request body limits
app.use(express.json({ limit: '1mb' }));

// Global API rate limiting
const apiRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  // Keep auth endpoints and invalid/missing tokens IP-limited. Valid signed tokens
  // get their own quota so customers behind one NAT do not share 300 requests.
  keyGenerator(req) {
    if (!/^\/auth(?:\/|$)/i.test(req.path)) {
      try {
        const token = verifiedAccessToken(req);
        if (token?.sub) return `user:${token.sub}`;
      } catch { /* Invalid tokens remain IP-limited. */ }
    }
    return `ip:${req.ip ?? req.socket.remoteAddress ?? 'unknown'}`;
  },
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many requests. Please try again later.',
    },
  },
});

// Explicit Express handler type resolves middleware overload compatibility.
app.use('/api', (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

// Health check
app.get('/api/health', async (_req, res) => {
  try {
    await Promise.all([
      prisma.deposit.findFirst({ select: { interest: true, months: true } }),
      prisma.installment.findFirst({ select: { id: true } }),
      prisma.account.findFirst({ select: { verificationId: true, invitationId: true, nominee: true } }),
    ]);
  } catch {
    res.status(503).json({ error: { message: 'Database unavailable or migrations pending' } });
    return;
  }
  res.status(200).json({
    status: 'ok',
    service: 'sumvio-api',
    environment: process.env.NODE_ENV ?? 'development',
  });
});

app.use('/api', apiRateLimiter as unknown as express.RequestHandler);
app.use('/api/deposits', deposits);
app.use('/api/banking', banking);
app.use('/api/auth', authRouter);
app.use('/api/accounts', accountRouter);
app.use('/api/transactions', transactionRouter);

// 404 handler
app.use((_req, res) => {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: 'Route not found',
    },
  });
});

// Central error handler
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (err instanceof SyntaxError && 'status' in err && err.status === 400) {
    res.status(400).json({
      error: {
        code: 'INVALID_JSON',
        message: 'Invalid JSON request body',
      },
    });
    return;
  }

  if (typeof err === 'object' && err !== null && 'type' in err && err.type === 'entity.too.large') {
    res.status(413).json({
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Request body exceeds the allowed size',
      },
    });
    return;
  }

  if (err instanceof Error && err.message === 'Origin not allowed by CORS') {
    res.status(403).json({
      error: {
        code: 'CORS_FORBIDDEN',
        message: 'Request origin is not allowed',
      },
    });
    return;
  }

  if (err && typeof err === 'object' && 'code' in err && err.code === 'P2002') {
    res.status(409).json({ error: { message: 'Already submitted. Check history.' } });
    return;
  }
  console.error('SUMVIO API Error:', err instanceof Error ? err.name : 'unknown');

  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
    },
  });
});

