CREATE TABLE admin_transition_idempotency (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  entity_type varchar(32) NOT NULL CHECK (entity_type IN ('order', 'withdrawal')),
  entity_id uuid NOT NULL,
  action varchar(32) NOT NULL CHECK (action IN ('approve', 'reject', 'complete', 'cancel')),
  idempotency_key varchar(128) NOT NULL,
  request_fingerprint char(64) NOT NULL,
  resulting_status varchar(32) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT admin_transition_idempotency_actor_key_uq
    UNIQUE (actor_user_id, entity_type, action, idempotency_key)
);

CREATE INDEX admin_transition_idempotency_entity_idx
  ON admin_transition_idempotency (entity_type, entity_id, action);
