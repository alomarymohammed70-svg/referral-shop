CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type varchar(64) NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  is_read boolean NOT NULL DEFAULT false,
  related_entity_type varchar(64),
  related_entity_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz
);
CREATE INDEX notifications_user_created_idx ON notifications (user_id, created_at DESC, id DESC);

CREATE TABLE ledger_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  amount numeric(14, 2) NOT NULL CHECK (amount > 0),
  direction varchar(8) NOT NULL CHECK (direction IN ('CREDIT', 'DEBIT')),
  reason text NOT NULL CHECK (length(trim(reason)) >= 10),
  created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  approved_by uuid REFERENCES users(id) ON DELETE RESTRICT,
  status varchar(16) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPLIED', 'REJECTED')),
  ledger_entry_id uuid UNIQUE REFERENCES ledger_entries(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  approved_at timestamptz,
  CONSTRAINT adjustment_no_self_approval CHECK (approved_by IS NULL OR approved_by <> created_by)
);
CREATE INDEX ledger_adjustments_status_created_idx ON ledger_adjustments (status, created_at DESC);
CREATE INDEX ledger_adjustments_user_idx ON ledger_adjustments (user_id, created_at DESC);

ALTER TABLE ledger_entries ADD COLUMN adjustment_id uuid REFERENCES ledger_adjustments(id) ON DELETE RESTRICT;
ALTER TABLE ledger_entries DROP CONSTRAINT ledger_entries_entry_type_check;
ALTER TABLE ledger_entries DROP CONSTRAINT ledger_entries_reference_type_check;
ALTER TABLE ledger_entries DROP CONSTRAINT ledger_entries_reference_consistency;
DROP INDEX ledger_entries_reference_direction_uq;
ALTER TABLE ledger_entries ADD CONSTRAINT ledger_entries_entry_type_check
  CHECK (entry_type IN ('COMMISSION', 'WITHDRAWAL', 'ADJUSTMENT'));
ALTER TABLE ledger_entries ADD CONSTRAINT ledger_entries_reference_type_check
  CHECK (reference_type IN ('COMMISSION', 'WITHDRAWAL', 'ADJUSTMENT'));
ALTER TABLE ledger_entries ADD CONSTRAINT ledger_entries_reference_consistency CHECK (
  (entry_type = 'COMMISSION' AND direction = 'CREDIT' AND reference_type = 'COMMISSION'
    AND reference_id = commission_id AND commission_id IS NOT NULL AND withdrawal_id IS NULL AND adjustment_id IS NULL)
  OR (entry_type = 'WITHDRAWAL' AND reference_type = 'WITHDRAWAL'
    AND reference_id = withdrawal_id AND withdrawal_id IS NOT NULL AND commission_id IS NULL AND adjustment_id IS NULL)
  OR (entry_type = 'ADJUSTMENT' AND reference_type = 'ADJUSTMENT'
    AND reference_id = adjustment_id AND adjustment_id IS NOT NULL AND commission_id IS NULL AND withdrawal_id IS NULL)
);
CREATE UNIQUE INDEX ledger_entries_reference_direction_uq
  ON ledger_entries (reference_type, reference_id, entry_type, direction);

CREATE OR REPLACE FUNCTION prevent_ledger_adjustment_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'APPLIED' THEN RAISE EXCEPTION 'applied ledger adjustments are immutable'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER ledger_adjustments_applied_immutable_trigger
BEFORE UPDATE OR DELETE ON ledger_adjustments FOR EACH ROW EXECUTE FUNCTION prevent_ledger_adjustment_mutation();
