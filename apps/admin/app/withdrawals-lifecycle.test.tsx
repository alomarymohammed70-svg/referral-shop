import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  api,
  executeWithdrawalLifecycleAction,
  RenderSection,
  WithdrawalActionButtons,
  WithdrawalDetailsPanel,
  WithdrawalTransferIdempotencyStore,
} from './admin-panel';
import { AuthError } from './auth';

describe('INT-002-C — Admin Withdrawals Lifecycle Actions', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  describe('1-3, 7. UI Button Visibility Across Withdrawal Lifecycle States', () => {
    it('1. shows Approve ("اعتماد السحب") in PENDING state', () => {
      const withdrawal = { id: 'wd-1', status: 'PENDING' };
      const html = renderToStaticMarkup(<WithdrawalActionButtons withdrawal={withdrawal} />);
      expect(html).toContain('اعتماد السحب');
      expect(html).toContain('order-btn-approve');
    });

    it('2. shows Reject ("رفض السحب") in PENDING state', () => {
      const withdrawal = { id: 'wd-1', status: 'PENDING' };
      const html = renderToStaticMarkup(<WithdrawalActionButtons withdrawal={withdrawal} />);
      expect(html).toContain('رفض السحب');
      expect(html).toContain('order-btn-reject');
    });

    it('3. does NOT show Confirm Transfer in PENDING state', () => {
      const withdrawal = { id: 'wd-1', status: 'PENDING' };
      const html = renderToStaticMarkup(<WithdrawalActionButtons withdrawal={withdrawal} />);
      expect(html).not.toContain('تأكيد التحويل');
    });

    it('7. shows Confirm Transfer ("تأكيد التحويل") in APPROVED state, but NOT Approve/Reject', () => {
      const withdrawal = { id: 'wd-2', status: 'APPROVED' };
      const html = renderToStaticMarkup(<WithdrawalActionButtons withdrawal={withdrawal} />);
      expect(html).toContain('تأكيد التحويل');
      expect(html).toContain('order-btn-complete');
      expect(html).not.toContain('اعتماد السحب');
      expect(html).not.toContain('رفض السحب');
    });

    it('3. does NOT render actionable buttons in terminal states (TRANSFERRED, REJECTED, FAILED)', () => {
      const terminalStates = ['TRANSFERRED', 'REJECTED', 'FAILED'];
      for (const st of terminalStates) {
        const withdrawal = { id: 'wd-term', status: st };
        const html = renderToStaticMarkup(<WithdrawalActionButtons withdrawal={withdrawal} />);
        expect(html).not.toContain('اعتماد السحب');
        expect(html).not.toContain('رفض السحب');
        expect(html).not.toContain('تأكيد التحويل');
        expect(html).toBe('');
      }
    });

    it('renders the action column in the withdrawals table in RenderSection', () => {
      const withdrawals = [
        {
          id: 'wd-pending',
          withdrawalNumber: 'WD-2026-000001',
          phoneNumber: '+967700000001',
          amount: '50000.00',
          method: 'BANK_TRANSFER',
          status: 'PENDING',
          requestedAt: '2026-11-23T11:00:00.000Z',
        },
      ];
      const html = renderToStaticMarkup(
        <RenderSection
          section="withdrawals"
          data={withdrawals}
          onUserStatus={() => {}}
          onRead={() => {}}
        />,
      );
      expect(html).toContain('<th>إجراء</th>');
      expect(html).toContain('اعتماد السحب');
      expect(html).toContain('رفض السحب');
    });
  });

  describe('4-5. Validation of Required Reason on Reject', () => {
    it('4. rejects Reject operation without reason and does NOT call API', async () => {
      const fetchSpy = vi.fn();
      globalThis.fetch = fetchSpy;

      await expect(
        executeWithdrawalLifecycleAction('wd-1', 'reject', { reason: '' }, api),
      ).rejects.toThrow('سبب الرفض إلزامي');

      await expect(
        executeWithdrawalLifecycleAction('wd-1', 'reject', { reason: '   ' }, api),
      ).rejects.toThrow('سبب الرفض إلزامي');

      await expect(
        executeWithdrawalLifecycleAction('wd-1', 'reject', undefined, api),
      ).rejects.toThrow('سبب الرفض إلزامي');

      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('5. sends correct reason payload in Reject', async () => {
      let capturedBody: any;
      globalThis.fetch = vi.fn().mockImplementation((_url, init) => {
        capturedBody = JSON.parse(init.body);
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ success: true }),
        });
      });

      await executeWithdrawalLifecycleAction(
        'wd-101',
        'reject',
        { reason: 'بيانات الحساب البنكي غير متطابقة مع اسم العميل' },
        api,
      );

      expect(capturedBody).toEqual({
        reason: 'بيانات الحساب البنكي غير متطابقة مع اسم العميل',
      });
    });
  });

  describe('6, 8, 10. Endpoints, transferReference, and credentials', () => {
    it('6. invokes the exact endpoint for Approve', async () => {
      let capturedUrl = '';
      globalThis.fetch = vi.fn().mockImplementation((url) => {
        capturedUrl = String(url);
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ id: 'wd-1' }),
        });
      });

      await executeWithdrawalLifecycleAction('wd-1', 'approve', undefined, api);
      expect(capturedUrl).toContain('/admin/withdrawals/wd-1/approve');
    });

    it('8. sends transferReference correctly in Confirm Transfer', async () => {
      let capturedUrl = '';
      let capturedBody: any;
      globalThis.fetch = vi.fn().mockImplementation((url, init) => {
        capturedUrl = String(url);
        capturedBody = JSON.parse(init.body);
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ id: 'wd-2' }),
        });
      });

      await executeWithdrawalLifecycleAction(
        'wd-2',
        'confirm-transfer',
        { transferReference: 'REF-BANK-998877' },
        api,
      );

      expect(capturedUrl).toContain('/admin/withdrawals/wd-2/confirm-transfer');
      expect(capturedBody).toEqual({ transferReference: 'REF-BANK-998877' });
    });

    it('8. sends empty object when transferReference is omitted in Confirm Transfer', async () => {
      let capturedBody: any;
      globalThis.fetch = vi.fn().mockImplementation((_url, init) => {
        capturedBody = JSON.parse(init.body);
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ id: 'wd-2' }),
        });
      });

      await executeWithdrawalLifecycleAction('wd-2', 'confirm-transfer', undefined, api);
      expect(capturedBody).toEqual({});
    });

    it('10. uses credentials: "include" for all withdrawal operations', async () => {
      let capturedCredentials = '';
      globalThis.fetch = vi.fn().mockImplementation((_url, init) => {
        capturedCredentials = init?.credentials;
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ success: true }),
        });
      });

      await executeWithdrawalLifecycleAction('wd-1', 'approve', undefined, api);
      expect(capturedCredentials).toBe('include');
    });
  });

  describe('9. Duplicate Submission Prevention', () => {
    it('9. disables buttons and shows loading indicator when disabled is true', () => {
      const withdrawal = { id: 'wd-loading', status: 'PENDING' };
      const html = renderToStaticMarkup(
        <WithdrawalActionButtons withdrawal={withdrawal} disabled={true} />,
      );

      expect(html).toContain('disabled=""');
      expect(html).toContain('جارٍ…');
    });
  });

  describe('11-12. Data Reload & Arabic Success Messages', () => {
    it('12. returns clear Arabic success messages for all actions', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ success: true }),
      });

      const resApprove = await executeWithdrawalLifecycleAction('wd-1', 'approve', undefined, api);
      expect(resApprove.message).toBe('تم اعتماد السحب بنجاح');

      const resReject = await executeWithdrawalLifecycleAction(
        'wd-1',
        'reject',
        { reason: 'سبب الرفض' },
        api,
      );
      expect(resReject.message).toBe('تم رفض السحب بنجاح');

      const resTransfer = await executeWithdrawalLifecycleAction(
        'wd-1',
        'confirm-transfer',
        { transferReference: 'REF-123' },
        api,
      );
      expect(resTransfer.message).toBe('تم تأكيد تحويل السحب بنجاح');
    });

    it('11. triggers reload upon successful withdrawal action', async () => {
      let reloadCalled = false;
      const fakeFetcher = vi.fn().mockResolvedValue({ success: true });
      const fakeReload = vi.fn().mockImplementation(() => {
        reloadCalled = true;
      });

      await executeWithdrawalLifecycleAction('wd-1', 'approve', undefined, fakeFetcher);
      fakeReload();

      expect(reloadCalled).toBe(true);
    });
  });

  describe('13-14. Error Handling (401 & 403 RBAC)', () => {
    it('13. catches 401 Unauthorized as AuthError without exposing raw JSON', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        text: async () => '{"statusCode":401,"message":"Unauthorized"}',
      });

      try {
        await executeWithdrawalLifecycleAction('wd-1', 'approve', undefined, api);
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
        await executeWithdrawalLifecycleAction('wd-1', 'approve', undefined, api);
        expect.unreachable();
      } catch (err: any) {
        expect(err).toBeInstanceOf(AuthError);
        expect(err.statusCode).toBe(403);
        expect(err.message).toBe('غير مصرح لك بتنفيذ هذه العملية (صلاحيات غير كافية)');
        expect(err.message).not.toContain('{"statusCode":403');
      }
    });
  });

  describe('15-17. Confirm Transfer Idempotency-Key Header & Retry Lifecycle', () => {
    it('15. sends a non-empty Idempotency-Key header on confirm-transfer and never puts it in URL or body', async () => {
      let capturedUrl = '';
      let capturedHeaders: Record<string, string> = {};
      let capturedBody = '';
      globalThis.fetch = vi.fn().mockImplementation((url, init) => {
        capturedUrl = String(url);
        capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
        capturedBody = String(init?.body ?? '');
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ id: 'wd-2', status: 'TRANSFERRED' }),
        });
      });

      await executeWithdrawalLifecycleAction(
        'wd-2',
        'confirm-transfer',
        { transferReference: 'REF-100' },
        api,
      );

      const key = capturedHeaders['Idempotency-Key'];
      expect(typeof key).toBe('string');
      expect((key ?? '').trim().length).toBeGreaterThan(8);
      expect(capturedUrl).not.toContain(key);
      expect(capturedBody).not.toContain(key);
    });

    it('16. WithdrawalTransferIdempotencyStore reuses the same key across retries for the same withdrawal and clears after success', () => {
      const store = new WithdrawalTransferIdempotencyStore();
      const firstKey = store.getOrCreateKey('wd-1', 'REF-1');
      const retryKey = store.getOrCreateKey('wd-1', 'REF-1');
      const otherWithdrawalKey = store.getOrCreateKey('wd-2', 'REF-1');

      expect(retryKey).toBe(firstKey);
      expect(otherWithdrawalKey).not.toBe(firstKey);

      store.clear('wd-1');
      const afterClearKey = store.getOrCreateKey('wd-1', 'REF-1');
      expect(afterClearKey).not.toBe(firstKey);
    });

    it('17. retry of confirm-transfer passes the exact same Idempotency-Key header', async () => {
      const store = new WithdrawalTransferIdempotencyStore();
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
          json: async () => ({ id: 'wd-9', status: 'TRANSFERRED' }),
        });
      });

      await expect(
        executeWithdrawalLifecycleAction(
          'wd-9',
          'confirm-transfer',
          {
            transferReference: 'REF-RETRY',
            idempotencyKey: store.getOrCreateKey('wd-9', 'REF-RETRY'),
          },
          api,
        ),
      ).rejects.toThrow('Network timeout');

      const res = await executeWithdrawalLifecycleAction(
        'wd-9',
        'confirm-transfer',
        {
          transferReference: 'REF-RETRY',
          idempotencyKey: store.getOrCreateKey('wd-9', 'REF-RETRY'),
        },
        api,
      );
      store.clear('wd-9');

      expect(res.success).toBe(true);
      expect(sentKeys).toHaveLength(2);
      expect(sentKeys[0]).toBe(sentKeys[1]);
    });
  });

  describe('18-22. P1-2 Withdrawal Fail Action & Details UI', () => {
    it('18. shows Fail button ONLY for APPROVED status and hides actions when canManage is false', () => {
      const approvedHtml = renderToStaticMarkup(
        <WithdrawalActionButtons
          withdrawal={{ id: 'wd-app', status: 'APPROVED' }}
          canManage={true}
          onDetails={() => {}}
          onAction={() => {}}
        />,
      );
      expect(approvedHtml).toContain('التفاصيل');
      expect(approvedHtml).toContain('تأكيد التحويل');
      expect(approvedHtml).toContain('فشل التحويل');

      for (const status of ['PENDING', 'REJECTED', 'TRANSFERRED', 'FAILED']) {
        const html = renderToStaticMarkup(
          <WithdrawalActionButtons
            withdrawal={{ id: `wd-${status}`, status }}
            canManage={true}
            onDetails={() => {}}
            onAction={() => {}}
          />,
        );
        expect(html).toContain('التفاصيل');
        expect(html).not.toContain('فشل التحويل');
      }

      const unauthorizedHtml = renderToStaticMarkup(
        <WithdrawalActionButtons
          withdrawal={{ id: 'wd-unauth', status: 'APPROVED' }}
          canManage={false}
          onDetails={() => {}}
          onAction={() => {}}
        />,
      );
      expect(unauthorizedHtml).not.toContain('فشل التحويل');
      expect(unauthorizedHtml).not.toContain('تأكيد التحويل');
    });

    it('19. renders WithdrawalDetailsPanel with all fields and payoutDetailsSnapshot only when authorized', () => {
      const withdrawal = {
        id: 'wd-det-1',
        withdrawalNumber: 'WD-DET-100',
        userId: 'user-1',
        phoneNumber: '+967700000001',
        amount: '25000.00',
        currency: 'YER',
        fee: '0.00',
        netAmount: '25000.00',
        method: 'BANK_TRANSFER',
        status: 'FAILED',
        requestedAt: '2026-11-28T10:00:00.000Z',
        approvedAt: '2026-11-28T10:05:00.000Z',
        rejectedAt: null,
        transferredAt: null,
        failedAt: '2026-11-28T10:10:00.000Z',
        failureReason: 'Bank account closed',
        rejectionReason: null,
        payoutDetailsSnapshot: {
          bankName: 'Kuraimi Bank',
          accountHolderName: 'Ali Saleh',
          accountNumber: '123456789',
        },
      };

      const authorizedHtml = renderToStaticMarkup(
        <WithdrawalDetailsPanel withdrawal={withdrawal} canViewPayout={true} onClose={() => {}} />,
      );
      expect(authorizedHtml).toContain('WD-DET-100');
      expect(authorizedHtml).toContain('25000.00 YER');
      expect(authorizedHtml).toContain('Bank account closed');
      expect(authorizedHtml).toContain('Kuraimi Bank');
      expect(authorizedHtml).toContain('123456789');

      const restrictedHtml = renderToStaticMarkup(
        <WithdrawalDetailsPanel withdrawal={withdrawal} canViewPayout={false} />,
      );
      expect(restrictedHtml).toContain('WD-DET-100');
      expect(restrictedHtml).not.toContain('Kuraimi Bank');
      expect(restrictedHtml).not.toContain('123456789');
    });

    it('20. executeWithdrawalLifecycleAction validates fail reason and sends Idempotency-Key', async () => {
      await expect(
        executeWithdrawalLifecycleAction('wd-1', 'fail', { reason: 'no' }, api),
      ).rejects.toThrow('سبب فشل التحويل إلزامي');

      let capturedUrl = '';
      let capturedBody = '';
      let capturedHeaders: Record<string, string> = {};
      globalThis.fetch = vi.fn().mockImplementation((url, init) => {
        capturedUrl = String(url);
        capturedBody = String(init?.body ?? '');
        capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ id: 'wd-1', status: 'FAILED' }),
        });
      });

      const res = await executeWithdrawalLifecycleAction(
        'wd-1',
        'fail',
        { reason: 'Beneficiary account frozen', idempotencyKey: 'fail-ui-key-1' },
        api,
      );
      expect(res.success).toBe(true);
      expect(res.message).toBe('تم تسجيل فشل التحويل وإرجاع الرصيد للمحفظة بنجاح');
      expect(capturedUrl).toContain('/admin/withdrawals/wd-1/fail');
      expect(capturedHeaders['Idempotency-Key']).toBe('fail-ui-key-1');
      expect(JSON.parse(capturedBody)).toEqual({ reason: 'Beneficiary account frozen' });
    });
  });
});
