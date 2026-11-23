import { randomUUID } from 'node:crypto';
import { Pool, type PoolClient } from 'pg';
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
let testClient: PoolClient | undefined;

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
    testClient = client;
    try {
      userId = randomUUID();
      approverA = randomUUID();
      approverB = randomUUID();
      await client.query('BEGIN');
      database = transactionalDatabase(client);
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
    } catch (error) {
      await client.query('ROLLBACK');
      client.release();
      testClient = undefined;
      throw error;
    }
  });

  afterAll(async () => {
    if (!pool) return;
    if (testClient) {
      await testClient.query('ROLLBACK');
      testClient.release();
      testClient = undefined;
    }
    await pool.end();
  });

  it('prevents self approval and applies one of concurrent approvals', async () => {
    const admin = makeAdmin();
    const created = await admin.createAdjustment(
      { userId, amount: '10.00', direction: 'CREDIT', reason: 'integration adjustment reason' },
      actor(userId),
      {},
    );
    await expect(admin.approveAdjustment(created.id, actor(userId), {})).rejects.toThrow(
      'Creator cannot approve',
    );
    const results = await Promise.allSettled([
      admin.approveAdjustment(created.id, actor(approverA), {}),
      admin.approveAdjustment(created.id, actor(approverB), {}),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const entries = await testClient!.query(
      `SELECT id FROM ledger_entries WHERE adjustment_id = $1`,
      [created.id],
    );
    expect(entries.rows).toHaveLength(1);
    const adjustment = await testClient!.query(
      `SELECT status FROM ledger_adjustments WHERE id = $1`,
      [created.id],
    );
    expect(adjustment.rows[0].status).toBe('APPLIED');

    const list = await admin.listAdjustments(10, 0);
    const found = list.items.find((item: any) => item.id === created.id);
    expect(found).toBeDefined();
    expect(found.status).toBe('APPLIED');
    expect(found.user_phone).toBeDefined();
    expect(found.creator_phone).toBeDefined();
  });
});

function makeAdmin() {
  const auth = new AuthRepository(database);
  return new AdminService(database, new AuditService(auth));
}

let savepointCounter = 0;

function transactionalDatabase(client: PoolClient): DatabaseService {
  let queue = Promise.resolve();
  return {
    query: (text: string, values?: unknown[]) => client.query(text, values),
    transaction: async <T>(callback: (transactionClient: PoolClient) => Promise<T>) => {
      const run = queue.then(async () => {
        const savepoint = `admin_adjustment_test_${++savepointCounter}`;
        await client.query(`SAVEPOINT ${savepoint}`);
        try {
          const result = await callback(client);
          await client.query(`RELEASE SAVEPOINT ${savepoint}`);
          return result;
        } catch (error) {
          await client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
          await client.query(`RELEASE SAVEPOINT ${savepoint}`);
          throw error;
        }
      });
      queue = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
    },
    onModuleDestroy: async () => undefined,
  } as unknown as DatabaseService;
}

function actor(id: string) {
  return { id, roles: ['system_owner'], status: 'active' } as any;
}
