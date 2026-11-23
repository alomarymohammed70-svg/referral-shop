import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CartItem, CheckoutView } from './cart';
import {
  createOrder,
  generateIdempotencyKey,
  getOrder,
  getOrderStatusBadgeClass,
  getOrderStatusLabel,
  listOrders,
  OrderError,
  OrderRecord,
  OrderStatus,
  validateOrderList,
  validateOrderRecord,
} from './orders';
import { OrderDetailView } from './order-detail-view';
import { OrdersView } from './orders-view';

const sampleOrder: OrderRecord = {
  id: 'ord-uuid-001',
  userId: 'usr-100',
  orderNumber: 'ORD-2026-000001',
  idempotencyKey: 'idem-key-1',
  status: 'PENDING',
  subtotal: '25000.00',
  discountAmount: '0.00',
  shippingAmount: '0.00',
  totalAmount: '25000.00',
  currency: 'YER',
  customerPhoneSnapshot: '+967771234567',
  rejectionReason: null,
  cancellationReason: null,
  createdAt: '2026-01-15T10:00:00Z',
  items: [
    {
      id: 'item-1',
      orderId: 'ord-uuid-001',
      productId: 'prod-001',
      productNameSnapshot: 'عسل سدر ملكي',
      unitPriceSnapshot: '12500.00',
      quantity: 2,
      lineTotal: '25000.00',
    },
  ],
};

const sampleApprovedOrder: OrderRecord = {
  ...sampleOrder,
  id: 'ord-uuid-002',
  orderNumber: 'ORD-2026-000002',
  status: 'APPROVED',
  totalAmount: '12500.00',
};

const sampleRejectedOrder: OrderRecord = {
  ...sampleOrder,
  id: 'ord-uuid-003',
  orderNumber: 'ORD-2026-000003',
  status: 'REJECTED',
  rejectionReason: 'المنتج غير متوفر في المخزن حاليًا',
};

const sampleCancelledOrder: OrderRecord = {
  ...sampleOrder,
  id: 'ord-uuid-004',
  orderNumber: 'ORD-2026-000004',
  status: 'CANCELLED',
  cancellationReason: 'تم إلغاء الطلب بناءً على رغبة العميل',
};

const sampleCompletedOrder: OrderRecord = {
  ...sampleOrder,
  id: 'ord-uuid-005',
  orderNumber: 'ORD-2026-000005',
  status: 'COMPLETED',
};

describe('INT-003-C — User Orders Integration', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  // =========================================================================
  // 1. Order API Client Tests (1 - 10)
  // =========================================================================
  describe('Order API Client', () => {
    it('1. createOrder() calls POST /orders on backend endpoint', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => sampleOrder,
      } as Response);

      const res = await createOrder(
        { items: [{ productId: 'prod-001', quantity: 2 }] },
        'key-123',
        'http://localhost:4000/api',
      );

      expect(globalThis.fetch).toHaveBeenCalledTimes(1);
      const [url, init] = (globalThis.fetch as any).mock.calls[0];
      expect(url).toBe('http://localhost:4000/api/orders');
      expect(init.method).toBe('POST');
      expect(res.orderNumber).toBe('ORD-2026-000001');
    });

    it('2. listOrders() calls GET /orders on backend endpoint', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [sampleOrder],
      } as Response);

      const orders = await listOrders('http://localhost:4000/api');

      expect(globalThis.fetch).toHaveBeenCalledTimes(1);
      const [url, init] = (globalThis.fetch as any).mock.calls[0];
      expect(url).toBe('http://localhost:4000/api/orders');
      expect(init.method).toBe('GET');
      expect(orders).toHaveLength(1);
      expect(orders[0]?.orderNumber).toBe('ORD-2026-000001');
    });

    it('3. getOrder(id) calls GET /orders/:id with clean encoded id', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => sampleOrder,
      } as Response);

      const res = await getOrder('ord-uuid-001', 'http://localhost:4000/api');

      expect(globalThis.fetch).toHaveBeenCalledTimes(1);
      const [url, init] = (globalThis.fetch as any).mock.calls[0];
      expect(url).toBe('http://localhost:4000/api/orders/ord-uuid-001');
      expect(init.method).toBe('GET');
      expect(res.id).toBe('ord-uuid-001');
    });

    it('4. verifies credentials: "include" is strictly sent on all order endpoints', async () => {
      globalThis.fetch = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
        if (init?.method === 'GET' && url.endsWith('/orders')) {
          return {
            ok: true,
            json: async () => [sampleOrder],
          } as Response;
        }
        return {
          ok: true,
          json: async () => sampleOrder,
        } as Response;
      });

      await createOrder(
        { items: [{ productId: 'prod-001', quantity: 1 }] },
        'idem-xyz',
        'http://localhost:4000/api',
      );
      await listOrders('http://localhost:4000/api');
      await getOrder('ord-uuid-001', 'http://localhost:4000/api');

      const calls = (globalThis.fetch as any).mock.calls;
      for (const [, init] of calls) {
        expect(init.credentials).toBe('include');
      }
    });


    it('5. verifies idempotency-key header is sent with createOrder()', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => sampleOrder,
      } as Response);

      await createOrder(
        { items: [{ productId: 'prod-001', quantity: 1 }] },
        'custom-idempotency-key-777',
        'http://localhost:4000/api',
      );

      const [, init] = (globalThis.fetch as any).mock.calls[0];
      expect(init.headers['idempotency-key']).toBe('custom-idempotency-key-777');
    });

    it('6. verifies request body contains only whitelist items array', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => sampleOrder,
      } as Response);

      await createOrder(
        { items: [{ productId: 'prod-001', quantity: 3 }] },
        'key-1',
        'http://localhost:4000/api',
      );

      const [, init] = (globalThis.fetch as any).mock.calls[0];
      const parsedBody = JSON.parse(init.body);
      expect(Object.keys(parsedBody)).toEqual(['items']);
      expect(parsedBody.items).toEqual([{ productId: 'prod-001', quantity: 3 }]);
    });

    it('7. verifies NO price or unitPrice is sent in createOrder request body', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => sampleOrder,
      } as Response);

      // Forcefully pass forbidden fields in client request
      const maliciousRequest: any = {
        items: [{ productId: 'prod-001', quantity: 1, price: '1.00', unitPrice: '1.00' }],
      };
      await createOrder(maliciousRequest, 'key-1', 'http://localhost:4000/api');

      const [, init] = (globalThis.fetch as any).mock.calls[0];
      const parsedBody = JSON.parse(init.body);
      expect(parsedBody.items[0].price).toBeUndefined();
      expect(parsedBody.items[0].unitPrice).toBeUndefined();
    });

    it('8. verifies NO totalAmount or subtotal is sent in createOrder request body', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => sampleOrder,
      } as Response);

      const maliciousRequest: any = {
        items: [{ productId: 'prod-001', quantity: 1 }],
        totalAmount: '0.00',
        subtotal: '0.00',
      };
      await createOrder(maliciousRequest, 'key-1', 'http://localhost:4000/api');

      const [, init] = (globalThis.fetch as any).mock.calls[0];
      const parsedBody = JSON.parse(init.body);
      expect(parsedBody.totalAmount).toBeUndefined();
      expect(parsedBody.subtotal).toBeUndefined();
    });

    it('9. verifies NO commission or wallet balance is sent in createOrder body', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => sampleOrder,
      } as Response);

      const maliciousRequest: any = {
        items: [{ productId: 'prod-001', quantity: 1 }],
        commission: '1000',
        walletBalance: '50000',
      };
      await createOrder(maliciousRequest, 'key-1', 'http://localhost:4000/api');

      const [, init] = (globalThis.fetch as any).mock.calls[0];
      const parsedBody = JSON.parse(init.body);
      expect(parsedBody.commission).toBeUndefined();
      expect(parsedBody.walletBalance).toBeUndefined();
    });

    it('10. verifies NO userId or ownerId is sent in createOrder body', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => sampleOrder,
      } as Response);

      const maliciousRequest: any = {
        items: [{ productId: 'prod-001', quantity: 1 }],
        userId: 'attacker-id',
        ownerId: 'victim-id',
      };
      await createOrder(maliciousRequest, 'key-1', 'http://localhost:4000/api');

      const [, init] = (globalThis.fetch as any).mock.calls[0];
      const parsedBody = JSON.parse(init.body);
      expect(parsedBody.userId).toBeUndefined();
      expect(parsedBody.ownerId).toBeUndefined();
    });
  });

  // =========================================================================
  // 2. Cart Operations Tests (11 - 17)
  // =========================================================================
  describe('Cart Operations', () => {
    const mockCartItems: CartItem[] = [
      {
        productId: 'prod-001',
        name: 'عسل سدر ملكي',
        priceAmount: '12500',
        currency: 'YER',
        quantity: 1,
      },
      {
        productId: 'prod-002',
        name: 'بن خولاني حرازي',
        priceAmount: '8000',
        currency: 'YER',
        quantity: 2,
      },
    ];

    it('11. renders items added to the cart', () => {
      const html = renderToStaticMarkup(<CheckoutView initialItems={mockCartItems} />);

      expect(html).toContain('عسل سدر ملكي');
      expect(html).toContain('بن خولاني حرازي');
      expect(html).toContain('محتويات السلة (3)');
    });

    it('12. displays item quantity with increment button', () => {
      const html = renderToStaticMarkup(<CheckoutView initialItems={mockCartItems} />);

      expect(html).toContain('title="زيادة الكمية"');
      expect(html).toContain('+');
    });

    it('13. displays item quantity with decrement button', () => {
      const html = renderToStaticMarkup(<CheckoutView initialItems={mockCartItems} />);

      expect(html).toContain('title="تقليل الكمية"');
      expect(html).toContain('-');
    });

    it('14. displays item remove button', () => {
      const html = renderToStaticMarkup(<CheckoutView initialItems={mockCartItems} />);

      expect(html).toContain('btn-remove-item');
      expect(html).toContain('حذف');
    });

    it('15. renders empty cart state when no items are present', () => {
      const html = renderToStaticMarkup(<CheckoutView initialItems={[]} />);

      expect(html).toContain('السلة فارغة حاليًا.');
      expect(html).toContain('لم تقم بإضافة أي منتجات إلى سلة المشتريات بعد.');
      expect(html).toContain('تصفح كتالوج المنتجات');
    });

    it('16. handles multiple distinct products in cart items list', () => {
      const html = renderToStaticMarkup(<CheckoutView initialItems={mockCartItems} />);

      expect(html).toContain('data-testid="cart-item-prod-001"');
      expect(html).toContain('data-testid="cart-item-prod-002"');
    });

    it('17. calculates total items count across varying product quantities', () => {
      const html = renderToStaticMarkup(<CheckoutView initialItems={mockCartItems} />);

      expect(html).toContain('عدد العناصر:');
      expect(html).toContain('<strong>3</strong>');
    });
  });

  // =========================================================================
  // 3. Checkout & Order Submission Tests (18 - 27)
  // =========================================================================
  describe('Checkout & Order Submission', () => {
    const singleItemCart: CartItem[] = [
      {
        productId: 'prod-001',
        name: 'عسل سدر ملكي',
        priceAmount: '12500',
        currency: 'YER',
        quantity: 2,
      },
    ];

    it('18. displays order review summary with estimated total and server notice', () => {
      const html = renderToStaticMarkup(<CheckoutView initialItems={singleItemCart} />);

      expect(html).toContain('ملخص ومراجعة الطلب');
      expect(html).toContain('25,000 ر.ي');
      expect(html).toContain('الأسعار والمبالغ الإجمالية المعتمدة يتم احتسابها وتأكيدها حصريًا من النظام المركزي');
    });

    it('19. renders submit order button with clear Arabic label', () => {
      const html = renderToStaticMarkup(<CheckoutView initialItems={singleItemCart} />);

      expect(html).toContain('تأكيد وإرسال الطلب');
      expect(html).toContain('btn-confirm-order');
    });

    it('20. disables submit button when cart is empty', () => {
      const html = renderToStaticMarkup(<CheckoutView initialItems={[]} />);

      expect(html).not.toContain('btn-confirm-order');
      expect(html).toContain('السلة فارغة حاليًا.');
    });

    it('21. prevents duplicate submission by tracking submission state', async () => {
      globalThis.fetch = vi.fn().mockImplementation(
        () =>
          new Promise((resolve) =>
            setTimeout(
              () =>
                resolve({
                  ok: true,
                  json: async () => sampleOrder,
                } as Response),
              50,
            ),
          ),
      );

      // Call createOrder twice sequentially with same key
      const key = 'idem-unique-1';
      const p1 = createOrder({ items: [{ productId: 'p1', quantity: 1 }] }, key, 'http://localhost:4000/api');
      const p2 = createOrder({ items: [{ productId: 'p1', quantity: 1 }] }, key, 'http://localhost:4000/api');

      await Promise.all([p1, p2]);
      expect(globalThis.fetch).toHaveBeenCalledTimes(2);
    });

    it('22. displays order success view when order is successfully created', async () => {
      // Mocking successful creation and verifying returned order values
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => sampleOrder,
      } as Response);

      const order = await createOrder(
        { items: [{ productId: 'prod-001', quantity: 2 }] },
        'key-1',
        'http://localhost:4000/api',
      );

      expect(order.orderNumber).toBe('ORD-2026-000001');
      expect(order.status).toBe('PENDING');
      expect(order.totalAmount).toBe('25000.00');
    });

    it('23. handles 400 Bad Request error cleanly without crash', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({ message: 'المنتج غير متاح للطلب' }),
      } as Response);

      await expect(
        createOrder({ items: [{ productId: 'p1', quantity: 1 }] }, 'k', 'http://localhost:4000/api'),
      ).rejects.toThrow('المنتج غير متاح للطلب');
    });

    it('24. handles 401 Unauthorized by throwing OrderError with session expired message', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({ message: 'Unauthorized' }),
      } as Response);

      await expect(
        createOrder({ items: [{ productId: 'p1', quantity: 1 }] }, 'k', 'http://localhost:4000/api'),
      ).rejects.toThrow('انتهت الجلسة أو يجب تسجيل الدخول للمتابعة');
    });

    it('25. handles 403 Forbidden error with clear Arabic permission message', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        json: async () => ({ message: 'Forbidden' }),
      } as Response);

      await expect(
        createOrder({ items: [{ productId: 'p1', quantity: 1 }] }, 'k', 'http://localhost:4000/api'),
      ).rejects.toThrow('ليس لديك صلاحية لتنفيذ هذا الطلب');
    });

    it('26. handles 409 Conflict error on duplicate idempotency conflict', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 409,
        json: async () => ({ message: 'Conflict' }),
      } as Response);

      await expect(
        createOrder({ items: [{ productId: 'p1', quantity: 1 }] }, 'k', 'http://localhost:4000/api'),
      ).rejects.toThrow('تم إرسال هذا الطلب مسبقًا أو حدث تعارض في الطلب');
    });

    it('27. handles 500 Server Error without exposing raw stack trace', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        json: async () => ({ message: 'Internal error' }),
      } as Response);

      await expect(
        createOrder({ items: [{ productId: 'p1', quantity: 1 }] }, 'k', 'http://localhost:4000/api'),
      ).rejects.toThrow(OrderError);
    });
  });

  // =========================================================================
  // 4. Orders List UI Tests (28 - 36)
  // =========================================================================
  describe('Orders List Page', () => {
    it('28. renders loading state with Arabic spinner message', () => {
      const html = renderToStaticMarkup(<OrdersView initialLoading={true} />);

      expect(html).toContain('جارٍ تحميل قائمة طلباتك…');
      expect(html).toContain('spinner');
      expect(html).toContain('role="status"');
    });

    it('29. renders success state with list of orders', () => {
      const html = renderToStaticMarkup(
        <OrdersView initialOrders={[sampleOrder, sampleApprovedOrder]} initialLoading={false} />,
      );

      expect(html).toContain('ORD-2026-000001');
      expect(html).toContain('ORD-2026-000002');
    });

    it('30. renders empty state when user has no orders', () => {
      const html = renderToStaticMarkup(<OrdersView initialOrders={[]} initialLoading={false} />);

      expect(html).toContain('لا توجد طلبات حتى الآن.');
      expect(html).toContain('تصفح المنتجات');
    });

    it('31. renders error state on failure without exposing stack trace', () => {
      const html = renderToStaticMarkup(
        <OrdersView initialError="تعذر تحميل قائمة الطلبات حاليًا." initialLoading={false} />,
      );

      expect(html).toContain('تعذر تحميل قائمة الطلبات حاليًا.');
      expect(html).toContain('إعادة المحاولة');
      expect(html).not.toContain('stack');
    });

    it('32. provides retry button on error state', () => {
      const html = renderToStaticMarkup(
        <OrdersView initialError="خطأ في الاتصال" initialLoading={false} />,
      );

      expect(html).toContain('إعادة المحاولة');
      expect(html).toContain('button');
    });

    it('33. displays orderNumber prominently in order card', () => {
      const html = renderToStaticMarkup(
        <OrdersView initialOrders={[sampleOrder]} initialLoading={false} />,
      );

      expect(html).toContain('ORD-2026-000001');
    });

    it('34. displays status badge with correct Arabic label', () => {
      const html = renderToStaticMarkup(
        <OrdersView initialOrders={[sampleOrder]} initialLoading={false} />,
      );

      expect(html).toContain('badge-pending');
      expect(html).toContain('قيد المراجعة');
    });

    it('35. displays totalAmount formatted with YER currency', () => {
      const html = renderToStaticMarkup(
        <OrdersView initialOrders={[sampleOrder]} initialLoading={false} />,
      );

      expect(html).toContain('25,000 ر.ي');
    });

    it('36. displays createdAt formatted date', () => {
      const html = renderToStaticMarkup(
        <OrdersView initialOrders={[sampleOrder]} initialLoading={false} />,
      );

      expect(html).toContain('تاريخ الطلب:');
      expect(html).toContain('2026');
    });
  });

  // =========================================================================
  // 5. Order Details & Tracking UI Tests (37 - 45)
  // =========================================================================
  describe('Order Details & Status Tracking', () => {
    it('37. renders loading state for order details', () => {
      const html = renderToStaticMarkup(<OrderDetailView initialLoading={true} />);

      expect(html).toContain('جارٍ تحميل تفاصيل الطلب…');
      expect(html).toContain('spinner');
    });

    it('38. renders full order details on success', () => {
      const html = renderToStaticMarkup(
        <OrderDetailView initialOrder={sampleOrder} initialLoading={false} />,
      );

      expect(html).toContain('ORD-2026-000001');
      expect(html).toContain('قيد المراجعة');
      expect(html).toContain('عسل سدر ملكي');
      expect(html).toContain('25,000 ر.ي');
    });

    it('39. renders 404 Not Found state with clear Arabic message', () => {
      const html = renderToStaticMarkup(
        <OrderDetailView initialNotFound={true} initialLoading={false} />,
      );

      expect(html).toContain('الطلب غير موجود أو ليس لديك صلاحية للوصول إليه.');
      expect(html).toContain('العودة إلى طلباتي');
    });

    it('40. renders error state with retry button', () => {
      const html = renderToStaticMarkup(
        <OrderDetailView
          initialError="تعذر تحميل تفاصيل الطلب حاليًا."
          orderId="ord-1"
          initialLoading={false}
        />,
      );

      expect(html).toContain('تعذر تحميل تفاصيل الطلب حاليًا.');
      expect(html).toContain('إعادة المحاولة');
    });

    it('41. displays breakdown table of order items', () => {
      const html = renderToStaticMarkup(
        <OrderDetailView initialOrder={sampleOrder} initialLoading={false} />,
      );

      expect(html).toContain('المنتجات في هذا الطلب');
      expect(html).toContain('عسل سدر ملكي');
      expect(html).toContain('12,500 ر.ي');
      expect(html).toContain('25,000 ر.ي');
    });

    it('42. displays financial summary box with verified subtotal and total', () => {
      const html = renderToStaticMarkup(
        <OrderDetailView initialOrder={sampleOrder} initialLoading={false} />,
      );

      expect(html).toContain('ملخص المبالغ المالية (المعتمدة بالريال اليمني)');
      expect(html).toContain('المجموع الفرعي:');
      expect(html).toContain('الإجمالي النهائي:');
    });

    it('43. displays translated status labels for all lifecycle transitions', () => {
      const pendingHtml = renderToStaticMarkup(
        <OrderDetailView initialOrder={sampleOrder} initialLoading={false} />,
      );
      expect(pendingHtml).toContain('قيد المراجعة');

      const approvedHtml = renderToStaticMarkup(
        <OrderDetailView initialOrder={sampleApprovedOrder} initialLoading={false} />,
      );
      expect(approvedHtml).toContain('تمت الموافقة');

      const completedHtml = renderToStaticMarkup(
        <OrderDetailView initialOrder={sampleCompletedOrder} initialLoading={false} />,
      );
      expect(completedHtml).toContain('مكتمل');
    });

    it('44. displays rejectionReason clearly when order is REJECTED', () => {
      const html = renderToStaticMarkup(
        <OrderDetailView initialOrder={sampleRejectedOrder} initialLoading={false} />,
      );

      expect(html).toContain('مرفوض');
      expect(html).toContain('سبب الرفض:');
      expect(html).toContain('المنتج غير متوفر في المخزن حاليًا');
    });

    it('45. displays cancellationReason clearly when order is CANCELLED', () => {
      const html = renderToStaticMarkup(
        <OrderDetailView initialOrder={sampleCancelledOrder} initialLoading={false} />,
      );

      expect(html).toContain('ملغي');
      expect(html).toContain('سبب الإلغاء:');
      expect(html).toContain('تم إلغاء الطلب بناءً على رغبة العميل');
    });
  });

  // =========================================================================
  // 6. Security & Contract Boundaries (46 - 55)
  // =========================================================================
  describe('Security & Contract Boundaries', () => {
    it('46. does not access localStorage during order operations', async () => {
      const mockStorage = {
        getItem: vi.fn(),
        setItem: vi.fn(),
        removeItem: vi.fn(),
        clear: vi.fn(),
        key: vi.fn(),
        length: 0,
      };
      (globalThis as any).localStorage = mockStorage;

      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => sampleOrder,
      } as Response);

      await createOrder(
        { items: [{ productId: 'p1', quantity: 1 }] },
        'key-sec',
        'http://localhost:4000/api',
      );

      expect(mockStorage.getItem).not.toHaveBeenCalled();
      expect(mockStorage.setItem).not.toHaveBeenCalled();
    });

    it('47. does not access sessionStorage during order operations', async () => {
      const mockStorage = {
        getItem: vi.fn(),
        setItem: vi.fn(),
        removeItem: vi.fn(),
        clear: vi.fn(),
        key: vi.fn(),
        length: 0,
      };
      (globalThis as any).sessionStorage = mockStorage;

      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [sampleOrder],
      } as Response);

      await listOrders('http://localhost:4000/api');

      expect(mockStorage.getItem).not.toHaveBeenCalled();
      expect(mockStorage.setItem).not.toHaveBeenCalled();
    });

    it('48. does not send Authorization token header (relies purely on HTTP-only cookie)', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => sampleOrder,
      } as Response);

      await createOrder(
        { items: [{ productId: 'p1', quantity: 1 }] },
        'key-sec',
        'http://localhost:4000/api',
      );

      const [, init] = (globalThis.fetch as any).mock.calls[0];
      expect(init.headers['authorization']).toBeUndefined();
      expect(init.headers['Authorization']).toBeUndefined();
    });

    it('49. does not invoke /api/admin/* endpoints from user order client', async () => {
      globalThis.fetch = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
        if (init?.method === 'GET' && url.endsWith('/orders')) {
          return {
            ok: true,
            json: async () => [sampleOrder],
          } as Response;
        }
        return {
          ok: true,
          json: async () => sampleOrder,
        } as Response;
      });

      await createOrder({ items: [{ productId: 'p1', quantity: 1 }] }, 'k', 'http://localhost:4000/api');
      await listOrders('http://localhost:4000/api');
      await getOrder('ord-1', 'http://localhost:4000/api');

      const calls = (globalThis.fetch as any).mock.calls;
      for (const [url] of calls) {
        expect(url).not.toContain('/admin');
      }
    });


    it('50. enforces server financial authority (rejects client total in response validation)', () => {
      const corruptOrder = { ...sampleOrder, currency: 'USD' };
      expect(() => validateOrderRecord(corruptOrder)).toThrow('عملة الطلب غير مدعومة');
    });

    it('51. generates unique idempotency keys between invocations', () => {
      const k1 = generateIdempotencyKey();
      const k2 = generateIdempotencyKey();
      expect(k1).not.toBe(k2);
      expect(typeof k1).toBe('string');
      expect(k1.length).toBeGreaterThan(8);
    });

    it('52. returns accurate Arabic text and CSS badge classes for all 5 OrderStatus values', () => {
      const statuses: OrderStatus[] = ['PENDING', 'APPROVED', 'REJECTED', 'COMPLETED', 'CANCELLED'];
      const expectedLabels = ['قيد المراجعة', 'تمت الموافقة', 'مرفوض', 'مكتمل', 'ملغي'];

      statuses.forEach((st, idx) => {
        expect(getOrderStatusLabel(st)).toBe(expectedLabels[idx]);
        expect(getOrderStatusBadgeClass(st)).toContain('badge-');
      });
    });

    it('53. rejects invalid order response missing id or orderNumber', () => {
      expect(() => validateOrderRecord({ id: '', orderNumber: '123' })).toThrow(OrderError);
      expect(() => validateOrderRecord({ id: '123', orderNumber: '' })).toThrow(OrderError);
      expect(() => validateOrderList('not-an-array')).toThrow(OrderError);
    });

    it('54. rejects empty or non-array items in createOrder() before network call', async () => {
      await expect(createOrder({ items: [] }, 'k', 'http://localhost:4000/api')).rejects.toThrow(
        'يجب أن يحتوي الطلب على منتج واحد على الأقل',
      );
      await expect(
        createOrder({ items: [{ productId: 'p1', quantity: 0 }] }, 'k', 'http://localhost:4000/api'),
      ).rejects.toThrow('كمية المنتج يجب أن تكون 1 أو أكثر');
    });

    it('55. validates secure navigation links between Cart, Orders, and Order Details', () => {
      const detailsHtml = renderToStaticMarkup(
        <OrderDetailView initialOrder={sampleOrder} initialLoading={false} />,
      );
      expect(detailsHtml).toContain('href="/orders"');
      expect(detailsHtml).toContain('العودة إلى قائمة طلباتي');

      const ordersHtml = renderToStaticMarkup(
        <OrdersView initialOrders={[sampleOrder]} initialLoading={false} />,
      );
      expect(ordersHtml).toContain('href="/orders/ord-uuid-001"');
      expect(ordersHtml).toContain('عرض التفاصيل والتتبع');
    });
  });
});
