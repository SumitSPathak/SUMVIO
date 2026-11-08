# Testing Strategy

Use Vitest for unit tests, Supertest for API tests, and Playwright for browser flows. Prioritize auth boundaries, ownership isolation, idempotency, concurrency, atomic rollback, and ledger reconciliation. Tests are not marked passed until executed against the relevant environment.
