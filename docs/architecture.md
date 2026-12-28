# Architecture

SUMVIO uses an npm-workspaces monorepo:

- `frontend/`: React SPA served by Vite.
- `backend/`: Express REST API.
- `backend/prisma/`: PostgreSQL schema and migrations.
- `docs/`: architecture, database, API, security, and testing notes.

## Initial request flow

Browser → React frontend → `/api` HTTP client → Express API → Prisma Client → PostgreSQL.

## Architectural rules

1. The browser never connects directly to PostgreSQL.
2. All monetary operations are server-side.
3. Monetary values use PostgreSQL `DECIMAL` / Prisma `Decimal`, never binary floating-point.
4. Financial mutations are atomic. Transfers, withdrawals and deposit bookings use request IDs. Deposit processing uses event keys and PostgreSQL transactions. See products.md for processing conventions.
5. Every customer-owned query must enforce authenticated ownership.
6. Posted ledger entries are append-only; corrections use reversal entries.
7. SUMVIO is a simulation and must not process real funds.
