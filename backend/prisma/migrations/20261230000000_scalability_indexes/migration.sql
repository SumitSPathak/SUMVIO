-- Match hot account visibility, transaction history, deposit and notice query patterns.
CREATE INDEX "Account_partnerId_idx" ON "Account"("partnerId");
CREATE INDEX "Transaction_accountId_createdAt_id_idx" ON "Transaction"("accountId", "createdAt", "id");
DROP INDEX "Transaction_accountId_createdAt_idx";
CREATE INDEX "Transaction_depositId_createdAt_idx" ON "Transaction"("depositId", "createdAt");
CREATE INDEX "Deposit_accountId_closed_idx" ON "Deposit"("accountId", "closed");
CREATE INDEX "Item_userId_kind_active_createdAt_idx" ON "Item"("userId", "kind", "active", "createdAt");
