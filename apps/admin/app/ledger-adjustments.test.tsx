import React from 'react';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import LedgerAdjustmentsPage from './ledger-adjustments/page';
import AdminPanel, {
  api,
  AdjustmentActionButtons,
  CreateAdjustmentForm,
  executeApproveAdjustment,
  executeCreateAdjustment,
  executeRejectAdjustment,
  RenderSection,
} from './admin-panel';
import {
  AuthError,
  hasAdjustmentCreateRole,
  hasAdjustmentMutateRole,
  hasAdjustmentViewRole,
} from './auth';

describe('INT-002-E — Admin Ledger Adjustments', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  describe('1-3. Listing & Endpoints', () => {
    it('1. renders Ledger Adjustments section in navigation and panel', () => {
      const adjustments = [
        {
          id: 'adj-001',
          user_id: '11111111-1111-1111-1111-111111111111',
          user_phone: '+967711111111',
          amount: '5000.00',
          direction: 'CREDIT',
          reason: 'Customer goodwill compensation for delay',
          status: 'PENDING',
          created_by: '22222222-2222-2222-2222-222222222222',
          creator_phone: '+967700000001',
          created_at: '2026-11-23T12:00:00.000Z',
        },
      ];

      const html = renderToStaticMarkup(
        <RenderSection
          section="ledger-adjustments"
          data={adjustments}
          onUserStatus={() => {}}
          onRead={() => {}}
        />,
      );

      expect(html).toContain('تسويات الأستاذ العام');
      expect(html).toContain('+967711111111');
      expect(html).toContain('5000.00');
      expect(html).toContain('CREDIT');
      expect(html).toContain('Customer goodwill compensation for delay');
      expect(html).toContain('PENDING');
      expect(html).toContain('+967700000001');
    });

    it('2. loads adjustments list from the correct admin endpoint /admin/ledger-adjustments', async () => {
      let requestedUrl = '';
      globalThis.fetch = vi.fn().mockImplementation((url) => {
        requestedUrl = String(url);
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            items: [],
            limit: 50,
            offset: 0,
            hasMore: false,
          }),
        });
      });

      const res = await api('/admin/ledger-adjustments');
      expect(requestedUrl).toContain('/admin/ledger-adjustments');
      expect(res.items).toEqual([]);
    });

    it('3. does not use public endpoint for adjustments', async () => {
      let requestedUrl = '';
      globalThis.fetch = vi.fn().mockImplementation((url) => {
        requestedUrl = String(url);
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ items: [] }),
        });
      });

      await api('/admin/ledger-adjustments');
      expect(requestedUrl).not.toBe('http://localhost:4000/api/ledger');
      expect(requestedUrl).not.toBe('http://localhost:4000/api/adjustments');
      expect(requestedUrl).toContain('/admin/ledger-adjustments');
    });
  });

  describe('4-5. RBAC Visibility for Creation', () => {
    it('4. displays Create Adjustment form/button when user has allowed mutate role (system_owner)', () => {
      expect(hasAdjustmentMutateRole(['system_owner'])).toBe(true);

      const html = renderToStaticMarkup(
        <AdminPanel
          initialSection="ledger-adjustments"
          initialAuthStatus="authenticated"
          initialUser={{
            id: 'owner-1',
            phoneNumberE164: '+967700000001',
            status: 'active',
            referralCode: 'OWNER01',
            roles: ['system_owner'],
          }}
        />,
      );

      expect(html).toContain('إنشاء تسوية أستاذ عام +');
    });

    it('5. hides Create Adjustment form/button for unauthorized roles', () => {
      expect(hasAdjustmentCreateRole(['order_employee'])).toBe(false);
      expect(hasAdjustmentCreateRole(['product_manager'])).toBe(false);
      expect(hasAdjustmentCreateRole(['user'])).toBe(false);
      expect(hasAdjustmentCreateRole([])).toBe(false);

      const html = renderToStaticMarkup(
        <AdminPanel
          initialSection="ledger-adjustments"
          initialAuthStatus="authenticated"
          initialUser={{
            id: 'ord-1',
            phoneNumberE164: '+967700000009',
            status: 'active',
            referralCode: 'ORD01',
            roles: ['order_employee'],
          }}
        />,
      );

      expect(html).not.toContain('إنشاء تسوية أستاذ عام +');
    });
  });

  describe('6-10. Create Adjustment Execution & Validation', () => {
    it('6. sends correct payload matching backend AdjustmentDto', async () => {
      let capturedBody: any;
      let capturedPath = '';
      const mockFetcher = vi.fn().mockImplementation((path, init) => {
        capturedPath = path;
        capturedBody = JSON.parse(init.body);
        return Promise.resolve({ id: 'adj-new-123' });
      });

      const res = await executeCreateAdjustment(
        {
          userId: '11111111-1111-1111-1111-111111111111',
          amount: '12500.50',
          direction: 'CREDIT',
          reason: 'Manual adjustment due to system reconciliation',
        },
        mockFetcher,
      );

      expect(capturedPath).toBe('/admin/ledger-adjustments');
      expect(capturedBody).toEqual({
        userId: '11111111-1111-1111-1111-111111111111',
        amount: '12500.50',
        direction: 'CREDIT',
        reason: 'Manual adjustment due to system reconciliation',
      });
      expect(res.success).toBe(true);
      expect(res.id).toBe('adj-new-123');
    });

    it('7. validates amount strictly (positive numbers with up to 2 decimal places)', async () => {
      const mockFetcher = vi.fn();

      await expect(
        executeCreateAdjustment(
          {
            userId: '11111111-1111-1111-1111-111111111111',
            amount: '',
            direction: 'CREDIT',
            reason: 'Valid reason exceeding ten characters',
          },
          mockFetcher,
        ),
      ).rejects.toThrow('المبلغ يجب أن يكون قيمة رقمية موجبة صالحة');

      await expect(
        executeCreateAdjustment(
          {
            userId: '11111111-1111-1111-1111-111111111111',
            amount: '-500',
            direction: 'CREDIT',
            reason: 'Valid reason exceeding ten characters',
          },
          mockFetcher,
        ),
      ).rejects.toThrow('المبلغ يجب أن يكون قيمة رقمية موجبة صالحة');

      await expect(
        executeCreateAdjustment(
          {
            userId: '11111111-1111-1111-1111-111111111111',
            amount: 'abc',
            direction: 'CREDIT',
            reason: 'Valid reason exceeding ten characters',
          },
          mockFetcher,
        ),
      ).rejects.toThrow('المبلغ يجب أن يكون قيمة رقمية موجبة صالحة');

      expect(mockFetcher).not.toHaveBeenCalled();
    });

    it('8. validates reason strictly (mandatory, trimmed, minimum 10 characters)', async () => {
      const mockFetcher = vi.fn();

      await expect(
        executeCreateAdjustment(
          {
            userId: '11111111-1111-1111-1111-111111111111',
            amount: '1000.00',
            direction: 'CREDIT',
            reason: '   ',
          },
          mockFetcher,
        ),
      ).rejects.toThrow('سبب التسوية إلزامي ويجب ألا يقل عن 10 أحرف');

      await expect(
        executeCreateAdjustment(
          {
            userId: '11111111-1111-1111-1111-111111111111',
            amount: '1000.00',
            direction: 'DEBIT',
            reason: 'short',
          },
          mockFetcher,
        ),
      ).rejects.toThrow('سبب التسوية إلزامي ويجب ألا يقل عن 10 أحرف');

      expect(mockFetcher).not.toHaveBeenCalled();
    });

    it('9. prevents duplicate submission while action is in flight', () => {
      const html = renderToStaticMarkup(
        <CreateAdjustmentForm
          disabled={true}
          onSubmit={() => {}}
          onCancel={() => {}}
        />,
      );

      expect(html).toContain('disabled=""');
      expect(html).toContain('جارٍ الحفظ…');
    });

    it('10. returns Arabic success message upon creation and confirms reload payload contract', async () => {
      const mockFetcher = vi.fn().mockResolvedValue({ id: 'adj-created-99' });

      const res = await executeCreateAdjustment(
        {
          userId: '11111111-1111-1111-1111-111111111111',
          amount: '7500.00',
          direction: 'CREDIT',
          reason: 'Periodic financial ledger alignment adjustment',
        },
        mockFetcher,
      );

      expect(res.message).toBe('تم إنشاء طلب التسوية بنجاح، بانتظار الاعتماد الرقابي (Dual-Control)');
    });
  });

  describe('11-15. Approval, Dual-Control & Terminal States', () => {
    it('11. renders pending adjustment in table with all required columns', () => {
      const adjustments = [
        {
          id: 'adj-pend-1',
          user_id: '11111111-1111-1111-1111-111111111111',
          user_phone: '+967711223344',
          amount: '18000.00',
          direction: 'DEBIT',
          reason: 'Manual debit for duplicate withdrawal correction',
          status: 'PENDING',
          created_by: 'creator-uuid-1',
          creator_phone: '+967700000001',
          created_at: '2026-11-23T14:30:00.000Z',
        },
      ];

      const html = renderToStaticMarkup(
        <RenderSection
          section="ledger-adjustments"
          data={adjustments}
          onUserStatus={() => {}}
          onRead={() => {}}
        />,
      );

      expect(html).toContain('adj-pend-1');
      expect(html).toContain('+967711223344');
      expect(html).toContain('18000.00');
      expect(html).toContain('DEBIT');
      expect(html).toContain('PENDING');
      expect(html).toContain('+967700000001');
    });

    it('12. shows approve button for pending adjustment when user is authorized and not creator', () => {
      const adjustment = {
        id: 'adj-pend-2',
        status: 'PENDING',
        created_by: 'creator-uuid-1',
      };

      const html = renderToStaticMarkup(
        <AdjustmentActionButtons
          adjustment={adjustment}
          currentUserId="owner-uuid-2"
          userRoles={['system_owner']}
          disabled={false}
          onApprove={() => {}}
        />,
      );

      expect(html).toContain('اعتماد التسوية');
      expect(html).toContain('order-btn-approve');
    });

    it('13. calls correct approve endpoint POST /admin/ledger-adjustments/:id/approve', async () => {
      let capturedPath = '';
      let capturedMethod = '';
      const mockFetcher = vi.fn().mockImplementation((path, init) => {
        capturedPath = path;
        capturedMethod = init.method;
        return Promise.resolve({ id: 'adj-pend-2', status: 'APPLIED' });
      });

      const res = await executeApproveAdjustment(
        'adj-pend-2',
        'owner-uuid-2',
        'creator-uuid-1',
        mockFetcher,
      );

      expect(capturedPath).toBe('/admin/ledger-adjustments/adj-pend-2/approve');
      expect(capturedMethod).toBe('POST');
      expect(res.success).toBe(true);
      expect(res.message).toBe('تم اعتماد وتطبيق التسوية بنجاح على الأستاذ العام');
    });

    it('14. blocks creator from approving their own adjustment (Dual-Control enforcement)', async () => {
      const adjustment = {
        id: 'adj-self-1',
        status: 'PENDING',
        created_by: 'owner-uuid-same',
      };

      // In UI: button is replaced by Dual-Control warning badge
      const html = renderToStaticMarkup(
        <AdjustmentActionButtons
          adjustment={adjustment}
          currentUserId="owner-uuid-same"
          userRoles={['system_owner']}
          disabled={false}
          onApprove={() => {}}
        />,
      );

      expect(html).toContain('غير مصرح للمنشئ (رقابة ثنائية)');
      expect(html).not.toContain('اعتماد التسوية');

      // In action executor: throws error immediately before any API call
      const mockFetcher = vi.fn();
      await expect(
        executeApproveAdjustment(
          'adj-self-1',
          'owner-uuid-same',
          'owner-uuid-same',
          mockFetcher,
        ),
      ).rejects.toThrow('لا يمكن لمنشئ التسوية اعتمادها بنفسه (يتطلب رقابة ثنائية)');

      expect(mockFetcher).not.toHaveBeenCalled();
    });

    it('15. does not show approve button for terminal states (APPLIED, REJECTED)', () => {
      const appliedAdj = {
        id: 'adj-app-1',
        status: 'APPLIED',
        created_by: 'creator-1',
      };

      const htmlApplied = renderToStaticMarkup(
        <AdjustmentActionButtons
          adjustment={appliedAdj}
          currentUserId="owner-2"
          userRoles={['system_owner']}
          onApprove={() => {}}
        />,
      );
      expect(htmlApplied).toBe('');

      const rejectedAdj = {
        id: 'adj-rej-1',
        status: 'REJECTED',
        created_by: 'creator-1',
      };

      const htmlRejected = renderToStaticMarkup(
        <AdjustmentActionButtons
          adjustment={rejectedAdj}
          currentUserId="owner-2"
          userRoles={['system_owner']}
          onApprove={() => {}}
        />,
      );
      expect(htmlRejected).toBe('');
    });
  });

  describe('16-22. Financial Security, Error Handling & Safety Constraints', () => {
    it('16. prevents sensitive audit and balance fields from being sent in payload', async () => {
      let capturedBody: any;
      const mockFetcher = vi.fn().mockImplementation((_path, init) => {
        capturedBody = JSON.parse(init.body);
        return Promise.resolve({ id: 'adj-sanitized' });
      });

      const dirtyPayload: any = {
        userId: '11111111-1111-1111-1111-111111111111',
        amount: '2000.00',
        direction: 'CREDIT',
        reason: 'Legitimate correction reason exceeding ten chars',
        createdBy: 'malicious-user-id',
        approvedBy: 'malicious-approver-id',
        approvedAt: '2026-01-01',
        status: 'APPLIED',
        ledgerEntryId: 'injected-entry-id',
        balance: '9999999',
      };

      await executeCreateAdjustment(dirtyPayload, mockFetcher);

      expect(capturedBody).toEqual({
        userId: '11111111-1111-1111-1111-111111111111',
        amount: '2000.00',
        direction: 'CREDIT',
        reason: 'Legitimate correction reason exceeding ten chars',
      });
      expect(capturedBody.createdBy).toBeUndefined();
      expect(capturedBody.approvedBy).toBeUndefined();
      expect(capturedBody.status).toBeUndefined();
      expect(capturedBody.ledgerEntryId).toBeUndefined();
      expect(capturedBody.balance).toBeUndefined();
    });

    it('17. handles 401 Unauthorized with unified session expiry behavior', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
      });

      await expect(api('/admin/ledger-adjustments')).rejects.toThrow(
        'انتهت الجلسة أو يجب تسجيل الدخول للمتابعة',
      );
    });

    it('18. handles 403 Forbidden with clear Arabic permissions message without raw JSON', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
      });

      await expect(api('/admin/ledger-adjustments')).rejects.toThrow(
        'غير مصرح لك بتنفيذ هذه العملية (صلاحيات غير كافية)',
      );
    });

    it('19. provides clear Arabic success messages after operations', async () => {
      const mockFetcher = vi.fn().mockResolvedValue({ id: 'adj-success' });

      const createRes = await executeCreateAdjustment(
        {
          userId: '11111111-1111-1111-1111-111111111111',
          amount: '3000.00',
          direction: 'CREDIT',
          reason: 'Customer goodwill balance adjustment',
        },
        mockFetcher,
      );
      expect(createRes.message).toContain('تم إنشاء طلب التسوية بنجاح');

      const approveRes = await executeApproveAdjustment(
        'adj-success',
        'owner-2',
        'owner-1',
        mockFetcher,
      );
      expect(approveRes.message).toContain('تم اعتماد وتطبيق التسوية بنجاح على الأستاذ العام');
    });

    it('20. does not expose raw JSON error traces to user interface', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({
          statusCode: 400,
          message: ['Reason must be at least 10 characters'],
          error: 'Bad Request',
        }),
      });

      await expect(api('/admin/ledger-adjustments')).rejects.toThrow(
        'Reason must be at least 10 characters',
      );
    });

    it('21. confirms no financial DELETE or direct edit action exists for adjustments', () => {
      const adjustments = [
        {
          id: 'adj-applied-1',
          user_id: '11111111-1111-1111-1111-111111111111',
          amount: '1000.00',
          direction: 'CREDIT',
          reason: 'Customer loyalty bonus approved',
          status: 'APPLIED',
        },
      ];

      const html = renderToStaticMarkup(
        <RenderSection
          section="ledger-adjustments"
          data={adjustments}
          onUserStatus={() => {}}
          onRead={() => {}}
        />,
      );

      expect(html).not.toContain('حذف');
      expect(html).not.toContain('تعديل');
      expect(html).not.toContain('delete');
    });

    it('22. handles terminal-state protection cleanly', () => {
      const html = renderToStaticMarkup(
        <AdjustmentActionButtons
          adjustment={{ id: 'adj-terminal', status: 'APPLIED', created_by: 'usr-1' }}
          currentUserId="usr-2"
          userRoles={['system_owner']}
          onApprove={() => {}}
        />,
      );

      expect(html).toBe('');
    });

    it('23. /ledger-adjustments App Router page exists, renders AdminPanel with ledger-adjustments, and is registered in manus-routes.json', () => {
      const pagePath = resolve(__dirname, 'ledger-adjustments/page.tsx');
      expect(existsSync(pagePath)).toBe(true);

      const element = LedgerAdjustmentsPage();
      expect(element.type).toBe(AdminPanel);
      expect(element.props).toEqual({ initialSection: 'ledger-adjustments' });

      const html = renderToStaticMarkup(element);
      expect(html).toContain('جارٍ التحقق من الجلسة');

      const routesJson = JSON.parse(
        readFileSync(resolve(__dirname, '../public/manus-routes.json'), 'utf8'),
      ) as { routes: Array<{ path: string; title: string }> };
      expect(routesJson.routes).toContainEqual({
        path: '/ledger-adjustments',
        title: 'تسويات الأستاذ العام',
      });
    });

    it('24. allows finance_employee and system_manager to create adjustments while keeping approve/reject system_owner only', () => {
      expect(hasAdjustmentCreateRole(['finance_employee'])).toBe(true);
      expect(hasAdjustmentCreateRole(['system_manager'])).toBe(true);
      expect(hasAdjustmentCreateRole(['system_owner'])).toBe(true);
      expect(hasAdjustmentCreateRole(['order_employee'])).toBe(false);
      expect(hasAdjustmentMutateRole(['finance_employee'])).toBe(false);
      expect(hasAdjustmentMutateRole(['system_manager'])).toBe(false);
      expect(hasAdjustmentMutateRole(['system_owner'])).toBe(true);
    });

    it('25. renders both Approve and Reject buttons for PENDING adjustments and hides them for REJECTED', () => {
      const pendingHtml = renderToStaticMarkup(
        <AdjustmentActionButtons
          adjustment={{ id: 'adj-pending', status: 'PENDING', created_by: 'fin-1' }}
          currentUserId="owner-1"
          userRoles={['system_owner']}
          onApprove={() => {}}
          onReject={() => {}}
        />,
      );
      expect(pendingHtml).toContain('اعتماد التسوية');
      expect(pendingHtml).toContain('رفض التسوية');

      const rejectedHtml = renderToStaticMarkup(
        <AdjustmentActionButtons
          adjustment={{ id: 'adj-rejected', status: 'REJECTED', created_by: 'fin-1' }}
          currentUserId="owner-1"
          userRoles={['system_owner']}
          onApprove={() => {}}
          onReject={() => {}}
        />,
      );
      expect(rejectedHtml).toBe('');
    });

    it('26. executeRejectAdjustment sends Idempotency-Key and reason, and blocks self-rejection or short reason', async () => {
      const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
      const mockFetcher = vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url, init });
        return { id: 'adj-1', status: 'REJECTED' };
      });

      await expect(
        executeRejectAdjustment('adj-1', 'Duplicate entry', 'usr-1', 'usr-1', mockFetcher),
      ).rejects.toThrow('لا يمكن لمنشئ التسوية رفضها بنفسه');

      await expect(
        executeRejectAdjustment('adj-1', 'no', 'owner-1', 'usr-1', mockFetcher),
      ).rejects.toThrow('سبب الرفض إلزامي');

      const res = await executeRejectAdjustment(
        'adj-1',
        'Invalid request amount',
        'owner-1',
        'usr-1',
        mockFetcher,
        'idem-reject-key-1',
      );
      expect(res.success).toBe(true);
      expect(calls).toHaveLength(1);
      expect(calls[0]!.url).toBe('/admin/ledger-adjustments/adj-1/reject');
      expect((calls[0]!.init?.headers as Record<string, string>)['Idempotency-Key']).toBe(
        'idem-reject-key-1',
      );
      expect(JSON.parse(String(calls[0]!.init?.body))).toEqual({
        reason: 'Invalid request amount',
      });
    });
  });
});
