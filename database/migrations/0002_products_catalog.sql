CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(160) NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 160),
  description text,
  availability_status varchar(32) NOT NULL DEFAULT 'unavailable'
    CHECK (availability_status IN ('available', 'unavailable')),
  status varchar(32) NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'paused', 'archived')),
  created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  updated_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX products_public_idx ON products (status, availability_status, updated_at DESC);
CREATE INDEX products_created_by_idx ON products (created_by, created_at DESC);

CREATE TABLE product_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  storage_key text NOT NULL CHECK (length(btrim(storage_key)) BETWEEN 1 AND 1024),
  is_primary boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX product_images_product_order_idx ON product_images (product_id, sort_order, created_at);
CREATE UNIQUE INDEX product_images_one_primary_uq ON product_images (product_id) WHERE is_primary;

CREATE TABLE product_price_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  amount numeric(12, 2) NOT NULL CHECK (amount >= 0),
  currency varchar(3) NOT NULL CHECK (currency = 'YER'),
  valid_from timestamptz NOT NULL,
  valid_to timestamptz,
  created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT product_price_valid_range CHECK (valid_to IS NULL OR valid_to > valid_from)
);
CREATE INDEX product_prices_lookup_idx ON product_price_versions (product_id, valid_from DESC);
ALTER TABLE product_price_versions
  ADD CONSTRAINT product_price_versions_no_overlap
  EXCLUDE USING gist (
    product_id WITH =,
    tstzrange(valid_from, COALESCE(valid_to, 'infinity'::timestamptz), '[)') WITH &&
  );
