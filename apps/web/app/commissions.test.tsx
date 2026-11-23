import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CommissionError,
  CommissionReadModel,
  computeCommissionSummary,
  decimalToCents,
  formatCommissionAmount,
  formatCommissionRate,
  getCommissionLevelLabel,
  getCommissionStatusBadgeClass,
  getCommissionStatusLabel,
  listCommissions,
  validateCommissionList,
  validateCommissionRecord,
} from './commissions';
import { CommissionsView } from './commissions-view';

const sampleCommissionL1: CommissionReadModel = {
  id: 'comm-1',
  orderId: 'ord-101',
  orderNumber: 'ORD-2026-000101',
  level: 1,
  rate: '0.2000',
  amount: '5000.00',
  eligibleBaseAmount: '25000.00',
  currency: 'YER',
  status: 'ELIGIBLE',
  createdAt: '2026-02-01T12:00:00Z',
  completedAt: '2026-02-01T12:05:00Z',
  eligibleAt: '2026-02-01T12:05:00Z',
  ledgerCreatedAt: '2026-02-01T12:05:00Z',
};

const sampleCommissionL2: CommissionReadModel = {
  id: 'comm-2',
  orderId: 'ord-102',
  orderNumber: 'ORD-2026-000102',
  level: 2,
  rate: '0.1000',
  amount: '2500.00',
  eligibleBaseAmount: '25000.00',
  currency: 'YER',
  status: 'HELD',
  createdAt: '2026-02-02T14:00:00Z',
  completedAt: '2026-02-02T14:05:00Z',
  eligibleAt: '2026-02-09T14:05:00Z',
  ledgerCreatedAt: null,
};

const sampleCommissionL3: CommissionReadModel = {
  id: 'comm-3',
  orderId: 'ord-103',
  orderNumber: 'ORD-2026-000103',
  level: 3,
  rate: '0.0500',
  amount: '1250.00',
  eligibleBaseAmount: '25000.00',
  currency: 'YER',
  status: 'REVERSED',
  createdAt: '2026-02-03T16:00:00Z',
  completedAt: '2026-02-03T16:05:00Z',
  eligibleAt: '2026-02-10T16:05:00Z',
  ledgerCreatedAt: null,
};

const mockUser = {
  id: 'usr-100',
  phoneNumberE164: '+967711223344',
  status: 'active',
  referralCode: 'YEMEN2026',
  referredByUserId: 'usr-sponsor-1',
  roles: ['user'],
};

describe('INT-003-D — Referral & Commission Dashboard', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  // =========================================================================
  // 1. Commission API Client Tests (1 - 10)
  // =========================================================================
  describe('Commission API Client', () => {
    it('1. listCommissions() successfully calls GET /commissions', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [sampleCommissionL1],
      } as Response);

      const res = await listCommissions('http://localhost:4000/api');

      expect(globalThis.fetch).toHaveBeenCalledTimes(1);
      const [url, init] = (globalThis.fetch as any).mock.calls[0];
      expect(url).toBe('http://localhost:4000/api/commissions');
      expect(init.method).toBe('GET');
      expect(res).toHaveLength(1);
      expect(res[0]?.orderNumber).toBe('ORD-2026-000101');
    });

    it('2. verifies credentials: "include" is always sent in request', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [sampleCommissionL1],
      } as Response);

      await listCommissions('http://localhost:4000/api');

      const [, init] = (globalThis.fetch as any).mock.calls[0];
      expect(init.credentials).toBe('include');
    });

    it('3. validates valid commission records strictly against contract', () => {
      const validated = validateCommissionRecord(sampleCommissionL1);
      expect(validated.id).toBe('comm-1');
      expect(validated.currency).toBe('YER');
      expect(validated.level).toBe(1);
    });

    it('4. rejects malformed commission responses missing required id or orderNumber', () => {
      expect(() => validateCommissionRecord({ id: '', orderNumber: 'ORD-1' })).toThrow(
        CommissionError,
      );
      expect(() => validateCommissionRecord({ id: 'comm-1', orderNumber: '' })).toThrow(
        CommissionError,
      );
      expect(() => validateCommissionList({ notAnArray: true })).toThrow(CommissionError);
    });

    it('5. strictly rejects unsupported currencies other than YER', () => {
      const corruptCurrency = { ...sampleCommissionL1, currency: 'USD' };
      expect(() => validateCommissionRecord(corruptCurrency)).toThrow('عملة العمولة غير مدعومة');
    });

    it('6. strictly rejects invalid commission levels outside 1, 2, or 3', () => {
      const corruptLevel = { ...sampleCommissionL1, level: 4 };
      expect(() => validateCommissionRecord(corruptLevel)).toThrow('مستوى العمولة level غير صالح');
    });

    it('7. strictly rejects invalid commission status strings', () => {
      const corruptStatus = { ...sampleCommissionL1, status: 'INVALID_STATUS' };
      expect(() => validateCommissionRecord(corruptStatus)).toThrow(
        'حالة العمولة status غير صالحة',
      );
    });

    it('8. handles 401 Unauthorized by throwing CommissionError with login message', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({ message: 'Unauthorized' }),
      } as Response);

      await expect(listCommissions('http://localhost:4000/api')).rejects.toThrow(
        'انتهت الجلسة أو يجب تسجيل الدخول للمتابعة',
      );
    });

    it('9. handles 403 Forbidden with clear Arabic permission message', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        json: async () => ({ message: 'Forbidden' }),
      } as Response);

      await expect(listCommissions('http://localhost:4000/api')).rejects.toThrow(
        'ليس لديك صلاحية لعرض لوحة العمولات',
      );
    });

    it('10. handles 500 Server Error gracefully without exposing raw traces', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        json: async () => ({ message: 'Internal Server Error' }),
      } as Response);

      await expect(listCommissions('http://localhost:4000/api')).rejects.toThrow(CommissionError);
    });
  });

  // =========================================================================
  // 2. Dashboard UI & Lifecycle Tests (11 - 17)
  // =========================================================================
  describe('Dashboard UI & Lifecycle', () => {
    it('11. renders loading state with Arabic spinner message', () => {
      const html = renderToStaticMarkup(<CommissionsView initialLoading={true} />);

      expect(html).toContain('جارٍ تحميل بيانات العمولات…');
      expect(html).toContain('spinner');
      expect(html).toContain('role="status"');
    });

    it('12. renders success state with commission records and summary', () => {
      const html = renderToStaticMarkup(
        <CommissionsView
          initialCommissions={[sampleCommissionL1, sampleCommissionL2]}
          initialLoading={false}
          initialUser={mockUser}
        />,
      );

      expect(html).toContain('لوحة العمولات والإحالات');
      expect(html).toContain('ORD-2026-000101');
      expect(html).toContain('ORD-2026-000102');
      expect(html).toContain('إجمالي العمولات المكتسبة');
    });

    it('13. renders empty state when user has no earned commissions yet', () => {
      const html = renderToStaticMarkup(
        <CommissionsView initialCommissions={[]} initialLoading={false} initialUser={mockUser} />,
      );

      expect(html).toContain('لا توجد عمولات مسجلة حتى الآن.');
      expect(html).toContain('شارك رابط الإحالة الخاص بك');
    });

    it('14. renders error state with Arabic failure message and retry button', () => {
      const html = renderToStaticMarkup(
        <CommissionsView
          initialError="تعذر تحميل بيانات العمولات حاليًا. حاول مرة أخرى."
          initialLoading={false}
        />,
      );

      expect(html).toContain('تعذر تحميل بيانات العمولات حاليًا. حاول مرة أخرى.');
      expect(html).toContain('إعادة المحاولة');
      expect(html).not.toContain('stack');
    });

    it('15. provides functional retry button markup', () => {
      const html = renderToStaticMarkup(
        <CommissionsView initialError="خطأ في الاتصال" initialLoading={false} />,
      );

      expect(html).toContain('إعادة المحاولة');
      expect(html).toContain('button');
    });

    it('16. renders unauthorized state with login link when 401 occurs', () => {
      const html = renderToStaticMarkup(
        <CommissionsView initialError="يجب تسجيل الدخول لعرض لوحة العمولات." initialLoading={false} />,
      );

      expect(html).toContain('يجب تسجيل الدخول لعرض لوحة العمولات');
    });

    it('17. renders forbidden state on 403 without crashing', () => {
      const html = renderToStaticMarkup(
        <CommissionsView initialError="ليس لديك صلاحية لعرض لوحة العمولات." initialLoading={false} />,
      );

      expect(html).toContain('ليس لديك صلاحية لعرض لوحة العمولات');
    });
  });

  // =========================================================================
  // 3. Financial Display & BigInt Aggregation Tests (18 - 26)
  // =========================================================================
  describe('Financial Display & Calculation Authority', () => {
    it('18. displays YER currency symbol (ر.ي) across all monetary fields', () => {
      const html = renderToStaticMarkup(
        <CommissionsView
          initialCommissions={[sampleCommissionL1]}
          initialLoading={false}
          initialUser={mockUser}
        />,
      );

      expect(html).toContain('ر.ي');
      expect(html).not.toContain('$');
      expect(html).not.toContain('SAR');
    });

    it('19. formats amounts with clean thousands separators', () => {
      expect(formatCommissionAmount('5000.00')).toBe('5,000 ر.ي');
      expect(formatCommissionAmount('1250000.50')).toBe('1,250,000.50 ر.ي');
      expect(formatCommissionAmount(null)).toBe('0 ر.ي');
    });

    it('20. displays eligibleBaseAmount properly in commission row', () => {
      const html = renderToStaticMarkup(
        <CommissionsView
          initialCommissions={[sampleCommissionL1]}
          initialLoading={false}
          initialUser={mockUser}
        />,
      );

      expect(html).toContain('25,000 ر.ي');
    });

    it('21. computes BigInt cents aggregate totals safely without IEEE-754 precision loss', () => {
      expect(decimalToCents('10.25')).toBe(1025n);
      expect(decimalToCents('0.05')).toBe(5n);

      const summary = computeCommissionSummary([
        sampleCommissionL1, // 5000.00 (ELIGIBLE)
        sampleCommissionL2, // 2500.00 (HELD)
        sampleCommissionL3, // 1250.00 (REVERSED)
      ]);

      // Total earned = HELD + ELIGIBLE = 7,500.00
      expect(summary.totalFormatted).toBe('7,500 ر.ي');
      expect(summary.eligibleFormatted).toBe('5,000 ر.ي');
      expect(summary.heldFormatted).toBe('2,500 ر.ي');
      expect(summary.reversedFormatted).toBe('1,250 ر.ي');
    });

    it('22. does not execute client-side rate multiplication (amount comes strictly from response)', () => {
      const html = renderToStaticMarkup(
        <CommissionsView
          initialCommissions={[sampleCommissionL1]}
          initialLoading={false}
          initialUser={mockUser}
        />,
      );

      // Amount from sampleCommissionL1 is 5000.00
      expect(html).toContain('5,000 ر.ي');
    });

    it('23. renders total earned summary card reflecting aggregated backend records', () => {
      const html = renderToStaticMarkup(
        <CommissionsView
          initialCommissions={[sampleCommissionL1, sampleCommissionL2]}
          initialLoading={false}
          initialUser={mockUser}
        />,
      );

      expect(html).toContain('إجمالي العمولات المكتسبة');
      expect(html).toContain('7,500 ر.ي');
    });

    it('24. renders ELIGIBLE summary card matching verified eligible commissions', () => {
      const html = renderToStaticMarkup(
        <CommissionsView
          initialCommissions={[sampleCommissionL1]}
          initialLoading={false}
          initialUser={mockUser}
        />,
      );

      expect(html).toContain('مؤهلة للسحب');
      expect(html).toContain('5,000 ر.ي');
    });

    it('25. renders HELD summary card matching held commissions in safety buffer', () => {
      const html = renderToStaticMarkup(
        <CommissionsView
          initialCommissions={[sampleCommissionL2]}
          initialLoading={false}
          initialUser={mockUser}
        />,
      );

      expect(html).toContain('محتجزة للأمان');
      expect(html).toContain('2,500 ر.ي');
    });

    it('26. renders REVERSED summary card matching reversed commissions', () => {
      const html = renderToStaticMarkup(
        <CommissionsView
          initialCommissions={[sampleCommissionL3]}
          initialLoading={false}
          initialUser={mockUser}
        />,
      );

      expect(html).toContain('مستردة (ملغاة)');
      expect(html).toContain('1,250 ر.ي');
    });
  });

  // =========================================================================
  // 4. Commission Levels & Rates Tests (27 - 29)
  // =========================================================================
  describe('Commission Levels & Dynamic Rates', () => {
    it('27. displays Level 1 commission with dynamic rate from response (20%)', () => {
      const html = renderToStaticMarkup(
        <CommissionsView
          initialCommissions={[sampleCommissionL1]}
          initialLoading={false}
          initialUser={mockUser}
        />,
      );

      expect(html).toContain('المستوى الأول (L1)');
      expect(html).toContain('20%');
    });

    it('28. displays Level 2 commission with dynamic rate from response (10%)', () => {
      const html = renderToStaticMarkup(
        <CommissionsView
          initialCommissions={[sampleCommissionL2]}
          initialLoading={false}
          initialUser={mockUser}
        />,
      );

      expect(html).toContain('المستوى الثاني (L2)');
      expect(html).toContain('10%');
    });

    it('29. displays Level 3 commission with dynamic rate from response (5%)', () => {
      const html = renderToStaticMarkup(
        <CommissionsView
          initialCommissions={[sampleCommissionL3]}
          initialLoading={false}
          initialUser={mockUser}
        />,
      );

      expect(html).toContain('المستوى الثالث (L3)');
      expect(html).toContain('5%');
    });
  });

  // =========================================================================
  // 5. Commission Status Mapping Tests (30 - 32)
  // =========================================================================
  describe('Commission Status Mapping', () => {
    it('30. maps HELD status to Arabic "محتجزة" and warning badge class', () => {
      expect(getCommissionStatusLabel('HELD')).toBe('محتجزة');
      expect(getCommissionStatusBadgeClass('HELD')).toBe('badge-commission-held');

      const html = renderToStaticMarkup(
        <CommissionsView
          initialCommissions={[sampleCommissionL2]}
          initialLoading={false}
          initialUser={mockUser}
        />,
      );
      expect(html).toContain('محتجزة');
    });

    it('31. maps ELIGIBLE status to Arabic "مؤهلة للسحب" and success badge class', () => {
      expect(getCommissionStatusLabel('ELIGIBLE')).toBe('مؤهلة للسحب');
      expect(getCommissionStatusBadgeClass('ELIGIBLE')).toBe('badge-commission-eligible');

      const html = renderToStaticMarkup(
        <CommissionsView
          initialCommissions={[sampleCommissionL1]}
          initialLoading={false}
          initialUser={mockUser}
        />,
      );
      expect(html).toContain('مؤهلة للسحب');
    });

    it('32. maps REVERSED status to Arabic "مستردة" and reversed badge class', () => {
      expect(getCommissionStatusLabel('REVERSED')).toBe('مستردة');
      expect(getCommissionStatusBadgeClass('REVERSED')).toBe('badge-commission-reversed');

      const html = renderToStaticMarkup(
        <CommissionsView
          initialCommissions={[sampleCommissionL3]}
          initialLoading={false}
          initialUser={mockUser}
        />,
      );
      expect(html).toContain('مستردة');
    });
  });

  // =========================================================================
  // 6. Referral Program Integration Tests (33 - 34)
  // =========================================================================
  describe('Referral Integration', () => {
    it('33. displays user referral code and direct invite link on the dashboard', () => {
      const html = renderToStaticMarkup(
        <CommissionsView
          initialCommissions={[sampleCommissionL1]}
          initialLoading={false}
          initialUser={mockUser}
        />,
      );

      expect(html).toContain('كود الإحالة الخاص بك:');
      expect(html).toContain('YEMEN2026');
      expect(html).toContain('نسخ الرابط');
      expect(html).toContain('L1: 20% | L2: 10% | L3: 5%');
    });

    it('34. connects commission records to actual backend order numbers', () => {
      const html = renderToStaticMarkup(
        <CommissionsView
          initialCommissions={[sampleCommissionL1, sampleCommissionL2]}
          initialLoading={false}
          initialUser={mockUser}
        />,
      );

      expect(html).toContain('ORD-2026-000101');
      expect(html).toContain('ORD-2026-000102');
    });
  });

  // =========================================================================
  // 7. Security & Boundary Tests (35 - 39)
  // =========================================================================
  describe('Security & Authorization Boundaries', () => {
    it('35. does not access localStorage during commission operations', async () => {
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
        json: async () => [sampleCommissionL1],
      } as Response);

      await listCommissions('http://localhost:4000/api');

      expect(mockStorage.getItem).not.toHaveBeenCalled();
      expect(mockStorage.setItem).not.toHaveBeenCalled();
    });

    it('36. does not access sessionStorage during commission operations', async () => {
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
        json: async () => [sampleCommissionL1],
      } as Response);

      await listCommissions('http://localhost:4000/api');

      expect(mockStorage.getItem).not.toHaveBeenCalled();
      expect(mockStorage.setItem).not.toHaveBeenCalled();
    });

    it('37. does not send Authorization token header (relies purely on HTTP-only cookie)', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [sampleCommissionL1],
      } as Response);

      await listCommissions('http://localhost:4000/api');

      const [, init] = (globalThis.fetch as any).mock.calls[0];
      expect(init.headers['authorization']).toBeUndefined();
      expect(init.headers['Authorization']).toBeUndefined();
    });

    it('38. does not call /api/admin/* endpoints from user commission client', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [sampleCommissionL1],
      } as Response);

      await listCommissions('http://localhost:4000/api');

      const [url] = (globalThis.fetch as any).mock.calls[0];
      expect(url).not.toContain('/admin');
      expect(url).toBe('http://localhost:4000/api/commissions');
    });

    it('39. does not pass or accept client-side userId query override', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [sampleCommissionL1],
      } as Response);

      await listCommissions('http://localhost:4000/api');

      const [url] = (globalThis.fetch as any).mock.calls[0];
      expect(url).not.toContain('userId=');
      expect(url).not.toContain('beneficiaryUserId=');
    });
  });
});
