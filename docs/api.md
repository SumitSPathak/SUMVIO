# SUMVIO API

All routes below use the /api prefix. Send JSON bodies. Except for health and authentication, requests require a bearer access token. Money is represented by decimal strings in INR.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | /health | Database readiness, HTTP 503 when unavailable |
| GET | /auth/opening/products | Public catalog of product codes, minimums and rates |
| POST | /auth/opening/challenge | Generate a temporary educational SIM code for a fictional name, email and selected type |
| POST | /auth/opening/verify | Match the displayed code and issue a short-lived opening proof |
| POST | /auth/opening | Confirm the verified profile and create the selected account and authenticated session atomically |
| POST | /auth/register, /auth/login | Register a synthetic customer and sign in |
| POST | /auth/refresh, /auth/logout | Rotate or revoke the HttpOnly session using a JSON body |
| GET | /accounts, /accounts/:id | Accounts visible to the caller |
| GET | /transactions/history | Required accountId, optional zero-based page, 100 rows per page |
| POST | /transactions/deposit, /transactions/withdraw | Simulated cash using accountId and amount |
| POST | /transactions/transfer | fromAccountId, toAccountNumber, amount, requestId UUID, optional rail and description |
| GET | /deposits/:accountId | Eligible products, rates, schedule, status, earned interest, closing quotes and receipts |
| POST | /deposits | Actions quote, open, pay, close and settings. Booking requires a requestId UUID. Payment targets one numbered period |
| GET, POST | /banking | List saved items or submit a validated action defined in backend/src/banking.ts |
| GET, DELETE | /banking/notifications | Read recent notices or dismiss the caller's notifications |
| GET | /banking/admin | Administrator counts and recent audit and support records |

A transfer retry must reuse the same requestId. A duplicate returns HTTP 409. Check history before resubmitting. Withdrawal and deposit-product booking require request IDs. Simulated cash credits accept a request ID. The UI supplies it. Installments, interest credits, settlements and renewals use unique event keys. The older banking term, pay and redeem actions are retired. Never automatically retry those mutations after an ambiguous response.
