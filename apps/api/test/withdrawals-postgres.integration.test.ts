import { ConflictException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Pool, type PoolClient } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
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
let testClient: PoolClient | undefined;
let savepointCounter = 0;
let currentTestSavepoint: string | undefined;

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
    testClient = client;
    try {
      await client.query('BEGIN');
      database = transactionalDatabase(client);
      userId = await insertUser(
        client,
        `+967${Date.now().toString().slice(-9)}`,
        `WDR${randomUUID().replaceAll('-', '').slice(0, 9)}`,
      );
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

  beforeEach(async () => {
    currentTestSavepoint = `withdrawal_test_${++savepointCounter}`;
    await testClient!.query(`SAVEPOINT ${currentTestSavepoint}`);
  });

  afterEach(async () => {
    const savepoint = currentTestSavepoint!;
    await testClient!.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
    await testClient!.query(`RELEASE SAVEPOINT ${savepoint}`);
    currentTestSavepoint = undefined;
  });

  it('creates one immutable reservation debit and reduces available balance', async () => {
    const service = makeService();
    const result = await service.create(createDto('10000.00'), authUser(), 'w-key-1', {});
    const ledger = await testClient!.query<{ direction: string; amount: string }>(
      `SELECT direction, amount::text FROM ledger_entries WHERE withdrawal_id = $1`,
      [result.id],
    );
    const wallet = await testClient!.query<{ available_balance: string }>(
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
  });

  it('returns the same withdrawal for an idempotent retry and rejects changed payload', async () => {
    const service = makeService();
    const first = await service.create(createDto('10000.00'), authUser(), 'w-key-retry', {});
    const retry = await service.create(createDto('10000.00'), authUser(), 'w-key-retry', {});
    expect(retry.id).toBe(first.id);
    await expect(
      service.create(createDto('11000.00'), authUser(), 'w-key-retry', {}),
    ).rejects.toThrow('different payload');
  });

  it('releases reservation atomically on rejection and prevents a second rejection', async () => {
    const service = makeService();
    const created = await service.create(createDto('10000.00'), authUser(), 'w-key-reject', {});
    const rejected = await service.reject(
      created.id,
      { reason: 'manual review failed' },
      `rej-key-${randomUUID()}`,
      userId,
      {},
    );
    expect(rejected.status).toBe('REJECTED');
    const credits = await testClient!.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM ledger_entries
       WHERE withdrawal_id = $1 AND direction = 'CREDIT'`,
      [created.id],
    );
    expect(credits.rows[0]!.count).toBe('1');
    await expect(
      service.reject(created.id, { reason: 'retry' }, `rej-key-other-${randomUUID()}`, userId, {}),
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
    await service.reject(rejected.id, { reason: 'reject cycle' }, `rej-cycle-${randomUUID()}`, userId, {});

    const afterReject = await testClient!.query<{ balance: string }>(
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
    await service.approve(transferred.id, `app-key-${randomUUID()}`, userId, {});
    const result = await service.confirmTransfer(
      transferred.id,
      { transferReference: 'TR-1' },
      'transfer-key-cycle',
      userId,
      {},
    );
    expect(result.status).toBe('TRANSFERRED');

    const entries = await testClient!.query<{ direction: string; count: string }>(
      `SELECT direction, COUNT(*)::text AS count FROM ledger_entries
       WHERE withdrawal_id = $1 GROUP BY direction ORDER BY direction`,
      [transferred.id],
    );
    expect(entries.rows).toEqual([{ direction: 'DEBIT', count: '1' }]);
    await expect(
      service.fail(
        transferred.id,
        { reason: 'cannot fail completed transfer' },
        'fail-key-after-transfer',
        userId,
        {},
      ),
    ).rejects.toThrow();
    const finalBalance = await testClient!.query<{ balance: string }>(
      `SELECT available_balance::text AS balance FROM wallet_accounts WHERE user_id = $1`,
      [userId],
    );
    expect(finalBalance.rows[0]!.balance).toBe('10000.00');
  });

  it('releases an APPROVED reservation on FAILED, but never after TRANSFERRED', async () => {
    const service = makeService();
    const failed = await service.create(createDto('10000.00'), authUser(), 'w-key-failed', {});
    await service.approve(failed.id, `app-key-${randomUUID()}`, userId, {});
    const failedResult = await service.fail(
      failed.id,
      { reason: 'transfer rejected by provider' },
      'fail-key-valid-1',
      userId,
      {},
    );
    expect(failedResult.status).toBe('FAILED');

    const failedCredits = await testClient!.query<{ count: string }>(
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

  it('includes joined user phone number in listAdmin for admin UI consumption', async () => {
    const service = makeService();
    const created = await service.create(createDto('10000.00'), authUser(), 'w-key-admin-list', {});
    const list = await service.listAdmin();
    const found = list.find((item) => item.id === created.id);
    expect(found).toBeDefined();
    expect(found!.withdrawalNumber).toBe(created.withdrawalNumber);
    expect(found!.phoneNumber).toBeDefined();
    expect(found!.phoneNumber).toMatch(/^\+967/);
  });

  it('replays confirmTransfer idempotently for same withdrawal and throws 409 Conflict when reusing key on another withdrawal', async () => {
    const service = makeService();
    const w1 = await service.create(createDto('10000.00'), authUser(), 'w-key-idem-1', {});
    const w2 = await service.create(createDto('10000.00'), authUser(), 'w-key-idem-2', {});
    await service.approve(w1.id, `app-key-${randomUUID()}`, userId, {});
    await service.approve(w2.id, `app-key-${randomUUID()}`, userId, {});

    const sharedKey = `transfer-idem-${randomUUID()}`;
    const first = await service.confirmTransfer(
      w1.id,
      { transferReference: 'TR-IDEM-1' },
      sharedKey,
      userId,
      {},
    );
    const replay = await service.confirmTransfer(
      w1.id,
      { transferReference: 'TR-IDEM-1' },
      sharedKey,
      userId,
      {},
    );
    expect(replay.id).toBe(first.id);
    expect(replay.status).toBe('TRANSFERRED');

    await expect(
      service.confirmTransfer(
        w2.id,
        { transferReference: 'TR-IDEM-2' },
        sharedKey,
        userId,
        {},
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('handles fail idempotency, 409 on payload mismatch, and concurrent fail with exact ledger reconciliation', async () => {
    const service = makeService();
    const beforeBal = await testClient!.query<{ balance: string }>(
      `SELECT available_balance::text AS balance FROM wallet_accounts WHERE user_id = $1`,
      [userId],
    );
    const w = await service.create(createDto('10000.00'), authUser(), `w-key-p12-${randomUUID()}`, {});
    await service.approve(w.id, `app-key-${randomUUID()}`, userId, {});

    const conc = await Promise.allSettled([
      service.fail(w.id, { reason: 'Provider outage A' }, `fail-conc-a-${randomUUID()}`, userId, {}),
      service.fail(w.id, { reason: 'Provider outage B' }, `fail-conc-b-${randomUUID()}`, userId, {}),
    ]);
    expect(conc.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const winner = conc.find((r): r is PromiseFulfilledResult<any> => r.status === 'fulfilled')!.value;
    const winnerKey =
      conc[0].status === 'fulfilled'
        ? (winner as any).fail_idempotency_key
        : undefined;

    // Verify exact single compensating credit and restored wallet balance
    const credits = await testClient!.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM ledger_entries WHERE withdrawal_id = $1 AND direction = 'CREDIT'`,
      [w.id],
    );
    expect(credits.rows[0]!.count).toBe('1');
    const afterBal = await testClient!.query<{ balance: string }>(
      `SELECT available_balance::text AS balance FROM wallet_accounts WHERE user_id = $1`,
      [userId],
    );
    expect(afterBal.rows[0]!.balance).toBe(beforeBal.rows[0]!.balance);

    // Idempotent replay + different payload 409 using explicit key on a second withdrawal
    const w2 = await service.create(createDto('10000.00'), authUser(), `w-key-p12-b-${randomUUID()}`, {});
    await service.approve(w2.id, `app-key-${randomUUID()}`, userId, {});
    const explicitKey = `fail-idem-${randomUUID()}`;
    const f1 = await service.fail(w2.id, { reason: 'Timeout at bank' }, explicitKey, userId, {});
    const f2 = await service.fail(w2.id, { reason: 'Timeout at bank' }, explicitKey, userId, {});
    expect(f2.id).toBe(f1.id);
    expect(f2.status).toBe('FAILED');
    await expect(
      service.fail(w2.id, { reason: 'Different reason' }, explicitKey, userId, {}),
    ).rejects.toThrow(ConflictException);
    void winnerKey;
  });

  it('replays approve and reject idempotently and rejects key reuse with 409', async () => {
    const service = makeService();
    const wReject = await service.create(createDto('10000.00'), authUser(), `w-rej-${randomUUID()}`, {});
    const rejKey = `rej-idem-${randomUUID()}`;
    const r1 = await service.reject(wReject.id, { reason: 'Reject reason A' }, rejKey, userId, {});
    const r2 = await service.reject(wReject.id, { reason: 'Reject reason A' }, rejKey, userId, {});
    expect(r2.id).toBe(r1.id);
    expect(r2.status).toBe('REJECTED');
    await expect(
      service.reject(wReject.id, { reason: 'Different reason B' }, rejKey, userId, {}),
    ).rejects.toThrow(ConflictException);
    const credits = await testClient!.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM ledger_entries WHERE withdrawal_id = $1 AND direction = 'CREDIT'`,
      [wReject.id],
    );
    expect(credits.rows[0]!.count).toBe('1');

    const wApprove = await service.create(createDto('10000.00'), authUser(), `w-app-${randomUUID()}`, {});
    const wOther = await service.create(createDto('10000.00'), authUser(), `w-oth-${randomUUID()}`, {});
    const appKey = `app-idem-${randomUUID()}`;
    const a1 = await service.approve(wApprove.id, appKey, userId, {});
    const a2 = await service.approve(wApprove.id, appKey, userId, {});
    expect(a2.id).toBe(a1.id);
    expect(a2.status).toBe('APPROVED');
    await expect(service.approve(wOther.id, appKey, userId, {})).rejects.toThrow(ConflictException);
  });
});

function makeService(): WithdrawalService {
  const audit = new AuditService(new AuthRepository(database));
  return new WithdrawalService(database, audit);
}

function transactionalDatabase(client: PoolClient): DatabaseService {
  let queue = Promise.resolve();
  return {
    query: (text: string, values?: unknown[]) => client.query(text, values),
    transaction: async <T>(callback: (transactionClient: PoolClient) => Promise<T>) => {
      const run = queue.then(async () => {
        const savepoint = `withdrawal_service_${++savepointCounter}`;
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
