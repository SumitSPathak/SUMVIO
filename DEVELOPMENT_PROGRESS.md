# SUMVIO development progress

## 2026-12-28 · Local verification

Vite was listening on 5173 while no process listened on 4000. Both the original and a newly started tsx watch process stalled with no API socket. Direct Node startup with the tsx import worked. The old UI bypassed the proxy. Vite now uses /api and the API explicitly loads root configuration. The precise internal watcher failure was not determined. Original Prisma connectivity to Neon and the two existing migrations were verified read-only.

Restored the main branch and origin/main at 1ea20a8 from GitHub without checking out over local files. No push, reset, deployment, hosted schema change or production registration. A separate password-protected loopback PostgreSQL 18 cluster holds development and test databases. The existing root .env is untouched. The local override is ignored by Git.

## Delivered

- Registration, password checks, short-lived JWTs, rotating HttpOnly refresh cookies, server-side revocation, current role checks, JSON errors, CORS and database-aware health.
- Eleven INR products, invitation consent for joint and minor accounts, guardian-only operation, account selection, freeze, unfreeze and zero-balance closure. Separate FD and RD records, manual contributions, projected interest and redemption.
- Internal simulated transfer rails with UUID deduplication, serializable writes, paired transactions and deferred PostgreSQL ledger checks. Minimums on partial debits. Posting history starts at migration time.
- Customer dashboards, transaction filters, page controls, statements, receipts, notifications, beneficiary records, cards, goals, profile, support tickets, admin counts and recent audit events. Dashboard theme switch, mobile navigation, activity chart and owner credit.
- Three additive migrations applied locally after existing history. 20261228000000_simulation adds products, sessions, deposits, items, postings, constraints and triggers. 20261228010000_term_interest adds projected interest. 20261228020000_ledger_guards prevents updates and deletes on posted entries and validates transfer pairs at commit.
- Render blueprint, existing Vercel SPA configuration and Neon deployment instructions. Production migration and deployment require separate authorization and verification.

## Evidence

Both TypeScript checks passed. npm test passed 10 backend and 2 frontend tests. npm run build passed both workspaces with no chunk-size warning. npm run dev started both services. Direct and proxied health returned 200. Headless Chromium passed synthetic registration, login, opening a student account, a deposit, CSV and PDF downloads, NEFT transfer, both ledger entries, both resulting balances and logout. No horizontal overflow observed on the account screen at 390px.

## Remaining limitations

Rates on ordinary accounts are informational. RD payments require manual action. Card issuance and activation do not implement card purchases or credit underwriting. Goals track total balance without reserving money. Account types use simulated rules without identity or age verification. The dashboard loads history in batches before filtering and paginating locally. The theme switch covers the dashboard. Browser coverage is a smoke test. No production security certification, load testing, hosted cookie verification or deployment was performed. See README for local restart instructions.


## Deployment readiness review

- Split the browser routes and explicitly selected the production React runtime before loading the root environment. Output JavaScript fell from 1,087,173 to 764,471 bytes across all chunks. The largest chunk is 235 kB. PDF code remains on demand.
- Validated synthetic student account funding of INR 125.35 and transfer of INR 20.15 to savings. Chromium confirmed balances of INR 105.20 and INR 20.15.
- Reviewed all five migrations. The original two remain unchanged. The three additions ran on loopback development and test databases only. See docs/database.md for rollout checks.
- Scanned repository candidates, prior Git blobs and production JavaScript for local secret matches and common credential and personal contact patterns. Removed the legacy personal support contacts from current source. They remain in earlier history. The old environment example contained localhost placeholders.
- Reviewed Render settings, Vercel routing and deployment headers, and Neon runtime versus migration configuration. Validate the hosted origin, cookie behavior, proxy hop count and staging migration before production. Approval is pending for remote changes.

## Files changed relative to origin/main

- .env.example
- .gitignore
- DEVELOPMENT_PROGRESS.md
- README.md
- backend/.env.example
- backend/package.json
- backend/prisma/schema.prisma
- backend/src/accounts/account.controller.ts
- backend/src/accounts/account.routes.ts
- backend/src/accounts/account.service.ts
- backend/src/app.ts
- backend/src/auth/auth.controller.ts
- backend/src/auth/auth.middleware.ts
- backend/src/auth/auth.routes.ts
- backend/src/auth/auth.schemas.ts
- backend/src/auth/auth.service.ts
- backend/src/server.ts
- backend/src/transactions/transaction.controller.ts
- backend/src/transactions/transaction.routes.ts
- backend/src/transactions/transaction.schemas.ts
- backend/src/transactions/transaction.service.ts
- docs/api.md
- docs/architecture.md
- docs/database.md
- docs/testing.md
- frontend/package.json
- frontend/src/App.tsx
- frontend/src/main.tsx
- frontend/src/styles.css
- frontend/vercel.json
- frontend/vite.config.ts
- package-lock.json
- package.json
- backend/bank.test.ts
- backend/browser.mjs
- backend/local-db.cjs
- backend/prisma/migrations/20261228000000_simulation/migration.sql
- backend/prisma/migrations/20261228010000_term_interest/migration.sql
- backend/prisma/migrations/20261228020000_ledger_guards/migration.sql
- backend/src/banking.ts
- backend/src/env.ts
- backend/src/notifications.ts
- frontend/build.mjs
- frontend/src/AuthPage.tsx
- frontend/src/CustomerCarePage.tsx
- frontend/src/Dashboard.tsx
- frontend/src/HomePage.tsx
- frontend/src/Products.tsx
- frontend/src/shared.tsx
- frontend/src/statement.test.ts
- frontend/src/statement.ts
- render.yaml

## Public account opening

The home and login pages now lead to /open-account. The catalog reads product terms from the API. A signed, short-lived SIM challenge binds a fictional profile to one product. Registration, product creation, invitation if required, audit record and login session commit together. An existing customer can carry a product selection back into the dashboard. A guardian initiates a minor account and the invited minor has view-only access after consent.

The fourth local-only migration, 20261228030000_public_opening, adds pending status and optional nominee, invitation and verification fields. Direct registration still supports the legacy Savings flow. The new route creates only the selected account. The readiness check probes the new schema. Production migration and deployment remain pending approval.

A repeat browser run exposed an in-flight history request that could refresh a revoked session after logout. Session changes now invalidate outstanding requests and logout waits for any ongoing refresh rotation.

Final verification passed both typechecks and builds, 11 backend and 2 frontend tests, and two consecutive Chromium runs. Chromium opened only a Current Account, verified the number on the dashboard, signed back in and opened an additional Business Account. The live local catalog returned eleven products.

## Product-specific deposits and scheduled settlement

Added a dedicated Deposits dashboard, product eligibility, calendar-based schedules, projected and earned interest, monthly coupons, nominees, certificates, receipts and automatic instructions. Account tools now include daily interest, categorized business transactions and exports, salary tracking, student and senior benefits and simulated NRE/NRO constraints. See docs/products.md for assumptions and settings.

20261228040000_deposit_schedules ran on the isolated local development and test databases only. It preserves legacy records, adds schedule and event keys and routes new term principal, earnings and fees to balanced ledger accounts. The local development override enables the API worker. Hosted processing is opt-in. Historical RD schedules were never recorded and have not been reconstructed. Existing deposits keep their legacy settlement terms.

Both workspace typechecks, 19 backend tests, 3 frontend tests, both production builds and Chromium passed. Browser verification included FD/RD purchases, downloadable PDF certificates and receipts and the account-opening and transfer regression flow. No production migration, remote push or deployment performed for this upgrade.


## 2026-12-28 · Wizard navigation and deposit verification

Resumed the in-progress wizard and duplicate-opening protection after 9799400. Back preserves the in-memory draft within the flow. Reload discards the draft and unwinds stale step history. Chromium passed public and signed-in navigation, reload, repeat login, transfers and FD/RD downloads against the isolated local test database. Both builds and typechecks passed. All 21 backend and 3 frontend tests passed, including opening retries and FD maturity replay with journal balance checks.

The three earlier deposit commits reached GitHub. Render is explicitly configured for the free plan. Deployment and hosted tests await Vercel, Render and isolated Neon access. No production database changes.
