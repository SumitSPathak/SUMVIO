# SUMVIO — Smart Digital Finance

Developed by Sumit Pathak. Educational banking simulation only. Use fictional names, example.invalid addresses and synthetic phone numbers. No external payments or identity verification.

## Open a simulator account

Choose **Open New Account** on the home or login page, or visit [/open-account](http://localhost:5173/open-account). Browse all eleven account types before signing up. Enter a fictional name and email, match the temporary SIM code shown on screen, add an optional nominee where applicable and create unique demo credentials. Confirm the review screen to generate one simulated account number and sign in automatically.

The SIM check is a practice exercise. It does not verify a person's real identity or send a message. For a minor account, register as the guardian and invite the existing minor simulator profile. For a joint account, invite a registered co-owner. The number is reserved until the invited customer accepts under Accounts. A declined invitation closes the reservation.

Existing customers can select **Open or manage** in the dashboard. Signed-in visitors to the public catalog can carry the selected product into that form. Fixed and recurring deposits are funded after activation.

## Features and architecture

SUMVIO uses npm workspaces. The React application lazy-loads the home, authentication, support and dashboard routes. The browser talks to an Express API through the development proxy or a configured HTTPS endpoint. Prisma manages PostgreSQL storage. No browser code needs database credentials.

- Savings, current, salary, zero balance, student, joint, senior citizen, minor, business, NRE and NRO accounts share the INR ledger. Opening a joint or minor account requires an accepted invitation.
- Fixed and recurring deposits track principal, maturity and projected interest separately. Customers can freeze, unfreeze and close eligible accounts.
- Internal, NEFT, RTGS, IMPS and UPI transfers use the same simulated settlement service. A transfer request UUID prevents repeat posting. Each commit updates both accounts, creates matching entries and records notifications and audit data.
- Customers can manage beneficiaries, simulated cards, savings targets, profile details and tickets. Statements support CSV and PDF, and receipts support PDF. Administrators can review counts, tickets and recent audit events.
- Authentication uses bcrypt, 15-minute access tokens, session checks on protected requests and rotating refresh cookies. PostgreSQL enforces entry arithmetic, balanced postings and append-only ledger rows. See [database notes](docs/database.md), [API routes](docs/api.md) and [testing](docs/testing.md).

## Development

Use Node 22.12+ and PostgreSQL 15+. Run commands from the directory containing this README. Install with npm ci and run npm run db:generate --workspace backend.

Copy .env.example into .env.local and replace the placeholders. The API loads process variables first, then .env.local and .env from the repository root. Vite reads VITE_API_URL at build time. Keep /api for the development proxy. Use the same hostname for the browser and allowed origin. Refresh uses a rotating opaque cookie with only a digest stored on the server.

Prepare separate development and test databases. Integration tests require a loopback database named sumvio_test with no URL query string. Run Prisma migrate deploy with --schema backend/prisma/schema.prisma for each database using explicit DATABASE_URL and DIRECT_URL process variables pointing to that same database. Prisma CLI may read .env instead of .env.local. Never use reset. For the isolated installation on port 55438 only, node backend/local-db.cjs applies pending migrations to sumvio_dev and sumvio_test from .env.local after checking the targets.

Run npm run dev and open http://localhost:5173. Check http://localhost:5173/api/health and http://127.0.0.1:4000/api/health. Register a synthetic profile, log in and use Deposit to create simulated funds. Open or manage shows products, invitations, cards, goals, beneficiaries and support history. For UPI append @sumvio to an existing simulator account number. All rails use the internal ledger. Joint holders can each operate and close the account. The guardian initiates a minor account and its invited user has view access only.

### Restart this Windows installation

The isolated PostgreSQL cluster is in the parent folder pgdata. It listens on loopback port 55438 and runs separately from the existing Windows PostgreSQL service. After a reboot run the following from the repository root in PowerShell before npm run dev.

    & 'C:\Program Files\PostgreSQL\18\bin\pg_ctl.exe' -D ..\pgdata -l ..\postgres.log -o '-p 55438 -h 127.0.0.1' start

Keep the parent directory private. Only the nested SUMVIO-main repository belongs in Git. Preserve .env.local locally because it contains the generated cluster credentials. Removing that override can switch the API back to the hosted database.

## Verification

Run npm run typecheck, npm test and npm run build. Install Chromium with npx playwright install chromium or set CHROMIUM_PATH to an installed headless executable. Run npm run test:browser after building. The browser harness requires the local port 55438 test configuration. Tests create unique synthetic records in the test database and retain them. Do not expose that database as a live service.

## Deployment preparation

- Vercel uses frontend as project root with the Vite preset and dist output. vercel.json selects the workspace build, handles SPA routes and adds security headers. Enable access to workspace files outside the frontend root for the shared lockfile. Set VITE_API_URL to the HTTPS API origin followed by /api.
- Render uses render.yaml from repository root with automatic deploys disabled. Set TRUST_PROXY_HOPS to 0 unless the service is behind exactly one verified proxy. Supply an exact FRONTEND_URL origin without a trailing slash, and Neon pooled runtime and direct migration connections with TLS. PORT comes from the host. Verify proxy topology before enabling TRUST_PROXY_HOPS=1. Use same-site custom domains for cookie compatibility and verify refresh and logout in the target browser.
- Review the five pending migrations before authorizing any hosted database change. Render does not auto-migrate. Health returns 503 until the schema is ready. Verify CORS, sign-in and the database on staging before production.
- Roles are assigned by a trusted database operator. Public registration creates customers only. Keep service credentials, .env files and test databases private.

## Deposits and account tools

Select a working account and open **Deposits**. Choose FD or RD, enter the amount, term and fictional base rate, then calculate before confirming the debit. Only active accounts with operating permission can fund deposits. Select automatic instructions explicitly. Manage nominees, schedules, early settlement, certificates and receipts from the portfolio.

The API worker runs at startup and every minute when SIMULATOR_WORKER=true. This installation enables it in the ignored local override. The example configuration defaults to off. Leave it off for hosted environments until migration approval and staging verification. The API must be running for scheduled processing. Frozen accounts defer processing. Open Deposits and use Refresh to retrieve posted changes.

See [simulated product rules](docs/products.md) for the day-count convention, rates, penalties, eligibility and treatment of older records.

## Simulation limits

All rates and product restrictions are fictional. No external remittance, tax, identity or payment service is involved. Partial debits respect minimums and a full cash withdrawal can empty an account for closure. Cards are simulated issuance and activation records. Goals compare targets with total visible account balances. Dashboard notifications are stored per customer in PostgreSQL. Only new ledger activity creates Posting rows. Existing transactions remain intact.

See DEVELOPMENT_PROGRESS.md for verification and remaining work.
