import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditService } from '../src/audit/audit.service.js';
import { AuthRepository } from '../src/auth/auth.repository.js';
import type { AuthenticatedUser } from '../src/auth/auth.types.js';
import { DatabaseService } from '../src/database/database.service.js';
import { OrderRepository } from '../src/orders/order.repository.js';
import { OrderService } from '../src/orders/order.service.js';

const runIntegration = process.env.RUN_POSTGRES_INTEGRATION === 'true';
const describePostgres = describe.skipIf(!runIntegration);

describePostgres('orders PostgreSQL concurrency and idempotency', () => {
  let pool: Pool;
  let database: DatabaseService;
  let service: OrderService;
  let user: AuthenticatedUser;
  let userId: string;
  let productId: string;

  beforeAll(async () => {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) throw new Error('DATABASE_URL is required for PostgreSQL integration tests');
    pool = new Pool({ connectionString: databaseUrl });
    database = new DatabaseService({
      get: <T>(key: string, fallback?: T) => {
        if (key === 'DATABASE_URL') return databaseUrl as T;
        if (key === 'NODE_ENV') return 'test' as T;
        if (key === 'DATABASE_SSL') return 'false' as T;
        return fallback as T;
      },
    } as any);

    userId = randomUUID();
    productId = randomUUID();
    const phone = `+967${String(Math.floor(Math.random() * 900000000) + 100000000)}`;
    const referralCode = `REF${userId.replaceAll('-', '').slice(0, 9)}`;
    await pool.query(
      `INSERT INTO users (id, phone_number_e164, phone_verified_at, password_hash, status, referral_code)
       VALUES ($1, $2, now(), 'integration-test-hash', 'active', $3)`,
      [userId, phone, referralCode],
    );
    await pool.query(
      `INSERT INTO products (id, name, description, availability_status, status, created_by, updated_by)
       VALUES ($1, 'Concurrent Product', 'Integration test product', 'available', 'active', $2, $2)`,
      [productId, userId],
    );
    await pool.query(
      `INSERT INTO product_price_versions (product_id, amount, currency, valid_from, created_by)
       VALUES ($1, '100.00', 'YER', now(), $2)`,
      [productId, userId],
    );

    user = {
      id: userId,
      phoneNumberE164: phone,
      phoneVerifiedAt: new Date(),
      status: 'active',
      referralCode,
      referredByUserId: null,
      roles: ['user'],
    };
    const repository = new OrderRepository(database);
    const audit = new AuditService(new AuthRepository(database));
    service = new OrderService(repository, audit);
  });

  afterAll(async () => {
    if (!pool) return;
    await pool.query('DELETE FROM audit_logs WHERE actor_user_id = $1', [userId]);
    await pool.query(
      'DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE user_id = $1)',
      [userId],
    );
    await pool.query('DELETE FROM orders WHERE user_id = $1', [userId]);
    await pool.query('DELETE FROM product_price_versions WHERE product_id = $1', [productId]);
    await pool.query('DELETE FROM products WHERE id = $1', [productId]);
    await pool.query('DELETE FROM users WHERE id = $1', [userId]);
    await database.onModuleDestroy();
    await pool.end();
  });

  it('creates exactly one order and one audit event for concurrent identical requests', async () => {
    const dto = { items: [{ productId, quantity: 2 }] };
    const [first, second] = await Promise.all([
      service.create(dto, user, 'ABC123', { requestId: 'integration-a' }),
      service.create(dto, user, 'ABC123', { requestId: 'integration-b' }),
    ]);

    expect(first.id).toBe(second.id);
    expect(first.orderNumber).toBe(second.orderNumber);
    const orders = await pool.query(
      'SELECT id, order_number FROM orders WHERE user_id = $1 AND idempotency_key = $2',
      [userId, 'ABC123'],
    );
    const items = await pool.query(
      'SELECT COUNT(*)::int AS count FROM order_items WHERE order_id = $1',
      [first.id],
    );
    const audits = await pool.query(
      `SELECT COUNT(*)::int AS count FROM audit_logs
       WHERE actor_user_id = $1 AND action = 'order.created' AND entity_id = $2`,
      [userId, first.id],
    );
    expect(orders.rows).toHaveLength(1);
    expect(items.rows[0].count).toBe(1);
    expect(audits.rows[0].count).toBe(1);
  });

  it('rejects the same key with a different fingerprint and keeps the original order', async () => {
    await expect(
      service.create({ items: [{ productId, quantity: 3 }] }, user, 'ABC123', {}),
    ).rejects.toThrow('different request');
    const result = await pool.query(
      'SELECT quantity FROM order_items WHERE order_id = (SELECT id FROM orders WHERE user_id = $1 AND idempotency_key = $2)',
      [userId, 'ABC123'],
    );
    expect(result.rows[0].quantity).toBe(2);
  });
});
