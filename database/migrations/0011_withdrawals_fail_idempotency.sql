ALTER TABLE withdrawals
  ADD COLUMN fail_idempotency_key varchar(128),
  ADD COLUMN fail_request_fingerprint char(64);

ALTER TABLE withdrawals
  ADD CONSTRAINT withdrawals_fail_key_pair CHECK (
    (fail_idempotency_key IS NULL AND fail_request_fingerprint IS NULL)
    OR (fail_idempotency_key IS NOT NULL AND fail_request_fingerprint IS NOT NULL)
  );

CREATE UNIQUE INDEX withdrawals_fail_idempotency_uq
  ON withdrawals (fail_idempotency_key)
  WHERE fail_idempotency_key IS NOT NULL;
