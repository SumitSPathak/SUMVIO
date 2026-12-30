# SUMVIO scalability audit and local load test

## Scope and findings

SUMVIO already uses asynchronous Express handlers, a shared PrismaClient per process, PostgreSQL Serializable transactions with bounded retries, unique request IDs, nonnegative balance constraints, immutable ledger rows and deferred balanced-transfer checks. These are retained. They help concurrency safety, but they do not establish throughput.

| Finding | Change / next step |
| --- | --- |
| The global 300 requests/15 minutes per IP blocks unrelated customers sharing a NAT or a load generator. | Signed access tokens now use the user ID for the API quota. Auth endpoints, malformed/missing tokens still use an IP quota. Verified claims are reused only within one request; session and role verification remains in the database. The limiter is still per-process: use an ingress IP limit and shared distributed store before horizontally scaling. |
| Opposite transfers write account rows in opposite orders; immediate retries amplify contention. | Deterministic account update ordering and bounded randomized backoff on Serializable conflicts. The existing 3-attempt limit and 409 on exhaustion remain unchanged. |
| Account/partner visibility, ordered ledger history, deposit joins and notification queries lack some matching indexes. | Add account partner, composite history (account, timestamp, ID), deposit and notification indexes. Keep existing user/item index. Index creation may block writes: schedule reviewed migration on a maintenance window for a large database. |
| Each authenticated API call needs a session/user lookup. | Select only the session ID. Do not cache session or balance across requests; revocation and ownership checks remain live. |
| PostgreSQL connections and DB CPU can saturate before Node's event loop. | Set a bounded pool budget per replica using the Prisma DATABASE_URL `connection_limit` and `pool_timeout` parameters, with a separate direct migration URL. Choose limits from measured DB capacity; do not open 2,000 physical connections. |
| Login/register use bcryptjs, which is CPU-bound; a separate IP throttle intentionally remains. | Benchmark authentication separately and consider dedicated workers/edge protection if needed. Do not bypass production auth throttling. |
| Offset history pagination can become expensive on deep pages; dashboard and deposit views can return growing lists. | Future work: backward-compatible keyset pagination and payload budgets, based on usage and EXPLAIN ANALYZE. Current API response and pagination behavior are preserved. |
| Worker runs a due-deposit and savings-interest scan, with a process-local busy flag. | Use a single designated worker (`SIMULATOR_WORKER=true` only there); later add distributed job locking and batches. Multi-worker/replica scale is not proven. |

## Reproduce on a disposable local PostgreSQL instance

Requirements: Node/npm, PostgreSQL and Grafana k6. Never set these variables to real data or hosted services. Create three fresh local databases named `sumvio_dev`, `sumvio_test` and `sumvio_load` with a local-only database user. The examples use Bash, port 55438 and placeholder DB credentials. No external infra is required. The load seed refuses non-loopback databases and non-empty databases. The k6 script is fixed to loopback port 4000.

From the repository root:

```bash
npm ci
npm run db:generate -w backend
export DATABASE_URL='postgresql://LOCAL_USER:LOCAL_PASSWORD@127.0.0.1:55438/sumvio_dev'
export DIRECT_URL="$DATABASE_URL"
export TEST_DATABASE_URL='postgresql://LOCAL_USER:LOCAL_PASSWORD@127.0.0.1:55438/sumvio_test'
DATABASE_URL="$TEST_DATABASE_URL" DIRECT_URL="$TEST_DATABASE_URL" npx prisma migrate deploy --schema backend/prisma/schema.prisma
npm run test -w backend
npm run typecheck
npm run build
```

Prepare a separate database and test-only token secret:

```bash
export NODE_ENV=development
export DATABASE_URL='postgresql://LOCAL_USER:LOCAL_PASSWORD@127.0.0.1:55438/sumvio_load'
export DIRECT_URL="$DATABASE_URL"
export JWT_ACCESS_SECRET="$(node -e 'console.log(require("node:crypto").randomBytes(48).toString("hex"))')"
export SIMULATOR_WORKER=false
export PORT=4000
npx prisma migrate deploy --schema backend/prisma/schema.prisma
node --import tsx backend/load/fixtures.ts
node --import tsx backend/src/server.ts &
API_PID=$!
# Check /api/health is ready before starting the test.
curl http://127.0.0.1:4000/api/health
VUS=2000 k6 run --summary-export=backend/load/summary.local.json backend/load/scalability.js
node --import tsx backend/load/fixtures.ts verify
kill "$API_PID"
```

Use `VUS=20 SMOKE=true` for a low-load smoke test first; `VUS=2000 SMOKE=true` offers a short 30-second peak check, not an endurance test. Default stages ramp from 0 to 200 to 2,000 over 2 minutes, hold for 2 minutes and ramp down. Each VU uses its own synthetic authenticated session, reads the account list, latest history and notifications, and occasionally transfers INR 1 to the next fixture account (roughly 10% of iterations). Think time is 15–18 seconds; this is not 2,000 simultaneous transfers. Responses are checked for HTTP 200; thresholds are p95 below 500 ms, fewer than 1% HTTP errors and over 99% successful checks. The test excludes UI, TLS/network latency, authentication bursts and background interest processing. Idempotency and ledger correctness are tested separately against PostgreSQL.

The verifier checks total balances, per-account balance-to-posting equality, nonnegative balances and balanced references. Store only aggregate metrics, never `fixtures.local.json` or test secrets. Stop the server and discard the disposable database after testing. For multiple runs create a fresh database and regenerate fixtures. Do not deploy or run load tests against live services.

## Measured local results — 30 December 2026

Test environment: one Node.js 24.24.0 Express process (tsx, development mode), PostgreSQL 17.9, Prisma 6.19.3, k6 0.54.0, colocated in a sandbox. The environment reported 9 logical CPUs and about 9.7 GiB of RAM, but shared execution and network resource limits were not characterized. All 8 database migrations succeeded. Backend tests passed 23/23 (including distinct concurrent overspend, opposite-direction transfer and existing duplicate-transfer/immutable-ledger checks); frontend tests passed 3/3. Both typechecks and builds succeeded.

The short rapid-ramp profile reached 2,000 active VUs for the requested peak; the hold stage was configured for 30 seconds. Total measured time was about 65 seconds including ramp-down/grace. No hosting resources were purchased or targeted.

| Metric | 2,000 VU short peak | Target |
| --- | ---: | ---: |
| HTTP requests | 13,371 | — |
| Overall request rate | 205.82/s | — |
| p95 HTTP request duration | 7.64 s | <500 ms |
| p95 connecting time | 7.12 s | diagnostic |
| HTTP error rate | 31.98% (4,277) | <1% |
| Successful checks | 68.01% (9,094/13,371) | >99% |
| Read checks | 8,956/12,939 | — |
| Transfer response checks | 138/432 | — |
| k6 threshold exit | 99 (failed) | 0 |
| Committed transfers after run | 139 | — |
| Per-account ledger mismatches | 0 | 0 |
| Unbalanced posting references | 0 | 0 |
| Total account balance | INR 2,000,000.00 | INR 2,000,000.00 |

The 2,000-user performance gate **did not pass**. Connection resets, request timeouts and Prisma known request errors were observed. The database nevertheless preserved its checked invariants. One more transfer committed than the number of successful transfer responses, illustrating an uncertain outcome when the response is lost: clients should look up the request ID/history, not retry a payment with a new request ID. A `2000`-VU capacity claim is not justified. This is a rapid local saturation test rather than a long steady-state or hosted benchmark; no prior-code baseline was run, so performance improvement percentages cannot be claimed. Diagnose connection/CPU/pool saturation with separate load generator, API CPU/event-loop lag, pool wait time and PostgreSQL query plans before sizing replicas; use the longer default profile to validate staged capacity. Consider a bounded overload policy, dashboard request consolidation and a shared rate-limit store next.

### 200 VU comparison (same code, fresh isolated database)

The same short-profile workload at 200 peak VUs passed all thresholds: 1,742 requests, 29.61 requests/s, p95 HTTP duration 201.28 ms, p95 connecting 8.28 ms, 0 HTTP failures, 100% checks, 56 committed transfers, zero ledger mismatches and zero unbalanced references. Total balance remained INR 2,000,000.00. This verifies one short 200-user workload, not a maximum capacity or production SLA. Both short profiles use the same code; they compare load levels, not before/after optimization.
