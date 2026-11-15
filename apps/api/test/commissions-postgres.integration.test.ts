import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const enabled =
  process.env.RUN_POSTGRES_INTEGRATION === 'true' && Boolean(process.env.DATABASE_URL);
const suite = enabled ? describe : describe.skip;
const pool = enabled ? new Pool({ connectionString: process.env.DATABASE_URL }) : undefined;
let buyerId: string;
let sponsorId: string;
let orderId: string;

suite('commission PostgreSQL integration', () => {
  beforeAll(async () => {
    const client = await pool!.connect();
    try {
      await client.query('BEGIN');
      const sponsor = await client.query<{ id: string }>(
        `INSERT INTO users (phone_number_e164, password_hash, referral_code)
         VALUES ('+967700000001', 'integration', 'INTSP001') RETURNING id`,
      );
      sponsorId = sponsor.rows[0]!.id;
      const buyer = await client.query<{ id: string }>(
        `INSERT INTO users (phone_number_e164, password_hash, referral_code, referred_by_user_id)
         VALUES ('+967700000002', 'integration', 'INTBYR01', $1) RETURNING id`,
        [sponsorId],
      );
      buyerId = buyer.rows[0]!.id;
      const order = await client.query<{ id: string }>(
        `INSERT INTO orders
          (user_id, order_number, idempotency_key, request_fingerprint, status,
           subtotal, discount_amount, shipping_amount, total_amount, currency,
           customer_phone_snapshot, created_by, updated_by, completed_at)
         VALUES ($1, 'INT-COMMISSION-1', 'commission-integration', repeat('a', 64),
           'COMPLETED', 12000, 2000, 1000, 11000, 'YER', '+967700000002', $1, $1, now())
         RETURNING id`,
        [buyerId],
      );
      orderId = order.rows[0]!.id;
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
    await pool.query('DELETE FROM commissions WHERE order_id = $1', [orderId]);
    await pool.query('DELETE FROM orders WHERE id = $1', [orderId]);
    await pool.query('DELETE FROM users WHERE id IN ($1, $2)', [buyerId, sponsorId]);
    await pool.end();
  });

  it('allows one concurrent winner and one unique-conflict loser', async () => {
    const insert = `INSERT INTO commissions
      (order_id, beneficiary_user_id, source_user_id, level, rate,
       eligible_base_amount, commission_amount, currency, status, completed_at, eligible_at)
      VALUES ($1, $2, $3, 1, 0.2000, 10000, 2000, 'YER', 'HELD', now(), now() + interval '7 days')
      ON CONFLICT (order_id, beneficiary_user_id, level) DO NOTHING`;
    const [a, b] = await Promise.all([
      pool!.query(insert, [orderId, sponsorId, buyerId]),
      pool!.query(insert, [orderId, sponsorId, buyerId]),
    ]);
    expect(a.rowCount! + b.rowCount!).toBe(1);
  });

  it('enforces the seven-day hold and transition eligibility', async () => {
    const result = await pool!.query<{ eligible_at: Date; status: string }>(
      `SELECT eligible_at, status FROM commissions
       WHERE order_id = $1 AND beneficiary_user_id = $2 AND level = 1`,
      [orderId, sponsorId],
    );
    expect(result.rows[0]!.status).toBe('HELD');
    expect(result.rows[0]!.eligible_at.getTime()).toBeGreaterThan(Date.now());
    const released = await pool!.query(
      `UPDATE commissions SET status = 'ELIGIBLE'
       WHERE order_id = $1 AND beneficiary_user_id = $2 AND level = 1
         AND eligible_at <= now()`,
      [orderId, sponsorId],
    );
    expect(released.rowCount).toBe(0);
  });
});
