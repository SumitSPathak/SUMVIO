# Database Design

PostgreSQL is the source of truth. Prisma schema is located at `backend/prisma/schema.prisma`. Monetary columns use `Decimal(19,2)` and currency is stored explicitly. The initial schema is a foundation and will be expanded and migrated in Phase 2.
