import { BadRequestException, ConflictException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';

export type TransitionEntityType = 'order' | 'withdrawal';
export type TransitionAction = 'approve' | 'reject' | 'complete' | 'cancel';

export interface TransitionIdempotencyRow {
  entity_id: string;
  request_fingerprint: string;
  resulting_status: string;
}

export function normalizeTransitionIdempotencyKey(value: string | undefined): string {
  const key = value?.trim();
  if (!key || key.length > 128) {
    throw new BadRequestException('A valid Idempotency-Key is required');
  }
  return key;
}

export function hashTransitionPayload(payload: unknown): string {
  return createHash('sha256')
    .update(JSON.stringify(sortCanonical(payload)))
    .digest('hex');
}

function sortCanonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortCanonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => [k, sortCanonical(v)]),
    );
  }
  return value;
}

/**
 * Checks whether (actorUserId, entityType, action, idempotencyKey) has already been recorded.
 * Returns `'replay'` when the same actor replays the exact same entity and payload,
 * throws `409 Conflict` when the key is reused for a different entity or different payload,
 * or returns `'proceed'` when the key is unused.
 */
export async function checkTransitionIdempotency(
  client: PoolClient,
  params: {
    actorUserId: string;
    entityType: TransitionEntityType;
    entityId: string;
    action: TransitionAction;
    idempotencyKey: string;
    fingerprint: string;
  },
): Promise<'replay' | 'proceed'> {
  const existing = await client.query<TransitionIdempotencyRow>(
    `SELECT entity_id, request_fingerprint, resulting_status
     FROM admin_transition_idempotency
     WHERE actor_user_id = $1 AND entity_type = $2 AND action = $3 AND idempotency_key = $4
     FOR UPDATE`,
    [params.actorUserId, params.entityType, params.action, params.idempotencyKey],
  );
  const row = existing.rows[0];
  if (!row) {
    return 'proceed';
  }
  if (row.entity_id !== params.entityId) {
    throw new ConflictException('Idempotency key was already used for another record');
  }
  if (row.request_fingerprint !== params.fingerprint) {
    throw new ConflictException('Idempotency key was reused with a different payload');
  }
  return 'replay';
}

export async function recordTransitionIdempotency(
  client: PoolClient,
  params: {
    actorUserId: string;
    entityType: TransitionEntityType;
    entityId: string;
    action: TransitionAction;
    idempotencyKey: string;
    fingerprint: string;
    resultingStatus: string;
  },
): Promise<void> {
  await client.query(
    `INSERT INTO admin_transition_idempotency
       (actor_user_id, entity_type, entity_id, action, idempotency_key, request_fingerprint, resulting_status)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      params.actorUserId,
      params.entityType,
      params.entityId,
      params.action,
      params.idempotencyKey,
      params.fingerprint,
      params.resultingStatus,
    ],
  );
}
