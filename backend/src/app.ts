
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';

import authRouter from './auth/auth.routes.js';
import accountRouter from './accounts/account.routes.js';
import transactionRouter from './transactions/transaction.routes.js';

export const app = express();

app.disable('x-powered-by');

// Security headers
app.use(helmet());

// CORS configuration
const allowedOrigins = (
  process.env.FRONTEND_URL ?? 'http://localhost:5173'
)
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
app.use(
  '/api',
  apiRateLimiter as unknown as express.RequestHandler,
);

// Health check
app.get('/api/health', (_req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'sumvio-api',
    environment: process.env.NODE_ENV ?? 'development',
  });
});

// API routes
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
app.use(
  (
    err: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    if (
      err instanceof SyntaxError &&
      'status' in err &&
      err.status === 400
    ) {
      res.status(400).json({
        error: {
          code: 'INVALID_JSON',
          message: 'Invalid JSON request body',
        },
      });
      return;
    }

    if (
      typeof err === 'object' &&
      err !== null &&
      'type' in err &&
      err.type === 'entity.too.large'
    ) {
      res.status(413).json({
        error: {
          code: 'PAYLOAD_TOO_LARGE',
          message: 'Request body exceeds the allowed size',
        },
      });
      return;
    }

    if (
      err instanceof Error &&
      err.message === 'Origin not allowed by CORS'
    ) {
      res.status(403).json({
        error: {
          code: 'CORS_FORBIDDEN',
          message: 'Request origin is not allowed',
        },
      });
      return;
    }

    console.error('SUMVIO API Error:', err);

    res.status(500).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Internal server error',
      },
    });
  },
);
