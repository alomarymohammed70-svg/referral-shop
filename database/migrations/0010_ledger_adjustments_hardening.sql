ALTER TABLE ledger_adjustments
  ADD COLUMN rejected_by uuid REFERENCES users(id) ON DELETE RESTRICT,
  ADD COLUMN rejected_at timestamptz,
  ADD COLUMN rejection_reason text,
  ADD COLUMN create_idempotency_key varchar(128),
  ADD COLUMN create_request_fingerprint varchar(64),
  ADD COLUMN decision_idempotency_key varchar(128),
  ADD COLUMN decision_request_fingerprint varchar(64);

ALTER TABLE ledger_adjustments
  ADD CONSTRAINT adjustment_no_self_rejection
  CHECK (rejected_by IS NULL OR rejected_by <> created_by);

CREATE UNIQUE INDEX ledger_adjustments_create_idempotency_uq
  ON ledger_adjustments (created_by, create_idempotency_key)
  WHERE create_idempotency_key IS NOT NULL;

CREATE UNIQUE INDEX ledger_adjustments_decision_idempotency_uq
  ON ledger_adjustments (decision_idempotency_key)
  WHERE decision_idempotency_key IS NOT NULL;

CREATE OR REPLACE FUNCTION prevent_ledger_adjustment_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'ledger adjustments cannot be deleted';
  END IF;
  IF OLD.status IN ('APPLIED', 'REJECTED') THEN
    RAISE EXCEPTION 'finalized ledger adjustments are immutable';
  END IF;
  RETURN NEW;
END;
$$;
