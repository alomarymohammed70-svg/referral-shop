import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditService } from '../src/audit/audit.service.js';
import { AuthRepository } from '../src/auth/auth.repository.js';
import { AdminService } from '../src/admin/admin.service.js';
import { DatabaseService } from '../src/database/database.service.js';

const enabled =
  process.env.RUN_POSTGRES_INTEGRATION === 'true' && Boolean(process.env.DATABASE_URL);
const suite = enabled ? describe : describe.skip;
const pool = enabled ? new Pool({ connectionString: process.env.DATABASE_URL, max: 6 }) : undefined;
let database: DatabaseService;
let userId: string;
let approverA: string;
let approverB: string;
const adjustmentIds: string[] = [];

suite('ledger adjustment PostgreSQL integration', () => {
  beforeAll(async () => {
    database = new DatabaseService({
      get: <T>(key: string, fallback?: T) =>
        key === 'DATABASE_URL'
          ? (process.env.DATABASE_URL as T)
          : key === 'NODE_ENV'
            ? ('test' as T)
            : (fallback as T),
    } as any);
    const client = await pool!.connect();
    try {
      userId = randomUUID();
      approverA = randomUUID();
      approverB = randomUUID();
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO users (id, phone_number_e164, phone_verified_at, password_hash, status, referral_code) VALUES ($1, $2, now(), 'test', 'active', $3)`,
        [userId, `+967${Date.now().toString().slice(-9)}`, `ADJ${Date.now()}`],
      );
      await client.query(
        `INSERT INTO wallet_accounts (user_id, currency, available_balance) VALUES ($1, 'YER', 0)`,
        [userId],
      );
      for (const [id, suffix] of [
        [approverA, 'A'],
        [approverB, 'B'],
      ] as const) {
        await client.query(
          `INSERT INTO users (id, phone_number_e164, phone_verified_at, password_hash, status, referral_code) VALUES ($1, $2, now(), 'test', 'active', $3)`,
          [
            id,
            `+968${Date.now().toString().slice(-9)}${suffix === 'A' ? '1' : '2'}`,
            `APR${Date.now()}${suffix}`,
          ],
        );
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  });

  afterAll(async () => {
    if (!pool) return;
    await pool.query(
      'DELETE FROM audit_logs WHERE entity_type = $1 AND entity_id = ANY($2::text[])',
      ['ledger_adjustment', adjustmentIds],
    );
    await pool.query('DELETE FROM ledger_entries WHERE adjustment_id = ANY($1::uuid[])', [
      adjustmentIds,
    ]);
    await pool.query('DELETE FROM ledger_adjustments WHERE id = ANY($1::uuid[])', [adjustmentIds]);
    await pool.query('DELETE FROM wallet_accounts WHERE user_id = $1', [userId]);
    await pool.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [[approverA, approverB]]);
    await pool.query('DELETE FROM users WHERE id = $1', [userId]);
    await database.onModuleDestroy();
    await pool.end();
  });

  it('prevents self approval and applies one of concurrent approvals', async () => {
    const admin = makeAdmin();
    const created = await admin.createAdjustment(
      { userId, amount: '10.00', direction: 'CREDIT', reason: 'integration adjustment reason' },
      actor('creator'),
      {},
    );
    adjustmentIds.push(created.id);
    await expect(admin.approveAdjustment(created.id, actor('creator'), {})).rejects.toThrow(
      'Creator cannot approve',
    );
    const results = await Promise.allSettled([
      admin.approveAdjustment(created.id, actor(approverA), {}),
      admin.approveAdjustment(created.id, actor(approverB), {}),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const entries = await pool!.query(`SELECT id FROM ledger_entries WHERE adjustment_id = $1`, [
      created.id,
    ]);
    expect(entries.rows).toHaveLength(1);
    const adjustment = await pool!.query(`SELECT status FROM ledger_adjustments WHERE id = $1`, [
      created.id,
    ]);
    expect(adjustment.rows[0].status).toBe('APPLIED');
  });
});

function makeAdmin() {
  const auth = new AuthRepository(database);
  return new AdminService(database, new AuditService(auth));
}
function actor(id: string) {
  return { id, roles: ['system_owner'], status: 'active' } as any;
}
