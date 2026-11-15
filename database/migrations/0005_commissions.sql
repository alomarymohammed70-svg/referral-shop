CREATE TABLE commissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  beneficiary_user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  source_user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  level integer NOT NULL CHECK (level BETWEEN 1 AND 3),
  rate numeric(5, 4) NOT NULL CHECK (rate >= 0 AND rate <= 1),
  eligible_base_amount numeric(14, 2) NOT NULL CHECK (eligible_base_amount >= 0),
  commission_amount numeric(14, 2) NOT NULL CHECK (commission_amount >= 0),
  currency varchar(3) NOT NULL DEFAULT 'YER' CHECK (currency = 'YER'),
  status varchar(32) NOT NULL DEFAULT 'HELD'
    CHECK (status IN ('HELD', 'ELIGIBLE', 'REVERSED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz NOT NULL,
  eligible_at timestamptz NOT NULL,
  reversed_at timestamptz,
  CONSTRAINT commissions_order_beneficiary_level_uq UNIQUE (order_id, beneficiary_user_id, level)
);
CREATE INDEX commissions_beneficiary_status_idx ON commissions (beneficiary_user_id, status, eligible_at);
CREATE INDEX commissions_order_idx ON commissions (order_id, level);
