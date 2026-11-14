CREATE SEQUENCE order_number_seq AS bigint START WITH 1 INCREMENT BY 1;

CREATE TABLE orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  order_number varchar(32) NOT NULL UNIQUE,
  idempotency_key varchar(128) NOT NULL,
  request_fingerprint char(64) NOT NULL,
  status varchar(32) NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'COMPLETED', 'CANCELLED')),
  subtotal numeric(14, 2) NOT NULL CHECK (subtotal >= 0),
  discount_amount numeric(14, 2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  shipping_amount numeric(14, 2) NOT NULL DEFAULT 0 CHECK (shipping_amount >= 0),
  total_amount numeric(14, 2) NOT NULL CHECK (total_amount >= 0),
  currency varchar(3) NOT NULL DEFAULT 'YER' CHECK (currency = 'YER'),
  customer_name_snapshot varchar(160),
  customer_phone_snapshot varchar(16) NOT NULL,
  customer_address_snapshot text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  approved_at timestamptz,
  completed_at timestamptz,
  rejected_at timestamptz,
  cancelled_at timestamptz,
  rejection_reason text,
  cancellation_reason text,
  created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  updated_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT orders_total_formula CHECK (total_amount = subtotal - discount_amount + shipping_amount),
  CONSTRAINT orders_user_idempotency_uq UNIQUE (user_id, idempotency_key)
);
CREATE INDEX orders_user_created_idx ON orders (user_id, created_at DESC);
CREATE INDEX orders_status_created_idx ON orders (status, created_at DESC);

CREATE TABLE order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  product_name_snapshot varchar(160) NOT NULL,
  unit_price_snapshot numeric(12, 2) NOT NULL CHECK (unit_price_snapshot >= 0),
  quantity integer NOT NULL CHECK (quantity > 0),
  line_total numeric(14, 2) NOT NULL CHECK (line_total = unit_price_snapshot * quantity),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX order_items_order_idx ON order_items (order_id, created_at);
CREATE INDEX order_items_product_idx ON order_items (product_id, created_at DESC);
