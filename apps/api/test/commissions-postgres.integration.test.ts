import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditService } from '../src/audit/audit.service.js';
import { AuthRepository } from '../src/auth/auth.repository.js';
import { CommissionReleaseScheduler } from '../src/commissions/commission-release.scheduler.js';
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
const extraUserIds: string[] = [];
const extraOrderIds: string[] = [];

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
    const orderIds = [successOrderId, cycleOrderId, auditFailureOrderId, ...extraOrderIds];
    const userIds = [sponsorId, buyerId, cycleSponsorId, cycleBuyerId, ...extraUserIds];
    await pool.query(
      `DELETE FROM audit_logs WHERE entity_id = ANY($1::text[])
        OR entity_id IN (SELECT id::text FROM commissions WHERE order_id = ANY($2::uuid[]))
        OR entity_id IN (
          SELECT id::text FROM ledger_entries WHERE commission_id IN (
            SELECT id FROM commissions WHERE order_id = ANY($2::uuid[])
          )
        )`,
      [orderIds, orderIds],
    );
    await pool.query('ALTER TABLE ledger_entries DISABLE TRIGGER USER');
    try {
      await pool.query(
        `DELETE FROM ledger_entries WHERE commission_id IN (
          SELECT id FROM commissions WHERE order_id = ANY($1::uuid[])
        )`,
        [orderIds],
      );
    } finally {
      await pool.query('ALTER TABLE ledger_entries ENABLE TRIGGER USER');
    }
    await pool.query('DELETE FROM wallet_accounts WHERE user_id = ANY($1::uuid[])', [userIds]);
    await pool.query('ALTER TABLE commissions DISABLE TRIGGER USER');
    try {
      await pool.query('DELETE FROM commissions WHERE order_id = ANY($1::uuid[])', [orderIds]);
    } finally {
      await pool.query('ALTER TABLE commissions ENABLE TRIGGER USER');
    }
    await pool.query('DELETE FROM orders WHERE id = ANY($1::uuid[])', [orderIds]);
    await pool.query('DELETE FROM admin_transition_idempotency WHERE actor_user_id = ANY($1::uuid[])', [
      userIds,
    ]);
    await pool.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [userIds]);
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

    await service.complete(successOrderId, sponsorId, { requestId: 'commission-success' }, `pg-comp-${randomUUID()}`);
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

    await expect(service.complete(cycleOrderId, cycleSponsorId, {}, `pg-comp-${randomUUID()}`)).rejects.toThrow(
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
      service.complete(auditFailureOrderId, sponsorId, { requestId: 'commission-audit-failure' }, `pg-comp-${randomUUID()}`),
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

  it('creates 0 commissions when buyer has no referral', async () => {
    const soloBuyer = await insertUser(pool!, '+967700000101', 'INTSOLO1');
    extraUserIds.push(soloBuyer);
    const soloOrder = await insertApprovedOrder(pool!, soloBuyer, 'INT-COMMISSION-SOLO');
    extraOrderIds.push(soloOrder);

    const auth = new AuthRepository(database);
    const audit = new AuditService(auth);
    const service = new OrderService(
      new OrderRepository(database),
      audit,
      new CommissionService(database, audit, new LedgerService(database, audit)),
    );
    await service.complete(soloOrder, soloBuyer, { requestId: 'solo-complete' }, `pg-comp-${randomUUID()}`);

    const count = await pool!.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM commissions WHERE order_id = $1',
      [soloOrder],
    );
    expect(count.rows[0]!.count).toBe('0');
  });

  it('distributes L1=20%, L2=10%, L3=5% on subtotal-discount excluding shipping, excludes L4, and enforces 7-day hold', async () => {
    const l4 = await insertUser(pool!, '+967700000102', 'INTLV4');
    const l3 = await insertUser(pool!, '+967700000103', 'INTLV3', l4);
    const l2 = await insertUser(pool!, '+967700000104', 'INTLV2', l3);
    const l1 = await insertUser(pool!, '+967700000105', 'INTLV1', l2);
    const buyer4 = await insertUser(pool!, '+967700000106', 'INTBY4', l1);
    extraUserIds.push(l4, l3, l2, l1, buyer4);

    const orderResult = await pool!.query<{ id: string }>(
      `INSERT INTO orders
        (user_id, order_number, idempotency_key, request_fingerprint, status,
         subtotal, discount_amount, shipping_amount, total_amount, currency,
         customer_phone_snapshot, created_by, updated_by, approved_at)
       VALUES ($1, 'INT-COMMISSION-4LVL', 'key-INT-COMMISSION-4LVL', repeat('b', 64), 'APPROVED',
         12000, 2000, 1500, 11500, 'YER', '+967700000106', $1, $1, now()) RETURNING id`,
      [buyer4],
    );
    const orderId = orderResult.rows[0]!.id;
    extraOrderIds.push(orderId);

    const auth = new AuthRepository(database);
    const audit = new AuditService(auth);
    const commissionService = new CommissionService(
      database,
      audit,
      new LedgerService(database, audit),
    );
    const service = new OrderService(new OrderRepository(database), audit, commissionService);

    const completeKey4lvl = `pg-comp-4lvl-${randomUUID()}`;
    const first = await service.complete(orderId, l1, { requestId: '4lvl-first' }, completeKey4lvl);
    expect(first.status).toBe('COMPLETED');

    const rows = await pool!.query<{
      level: number;
      beneficiary_user_id: string;
      rate: string;
      eligible_base_amount: string;
      commission_amount: string;
      status: string;
      hold_days: number;
    }>(
      `SELECT level, beneficiary_user_id, rate::text, eligible_base_amount::text,
              commission_amount::text, status,
              EXTRACT(EPOCH FROM (eligible_at - completed_at))::int / 86400 AS hold_days
       FROM commissions WHERE order_id = $1 ORDER BY level ASC`,
      [orderId],
    );

    expect(rows.rows).toHaveLength(3);
    expect(rows.rows[0]).toMatchObject({
      level: 1,
      beneficiary_user_id: l1,
      rate: '0.2000',
      eligible_base_amount: '10000.00',
      commission_amount: '2000.00',
      status: 'HELD',
      hold_days: 7,
    });
    expect(rows.rows[1]).toMatchObject({
      level: 2,
      beneficiary_user_id: l2,
      rate: '0.1000',
      eligible_base_amount: '10000.00',
      commission_amount: '1000.00',
      status: 'HELD',
      hold_days: 7,
    });
    expect(rows.rows[2]).toMatchObject({
      level: 3,
      beneficiary_user_id: l3,
      rate: '0.0500',
      eligible_base_amount: '10000.00',
      commission_amount: '500.00',
      status: 'HELD',
      hold_days: 7,
    });

    // Before 7 days: releaseEligibleCommissions() must leave all 3 HELD
    const releasedEarly = await commissionService.releaseEligibleCommissions();
    expect(releasedEarly.some((r) => r.orderId === orderId)).toBe(false);

    // Repeated completion must be idempotent without modifying completed_at or duplicating commissions
    const second = await service.complete(orderId, l1, { requestId: '4lvl-retry' }, completeKey4lvl);
    expect(second.status).toBe('COMPLETED');
    expect(second.completedAt?.toISOString()).toBe(first.completedAt?.toISOString());
    const afterRetryCount = await pool!.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM commissions WHERE order_id = $1',
      [orderId],
    );
    expect(afterRetryCount.rows[0]!.count).toBe('3');
  });

  it('handles concurrent OrderService.complete() calls safely with exactly one commission set', async () => {
    const l1 = await insertUser(pool!, '+967700000107', 'INTCONCL1');
    const buyer = await insertUser(pool!, '+967700000108', 'INTCONCB', l1);
    extraUserIds.push(l1, buyer);
    const orderId = await insertApprovedOrder(pool!, buyer, 'INT-COMMISSION-CONC');
    extraOrderIds.push(orderId);

    const auth = new AuthRepository(database);
    const audit = new AuditService(auth);
    const service = new OrderService(
      new OrderRepository(database),
      audit,
      new CommissionService(database, audit, new LedgerService(database, audit)),
    );

    const results = await Promise.allSettled([
      service.complete(orderId, l1, { requestId: 'conc-1' }, `pg-comp-${randomUUID()}`),
      service.complete(orderId, l1, { requestId: 'conc-2' }, `pg-comp-${randomUUID()}`),
    ]);

    const fulfilled = results.filter((r): r is PromiseFulfilledResult<any> => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(fulfilled[0]!.value.status).toBe('COMPLETED');

    const commCount = await pool!.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM commissions WHERE order_id = $1',
      [orderId],
    );
    expect(commCount.rows[0]!.count).toBe('1');

    const auditCount = await pool!.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM audit_logs WHERE entity_id = $1 AND action = 'order.completed'`,
      [orderId],
    );
    expect(auditCount.rows[0]!.count).toBe('1');
  });

  it('enforces commissions DB immutability trigger while allowing HELD->ELIGIBLE and HELD->REVERSED with reversed_at', async () => {
    const l1 = await insertUser(pool!, '+967700000109', 'INTIMML1');
    const buyer = await insertUser(pool!, '+967700000110', 'INTIMMB', l1);
    extraUserIds.push(l1, buyer);
    const orderId1 = await insertApprovedOrder(pool!, buyer, 'INT-COMMISSION-IMM1');
    const orderId2 = await insertApprovedOrder(pool!, buyer, 'INT-COMMISSION-IMM2');
    extraOrderIds.push(orderId1, orderId2);

    const auth = new AuthRepository(database);
    const audit = new AuditService(auth);
    const commissionService = new CommissionService(
      database,
      audit,
      new LedgerService(database, audit),
    );
    const service = new OrderService(new OrderRepository(database), audit, commissionService);
    await service.complete(orderId1, l1, {}, `pg-comp-${randomUUID()}`);
    await service.complete(orderId2, l1, {}, `pg-comp-${randomUUID()}`);

    const c1 = (
      await pool!.query<{ id: string }>('SELECT id FROM commissions WHERE order_id = $1', [orderId1])
    ).rows[0]!.id;
    const c2 = (
      await pool!.query<{ id: string }>('SELECT id FROM commissions WHERE order_id = $1', [orderId2])
    ).rows[0]!.id;

    // Immutable financial & lineage fields cannot be updated, nor can rows be deleted
    await expect(
      pool!.query('UPDATE commissions SET commission_amount = 9999.00 WHERE id = $1', [c1]),
    ).rejects.toThrow(/immutable/i);
    await expect(
      pool!.query('UPDATE commissions SET beneficiary_user_id = $2 WHERE id = $1', [c1, buyer]),
    ).rejects.toThrow(/immutable/i);
    await expect(
      pool!.query('UPDATE commissions SET rate = 0.5000 WHERE id = $1', [c1]),
    ).rejects.toThrow(/immutable/i);
    await expect(
      pool!.query('UPDATE commissions SET eligible_base_amount = 50000.00 WHERE id = $1', [c1]),
    ).rejects.toThrow(/immutable/i);
    await expect(pool!.query('DELETE FROM commissions WHERE id = $1', [c1])).rejects.toThrow(
      /immutable/i,
    );

    // HELD -> REVERSED requires reversed_at
    await expect(
      pool!.query("UPDATE commissions SET status = 'REVERSED' WHERE id = $1", [c2]),
    ).rejects.toThrow(/reversed_at/i);
    await expect(
      pool!.query("UPDATE commissions SET status = 'REVERSED', reversed_at = now() WHERE id = $1", [
        c2,
      ]),
    ).resolves.toBeDefined();

    // Terminal status REVERSED cannot transition back to HELD or ELIGIBLE
    await expect(
      pool!.query("UPDATE commissions SET status = 'ELIGIBLE' WHERE id = $1", [c2]),
    ).rejects.toThrow(/invalid commission status transition/i);

    // Make c1 due by inserting a due HELD commission and releasing via CommissionReleaseScheduler
    const dueOrder = await insertApprovedOrder(pool!, buyer, 'INT-COMMISSION-DUE');
    extraOrderIds.push(dueOrder);
    await pool!.query(
      "UPDATE orders SET status = 'COMPLETED', completed_at = now() - interval '8 days' WHERE id = $1",
      [dueOrder],
    );
    await commissionService.distributeForCompletedOrder(dueOrder);

    const scheduler = new CommissionReleaseScheduler(commissionService, {
      get: () => 'test',
    } as any);
    await Promise.all([
      scheduler.runOnce(),
      commissionService.releaseEligibleCommissions(),
    ]);

    const dueComm = (
      await pool!.query<{ id: string; status: string }>(
        'SELECT id, status FROM commissions WHERE order_id = $1',
        [dueOrder],
      )
    ).rows[0]!;
    expect(dueComm.status).toBe('ELIGIBLE');

    const wallet = await pool!.query<{ available_balance: string }>(
      'SELECT available_balance::text FROM wallet_accounts WHERE user_id = $1',
      [l1],
    );
    expect(wallet.rows[0]!.available_balance).toBe('2000.00');

    const ledgerCount = await pool!.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM ledger_entries WHERE commission_id = $1',
      [dueComm.id],
    );
    expect(ledgerCount.rows[0]!.count).toBe('1');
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
