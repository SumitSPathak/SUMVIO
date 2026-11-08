# SUMVIO — Smart Digital Finance

**Your Money. Your Future.**

SUMVIO is a full-stack **banking simulation** project for learning, portfolio demonstrations, and technical interviews. It is not a licensed bank, payment provider, or real-money financial service. It does not connect to payment rails or hold deposits.

## Phase 1 status

This repository contains the initial monorepo structure, frontend and backend application entry points, shared development scripts, Prisma schema foundation, environment template, and architecture documentation.

Database migrations, authentication, and banking features are subsequent phases and are not claimed as complete.

## Stack

- Frontend: React, TypeScript, Vite, React Router, TanStack Query, Tailwind CSS
- Backend: Node.js, Express, TypeScript, Zod, Helmet
- Database: PostgreSQL, Prisma
- Tests: Vitest, Supertest (to be expanded in later phases)

## Prerequisites

- Node.js 20.19+ or 22.12+
- npm 10+
- PostgreSQL 15+

## Setup

1. Copy `.env.example` to `.env` and configure PostgreSQL and strong random JWT secrets.
2. Install dependencies from the repository root:

   ```bash
   npm install
   ```

3. Generate Prisma Client:

   ```bash
   npm run db:generate --workspace backend
   ```

4. Start both applications:

   ```bash
   npm run dev
   ```

Frontend: http://localhost:5173  
Backend health: http://localhost:4000/api/health

## Useful commands

```bash
npm run typecheck
npm run build
npm run test
npm run db:generate --workspace backend
npm run db:migrate --workspace backend
npm run db:seed --workspace backend
```

Database commands require a configured PostgreSQL database. Do not run migrations against a production database until reviewed.

## Environment

The backend reads environment variables from the repository root `.env`. Never commit `.env` or real credentials. See `.env.example`.

## Project status

See [DEVELOPMENT_PROGRESS.md](DEVELOPMENT_PROGRESS.md) for an honest phase-by-phase status and next steps.
