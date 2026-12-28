-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AccountType" ADD VALUE 'SALARY';
ALTER TYPE "AccountType" ADD VALUE 'ZERO_BALANCE';
ALTER TYPE "AccountType" ADD VALUE 'STUDENT';
ALTER TYPE "AccountType" ADD VALUE 'JOINT';
ALTER TYPE "AccountType" ADD VALUE 'SENIOR_CITIZEN';
ALTER TYPE "AccountType" ADD VALUE 'MINOR';
ALTER TYPE "AccountType" ADD VALUE 'BUSINESS';
ALTER TYPE "AccountType" ADD VALUE 'NRE';
ALTER TYPE "AccountType" ADD VALUE 'NRO';

-- AlterTable
ALTER TABLE "Account" ADD COLUMN     "branch" TEXT NOT NULL DEFAULT 'SV001',
ADD COLUMN     "minimum" DECIMAL(19,2) NOT NULL DEFAULT 0,
ADD COLUMN     "partnerId" UUID,
ADD COLUMN     "rate" DECIMAL(5,2) NOT NULL DEFAULT 3;

-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN     "requestId" UUID;

-- CreateTable
CREATE TABLE "Session" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "digest" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Deposit" (
    "id" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "principal" DECIMAL(19,2) NOT NULL,
    "installment" DECIMAL(19,2) NOT NULL,
    "rate" DECIMAL(5,2) NOT NULL,
    "maturity" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Deposit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Item" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Posting" (
    "id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "ledger" TEXT NOT NULL,
    "delta" DECIMAL(19,2) NOT NULL,

    CONSTRAINT "Posting_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Session_digest_key" ON "Session"("digest");

-- CreateIndex
CREATE INDEX "Item_userId_kind_idx" ON "Item"("userId", "kind");

-- CreateIndex
CREATE INDEX "Posting_reference_idx" ON "Posting"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "Transaction_requestId_key" ON "Transaction"("requestId");

-- AddForeignKey
ALTER TABLE "Account" ADD CONSTRAINT "Account_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Deposit" ADD CONSTRAINT "Deposit_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Item" ADD CONSTRAINT "Item_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Account" ADD CONSTRAINT nonnegative CHECK (balance >= 0) NOT VALID;
ALTER TABLE "Transaction" ADD CONSTRAINT valid_entry CHECK (
 amount > 0 AND "balanceAfter" >= 0 AND
 "balanceAfter" - "balanceBefore" = CASE WHEN type IN ('DEPOSIT','TRANSFER_IN') THEN amount ELSE -amount END
) NOT VALID;

-- Cash and term balances use a clearing ledger. Transfers post directly to each participant.
CREATE FUNCTION post_entry() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE change numeric := NEW."balanceAfter" - NEW."balanceBefore";
BEGIN
 INSERT INTO "Posting" VALUES(gen_random_uuid(),NEW.reference,NEW."accountId"::text,change);
 IF NEW.type IN ('DEPOSIT','WITHDRAWAL') THEN
 INSERT INTO "Posting" VALUES(gen_random_uuid(),NEW.reference,'clearing',-change);
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER post_transaction AFTER INSERT ON "Transaction" FOR EACH ROW EXECUTE FUNCTION post_entry();
CREATE FUNCTION check_balance() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (SELECT sum(delta) FROM "Posting" WHERE reference=NEW.reference) <> 0 THEN
 RAISE EXCEPTION 'Unbalanced reference';
 END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER balanced AFTER INSERT ON "Posting" DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION check_balance();
