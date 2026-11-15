CREATE TABLE wallet_accounts (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE RESTRICT,
  currency varchar(3) NOT NULL DEFAULT 'YER' CHECK (currency = 'YER'),
  available_balance numeric(14, 2) NOT NULL DEFAULT 0 CHECK (available_balance >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE ledger_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  entry_type varchar(32) NOT NULL CHECK (entry_type IN ('COMMISSION')),
  direction varchar(16) NOT NULL CHECK (direction IN ('CREDIT', 'DEBIT')),
  amount numeric(14, 2) NOT NULL CHECK (amount > 0),
  currency varchar(3) NOT NULL DEFAULT 'YER' CHECK (currency = 'YER'),
  reference_type varchar(32) NOT NULL CHECK (reference_type IN ('COMMISSION')),
  reference_id uuid NOT NULL,
  commission_id uuid NOT NULL REFERENCES commissions(id) ON DELETE RESTRICT,
  description text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ledger_commission_reference_match
    CHECK (reference_type = 'COMMISSION' AND reference_id = commission_id),
  CONSTRAINT ledger_commission_credit_only
    CHECK (entry_type = 'COMMISSION' AND direction = 'CREDIT'),
  CONSTRAINT ledger_commission_reference_uq
    UNIQUE (reference_type, reference_id, entry_type)
);

CREATE INDEX ledger_entries_user_created_idx ON ledger_entries (user_id, created_at DESC, id DESC);
CREATE INDEX ledger_entries_reference_idx ON ledger_entries (reference_type, reference_id);

CREATE OR REPLACE FUNCTION prevent_ledger_entry_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'ledger_entries are immutable';
END;
$$;

CREATE TRIGGER ledger_entries_immutable_trigger
BEFORE UPDATE OR DELETE ON ledger_entries
FOR EACH ROW EXECUTE FUNCTION prevent_ledger_entry_mutation();
