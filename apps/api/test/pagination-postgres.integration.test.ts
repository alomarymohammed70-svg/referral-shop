import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditService } from '../src/audit/audit.service.js';
import type { AuthenticatedUser } from '../src/auth/auth.types.js';
import { CommissionService } from '../src/commissions/commission.service.js';
import { DatabaseService } from '../src/database/database.service.js';
import { LedgerService } from '../src/ledger/ledger.service.js';
import { OrderRepository } from '../src/orders/order.repository.js';
import { OrderService } from '../src/orders/order.service.js';
import { ProductRepository } from '../src/products/product.repository.js';

const runIntegration =
  process.env.RUN_POSTGRES_INTEGRATION === 'true' && Boolean(process.env.DATABASE_URL);
const describePostgres = describe.skipIf(!runIntegration);

describePostgres('P1-4 pagination, N+1 elimination, and indexes (PostgreSQL)', () => {
  let pool: Pool;
  let database: DatabaseService;
  let userId: string;
  const productIds: string[] = [];
  const orderIds: string[] = [];

  beforeAll(async () => {
    const databaseUrl = process.env.DATABASE_URL!;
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
    const phone = `+9677${String(Math.floor(Math.random() * 100000000)).padStart(8, '0')}`;
    const refCode = `PG${randomUUID().slice(0, 6).toUpperCase()}`;
    await pool.query(
      `INSERT INTO users (id, phone_number_e164, password_hash, referral_code, status)
       VALUES ($1, $2, 'hash', $3, 'active')`,
      [userId, phone, refCode],
    );

    for (let i = 0; i < 5; i += 1) {
      const pid = randomUUID();
      productIds.push(pid);
      await pool.query(
        `INSERT INTO products (id, name, availability_status, status, created_by, updated_by)
         VALUES ($1, $2, 'available', 'active', $3, $3)`,
        [pid, `P1-4 Product ${i}`, userId],
      );
      await pool.query(
        `INSERT INTO product_price_versions (product_id, amount, currency, valid_from, created_by)
         VALUES ($1, $2::numeric, 'YER', now() - interval '1 minute', $3)`,
        [pid, `${(i + 1) * 100}.00`, userId],
      );
      await pool.query(
        `INSERT INTO product_images (product_id, storage_key, is_primary, sort_order)
         VALUES ($1, $2, true, 0)`,
        [pid, `products/${pid}/main.jpg`],
      );
    }

    const orderService = new OrderService(
      new OrderRepository(database),
      new AuditService({ insertAudit: async () => undefined } as any),
    );
    const actor: AuthenticatedUser = {
      id: userId,
      phoneNumberE164: phone,
      referralCode: refCode,
      status: 'active',
      roles: ['customer'],
    };
    for (let i = 0; i < 5; i += 1) {
      const order = await orderService.create(
        { items: [{ productId: productIds[i]!, quantity: 1 }] },
        actor,
        `pg-page-order-${randomUUID()}`,
        { ipAddress: '127.0.0.1', userAgent: 'vitest', requestId: `req-${i}` },
      );
      orderIds.push(order.id);
    }
  });

  afterAll(async () => {
    for (const oid of orderIds) {
      await pool.query('DELETE FROM order_items WHERE order_id = $1', [oid]);
      await pool.query('DELETE FROM orders WHERE id = $1', [oid]);
    }
    for (const pid of productIds) {
      await pool.query('DELETE FROM product_images WHERE product_id = $1', [pid]);
      await pool.query('DELETE FROM product_price_versions WHERE product_id = $1', [pid]);
      await pool.query('DELETE FROM products WHERE id = $1', [pid]);
    }
    await pool.query('DELETE FROM audit_logs WHERE actor_user_id = $1', [userId]);
    await pool.query('DELETE FROM users WHERE id = $1', [userId]);
    await database.onModuleDestroy();
    await pool.end();
  });

  it('verifies 0013_performance_indexes.sql indexes exist in pg_indexes', async () => {
    const expected = [
      'users_created_id_idx',
      'products_updated_id_idx',
      'products_public_updated_id_idx',
      'product_images_product_sort_id_idx',
      'orders_created_id_idx',
      'orders_user_created_id_idx',
      'order_items_order_created_id_idx',
      'commissions_created_id_idx',
      'commissions_beneficiary_created_id_idx',
      'withdrawals_created_id_idx',
      'ledger_adjustments_created_id_idx',
      'audit_logs_created_id_idx',
    ];
    const res = await pool.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND indexname = ANY($1::text[])`,
      [expected],
    );
    expect(res.rows.map((r) => r.indexname).sort()).toEqual(expected.sort());
  });

  it('paginates products with bounded 3 queries (no N+1) and deterministic order', async () => {
    let queryCount = 0;
    const countedDb = {
      query: (...args: Parameters<DatabaseService['query']>) => {
        queryCount += 1;
        return database.query(...args);
      },
    } as unknown as DatabaseService;

    const repo = new ProductRepository(countedDb);
    const page1 = await repo.listAdmin(2, 0);
    expect(page1).toHaveLength(2);
    expect(queryCount).toBe(3);

    queryCount = 0;
    const page2 = await repo.listAdmin(2, 2);
    expect(page2).toHaveLength(2);
    expect(queryCount).toBe(3);

    const page1Ids = new Set(page1.map((p) => p.id));
    for (const p of page2) {
      expect(page1Ids.has(p.id)).toBe(false);
    }
  });

  it('paginates orders with bounded 2 queries (no N+1) and deterministic order', async () => {
    let queryCount = 0;
    const countedDb = {
      query: (...args: Parameters<DatabaseService['query']>) => {
        queryCount += 1;
        return database.query(...args);
      },
    } as unknown as DatabaseService;

    const repo = new OrderRepository(countedDb);
    const page1 = await repo.listForUser(userId, 2, 0);
    expect(page1).toHaveLength(2);
    expect(queryCount).toBe(2);
    expect(page1[0]!.items.length).toBe(1);

    queryCount = 0;
    const page2 = await repo.listForUser(userId, 2, 2);
    expect(page2).toHaveLength(2);
    expect(queryCount).toBe(2);

    const page3 = await repo.listForUser(userId, 2, 4);
    expect(page3).toHaveLength(1);

    const allIds = [...page1, ...page2, ...page3].map((o) => o.id);
    expect(new Set(allIds).size).toBe(5);
  });

  it('paginates commissions for user without error', async () => {
    const commService = new CommissionService(
      database,
      new AuditService({ insertAudit: async () => undefined } as any),
      new LedgerService(database),
    );
    const rows = await commService.listForUser(userId, 2, 0);
    expect(Array.isArray(rows)).toBe(true);
  });
});
