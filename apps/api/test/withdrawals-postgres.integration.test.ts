import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AuditService } from '../src/audit/audit.service.js';
import { AuthRepository } from '../src/auth/auth.repository.js';
import { DatabaseService } from '../src/database/database.service.js';
import { WithdrawalService } from '../src/withdrawals/withdrawal.service.js';

const enabled =
  process.env.RUN_POSTGRES_INTEGRATION === 'true' && Boolean(process.env.DATABASE_URL);
const suite = enabled ? describe : describe.skip;
const pool = enabled ? new Pool({ connectionString: process.env.DATABASE_URL, max: 4 }) : undefined;
let database: DatabaseService;
let userId: string;
let orderId: string;
let commissionId: string;
const withdrawalIds: string[] = [];

suite('withdrawals PostgreSQL integration', () => {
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
      userId = await insertUser(client, '+967700002001', 'WDRUSR01');
      orderId = await insertOrder(client, userId);
      commissionId = await insertCommission(client, orderId, userId);
      await client.query(
        `INSERT INTO ledger_entries
          (user_id, entry_type, direction, amount, currency, reference_type,
           reference_id, commission_id, description)
         VALUES ($1, 'COMMISSION', 'CREDIT', 20000, 'YER', 'COMMISSION', $2, $2, 'Integration credit')`,
        [userId, commissionId],
      );
      await client.query(
        `INSERT INTO wallet_accounts (user_id, currency, available_balance)
         VALUES ($1, 'YER', 20000)`,
        [userId],
      );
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
    await pool.query('DELETE FROM audit_logs WHERE entity_id = ANY($1::text[])', [withdrawalIds]);
    await pool.query('DELETE FROM ledger_entries WHERE withdrawal_id = ANY($1::uuid[])', [
      withdrawalIds,
    ]);
    await pool.query('DELETE FROM withdrawals WHERE id = ANY($1::uuid[])', [withdrawalIds]);
    await pool.query('DELETE FROM wallet_accounts WHERE user_id = $1', [userId]);
    await pool.query('DELETE FROM ledger_entries WHERE commission_id = $1', [commissionId]);
    await pool.query('DELETE FROM commissions WHERE id = $1', [commissionId]);
    await pool.query('DELETE FROM orders WHERE id = $1', [orderId]);
    await pool.query('DELETE FROM users WHERE id = $1', [userId]);
    await database.onModuleDestroy();
    await pool.end();
  });

  beforeEach(async () => {
    await pool!.query(
      `DELETE FROM audit_logs WHERE entity_type = 'withdrawal'
       AND entity_id IN (SELECT id::text FROM withdrawals WHERE user_id = $1)`,
      [userId],
    );
    await pool!.query(
      `DELETE FROM ledger_entries WHERE withdrawal_id IN
       (SELECT id FROM withdrawals WHERE user_id = $1)`,
      [userId],
    );
    await pool!.query('DELETE FROM withdrawals WHERE user_id = $1', [userId]);
    await pool!.query('UPDATE wallet_accounts SET available_balance = 20000 WHERE user_id = $1', [
      userId,
    ]);
  });

  it('creates one immutable reservation debit and reduces available balance', async () => {
    const service = makeService();
    const result = await service.create(createDto('10000.00'), authUser(), 'w-key-1', {});
    withdrawalIds.push(result.id);
    const ledger = await pool!.query<{ direction: string; amount: string }>(
      `SELECT direction, amount::text FROM ledger_entries WHERE withdrawal_id = $1`,
      [result.id],
    );
    const wallet = await pool!.query<{ available_balance: string }>(
      'SELECT available_balance::text FROM wallet_accounts WHERE user_id = $1',
      [userId],
    );
    expect(ledger.rows).toHaveLength(1);
    expect(ledger.rows[0]).toEqual({ direction: 'DEBIT', amount: '10000.00' });
    expect(wallet.rows[0]!.available_balance).toBe('10000.00');
  });

  it('allows only one of two concurrent 15000 withdrawals from 20000', async () => {
    const serviceA = makeService();
    const serviceB = makeService();
    const results = await Promise.allSettled([
      serviceA.create(createDto('15000.00'), authUser(), 'w-key-a', {}),
      serviceB.create(createDto('15000.00'), authUser(), 'w-key-b', {}),
    ]);
    const succeeded = results.filter((result) => result.status === 'fulfilled');
    expect(succeeded).toHaveLength(1);
    if (succeeded[0]?.status === 'fulfilled') withdrawalIds.push(succeeded[0].value.id);
  });

  it('returns the same withdrawal for an idempotent retry and rejects changed payload', async () => {
    const service = makeService();
    const first = await service.create(createDto('10000.00'), authUser(), 'w-key-retry', {});
    withdrawalIds.push(first.id);
    const retry = await service.create(createDto('10000.00'), authUser(), 'w-key-retry', {});
    expect(retry.id).toBe(first.id);
    await expect(
      service.create(createDto('11000.00'), authUser(), 'w-key-retry', {}),
    ).rejects.toThrow('different payload');
  });

  it('releases reservation atomically on rejection and prevents a second rejection', async () => {
    const service = makeService();
    const created = await service.create(createDto('10000.00'), authUser(), 'w-key-reject', {});
    withdrawalIds.push(created.id);
    const rejected = await service.reject(
      created.id,
      { reason: 'manual review failed' },
      'finance-1',
      {},
    );
    expect(rejected.status).toBe('REJECTED');
    const credits = await pool!.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM ledger_entries
       WHERE withdrawal_id = $1 AND direction = 'CREDIT'`,
      [created.id],
    );
    expect(credits.rows[0]!.count).toBe('1');
    await expect(
      service.reject(created.id, { reason: 'retry' }, 'finance-1', {}),
    ).rejects.toThrow();
  });

  it('runs the complete balance cycle without a second debit', async () => {
    const service = makeService();
    const rejected = await service.create(
      createDto('10000.00'),
      authUser(),
      'w-key-cycle-reject',
      {},
    );
    withdrawalIds.push(rejected.id);
    await service.reject(rejected.id, { reason: 'reject cycle' }, userId, {});

    const afterReject = await pool!.query<{ balance: string }>(
      `SELECT available_balance::text AS balance FROM wallet_accounts WHERE user_id = $1`,
      [userId],
    );
    expect(afterReject.rows[0]!.balance).toBe('20000.00');

    const transferred = await service.create(
      createDto('10000.00'),
      authUser(),
      'w-key-cycle-transfer',
      {},
    );
    withdrawalIds.push(transferred.id);
    await service.approve(transferred.id, userId, {});
    const result = await service.confirmTransfer(
      transferred.id,
      { transferReference: 'TR-1' },
      'transfer-key-cycle',
      userId,
      {},
    );
    expect(result.status).toBe('TRANSFERRED');

    const entries = await pool!.query<{ direction: string; count: string }>(
      `SELECT direction, COUNT(*)::text AS count FROM ledger_entries
       WHERE withdrawal_id = $1 GROUP BY direction ORDER BY direction`,
      [transferred.id],
    );
    expect(entries.rows).toEqual([{ direction: 'DEBIT', count: '1' }]);
    await expect(
      service.fail(transferred.id, { reason: 'cannot fail completed transfer' }, userId, {}),
    ).rejects.toThrow();
    const finalBalance = await pool!.query<{ balance: string }>(
      `SELECT available_balance::text AS balance FROM wallet_accounts WHERE user_id = $1`,
      [userId],
    );
    expect(finalBalance.rows[0]!.balance).toBe('10000.00');
  });

  it('releases an APPROVED reservation on FAILED, but never after TRANSFERRED', async () => {
    const service = makeService();
    const failed = await service.create(createDto('10000.00'), authUser(), 'w-key-failed', {});
    withdrawalIds.push(failed.id);
    await service.approve(failed.id, userId, {});
    const failedResult = await service.fail(
      failed.id,
      { reason: 'transfer rejected by provider' },
      userId,
      {},
    );
    expect(failedResult.status).toBe('FAILED');

    const failedCredits = await pool!.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM ledger_entries
       WHERE withdrawal_id = $1 AND direction = 'CREDIT'`,
      [failed.id],
    );
    expect(failedCredits.rows[0]!.count).toBe('1');
    await expect(
      service.confirmTransfer(
        failed.id,
        { transferReference: 'too-late' },
        'transfer-key-failed',
        userId,
        {},
      ),
    ).rejects.toThrow();
  });
});

function makeService(): WithdrawalService {
  const audit = new AuditService(new AuthRepository(database));
  return new WithdrawalService(database, audit);
}

function authUser() {
  return {
    id: userId,
    phoneNumberE164: '+967700002001',
    phoneVerifiedAt: new Date(),
    passwordHash: 'integration',
    status: 'active' as const,
    referralCode: 'WDRUSR01',
    referredByUserId: null,
    roles: ['user'] as const,
  };
}

function createDto(amount: string) {
  return {
    amount,
    method: 'E_WALLET' as const,
    payoutDetails: {
      walletProvider: 'integration',
      accountNumber: '123',
      recipientName: 'Test User',
    },
  };
}

async function insertUser(
  client: { query: Pool['query'] },
  phone: string,
  referralCode: string,
): Promise<string> {
  const result = await client.query<{ id: string }>(
    `INSERT INTO users (id, phone_number_e164, password_hash, referral_code)
     VALUES ($1, $2, 'integration', $3) RETURNING id`,
    [randomUUID(), phone, referralCode],
  );
  return result.rows[0]!.id;
}

async function insertOrder(client: { query: Pool['query'] }, buyerId: string): Promise<string> {
  const id = randomUUID();
  await client.query(
    `INSERT INTO orders
      (id, user_id, order_number, idempotency_key, request_fingerprint, status,
       subtotal, discount_amount, shipping_amount, total_amount, currency,
       customer_phone_snapshot, created_by, updated_by, completed_at)
     VALUES ($1, $2, $3, $4, repeat('b', 64), 'COMPLETED', 10000, 0, 0, 10000,
       'YER', '+967700002001', $2, $2, now())`,
    [id, buyerId, `WDR-${id.slice(0, 8)}`, `wdr-key-${id}`],
  );
  return id;
}

async function insertCommission(
  client: { query: Pool['query'] },
  orderId: string,
  beneficiaryId: string,
): Promise<string> {
  const result = await client.query<{ id: string }>(
    `INSERT INTO commissions
      (order_id, beneficiary_user_id, source_user_id, level, rate,
       eligible_base_amount, commission_amount, currency, status, completed_at, eligible_at)
     VALUES ($1, $2, $2, 1, 0.2000, 100000, 20000, 'YER', 'ELIGIBLE', now(), now())
     RETURNING id`,
    [orderId, beneficiaryId],
  );
  return result.rows[0]!.id;
}
