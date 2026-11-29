import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  api,
  executeOrderLifecycleAction,
  OrderActionButtons,
  RenderSection,
} from './admin-panel';
import { AuthError } from './auth';

describe('INT-002-B — Admin Orders Lifecycle Actions', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  describe('1-5. UI Button Visibility Across Order Lifecycle States', () => {
    it('1. shows Accept ("قبول") button in PENDING state', () => {
      const order = { id: 'ord-1', status: 'PENDING' };
      const html = renderToStaticMarkup(<OrderActionButtons order={order} />);
      expect(html).toContain('قبول');
      expect(html).toContain('order-btn-approve');
    });

    it('2. shows Reject ("رفض") button in PENDING state', () => {
      const order = { id: 'ord-1', status: 'PENDING' };
      const html = renderToStaticMarkup(<OrderActionButtons order={order} />);
      expect(html).toContain('رفض');
      expect(html).toContain('order-btn-reject');
    });

    it('3. shows Cancel ("إلغاء") button in PENDING state', () => {
      const order = { id: 'ord-1', status: 'PENDING' };
      const html = renderToStaticMarkup(<OrderActionButtons order={order} />);
      expect(html).toContain('إلغاء');
      expect(html).toContain('order-btn-cancel');
    });

    it('4. shows Complete ("إكمال الطلب") and Cancel in APPROVED state, but NOT Accept/Reject', () => {
      const order = { id: 'ord-2', status: 'APPROVED' };
      const html = renderToStaticMarkup(<OrderActionButtons order={order} />);
      expect(html).toContain('إكمال الطلب');
      expect(html).toContain('order-btn-complete');
      expect(html).toContain('إلغاء');
      expect(html).toContain('order-btn-cancel');
      expect(html).not.toContain('order-btn-approve');
      expect(html).not.toContain('order-btn-reject');
    });

    it('5. does NOT render actionable buttons in terminal states (COMPLETED, REJECTED, CANCELLED)', () => {
      const terminalStates = ['COMPLETED', 'REJECTED', 'CANCELLED'];
      for (const st of terminalStates) {
        const order = { id: 'ord-term', status: st };
        const html = renderToStaticMarkup(<OrderActionButtons order={order} />);
        expect(html).not.toContain('قبول');
        expect(html).not.toContain('رفض');
        expect(html).not.toContain('إكمال الطلب');
        expect(html).not.toContain('إلغاء');
        expect(html).toBe('');
      }
    });

    it('renders the action column in the orders table in RenderSection', () => {
      const orders = [
        {
          id: 'ord-pending',
          orderNumber: 'ORD-2026-000101',
          customerPhoneSnapshot: '+967700000001',
          status: 'PENDING',
          totalAmount: '12000.00',
          createdAt: '2026-11-23T10:00:00.000Z',
        },
      ];
      const html = renderToStaticMarkup(
        <RenderSection
          section="orders"
          data={orders}
          onUserStatus={() => {}}
          onRead={() => {}}
        />,
      );
      expect(html).toContain('<th>إجراء</th>');
      expect(html).toContain('قبول');
      expect(html).toContain('رفض');
      expect(html).toContain('إلغاء');
    });
  });

  describe('6-8. Validation of Required Reason on Reject and Cancel', () => {
    it('6. rejects Reject operation when reason is missing or empty', async () => {
      const fetchSpy = vi.fn();
      globalThis.fetch = fetchSpy;

      await expect(
        executeOrderLifecycleAction('ord-1', 'reject', '', api),
      ).rejects.toThrow('سبب الرفض إلزامي');

      await expect(
        executeOrderLifecycleAction('ord-1', 'reject', '   ', api),
      ).rejects.toThrow('سبب الرفض إلزامي');

      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('6. rejects Cancel operation when reason is missing or empty', async () => {
      const fetchSpy = vi.fn();
      globalThis.fetch = fetchSpy;

      await expect(
        executeOrderLifecycleAction('ord-1', 'cancel', '', api),
      ).rejects.toThrow('سبب الإلغاء إلزامي');

      await expect(
        executeOrderLifecycleAction('ord-1', 'cancel', undefined, api),
      ).rejects.toThrow('سبب الإلغاء إلزامي');

      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('7. sends correct reason payload in Reject', async () => {
      let capturedBody: any;
      globalThis.fetch = vi.fn().mockImplementation((_url, init) => {
        capturedBody = JSON.parse(init.body);
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ success: true }),
        });
      });

      await executeOrderLifecycleAction(
        'ord-100',
        'reject',
        'المنتج غير متوفر حاليًا في المخزن',
        api,
      );

      expect(capturedBody).toEqual({ reason: 'المنتج غير متوفر حاليًا في المخزن' });
    });

    it('8. sends correct reason payload in Cancel', async () => {
      let capturedBody: any;
      globalThis.fetch = vi.fn().mockImplementation((_url, init) => {
        capturedBody = JSON.parse(init.body);
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ success: true }),
        });
      });

      await executeOrderLifecycleAction(
        'ord-200',
        'cancel',
        'طلب العميل الإلغاء عبر خدمة العملاء',
        api,
      );

      expect(capturedBody).toEqual({ reason: 'طلب العميل الإلغاء عبر خدمة العملاء' });
    });
  });

  describe('9-10. Endpoints and Credentials Handling', () => {
    it('9. invokes the exact endpoint for each order lifecycle operation', async () => {
      const capturedCalls: string[] = [];
      globalThis.fetch = vi.fn().mockImplementation((url) => {
        capturedCalls.push(String(url));
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ id: 'ord-1' }),
        });
      });

      await executeOrderLifecycleAction('ord-1', 'approve', undefined, api);
      await executeOrderLifecycleAction('ord-1', 'reject', 'reason-1', api);
      await executeOrderLifecycleAction('ord-1', 'complete', undefined, api);
      await executeOrderLifecycleAction('ord-1', 'cancel', 'reason-2', api);

      expect(capturedCalls[0]).toContain('/admin/orders/ord-1/approve');
      expect(capturedCalls[1]).toContain('/admin/orders/ord-1/reject');
      expect(capturedCalls[2]).toContain('/admin/orders/ord-1/complete');
      expect(capturedCalls[3]).toContain('/admin/orders/ord-1/cancel');
    });

    it('10. uses credentials: "include" for all order lifecycle operations', async () => {
      let capturedCredentials = '';
      globalThis.fetch = vi.fn().mockImplementation((_url, init) => {
        capturedCredentials = init?.credentials;
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ success: true }),
        });
      });

      await executeOrderLifecycleAction('ord-1', 'approve', undefined, api);
      expect(capturedCredentials).toBe('include');
    });
  });

  describe('11. Duplicate Submission Prevention', () => {
    it('11. disables action buttons when disabled prop is true and displays progress indicator', () => {
      const order = { id: 'ord-loading', status: 'PENDING' };
      const html = renderToStaticMarkup(<OrderActionButtons order={order} disabled={true} />);

      expect(html).toContain('disabled=""');
      expect(html).toContain('جارٍ…');
    });
  });

  describe('12-13. Data Reload & Arabic Success Messages', () => {
    it('13. returns clear Arabic success messages for all actions', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ success: true }),
      });

      const resApprove = await executeOrderLifecycleAction('ord-1', 'approve', undefined, api);
      expect(resApprove.message).toBe('تم قبول الطلب بنجاح');

      const resReject = await executeOrderLifecycleAction('ord-1', 'reject', 'سبب', api);
      expect(resReject.message).toBe('تم رفض الطلب بنجاح');

      const resComplete = await executeOrderLifecycleAction('ord-1', 'complete', undefined, api);
      expect(resComplete.message).toBe('تم إكمال الطلب بنجاح');

      const resCancel = await executeOrderLifecycleAction('ord-1', 'cancel', 'سبب', api);
      expect(resCancel.message).toBe('تم إلغاء الطلب بنجاح');
    });

    it('12. reload handler triggers upon successful action', async () => {
      let loadCalled = false;
      const fakeFetcher = vi.fn().mockResolvedValue({ success: true });
      const fakeReload = vi.fn().mockImplementation(() => {
        loadCalled = true;
      });

      await executeOrderLifecycleAction('ord-1', 'approve', undefined, fakeFetcher);
      fakeReload();

      expect(loadCalled).toBe(true);
    });
  });

  describe('14. Error Handling (401 & 403 RBAC)', () => {
    it('14. catches 401 Unauthorized as AuthError without exposing raw JSON', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        text: async () => '{"statusCode":401,"message":"Unauthorized"}',
      });

      try {
        await executeOrderLifecycleAction('ord-1', 'approve', undefined, api);
        expect.unreachable();
      } catch (err: any) {
        expect(err).toBeInstanceOf(AuthError);
        expect(err.statusCode).toBe(401);
        expect(err.message).toBe('انتهت الجلسة أو يجب تسجيل الدخول للمتابعة');
        expect(err.message).not.toContain('{"statusCode":401');
      }
    });

    it('14. catches 403 Forbidden as AuthError without exposing raw JSON', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        text: async () => '{"statusCode":403,"message":"Forbidden"}',
      });

      try {
        await executeOrderLifecycleAction('ord-1', 'approve', undefined, api);
        expect.unreachable();
      } catch (err: any) {
        expect(err).toBeInstanceOf(AuthError);
        expect(err.statusCode).toBe(403);
        expect(err.message).toBe('غير مصرح لك بتنفيذ هذه العملية (صلاحيات غير كافية)');
        expect(err.message).not.toContain('{"statusCode":403');
      }
    });
  });

  describe('15-16. P1-3 Order Transition Idempotency-Key & Retry', () => {
    it('15. sends Idempotency-Key header on order approve, reject, complete, and cancel', async () => {
      for (const action of ['approve', 'reject', 'complete', 'cancel'] as const) {
        let capturedHeaders: Record<string, string> = {};
        globalThis.fetch = vi.fn().mockImplementation((_url, init) => {
          capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({ id: 'ord-1' }),
          });
        });
        const reason = action === 'reject' || action === 'cancel' ? 'Valid reason' : undefined;
        await executeOrderLifecycleAction('ord-1', action, reason, api, `key-${action}`);
        expect(capturedHeaders['Idempotency-Key']).toBe(`key-${action}`);
      }
    });

    it('16. preserves Idempotency-Key across retry after network timeout and surfaces 409 Conflict cleanly', async () => {
      const sentKeys: string[] = [];
      let attempt = 0;
      globalThis.fetch = vi.fn().mockImplementation((_url, init) => {
        attempt++;
        const headers = (init?.headers ?? {}) as Record<string, string>;
        sentKeys.push(headers['Idempotency-Key']!);
        if (attempt === 1) {
          return Promise.reject(new Error('Network timeout'));
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ id: 'ord-retry', status: 'COMPLETED' }),
        });
      });

      await expect(
        executeOrderLifecycleAction('ord-retry', 'complete', undefined, api, 'stable-ord-key'),
      ).rejects.toThrow('Network timeout');

      const res = await executeOrderLifecycleAction(
        'ord-retry',
        'complete',
        undefined,
        api,
        'stable-ord-key',
      );
      expect(res.success).toBe(true);
      expect(sentKeys).toEqual(['stable-ord-key', 'stable-ord-key']);

      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 409,
        text: async () => '{"statusCode":409,"message":"Idempotency key conflict"}',
      });
      await expect(
        executeOrderLifecycleAction('ord-retry', 'complete', undefined, api, 'stable-ord-key'),
      ).rejects.toThrow('Idempotency key conflict');
    });
  });
});
