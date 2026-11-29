CREATE INDEX IF NOT EXISTS users_created_id_idx
  ON users (created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS products_updated_id_idx
  ON products (updated_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS products_public_updated_id_idx
  ON products (status, availability_status, updated_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS product_images_product_sort_id_idx
  ON product_images (product_id, sort_order, created_at, id);

CREATE INDEX IF NOT EXISTS orders_created_id_idx
  ON orders (created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS orders_user_created_id_idx
  ON orders (user_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS order_items_order_created_id_idx
  ON order_items (order_id, created_at, id);

CREATE INDEX IF NOT EXISTS commissions_created_id_idx
  ON commissions (created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS commissions_beneficiary_created_id_idx
  ON commissions (beneficiary_user_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS withdrawals_created_id_idx
  ON withdrawals (created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS ledger_adjustments_created_id_idx
  ON ledger_adjustments (created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS audit_logs_created_id_idx
  ON audit_logs (created_at DESC, id DESC);
