-- AlterTable
ALTER TABLE "Account" ADD COLUMN     "interestCarry" DECIMAL(14,10) NOT NULL DEFAULT 0,
ADD COLUMN     "interestFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN     "category" TEXT,
ADD COLUMN     "depositId" UUID,
ADD COLUMN     "eventKey" TEXT;

-- AlterTable
ALTER TABLE "Deposit" ADD COLUMN     "authorizedBy" UUID,
ADD COLUMN     "automatic" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "graceDays" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "lateFee" DECIMAL(19,2) NOT NULL DEFAULT 0,
ADD COLUMN     "months" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "nominee" VARCHAR(80),
ADD COLUMN     "outcome" TEXT,
ADD COLUMN     "paidInterest" DECIMAL(19,2) NOT NULL DEFAULT 0,
ADD COLUMN     "payout" TEXT NOT NULL DEFAULT 'CUMULATIVE',
ADD COLUMN     "penalty" DECIMAL(5,2) NOT NULL DEFAULT 0,
ADD COLUMN     "periodsPaid" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "renewedFrom" UUID,
ADD COLUMN     "settledAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "Installment" (
    "id" UUID NOT NULL,
    "depositId" UUID NOT NULL,
    "period" INTEGER NOT NULL,
    "due" TIMESTAMP(3) NOT NULL,
    "paidAt" TIMESTAMP(3),
    "fee" DECIMAL(19,2) NOT NULL DEFAULT 0,

    CONSTRAINT "Installment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Installment_due_paidAt_idx" ON "Installment"("due", "paidAt");

-- CreateIndex
CREATE UNIQUE INDEX "Installment_depositId_period_key" ON "Installment"("depositId", "period");

-- CreateIndex
CREATE UNIQUE INDEX "Transaction_eventKey_key" ON "Transaction"("eventKey");

-- CreateIndex
CREATE UNIQUE INDEX "Deposit_renewedFrom_key" ON "Deposit"("renewedFrom");

-- CreateIndex
CREATE INDEX "Deposit_closed_maturity_idx" ON "Deposit"("closed", "maturity");

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_depositId_fkey" FOREIGN KEY ("depositId") REFERENCES "Deposit"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Installment" ADD CONSTRAINT "Installment_depositId_fkey" FOREIGN KEY ("depositId") REFERENCES "Deposit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Deposit" ADD CONSTRAINT "valid_schedule"
 CHECK ("months" BETWEEN 0 AND 120 AND "penalty" >= 0 AND "lateFee" >= 0
 AND "graceDays" BETWEEN 0 AND 27 AND "paidInterest" >= 0
 AND ("months" = 0 OR (kind IN ('FD','RD') AND payout IN ('CUMULATIVE','MONTHLY')
 AND (kind = 'FD' OR payout = 'CUMULATIVE') AND (NOT automatic OR "authorizedBy" IS NOT NULL))));
ALTER TABLE "Installment" ADD CONSTRAINT "valid_period" CHECK (period BETWEEN 1 AND 120 AND fee >= 0 AND ("paidAt" IS NULL OR "paidAt" >= due));

-- Preserve existing postings. New term movements use a deposit subledger.
CREATE OR REPLACE FUNCTION post_entry() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE change numeric := NEW."balanceAfter" - NEW."balanceBefore";
BEGIN
 INSERT INTO "Posting" VALUES(gen_random_uuid(),NEW.reference,NEW."accountId"::text,change);
 IF NEW.type IN ('DEPOSIT','WITHDRAWAL') THEN
 INSERT INTO "Posting" VALUES(gen_random_uuid(),NEW.reference,
 CASE WHEN NEW.category='INTEREST' THEN 'interest-expense'
      WHEN NEW.category='TERM' THEN 'term:' || NEW."depositId"::text
      ELSE 'clearing' END, -change);
 END IF;
 RETURN NEW;
END $$;
