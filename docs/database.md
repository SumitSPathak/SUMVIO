# PostgreSQL rollout

The repository preserves the two original migrations. The following five extend the schema and have been applied only to isolated local databases.

1. 20261228000000_simulation extends account types and adds session, item, deposit and posting tables. Unique request IDs guard transfers. New postings balance at transaction commit. Cash and term transactions use a clearing ledger.
2. 20261228010000_term_interest adds projected interest and positive principal and installment checks.
3. 20261228020000_ledger_guards blocks edits and deletions of ledger rows and checks transfer pairs at commit. Use compensating entries for corrections.

4. 20261228030000_public_opening adds PENDING status, a nullable nominee, and unique verification and invitation identifiers. No existing account is changed. New shared reservations become ACTIVE on consent or CLOSED on decline. Existing dashboard invitations keep their original acceptance workflow.

5. 20261228040000_deposit_schedules adds optional transaction links, unique event and renewal keys, deposit instructions, installment records and a daily interest cursor. It replaces the posting function for future writes. New term bookings use a separate ledger per term. Earnings and late fees are recognized by matched expense and fee entries. Prior postings stay unchanged. Review existing matured records before enabling the worker.

## Before any hosted change

Confirm the target branch, backup and recovery point. Test on a disposable staging branch first. Review existing balances and transaction arithmetic because two checks use NOT VALID to preserve old rows. No historical posting backfill is performed. The default minimum and rate for pre-existing accounts are zero and three percent. Review previously issued current accounts before applying product-specific policies.

With approval only, use a direct migration connection and Prisma migrate deploy against backend/prisma/schema.prisma. Verify migration status, health, cross-customer access denial, concurrent transfers and reconciliation before releasing traffic. Limit the runtime role to required privileges. Deny schema ownership, TRUNCATE and trigger changes. Direct account balance edits outside the application bypass its accounting workflow.

If checks fail, stop writes and roll back application traffic. Preserve all posted data. Use reviewed forward migrations or an approved recovery plan. Never reset the hosted database.
