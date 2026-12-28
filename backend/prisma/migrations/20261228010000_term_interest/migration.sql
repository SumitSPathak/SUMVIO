ALTER TABLE "Deposit" ADD COLUMN "interest" DECIMAL(19,2) NOT NULL DEFAULT 0;
ALTER TABLE "Deposit" ADD CONSTRAINT positive_term CHECK (principal>0 AND installment>0 AND rate>=0 AND interest>=0);
