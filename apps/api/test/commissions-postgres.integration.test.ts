import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditService } from '../src/audit/audit.service.js';
import { AuthRepository } from '../src/auth/auth.repository.js';
import { CommissionService } from '../src/commissions/commission.service.js';
import { DatabaseService } from '../src/database/database.service.js';
import { LedgerService } from '../src/ledger/ledger.service.js';
import { OrderRepository } from '../src/orders/order.repository.js';
import { OrderService } from '../src/orders/order.service.js';

const enabled =
  process.env.RUN_POSTGRES_INTEGRATION === 'true' && Boolean(process.env.DATABASE_URL);
const suite = enabled ? describe : describe.skip;
const pool = enabled ? new Pool({ connectionString: process.env.DATABASE_URL }) : undefined;
let database: DatabaseService;
let sponsorId: string;
let buyerId: string;
let cycleSponsorId: string;
let cycleBuyerId: string;
let successOrderId: string;
let cycleOrderId: string;
let auditFailureOrderId: string;

suite('commission PostgreSQL transaction atomicity', () => {
  beforeAll(async () => {
    database = new DatabaseService({
      get: <T>(key: string, fallback?: T) => {
        if (key === 'DATABASE_URL') return process.env.DATABASE_URL as T;
        if (key === 'NODE_ENV') return 'test' as T;
        if (key === 'DATABASE_SSL') return 'false' as T;
        return fallback as T;
      },
    } as any);
    const client = await pool!.connect();
    try {
      await client.query('BEGIN');
      sponsorId = await insertUser(client, '+967700000011', 'INTSP011');
      buyerId = await insertUser(client, '+967700000012', 'INTBYR12', sponsorId);
      cycleSponsorId = await insertUser(client, '+967700000013', 'INTSP013');
      cycleBuyerId = await insertUser(client, '+967700000014', 'INTBYR14', cycleSponsorId);
      await client.query('UPDATE users SET referred_by_user_id = $1 WHERE id = $2', [
        cycleBuyerId,
        cycleSponsorId,
      ]);
      successOrderId = await insertApprovedOrder(client, buyerId, 'INT-COMMISSION-SUCCESS');
      cycleOrderId = await insertApprovedOrder(client, cycleBuyerId, 'INT-COMMISSION-CYCLE');
      auditFailureOrderId = await insertApprovedOrder(client, buyerId, 'INT-COMMISSION-AUDIT');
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
    const orderIds = [successOrderId, cycleOrderId, auditFailureOrderId];
    await pool.query(
      `DELETE FROM audit_logs WHERE entity_id = ANY($1::text[]) OR entity_id IN
       (SELECT id::text FROM commissions WHERE order_id = ANY($1::uuid[]))`,
      [orderIds],
    );
    await pool.query('DELETE FROM commissions WHERE order_id = ANY($1::uuid[])', [orderIds]);
    await pool.query('DELETE FROM orders WHERE id = ANY($1::uuid[])', [orderIds]);
    await pool.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [
      [sponsorId, buyerId, cycleSponsorId, cycleBuyerId],
    ]);
    await database.onModuleDestroy();
    await pool.end();
  });

  it('commits completion, all commissions, and matching audits atomically', async () => {
    const auth = new AuthRepository(database);
    const audit = new AuditService(auth);
    const service = new OrderService(
      new OrderRepository(database),
      audit,
      new CommissionService(database, audit, new LedgerService(database, audit)),
    );

    await service.complete(successOrderId, sponsorId, { requestId: 'commission-success' });
    const order = await pool!.query<{ status: string }>('SELECT status FROM orders WHERE id = $1', [
      successOrderId,
    ]);
    const commissions = await pool!.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM commissions WHERE order_id = $1',
      [successOrderId],
    );
    const audits = await pool!.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM audit_logs
       WHERE entity_type = 'commission' AND entity_id IN
       (SELECT id::text FROM commissions WHERE order_id = $1)`,
      [successOrderId],
    );
    expect(order.rows[0]!.status).toBe('COMPLETED');
    expect(commissions.rows[0]!.count).toBe('1');
    expect(audits.rows[0]!.count).toBe('2');
  });

  it('rolls back order completion and commission rows when referral distribution fails', async () => {
    const auth = new AuthRepository(database);
    const audit = new AuditService(auth);
    const service = new OrderService(
      new OrderRepository(database),
      audit,
      new CommissionService(database, audit, new LedgerService(database, audit)),
    );

    await expect(service.complete(cycleOrderId, cycleSponsorId, {})).rejects.toThrow(
      'Referral cycle detected',
    );
    await expectNoCommittedCommission(cycleOrderId);
  });

  it('rolls back order and commission when commission audit fails', async () => {
    const auth = new AuthRepository(database);
    const audit = new AuditService(auth);
    let auditCalls = 0;
    const originalRecordWithClient = audit.recordWithClient.bind(audit);
    audit.recordWithClient = async (client, event) => {
      auditCalls += 1;
      if (auditCalls === 2) throw new Error('commission audit failed');
      return originalRecordWithClient(client, event);
    };
    const service = new OrderService(
      new OrderRepository(database),
      audit,
      new CommissionService(database, audit, new LedgerService(database, audit)),
    );

    await expect(
      service.complete(auditFailureOrderId, sponsorId, { requestId: 'commission-audit-failure' }),
    ).rejects.toThrow('commission audit failed');
    await expectNoCommittedCommission(auditFailureOrderId);
  });

  it('keeps commission creation idempotent on a repeated distribution attempt', async () => {
    const auth = new AuthRepository(database);
    const audit = new AuditService(auth);
    const commissionService = new CommissionService(
      database,
      audit,
      new LedgerService(database, audit),
    );
    const first = await commissionService.distributeForCompletedOrder(successOrderId);
    const second = await commissionService.distributeForCompletedOrder(successOrderId);
    expect(first).toEqual([]);
    expect(second).toEqual([]);
    const count = await pool!.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM commissions WHERE order_id = $1',
      [successOrderId],
    );
    expect(count.rows[0]!.count).toBe('1');
  });
});

async function insertUser(
  client: { query: Pool['query'] },
  phone: string,
  referralCode: string,
  referredByUserId?: string,
): Promise<string> {
  const result = await client.query<{ id: string }>(
    `INSERT INTO users (id, phone_number_e164, password_hash, referral_code, referred_by_user_id)
     VALUES ($1, $2, 'integration', $3, $4) RETURNING id`,
    [randomUUID(), phone, referralCode, referredByUserId ?? null],
  );
  return result.rows[0]!.id;
}

async function insertApprovedOrder(
  client: { query: Pool['query'] },
  userId: string,
  orderNumber: string,
): Promise<string> {
  const result = await client.query<{ id: string }>(
    `INSERT INTO orders
      (user_id, order_number, idempotency_key, request_fingerprint, status,
       subtotal, discount_amount, shipping_amount, total_amount, currency,
       customer_phone_snapshot, created_by, updated_by, approved_at)
     VALUES ($1, $2, $3, repeat('a', 64), 'APPROVED', 12000, 2000, 1000, 11000,
       'YER', '+967700000012', $1, $1, now()) RETURNING id`,
    [userId, orderNumber, `key-${orderNumber}`],
  );
  return result.rows[0]!.id;
}

async function expectNoCommittedCommission(orderId: string): Promise<void> {
  const order = await pool!.query<{ status: string }>('SELECT status FROM orders WHERE id = $1', [
    orderId,
  ]);
  const commissions = await pool!.query<{ count: string }>(
    'SELECT COUNT(*)::text AS count FROM commissions WHERE order_id = $1',
    [orderId],
  );
  const audits = await pool!.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM audit_logs
     WHERE entity_type = 'commission' AND entity_id IN
     (SELECT id::text FROM commissions WHERE order_id = $1)`,
    [orderId],
  );
  expect(order.rows[0]!.status).toBe('APPROVED');
  expect(commissions.rows[0]!.count).toBe('0');
  expect(audits.rows[0]!.count).toBe('0');
}
