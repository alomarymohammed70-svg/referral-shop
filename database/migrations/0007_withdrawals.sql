CREATE TABLE withdrawals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  withdrawal_number varchar(32) NOT NULL UNIQUE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  amount numeric(14, 2) NOT NULL CHECK (amount >= 10000.00),
  currency varchar(3) NOT NULL DEFAULT 'YER' CHECK (currency = 'YER'),
  fee numeric(14, 2) NOT NULL DEFAULT 0 CHECK (fee = 0),
  net_amount numeric(14, 2) NOT NULL,
  method varchar(32) NOT NULL CHECK (method IN ('BANK_TRANSFER', 'EXCHANGE', 'E_WALLET')),
  payout_details_snapshot jsonb NOT NULL,
  status varchar(32) NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'TRANSFERRED', 'FAILED')),
  idempotency_key varchar(128) NOT NULL,
  request_fingerprint char(64) NOT NULL,
  transfer_idempotency_key varchar(128),
  transfer_request_fingerprint char(64),
  transfer_reference varchar(256),
  failure_reason text,
  rejection_reason text,
  requested_at timestamptz NOT NULL DEFAULT now(),
  approved_at timestamptz,
  rejected_at timestamptz,
  transferred_at timestamptz,
  failed_at timestamptz,
  approved_by uuid REFERENCES users(id) ON DELETE RESTRICT,
  rejected_by uuid REFERENCES users(id) ON DELETE RESTRICT,
  transferred_by uuid REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT withdrawals_net_amount_exact CHECK (net_amount = amount - fee),
  CONSTRAINT withdrawals_transfer_key_pair CHECK (
    (transfer_idempotency_key IS NULL AND transfer_request_fingerprint IS NULL)
    OR (transfer_idempotency_key IS NOT NULL AND transfer_request_fingerprint IS NOT NULL)
  )
);

CREATE UNIQUE INDEX withdrawals_user_idempotency_uq ON withdrawals (user_id, idempotency_key);
CREATE UNIQUE INDEX withdrawals_transfer_idempotency_uq
  ON withdrawals (transfer_idempotency_key)
  WHERE transfer_idempotency_key IS NOT NULL;
CREATE INDEX withdrawals_user_created_idx ON withdrawals (user_id, created_at DESC, id DESC);
CREATE INDEX withdrawals_status_created_idx ON withdrawals (status, created_at DESC, id DESC);

CREATE OR REPLACE FUNCTION prevent_withdrawal_financial_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.user_id <> OLD.user_id
    OR NEW.amount <> OLD.amount
    OR NEW.currency <> OLD.currency
    OR NEW.fee <> OLD.fee
    OR NEW.net_amount <> OLD.net_amount
    OR NEW.method <> OLD.method
    OR NEW.payout_details_snapshot <> OLD.payout_details_snapshot
    OR NEW.idempotency_key <> OLD.idempotency_key
    OR NEW.request_fingerprint <> OLD.request_fingerprint
  THEN
    RAISE EXCEPTION 'withdrawal financial fields are immutable';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER withdrawals_financial_immutable_trigger
BEFORE UPDATE ON withdrawals
FOR EACH ROW EXECUTE FUNCTION prevent_withdrawal_financial_mutation();

ALTER TABLE ledger_entries
  ALTER COLUMN commission_id DROP NOT NULL;

ALTER TABLE ledger_entries
  ADD COLUMN withdrawal_id uuid REFERENCES withdrawals(id) ON DELETE RESTRICT;

ALTER TABLE ledger_entries DROP CONSTRAINT ledger_commission_reference_match;
ALTER TABLE ledger_entries DROP CONSTRAINT ledger_commission_credit_only;
ALTER TABLE ledger_entries DROP CONSTRAINT ledger_commission_reference_uq;

ALTER TABLE ledger_entries
  DROP CONSTRAINT ledger_entries_entry_type_check;
ALTER TABLE ledger_entries
  DROP CONSTRAINT ledger_entries_direction_check;
ALTER TABLE ledger_entries
  DROP CONSTRAINT ledger_entries_reference_type_check;
ALTER TABLE ledger_entries
  DROP CONSTRAINT ledger_entries_currency_check;

ALTER TABLE ledger_entries
  ADD CONSTRAINT ledger_entries_entry_type_check
    CHECK (entry_type IN ('COMMISSION', 'WITHDRAWAL')),
  ADD CONSTRAINT ledger_entries_direction_check
    CHECK (direction IN ('CREDIT', 'DEBIT')),
  ADD CONSTRAINT ledger_entries_reference_type_check
    CHECK (reference_type IN ('COMMISSION', 'WITHDRAWAL')),
  ADD CONSTRAINT ledger_entries_currency_check
    CHECK (currency = 'YER'),
  ADD CONSTRAINT ledger_entries_reference_consistency CHECK (
    (entry_type = 'COMMISSION'
      AND direction = 'CREDIT'
      AND reference_type = 'COMMISSION'
      AND reference_id = commission_id
      AND commission_id IS NOT NULL
      AND withdrawal_id IS NULL)
    OR
    (entry_type = 'WITHDRAWAL'
      AND reference_type = 'WITHDRAWAL'
      AND reference_id = withdrawal_id
      AND withdrawal_id IS NOT NULL
      AND commission_id IS NULL)
  );

CREATE UNIQUE INDEX ledger_entries_reference_direction_uq
  ON ledger_entries (reference_type, reference_id, entry_type, direction);
CREATE INDEX ledger_entries_withdrawal_idx ON ledger_entries (withdrawal_id, created_at DESC);
