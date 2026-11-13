CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone_number_e164 varchar(16) NOT NULL,
  phone_verified_at timestamptz,
  password_hash text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('pending', 'active', 'suspended', 'blocked')),
  referral_code varchar(32) NOT NULL,
  referred_by_user_id uuid REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT users_phone_e164_format CHECK (phone_number_e164 ~ '^\\+[1-9][0-9]{7,14}$'),
  CONSTRAINT users_referral_code_format CHECK (referral_code ~ '^[A-Za-z0-9_-]{6,32}$'),
  CONSTRAINT users_cannot_refer_self CHECK (referred_by_user_id IS NULL OR referred_by_user_id <> id)
);
CREATE UNIQUE INDEX users_phone_number_e164_uq ON users (phone_number_e164);
CREATE UNIQUE INDEX users_referral_code_uq ON users (referral_code);
CREATE INDEX users_referred_by_user_id_idx ON users (referred_by_user_id);
CREATE INDEX users_status_idx ON users (status);

CREATE TABLE roles (
  key varchar(64) PRIMARY KEY,
  label varchar(128) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE permissions (
  key varchar(128) PRIMARY KEY,
  label varchar(256) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE user_roles (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_key varchar(64) NOT NULL REFERENCES roles(key) ON DELETE RESTRICT,
  assigned_by_user_id uuid REFERENCES users(id) ON DELETE RESTRICT,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, role_key)
);
CREATE INDEX user_roles_role_key_idx ON user_roles (role_key);

CREATE TABLE role_permissions (
  role_key varchar(64) NOT NULL REFERENCES roles(key) ON DELETE CASCADE,
  permission_key varchar(128) NOT NULL REFERENCES permissions(key) ON DELETE CASCADE,
  PRIMARY KEY (role_key, permission_key)
);

CREATE TABLE otp_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone_number_e164 varchar(16) NOT NULL,
  purpose varchar(32) NOT NULL CHECK (purpose IN ('registration', 'login', 'phone_change')),
  code_hash char(64) NOT NULL,
  expires_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts integer NOT NULL DEFAULT 5 CHECK (max_attempts > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  resend_available_at timestamptz NOT NULL,
  verified_at timestamptz,
  consumed_at timestamptz,
  superseded_at timestamptz
);
CREATE INDEX otp_challenges_lookup_idx ON otp_challenges (phone_number_e164, purpose, created_at DESC);
CREATE INDEX otp_challenges_active_idx ON otp_challenges (phone_number_e164, purpose, expires_at)
  WHERE consumed_at IS NULL AND superseded_at IS NULL;

CREATE TABLE sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash char(64) NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  ip_address text,
  user_agent text
);
CREATE INDEX sessions_user_id_idx ON sessions (user_id);
CREATE INDEX sessions_active_idx ON sessions (token_hash, expires_at)
  WHERE revoked_at IS NULL;

CREATE TABLE audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  action varchar(128) NOT NULL,
  entity_type varchar(128) NOT NULL,
  entity_id varchar(128) NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  ip_address text,
  request_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_actor_idx ON audit_logs (actor_user_id, created_at DESC);
CREATE INDEX audit_logs_entity_idx ON audit_logs (entity_type, entity_id, created_at DESC);
CREATE INDEX audit_logs_action_idx ON audit_logs (action, created_at DESC);

INSERT INTO roles (key, label) VALUES
  ('user', 'User'),
  ('order_employee', 'Order employee'),
  ('finance_employee', 'Finance employee'),
  ('product_manager', 'Product manager'),
  ('system_manager', 'System manager'),
  ('system_owner', 'System owner')
ON CONFLICT (key) DO NOTHING;

INSERT INTO permissions (key, label) VALUES
  ('auth:me', 'Read own authenticated profile'),
  ('admin:security', 'Access security administration checks'),
  ('users:read', 'Read users'),
  ('users:manage', 'Manage users'),
  ('roles:manage', 'Assign and revoke roles'),
  ('audit:read', 'Read audit log'),
  ('orders:manage', 'Manage orders'),
  ('finance:manage', 'Manage finance operations'),
  ('products:manage', 'Manage products')
ON CONFLICT (key) DO NOTHING;

INSERT INTO role_permissions (role_key, permission_key) VALUES
  ('user', 'auth:me'),
  ('order_employee', 'auth:me'),
  ('order_employee', 'orders:manage'),
  ('finance_employee', 'auth:me'),
  ('finance_employee', 'finance:manage'),
  ('product_manager', 'auth:me'),
  ('product_manager', 'products:manage'),
  ('system_manager', 'auth:me'),
  ('system_manager', 'users:read'),
  ('system_manager', 'audit:read'),
  ('system_owner', 'auth:me'),
  ('system_owner', 'admin:security'),
  ('system_owner', 'users:read'),
  ('system_owner', 'users:manage'),
  ('system_owner', 'roles:manage'),
  ('system_owner', 'audit:read'),
  ('system_owner', 'orders:manage'),
  ('system_owner', 'finance:manage'),
  ('system_owner', 'products:manage')
ON CONFLICT DO NOTHING;
