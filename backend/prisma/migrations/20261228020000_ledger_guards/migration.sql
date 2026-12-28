-- Reversals must use compensating entries. Preserve historical rows.
CREATE FUNCTION reject_ledger_edit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Ledger entries are append-only' USING ERRCODE = '23514';
END $$;

CREATE TRIGGER immutable_transaction BEFORE UPDATE OR DELETE ON "Transaction"
FOR EACH ROW EXECUTE FUNCTION reject_ledger_edit();
CREATE TRIGGER immutable_posting BEFORE UPDATE OR DELETE ON "Posting"
FOR EACH ROW EXECUTE FUNCTION reject_ledger_edit();

-- Check both transfer legs after all writes in the transaction have completed.
CREATE FUNCTION verify_transfer_pair() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "Transaction" WHERE reference = NEW.reference
    HAVING count(*) = 2 AND count(DISTINCT "accountId") = 2
      AND count(*) FILTER (WHERE type = 'TRANSFER_IN') = 1
      AND count(*) FILTER (WHERE type = 'TRANSFER_OUT') = 1
      AND min(amount) = max(amount)
  ) THEN
    RAISE EXCEPTION 'Invalid transfer pair' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER transfer_pair AFTER INSERT ON "Transaction"
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
WHEN (NEW.type IN ('TRANSFER_IN','TRANSFER_OUT')) EXECUTE FUNCTION verify_transfer_pair();
