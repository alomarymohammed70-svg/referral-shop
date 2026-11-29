import { describe, expect, it, vi } from 'vitest';
import { pageArgs } from '../src/common/pagination.js';
import { CommissionService } from '../src/commissions/commission.service.js';
import { OrderAdminController, OrderController } from '../src/orders/order.controller.js';
import { OrderRepository } from '../src/orders/order.repository.js';
import { OrderService } from '../src/orders/order.service.js';
import {
  ProductAdminController,
  ProductPublicController,
} from '../src/products/product.controller.js';
import { ProductRepository } from '../src/products/product.repository.js';
import { ProductService } from '../src/products/product.service.js';
import { CommissionController } from '../src/wallet/wallet.controller.js';
import {
  WithdrawalAdminController,
  WithdrawalController,
} from '../src/withdrawals/withdrawal.controller.js';
import { WithdrawalService } from '../src/withdrawals/withdrawal.service.js';

function makeProductRows(count: number) {
  const now = new Date('2026-11-29T12:00:00Z');
  return Array.from({ length: count }, (_, idx) => ({
    id: `00000000-0000-0000-0000-${String(idx + 1).padStart(12, '0')}`,
    name: `Product ${idx + 1}`,
    description: null,
    availability_status: 'available' as const,
    status: 'active' as const,
    created_by: 'admin-1',
    updated_by: 'admin-1',
    created_at: now,
    updated_at: now,
  }));
}

function makeOrderRows(count: number) {
  const now = new Date('2026-11-29T12:00:00Z');
  return Array.from({ length: count }, (_, idx) => ({
    id: `10000000-0000-0000-0000-${String(idx + 1).padStart(12, '0')}`,
    user_id: 'user-1',
    order_number: `ORD-2026-${String(idx + 1).padStart(6, '0')}`,
    idempotency_key: `idem-${idx + 1}`,
    request_fingerprint: `fp-${idx + 1}`,
    status: 'PENDING' as const,
    subtotal: '1000.00',
    discount_amount: '0.00',
    shipping_amount: '0.00',
    total_amount: '1000.00',
    currency: 'YER' as const,
    customer_name_snapshot: null,
    customer_phone_snapshot: '+967700000001',
    customer_address_snapshot: null,
    created_at: now,
    updated_at: now,
    approved_at: null,
    completed_at: null,
    rejected_at: null,
    cancelled_at: null,
    rejection_reason: null,
    cancellation_reason: null,
    created_by: 'user-1',
    updated_by: 'user-1',
  }));
}

describe('P1-4 pagination contract & N+1 elimination', () => {
  it('enforces default, max, invalid limit, and non-negative offset in pageArgs', () => {
    expect(pageArgs()).toEqual({ limit: 50, offset: 0 });
    expect(pageArgs(500, 20)).toEqual({ limit: 100, offset: 20 });
    expect(pageArgs(0, -15)).toEqual({ limit: 1, offset: 0 });
    expect(pageArgs(-10, -1)).toEqual({ limit: 1, offset: 0 });
    expect(pageArgs('abc', 'xyz')).toEqual({ limit: 50, offset: 0 });
  });

  it('loads products with constant bounded query count (no N+1) for 10 and 50 items', async () => {
    for (const count of [10, 50]) {
      const productRows = makeProductRows(count);
      const imageRows = productRows.map((p, idx) => ({
        id: `img-${idx}`,
        product_id: p.id,
        storage_key: `products/${p.id}/main.jpg`,
        is_primary: true,
        sort_order: 0,
        created_at: p.created_at,
      }));
      const priceRows = productRows.map((p, idx) => ({
        id: `price-${idx}`,
        product_id: p.id,
        amount: `${100 + idx}.00`,
        currency: 'YER' as const,
        valid_from: p.created_at,
        valid_to: null,
        created_by: 'admin-1',
        created_at: p.created_at,
      }));

      const db = {
        query: vi.fn(async (sql: string) => {
          if (sql.includes('FROM products')) return { rows: productRows };
          if (sql.includes('FROM product_images')) return { rows: imageRows };
          if (sql.includes('FROM product_price_versions')) return { rows: priceRows };
          return { rows: [] };
        }),
      };

      const repo = new ProductRepository(db as never);
      const publicItems = await repo.listPublic(count, 0);
      expect(publicItems).toHaveLength(count);
      expect(db.query).toHaveBeenCalledTimes(3);
      expect(publicItems[0]!.images).toHaveLength(1);
      expect(publicItems[0]!.currentPrice?.amount).toBe('100.00');

      db.query.mockClear();
      const adminItems = await repo.listAdmin(count, 0);
      expect(adminItems).toHaveLength(count);
      expect(db.query).toHaveBeenCalledTimes(3);
    }
  });

  it('skips batch child queries when products list is empty (1 query only)', async () => {
    const db = { query: vi.fn().mockResolvedValue({ rows: [] }) };
    const repo = new ProductRepository(db as never);
    const items = await repo.listAdmin(20, 0);
    expect(items).toEqual([]);
    expect(db.query).toHaveBeenCalledTimes(1);
  });

  it('loads orders with constant bounded query count (no N+1) for 10 and 50 items', async () => {
    for (const count of [10, 50]) {
      const orderRows = makeOrderRows(count);
      const itemRows = orderRows.map((o, idx) => ({
        id: `item-${idx}`,
        order_id: o.id,
        product_id: `prod-${idx}`,
        product_name_snapshot: `Product ${idx}`,
        unit_price_snapshot: '500.00',
        quantity: 2,
        line_total: '1000.00',
        created_at: o.created_at,
      }));

      const db = {
        query: vi.fn(async (sql: string) => {
          if (sql.includes('FROM orders')) return { rows: orderRows };
          if (sql.includes('FROM order_items')) return { rows: itemRows };
          return { rows: [] };
        }),
      };

      const repo = new OrderRepository(db as never);
      const userOrders = await repo.listForUser('user-1', count, 0);
      expect(userOrders).toHaveLength(count);
      expect(db.query).toHaveBeenCalledTimes(2);
      expect(userOrders[0]!.items).toHaveLength(1);

      db.query.mockClear();
      const adminOrders = await repo.listForAdmin(count, 0);
      expect(adminOrders).toHaveLength(count);
      expect(db.query).toHaveBeenCalledTimes(2);
    }
  });

  it('keeps mobile array contracts intact while enforcing pagination bounds', async () => {
    const productRepo = {
      listPublic: vi.fn(async () => []),
      listAdmin: vi.fn(async () => []),
    };
    const productService = new ProductService(
      productRepo as never,
      { record: vi.fn() } as never,
      {} as never,
    );
    const publicProductsCtrl = new ProductPublicController(productService);
    const adminProductsCtrl = new ProductAdminController(productService);

    const pubRes = await publicProductsCtrl.list('999', '-5');
    expect(Array.isArray(pubRes)).toBe(true);
    expect(productRepo.listPublic).toHaveBeenCalledWith(100, 0);

    const admProdRes = await adminProductsCtrl.list('20', '40');
    expect(admProdRes).toEqual({ items: [], limit: 20, offset: 40, hasMore: false });
    expect(productRepo.listAdmin).toHaveBeenCalledWith(20, 40);

    const orderRepo = {
      listForUser: vi.fn(async () => []),
      listForAdmin: vi.fn(async () => []),
    };
    const orderService = new OrderService(orderRepo as never, { record: vi.fn() } as never);
    const orderCtrl = new OrderController(orderService);
    const adminOrderCtrl = new OrderAdminController(orderService);

    const userOrdersRes = await orderCtrl.list({ user: { id: 'u1' } } as never, '500', '-1');
    expect(Array.isArray(userOrdersRes)).toBe(true);
    expect(orderRepo.listForUser).toHaveBeenCalledWith('u1', 100, 0);

    const admOrderRes = await adminOrderCtrl.list('25', '50');
    expect(admOrderRes).toEqual({ items: [], limit: 25, offset: 50, hasMore: false });
    expect(orderRepo.listForAdmin).toHaveBeenCalledWith(25, 50);

    const withdrawalDb = { query: vi.fn().mockResolvedValue({ rows: [] }) };
    const withdrawalService = new WithdrawalService(
      withdrawalDb as never,
      { recordWithClient: vi.fn() } as never,
    );
    const withdrawalCtrl = new WithdrawalController(withdrawalService);
    const adminWithdrawalCtrl = new WithdrawalAdminController(withdrawalService);

    const userWdRes = await withdrawalCtrl.list({ user: { id: 'u1' } } as never, '200', '-10');
    expect(Array.isArray(userWdRes)).toBe(true);
    expect(withdrawalDb.query).toHaveBeenCalledWith(expect.stringContaining('LIMIT $2 OFFSET $3'), [
      'u1',
      100,
      0,
    ]);

    const admWdRes = await adminWithdrawalCtrl.list('30', '60');
    expect(admWdRes).toEqual({ items: [], limit: 30, offset: 60, hasMore: false });
    expect(withdrawalDb.query).toHaveBeenCalledWith(expect.stringContaining('LIMIT $1 OFFSET $2'), [
      30,
      60,
    ]);

    const commDb = { query: vi.fn().mockResolvedValue({ rows: [] }) };
    const commService = new CommissionService(
      commDb as never,
      { recordWithClient: vi.fn() } as never,
      {} as never,
    );
    const commCtrl = new CommissionController(commService);
    const userCommRes = await commCtrl.list({ user: { id: 'u1' } } as never, '200', '-5');
    expect(Array.isArray(userCommRes)).toBe(true);
    expect(commDb.query).toHaveBeenCalledWith(expect.stringContaining('LIMIT $2 OFFSET $3'), [
      'u1',
      100,
      0,
    ]);
  });
});
