# SUMVIO verification

Run from the monorepo root. Configure isolated local databases as documented in README. The integration suite refuses a non-loopback test connection and expects the sumvio_test database. Do not point development at that database.

- npm run typecheck checks both applications.
- npm test runs Supertest against the Express app and PostgreSQL, then tests statement generation in the frontend workspace.
- npm run build compiles the production assets.
- npm run test:browser serves the compiled frontend and API together on loopback port 5198 using the test database. Install Chromium or set CHROMIUM_PATH first. This check is separate from testing the Vite proxy.
- npm run dev starts Vite and the TypeScript API. Check both /api/health URLs in README.

The tests create synthetic records with random identifiers. They leave the records in the isolated database. Browser tests cover registration, login, opening a student account, checking mobile width, making a deposit, downloading statements, transferring funds between accounts via simulated NEFT, checking both resulting balances and logout. They do not certify accessibility or hosted connectivity.

The public opening smoke test uses a mobile viewport, follows both entry links, opens a Current Account with a synthetic nominee, checks the assigned number and single account, signs in again and adds a Business Account via the signed-in catalog. API tests cover identity binding, duplicate registration, failed-invitation rollback, guardian restrictions and consent.

Deposit tests advance an injected clock on isolated accounts. They cover month-end clamping, compounding, early closure, prior coupons, consent revocation, missed installments, late charges, concurrent retries, deferred payouts while frozen, scheduled settlement, renewal, overdraft rejection and daily interest. The browser test books both products, downloads certificates and receipts and checks 390px layout.
