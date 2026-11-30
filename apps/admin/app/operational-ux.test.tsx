import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import AdminPanel, {
  OrderActionButtons,
  OrderDetailsPanel,
  RenderSection,
  buildAdminSectionPath,
  formatAuditAction,
  formatAuditMetadata,
} from './admin-panel';
import { AuthError, canAccessSection, getCurrentUser } from './auth';

const orderEmployee = {
  id: 'ord-emp-1',
  phoneNumberE164: '+967700000010',
  status: 'active',
  referralCode: 'ORD1',
  roles: ['order_employee'],
};

const financeEmployee = {
  id: 'fin-emp-1',
  phoneNumberE164: '+967700000011',
  status: 'active',
  referralCode: 'FIN1',
  roles: ['finance_employee'],
};

const ownerUser = {
  id: 'owner-1',
  phoneNumberE164: '+967700000001',
  status: 'active',
  referralCode: 'OWNER1',
  roles: ['system_owner'],
};

describe('P1-7 Operational UX', () => {
  it('distinguishes 401, 403, and 500/network errors in getCurrentUser and AdminPanel', async () => {
    const origFetch = globalThis.fetch;
    try {
      globalThis.fetch = vi.fn(async () => new Response(null, { status: 401 })) as any;
      await expect(getCurrentUser('https://api.example.com/api')).resolves.toBeNull();

      globalThis.fetch = vi.fn(async () => new Response(null, { status: 403 })) as any;
      await expect(getCurrentUser('https://api.example.com/api')).rejects.toMatchObject({
        statusCode: 403,
      });

      globalThis.fetch = vi.fn(async () => new Response(null, { status: 500 })) as any;
      await expect(getCurrentUser('https://api.example.com/api')).rejects.toSatisfy(
        (err: unknown) => err instanceof AuthError && err.statusCode === 500,
      );

      globalThis.fetch = vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }) as any;
      await expect(getCurrentUser('https://api.example.com/api')).rejects.toThrow('Failed to fetch');
    } finally {
      globalThis.fetch = origFetch;
    }

    const errorScreenHtml = renderToStaticMarkup(
      <AdminPanel initialAuthStatus="error" initialSection="dashboard" />,
    );
    expect(errorScreenHtml).toContain('خطأ في الاتصال أو الخادم');
    expect(errorScreenHtml).toContain('إعادة المحاولة');
    expect(errorScreenHtml).not.toContain('الانتقال إلى صفحة تسجيل الدخول');
  });

  it('filters Sidebar sections strictly by RBAC when currentUser exists', () => {
    expect(canAccessSection(['order_employee'], 'orders')).toBe(true);
    expect(canAccessSection(['order_employee'], 'withdrawals')).toBe(false);
    expect(canAccessSection(['order_employee'], 'users')).toBe(false);
    expect(canAccessSection(['finance_employee'], 'withdrawals')).toBe(true);
    expect(canAccessSection(['finance_employee'], 'orders')).toBe(false);
    expect(canAccessSection(['product_manager'], 'products')).toBe(true);
    expect(canAccessSection(['system_owner'], 'audit')).toBe(true);

    const orderEmpHtml = renderToStaticMarkup(
      <AdminPanel
        initialSection="orders"
        initialUser={orderEmployee}
        initialAuthStatus="authenticated"
      />,
    );
    expect(orderEmpHtml).toContain('الطلبات');
    expect(orderEmpHtml).toContain('التنبيهات');
    expect(orderEmpHtml).not.toContain('المستخدمون');
    expect(orderEmpHtml).not.toContain('السحوبات');
    expect(orderEmpHtml).not.toContain('سجل التدقيق');

    const finEmpHtml = renderToStaticMarkup(
      <AdminPanel
        initialSection="withdrawals"
        initialUser={financeEmployee}
        initialAuthStatus="authenticated"
      />,
    );
    expect(finEmpHtml).toContain('السحوبات');
    expect(finEmpHtml).toContain('العمولات');
    expect(finEmpHtml).not.toContain('المنتجات');
  });

  it('hides financial dashboard cards when financial metrics are absent for non-finance roles', () => {
    const nonFinanceDashboard = renderToStaticMarkup(
      <RenderSection
        section="dashboard"
        data={{ metrics: { users: '10', products: '5', pending: '2', completed: '8' }, recent: [] }}
        currentUser={orderEmployee}
        onUserStatus={vi.fn()}
        onRead={vi.fn()}
      />,
    );
    expect(nonFinanceDashboard).toContain('المستخدمون');
    expect(nonFinanceDashboard).not.toContain('سحوبات قيد المعالجة');
    expect(nonFinanceDashboard).not.toContain('مبالغ السحب');
    expect(nonFinanceDashboard).not.toContain('إجمالي العمولات');

    const financeDashboard = renderToStaticMarkup(
      <RenderSection
        section="dashboard"
        data={{
          metrics: {
            users: '10',
            products: '5',
            pending: '2',
            completed: '8',
            withdrawals: '3',
            withdrawal_amount: '50000',
            commissions: '12000',
          },
          recent: [],
        }}
        currentUser={ownerUser}
        onUserStatus={vi.fn()}
        onRead={vi.fn()}
      />,
    );
    expect(financeDashboard).toContain('سحوبات قيد المعالجة');
    expect(financeDashboard).toContain('50000 YER');
    expect(financeDashboard).toContain('12000 YER');
  });

  it('renders OrderDetailsPanel with items, rejectionReason, and cancellationReason', () => {
    const order = {
      id: 'ord-1',
      orderNumber: 'ORD-2026-000001',
      status: 'REJECTED',
      customerPhoneSnapshot: '+967700000009',
      totalAmount: '2500.00',
      currency: 'YER',
      rejectionReason: 'نفاد الكمية',
      cancellationReason: null,
      items: [
        {
          id: 'item-1',
          productNameSnapshot: 'منتج أ',
          quantity: 2,
          unitPriceSnapshot: '1250.00',
          lineTotal: '2500.00',
        },
      ],
    };
    const html = renderToStaticMarkup(<OrderDetailsPanel order={order} onClose={vi.fn()} />);
    expect(html).toContain('ORD-2026-000001');
    expect(html).toContain('منتج أ');
    expect(html).toContain('2500.00');
    expect(html).toContain('نفاد الكمية');

    const btnHtml = renderToStaticMarkup(
      <OrderActionButtons order={order} onDetails={vi.fn()} />,
    );
    expect(btnHtml).toContain('التفاصيل');
  });

  it('renders notifications body, unread count, mark-all-read button, and loading state', () => {
    const html = renderToStaticMarkup(
      <RenderSection
        section="notifications"
        data={{
          items: [
            {
              id: 'n-1',
              type: 'ORDER_CREATED',
              title: 'طلب جديد',
              body: 'تم إنشاء الطلب رقم 101',
              is_read: false,
              created_at: '2026-11-30T10:00:00Z',
            },
            {
              id: 'n-2',
              type: 'WITHDRAWAL',
              title: 'سحب',
              body: 'تم التحويل',
              is_read: true,
              created_at: '2026-11-30T09:00:00Z',
            },
          ],
        }}
        currentUser={ownerUser}
        onUserStatus={vi.fn()}
        onRead={vi.fn()}
        onMarkAllRead={vi.fn()}
        actionLoadingId="n-1"
      />,
    );
    expect(html).toContain('غير مقروءة: 1');
    expect(html).toContain('تم إنشاء الطلب رقم 101');
    expect(html).toContain('تحديد الكل كمقروء');
    expect(html).toContain('جارٍ…');
  });

  it('builds audit filter paths, translates audit actions to Arabic, and redacts sensitive metadata', () => {
    expect(
      buildAdminSectionPath('audit', '', 20, 0, {
        action: 'order.approved',
        entity: 'order',
      }),
    ).toBe('/admin/audit?limit=20&offset=0&action=order.approved&entity=order');

    expect(formatAuditAction('order.approved')).toBe('اعتماد طلب');
    expect(formatAuditAction('user.role_assigned')).toBe('منح دور لمستخدم');

    const meta = formatAuditMetadata({
      role: 'order_employee',
      password: 'secret-value',
      token: 'tok-123',
    });
    expect(meta).toContain('role: order_employee');
    expect(meta).not.toContain('secret-value');
    expect(meta).not.toContain('tok-123');

    const auditHtml = renderToStaticMarkup(
      <RenderSection
        section="audit"
        data={{
          items: [
            {
              id: 'a-1',
              phone_number_e164: '+967700000001',
              action: 'order.approved',
              entity_type: 'order',
              entity_id: 'ord-99',
              metadata: { orderNumber: 'ORD-99' },
              created_at: '2026-11-30T10:00:00Z',
            },
          ],
        }}
        currentUser={ownerUser}
        onUserStatus={vi.fn()}
        onRead={vi.fn()}
      />,
    );
    expect(auditHtml).toContain('اعتماد طلب');
    expect(auditHtml).toContain('ord-99');
    expect(auditHtml).toContain('orderNumber: ORD-99');
  });
});
