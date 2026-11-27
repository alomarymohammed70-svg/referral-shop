import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditService } from '../src/audit/audit.service.js';
import { AuthRepository } from '../src/auth/auth.repository.js';
import { CommissionService } from '../src/commissions/commission.service.js';
import { DatabaseService } from '../src/database/database.service.js';
import { LedgerService } from '../src/ledger/ledger.service.js';
import { WalletService } from '../src/wallet/wallet.service.js';

const enabled =
  process.env.RUN_POSTGRES_INTEGRATION === 'true' &&
  Boolean(process.env.DATABASE_URL);

const suite = enabled ? describe : describe.skip;

const pool = enabled
  ? new Pool({ connectionString: process.env.DATABASE_URL })
  : undefined;

let database: DatabaseService;
let userId: string;
let sourceUserId: string;

const orderIds: string[] = [];
const commissionIds: string[] = [];

suite('wallet and ledger PostgreSQL integration', () => {
  beforeAll(async () => {
    database = new DatabaseService({
      get: <T>(key: string, fallback?: T) => {
        if (key === 'DATABASE_URL') {
          return process.env.DATABASE_URL as T;
        }

        if (key === 'NODE_ENV') {
          return 'test' as T;
        }

        if (key === 'DATABASE_SSL') {
          return 'false' as T;
        }

        return fallback as T;
      },
    } as any);

    const client = await pool!.connect();

    try {
      await client.query('BEGIN');

      // Use unique fixture data for every test run
      // to avoid conflicts with unique constraints from previous runs.
      const runSuffix = String(Date.now()).slice(-8);

      sourceUserId = await insertUser(
        client,
        `+9677${runSuffix}01`,
        `WALSRC01-${runSuffix}`,
      );

      userId = await insertUser(
        client,
        `+9677${runSuffix}02`,
        `WALUSR02-${runSuffix}`,
      );

      for (const amount of ['2000.00', '1000.00', '500.00']) {
        const orderId = await insertCompletedOrder(client, userId);

        const commissionId = await insertHeldCommission(
          client,
          orderId,
          userId,
          sourceUserId,
          amount,
        );

        orderIds.push(orderId);
        commissionIds.push(commissionId);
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

  try {
    await pool.query(
      `DELETE FROM audit_logs WHERE entity_id IN
       (SELECT id::text FROM ledger_entries WHERE commission_id = ANY($1::uuid[]))`,
      [commissionIds],
    );
    await pool.query(
      'ALTER TABLE ledger_entries DISABLE TRIGGER USER',
    );

    try {
      await pool.query(
        'DELETE FROM ledger_entries WHERE commission_id = ANY($1::uuid[])',
        [commissionIds],
      );
    } finally {
      await pool.query(
        'ALTER TABLE ledger_entries ENABLE TRIGGER USER',
      );
    }

    await pool.query(
      'DELETE FROM wallet_accounts WHERE user_id = $1',
      [userId],
    );

    await pool.query('ALTER TABLE commissions DISABLE TRIGGER USER');
    try {
      await pool.query(
        'DELETE FROM commissions WHERE id = ANY($1::uuid[])',
        [commissionIds],
      );
    } finally {
      await pool.query('ALTER TABLE commissions ENABLE TRIGGER USER');
    }

    await pool.query(
      'DELETE FROM orders WHERE id = ANY($1::uuid[])',
      [orderIds],
    );

    await pool.query(
      'DELETE FROM users WHERE id IN ($1, $2)',
      [userId, sourceUserId],
    );
  } finally {
    await database.onModuleDestroy();
    await pool.end();
  }
});

  it('moves one eligible commission to one ledger credit and reconciled wallet balance', async () => {
    const auth = new AuthRepository(database);
    const audit = new AuditService(auth);
    const ledger = new LedgerService(database, audit);
    const commissions = new CommissionService(database, audit, ledger);
    const wallet = new WalletService(database, ledger, audit);
    await makeCommissionDue(commissionIds[0]!);

    await commissions.releaseEligibleCommissions();

    const ledgerRows = await pool!.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM ledger_entries WHERE commission_id = $1',
      [commissionIds[0]],
    );

    const commission = await pool!.query<{ status: string }>(
      'SELECT status FROM commissions WHERE id = $1',
      [commissionIds[0]],
    );

    const balance = await wallet.getBalance(userId);

    expect(ledgerRows.rows[0]!.count).toBe('1');
    expect(commission.rows[0]!.status).toBe('ELIGIBLE');
    expect(balance.availableBalance).toBe('2000.00');
    expect(balance.ledgerDerivedBalance).toBe('2000.00');
    expect(balance.reconciled).toBe(true);
  });

  it('does not credit a HELD commission', async () => {
    const count = await pool!.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM ledger_entries WHERE commission_id = $1',
      [commissionIds[1]],
    );

    const status = await pool!.query<{ status: string }>(
      'SELECT status FROM commissions WHERE id = $1',
      [commissionIds[1]],
    );

    expect(count.rows[0]!.count).toBe('0');
    expect(status.rows[0]!.status).toBe('HELD');
  });

  it('processes concurrent eligibility attempts once', async () => {
    await makeCommissionDue(commissionIds[1]!);

    const auth = new AuthRepository(database);
    const audit = new AuditService(auth);

    const serviceA = new CommissionService(
      database,
      audit,
      new LedgerService(database, audit),
    );

    const serviceB = new CommissionService(
      database,
      audit,
      new LedgerService(database, audit),
    );

    await Promise.all([
      serviceA.releaseEligibleCommissions(),
      serviceB.releaseEligibleCommissions(),
    ]);

    const count = await pool!.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM ledger_entries WHERE commission_id = $1',
      [commissionIds[1]],
    );

    expect(count.rows[0]!.count).toBe('1');
  });

  it('rolls back commission status, ledger, wallet, and audit when ledger audit fails', async () => {
    await makeCommissionDue(commissionIds[2]!);

    const auth = new AuthRepository(database);
    const audit = new AuditService(auth);

    const original = audit.recordWithClient.bind(audit);

    let calls = 0;

    audit.recordWithClient = async (client, event) => {
      calls += 1;

      if (calls === 1) {
        throw new Error('ledger audit failed');
      }

      return original(client, event);
    };

    const service = new CommissionService(
      database,
      audit,
      new LedgerService(database, audit),
    );

    await expect(
      service.releaseEligibleCommissions(),
    ).rejects.toThrow('ledger audit failed');

    const commission = await pool!.query<{ status: string }>(
      'SELECT status FROM commissions WHERE id = $1',
      [commissionIds[2]],
    );

    const ledger = await pool!.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM ledger_entries WHERE commission_id = $1',
      [commissionIds[2]],
    );

    const wallet = await pool!.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM wallet_accounts WHERE user_id = $1',
      [userId],
    );

    expect(commission.rows[0]!.status).toBe('HELD');
    expect(ledger.rows[0]!.count).toBe('0');
    expect(wallet.rows[0]!.count).toBe('1');
  });

  it('rejects direct ledger mutation through database immutability trigger', async () => {
    const entry = await pool!.query<{ id: string }>(
      'SELECT id FROM ledger_entries WHERE commission_id = $1',
      [commissionIds[0]],
    );

    await expect(
      pool!.query(
        'UPDATE ledger_entries SET description = $1 WHERE id = $2',
        ['tamper', entry.rows[0]!.id],
      ),
    ).rejects.toThrow('ledger_entries are immutable');
  });
});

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

async function insertCompletedOrder(
  client: { query: Pool['query'] },
  buyerId: string,
): Promise<string> {
  const id = randomUUID();

  await client.query(
    `INSERT INTO orders
      (id, user_id, order_number, idempotency_key, request_fingerprint, status,
       subtotal, discount_amount, shipping_amount, total_amount, currency,
       customer_phone_snapshot, created_by, updated_by, completed_at)
     VALUES ($1, $2, $3, $4, repeat('a', 64), 'COMPLETED', 10000, 0, 0, 10000,
       'YER', '+967700001002', $2, $2, now())`,
    [
      id,
      buyerId,
      `WAL-${id.slice(0, 8)}`,
      `key-${id}`,
    ],
  );

  return id;
}

async function insertHeldCommission(
  client: { query: Pool['query'] },
  orderId: string,
  beneficiaryId: string,
  sourceId: string,
  amount: string,
): Promise<string> {
  const result = await client.query<{ id: string }>(
    `INSERT INTO commissions
      (order_id, beneficiary_user_id, source_user_id, level, rate,
       eligible_base_amount, commission_amount, currency, status, completed_at, eligible_at)
     VALUES ($1, $2, $3, 1, 0.2000, 10000, $4, 'YER', 'HELD',
       now() - interval '8 days', now() + interval '1 day') RETURNING id`,
    [orderId, beneficiaryId, sourceId, amount],
  );

  return result.rows[0]!.id;
}

async function makeCommissionDue(commissionId: string): Promise<void> {
  await pool!.query('ALTER TABLE commissions DISABLE TRIGGER USER');
  try {
    await pool!.query(
      "UPDATE commissions SET eligible_at = now() - interval '1 minute' WHERE id = $1",
      [commissionId],
    );
  } finally {
    await pool!.query('ALTER TABLE commissions ENABLE TRIGGER USER');
  }
}