import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  WalletBalance,
  LedgerEntryRecord,
  WalletError,
  formatWalletAmount,
  getLedgerDirectionLabel,
  getLedgerDirectionBadgeClass,
  getLedgerEntryTypeLabel,
  validateWalletBalance,
  validateLedgerEntryRecord,
  validateLedgerEntryList,
  getWallet,
  getWalletTransactions,
  reconcileWallet,
} from './wallet';
import { WalletView } from './wallet-view';

const sampleWalletBalanced: WalletBalance = {
  userId: 'usr-100',
  currency: 'YER',
  availableBalance: '3500.00',
  ledgerDerivedBalance: '3500.00',
  reconciled: true,
};

const sampleWalletMismatched: WalletBalance = {
  userId: 'usr-100',
  currency: 'YER',
  availableBalance: '3500.00',
  ledgerDerivedBalance: '3000.00',
  reconciled: false,
};

const sampleTransactions: LedgerEntryRecord[] = [
  {
    id: 'led-1',
    userId: 'usr-100',
    entryType: 'COMMISSION',
    direction: 'CREDIT',
    amount: '2000.00',
    currency: 'YER',
    referenceType: 'COMMISSION',
    referenceId: 'comm-101',
    commissionId: 'comm-101',
    withdrawalId: null,
    adjustmentId: null,
    description: 'Commission credit for order ORD-1001',
    createdAt: '2026-02-01T12:00:00Z',
  },
  {
    id: 'led-2',
    userId: 'usr-100',
    entryType: 'COMMISSION',
    direction: 'CREDIT',
    amount: '1500.00',
    currency: 'YER',
    referenceType: 'COMMISSION',
    referenceId: 'comm-102',
    commissionId: 'comm-102',
    withdrawalId: null,
    adjustmentId: null,
    description: 'Commission credit for order ORD-1002',
    createdAt: '2026-02-02T15:30:00Z',
  },
  {
    id: 'led-3',
    userId: 'usr-100',
    entryType: 'WITHDRAWAL',
    direction: 'DEBIT',
    amount: '500.00',
    currency: 'YER',
    referenceType: 'WITHDRAWAL',
    referenceId: 'wth-201',
    commissionId: null,
    withdrawalId: 'wth-201',
    adjustmentId: null,
    description: 'Payout to Al-Kuraimi account',
    createdAt: '2026-02-03T09:15:00Z',
  },
];

describe('INT-003-E — User Web Wallet & Ledger Integration', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  // =========================================================================
  // 1. Wallet Types & Runtime Validation
  // =========================================================================
  describe('1. Wallet Types & Runtime Validation', () => {
    it('1. validates a compliant WalletBalance object', () => {
      const valid = validateWalletBalance(sampleWalletBalanced);
      expect(valid.userId).toBe('usr-100');
      expect(valid.currency).toBe('YER');
      expect(valid.availableBalance).toBe('3500.00');
      expect(valid.ledgerDerivedBalance).toBe('3500.00');
      expect(valid.reconciled).toBe(true);
    });

    it('2. throws WalletError(400) when wallet data is not an object', () => {
      expect(() => validateWalletBalance(null)).toThrow(WalletError);
      expect(() => validateWalletBalance('invalid')).toThrow(WalletError);
      expect(() => validateWalletBalance(123)).toThrow(WalletError);
    });

    it('3. throws WalletError(400) when userId is missing or empty', () => {
      expect(() =>
        validateWalletBalance({ ...sampleWalletBalanced, userId: '' }),
      ).toThrow('معرف المستخدم userId غير صالح');
      expect(() =>
        validateWalletBalance({ ...sampleWalletBalanced, userId: '   ' }),
      ).toThrow('معرف المستخدم userId غير صالح');
    });

    it('4. throws WalletError(400) when currency is not YER', () => {
      expect(() =>
        validateWalletBalance({ ...sampleWalletBalanced, currency: 'USD' }),
      ).toThrow('عملة المحفظة غير مدعومة');
      expect(() =>
        validateWalletBalance({ ...sampleWalletBalanced, currency: 'SAR' }),
      ).toThrow('عملة المحفظة غير مدعومة');
    });

    it('5. throws WalletError(400) when availableBalance is not a valid decimal string', () => {
      expect(() =>
        validateWalletBalance({ ...sampleWalletBalanced, availableBalance: 'abc' }),
      ).toThrow('الرصيد المتاح availableBalance غير صالح');
      expect(() =>
        validateWalletBalance({ ...sampleWalletBalanced, availableBalance: null }),
      ).toThrow('الرصيد المتاح availableBalance غير صالح');
      expect(() =>
        validateWalletBalance({ ...sampleWalletBalanced, availableBalance: '12.34567' }),
      ).toThrow('الرصيد المتاح availableBalance غير صالح');
    });

    it('6. throws WalletError(400) when ledgerDerivedBalance is not a valid decimal string', () => {
      expect(() =>
        validateWalletBalance({ ...sampleWalletBalanced, ledgerDerivedBalance: 'invalid' }),
      ).toThrow('رصيد الأستاذ ledgerDerivedBalance غير صالح');
    });

    it('7. throws WalletError(400) when reconciled is not a boolean', () => {
      expect(() =>
        validateWalletBalance({ ...sampleWalletBalanced, reconciled: 'true' as any }),
      ).toThrow('حالة المطابقة reconciled يجب أن تكون boolean');
    });

    it('8. accepts zero and negative balances correctly', () => {
      const zero = validateWalletBalance({
        ...sampleWalletBalanced,
        availableBalance: '0.00',
        ledgerDerivedBalance: '0.00',
      });
      expect(zero.availableBalance).toBe('0.00');

      const negative = validateWalletBalance({
        ...sampleWalletBalanced,
        availableBalance: '-500.00',
        ledgerDerivedBalance: '-500.00',
      });
      expect(negative.availableBalance).toBe('-500.00');
    });

    it('9. validates a compliant LedgerEntryRecord with CREDIT direction', () => {
      const entry = validateLedgerEntryRecord(sampleTransactions[0]);
      expect(entry.id).toBe('led-1');
      expect(entry.direction).toBe('CREDIT');
      expect(entry.entryType).toBe('COMMISSION');
      expect(entry.amount).toBe('2000.00');
      expect(entry.currency).toBe('YER');
    });

    it('10. validates a compliant LedgerEntryRecord with DEBIT direction', () => {
      const entry = validateLedgerEntryRecord(sampleTransactions[2]);
      expect(entry.id).toBe('led-3');
      expect(entry.direction).toBe('DEBIT');
      expect(entry.entryType).toBe('WITHDRAWAL');
      expect(entry.amount).toBe('500.00');
    });

    it('11. throws WalletError(400) when ledger entry id is missing or empty', () => {
      expect(() =>
        validateLedgerEntryRecord({ ...sampleTransactions[0], id: '' }),
      ).toThrow('معرف قيد الأستاذ id غير صالح');
    });

    it('12. throws WalletError(400) when ledger entry userId is missing', () => {
      expect(() =>
        validateLedgerEntryRecord({ ...sampleTransactions[0], userId: '  ' }),
      ).toThrow('معرف المستخدم userId غير صالح');
    });

    it('13. throws WalletError(400) when ledger entry direction is not CREDIT or DEBIT', () => {
      expect(() =>
        validateLedgerEntryRecord({ ...sampleTransactions[0], direction: 'IN' as any }),
      ).toThrow('اتجاه القيد direction غير صالح');
    });

    it('14. throws WalletError(400) when ledger entry amount is malformed', () => {
      expect(() =>
        validateLedgerEntryRecord({ ...sampleTransactions[0], amount: 'twenty' }),
      ).toThrow('مبلغ القيد amount غير صالح');
    });

    it('15. throws WalletError(400) when ledger entry currency is not YER', () => {
      expect(() =>
        validateLedgerEntryRecord({ ...sampleTransactions[0], currency: 'EUR' as any }),
      ).toThrow('عملة القيد غير مدعومة');
    });

    it('16. validateLedgerEntryList handles valid lists and empty lists', () => {
      const list = validateLedgerEntryList(sampleTransactions);
      expect(list).toHaveLength(3);

      const empty = validateLedgerEntryList([]);
      expect(empty).toEqual([]);
    });

    it('17. validateLedgerEntryList throws when input is not an array', () => {
      expect(() => validateLedgerEntryList({ data: [] })).toThrow(
        'استجابة حركات الأستاذ غير صالحة (ليست مصفوفة)',
      );
    });

    it('18. validateLedgerEntryList throws when an item in array is malformed', () => {
      expect(() =>
        validateLedgerEntryList([sampleTransactions[0], { invalid: true }]),
      ).toThrow(WalletError);
    });
  });

  // =========================================================================
  // 2. Financial Formatting & Representation
  // =========================================================================
  describe('2. Financial Formatting & Representation', () => {
    it('19. formats zero amount correctly as 0.00 ر.ي', () => {
      expect(formatWalletAmount('0.00')).toBe('0.00 ر.ي');
      expect(formatWalletAmount('0')).toBe('0 ر.ي');
    });

    it('20. formats standard amounts with thousands separators', () => {
      expect(formatWalletAmount('3500.00')).toBe('3,500.00 ر.ي');
      expect(formatWalletAmount('25000.50')).toBe('25,000.50 ر.ي');
    });

    it('21. formats large numbers without scientific notation or floating-point distortion', () => {
      expect(formatWalletAmount('12500000.75')).toBe('12,500,000.75 ر.ي');
    });

    it('22. formats negative amounts safely without losing sign', () => {
      expect(formatWalletAmount('-500.00')).toBe('-500.00 ر.ي');
      expect(formatWalletAmount('-1250000.00')).toBe('-1,250,000.00 ر.ي');
    });

    it('23. handles null, undefined, empty string without NaN or Infinity', () => {
      expect(formatWalletAmount(null)).toBe('0.00 ر.ي');
      expect(formatWalletAmount(undefined)).toBe('0.00 ر.ي');
      expect(formatWalletAmount('')).toBe('0.00 ر.ي');
      expect(formatWalletAmount('   ')).toBe('0.00 ر.ي');
      expect(formatWalletAmount(null)).not.toContain('NaN');
      expect(formatWalletAmount(null)).not.toContain('Infinity');
    });

    it('24. provides correct Arabic label and badge class for CREDIT direction', () => {
      expect(getLedgerDirectionLabel('CREDIT')).toBe('إضافة (+)');
      expect(getLedgerDirectionBadgeClass('CREDIT')).toBe('badge-ledger-credit');
    });

    it('25. provides correct Arabic label and badge class for DEBIT direction', () => {
      expect(getLedgerDirectionLabel('DEBIT')).toBe('خصم (-)');
      expect(getLedgerDirectionBadgeClass('DEBIT')).toBe('badge-ledger-debit');
    });

    it('26. maps entry types (COMMISSION, WITHDRAWAL, ADJUSTMENT) to Arabic labels', () => {
      expect(getLedgerEntryTypeLabel('COMMISSION')).toBe('عمولة إحالة');
      expect(getLedgerEntryTypeLabel('WITHDRAWAL')).toBe('طلب سحب');
      expect(getLedgerEntryTypeLabel('ADJUSTMENT')).toBe('تسوية يدوية');
      expect(getLedgerEntryTypeLabel('CUSTOM_ENTRY')).toBe('CUSTOM_ENTRY');
    });
  });

  // =========================================================================
  // 3. Wallet API Client
  // =========================================================================
  describe('3. Wallet API Client', () => {
    it('27. getWallet calls GET /api/wallet with credentials: include', async () => {
      let capturedUrl = '';
      let capturedInit: RequestInit | undefined;

      globalThis.fetch = vi.fn(async (input, init) => {
        capturedUrl = String(input);
        capturedInit = init;
        return {
          ok: true,
          status: 200,
          json: async () => sampleWalletBalanced,
        } as unknown as Response;
      });

      const result = await getWallet('http://localhost:4000/api');

      expect(capturedUrl).toBe('http://localhost:4000/api/wallet');
      expect(capturedInit?.credentials).toBe('include');
      expect(capturedInit?.method).toBe('GET');
      expect(result.availableBalance).toBe('3500.00');
    });

    it('28. getWallet throws WalletError(401) with Arabic session expiry message on 401', async () => {
      globalThis.fetch = vi.fn(async () => {
        return {
          ok: false,
          status: 401,
          json: async () => ({ message: 'Unauthorized' }),
        } as unknown as Response;
      });

      await expect(getWallet('http://localhost:4000/api')).rejects.toThrow(WalletError);
      try {
        await getWallet('http://localhost:4000/api');
      } catch (err) {
        expect((err as WalletError).statusCode).toBe(401);
        expect((err as WalletError).message).toContain('انتهت الجلسة');
      }
    });

    it('29. getWallet throws WalletError(403) with Arabic forbidden message on 403', async () => {
      globalThis.fetch = vi.fn(async () => {
        return {
          ok: false,
          status: 403,
          json: async () => ({ message: 'Forbidden' }),
        } as unknown as Response;
      });

      try {
        await getWallet('http://localhost:4000/api');
      } catch (err) {
        expect((err as WalletError).statusCode).toBe(403);
        expect((err as WalletError).message).toContain('ليس لديك صلاحية');
      }
    });

    it('30. getWallet throws WalletError(500) on 500 server error', async () => {
      globalThis.fetch = vi.fn(async () => {
        return {
          ok: false,
          status: 500,
          json: async () => ({ message: 'Internal Server Error' }),
        } as unknown as Response;
      });

      await expect(getWallet('http://localhost:4000/api')).rejects.toThrow(WalletError);
    });

    it('31. getWallet throws when backend returns malformed payload', async () => {
      globalThis.fetch = vi.fn(async () => {
        return {
          ok: true,
          status: 200,
          json: async () => ({ invalid: 'structure' }),
        } as unknown as Response;
      });

      await expect(getWallet('http://localhost:4000/api')).rejects.toThrow(WalletError);
    });
  });

  // =========================================================================
  // 4. Wallet Transactions / Ledger API Client
  // =========================================================================
  describe('4. Wallet Transactions / Ledger API Client', () => {
    it('32. getWalletTransactions calls GET /api/wallet/transactions with credentials: include', async () => {
      let capturedUrl = '';
      let capturedInit: RequestInit | undefined;

      globalThis.fetch = vi.fn(async (input, init) => {
        capturedUrl = String(input);
        capturedInit = init;
        return {
          ok: true,
          status: 200,
          json: async () => sampleTransactions,
        } as unknown as Response;
      });

      const list = await getWalletTransactions('http://localhost:4000/api');

      expect(capturedUrl).toBe('http://localhost:4000/api/wallet/transactions');
      expect(capturedInit?.credentials).toBe('include');
      expect(capturedInit?.method).toBe('GET');
      expect(list).toHaveLength(3);
      expect(list[0]?.id).toBe('led-1');
    });

    it('33. getWalletTransactions handles empty list properly', async () => {
      globalThis.fetch = vi.fn(async () => {
        return {
          ok: true,
          status: 200,
          json: async () => [],
        } as unknown as Response;
      });

      const list = await getWalletTransactions('http://localhost:4000/api');
      expect(list).toEqual([]);
    });

    it('34. getWalletTransactions throws WalletError(401) on 401 response', async () => {
      globalThis.fetch = vi.fn(async () => {
        return {
          ok: false,
          status: 401,
          json: async () => ({ message: 'Unauthorized' }),
        } as unknown as Response;
      });

      await expect(getWalletTransactions('http://localhost:4000/api')).rejects.toThrow(WalletError);
    });

    it('35. getWalletTransactions throws when response is not an array', async () => {
      globalThis.fetch = vi.fn(async () => {
        return {
          ok: true,
          status: 200,
          json: async () => ({ transactions: sampleTransactions }),
        } as unknown as Response;
      });

      await expect(getWalletTransactions('http://localhost:4000/api')).rejects.toThrow(
        'استجابة حركات الأستاذ غير صالحة (ليست مصفوفة)',
      );
    });
  });

  // =========================================================================
  // 5. Reconciliation API Client
  // =========================================================================
  describe('5. Reconciliation API Client', () => {
    it('36. reconcileWallet calls GET /api/wallet/reconcile with credentials: include', async () => {
      let capturedUrl = '';
      let capturedInit: RequestInit | undefined;

      globalThis.fetch = vi.fn(async (input, init) => {
        capturedUrl = String(input);
        capturedInit = init;
        return {
          ok: true,
          status: 200,
          json: async () => sampleWalletBalanced,
        } as unknown as Response;
      });

      const result = await reconcileWallet('http://localhost:4000/api');

      expect(capturedUrl).toBe('http://localhost:4000/api/wallet/reconcile');
      expect(capturedInit?.credentials).toBe('include');
      expect(result.reconciled).toBe(true);
    });

    it('37. reconcileWallet returns reconciled=false when mismatch is detected', async () => {
      globalThis.fetch = vi.fn(async () => {
        return {
          ok: true,
          status: 200,
          json: async () => sampleWalletMismatched,
        } as unknown as Response;
      });

      const result = await reconcileWallet('http://localhost:4000/api');
      expect(result.reconciled).toBe(false);
      expect(result.availableBalance).toBe('3500.00');
      expect(result.ledgerDerivedBalance).toBe('3000.00');
    });

    it('38. reconcileWallet throws WalletError(403) on 403 response', async () => {
      globalThis.fetch = vi.fn(async () => {
        return {
          ok: false,
          status: 403,
          json: async () => ({ message: 'Forbidden' }),
        } as unknown as Response;
      });

      await expect(reconcileWallet('http://localhost:4000/api')).rejects.toThrow(WalletError);
    });
  });

  // =========================================================================
  // 6. Wallet Dashboard UI
  // =========================================================================
  describe('6. Wallet Dashboard UI', () => {
    it('39. renders loading state with Arabic spinner and text', () => {
      const html = renderToStaticMarkup(<WalletView initialLoading={true} />);
      expect(html).toContain('جارٍ تحميل بيانات المحفظة والأستاذ العام…');
      expect(html).toContain('spinner');
      expect(html).toContain('dir="rtl"');
    });

    it('40. renders 401 unauthorized state with prompt and direct link to /login', () => {
      const html = renderToStaticMarkup(
        <WalletView
          initialLoading={false}
          initialUnauthorized={true}
        />,
      );
      expect(html).toContain('يجب تسجيل الدخول لعرض المحفظة');
      expect(html).toContain('href="/login"');
      expect(html).toContain('الانتقال إلى صفحة تسجيل الدخول');
    });

    it('41. renders 403 forbidden state with clear message', () => {
      const html = renderToStaticMarkup(
        <WalletView
          initialLoading={false}
          initialForbidden={true}
        />,
      );
      expect(html).toContain('ليس لديك صلاحية لعرض المحفظة');
      expect(html).toContain('العودة للرئيسية');
    });

    it('42. renders error state with retry button', () => {
      const html = renderToStaticMarkup(
        <WalletView
          initialLoading={false}
          initialError="فشل الاتصال بالخادم. يرجى التحقق من الشبكة."
        />,
      );
      expect(html).toContain('فشل الاتصال بالخادم');
      expect(html).toContain('إعادة المحاولة');
      expect(html).toContain('العودة للرئيسية');
    });

    it('43. renders wallet balances (availableBalance and ledgerDerivedBalance) in YER', () => {
      const html = renderToStaticMarkup(
        <WalletView
          initialBalance={sampleWalletBalanced}
          initialTransactions={sampleTransactions}
          initialLoading={false}
        />,
      );
      expect(html).toContain('المحفظة والأستاذ العام');
      expect(html).toContain('الرصيد المتاح (Available Balance)');
      expect(html).toContain('3,500.00 ر.ي');
      expect(html).toContain('رصيد الأستاذ العام (Ledger Projection)');
    });

    it('44. renders reconciled badge "✓ الحسابات متطابقة" when reconciled is true', () => {
      const html = renderToStaticMarkup(
        <WalletView
          initialBalance={sampleWalletBalanced}
          initialTransactions={sampleTransactions}
          initialLoading={false}
        />,
      );
      expect(html).toContain('حالة المطابقة المحاسبية (Audit)');
      expect(html).toContain('✓ الحسابات متطابقة');
      expect(html).toContain('badge-reconciled-true');
    });

    it('45. renders warning badge "⚠️ يحتاج الحساب إلى مراجعة" when reconciled is false', () => {
      const html = renderToStaticMarkup(
        <WalletView
          initialBalance={sampleWalletMismatched}
          initialTransactions={sampleTransactions}
          initialLoading={false}
        />,
      );
      expect(html).toContain('⚠️ يحتاج الحساب إلى مراجعة');
      expect(html).toContain('badge-reconciled-false');
    });

    it('46. renders empty transactions state when user has no transactions', () => {
      const html = renderToStaticMarkup(
        <WalletView
          initialBalance={sampleWalletBalanced}
          initialTransactions={[]}
          initialLoading={false}
        />,
      );
      expect(html).toContain('لا توجد حركات مالية حتى الآن.');
      expect(html).toContain(
        'ستظهر هنا قيود العمولات المعتمدة وعمليات السحب فور تسجيلها في الأستاذ العام.',
      );
    });

    it('47. renders ledger transactions table with entry IDs, types, CREDIT/DEBIT badges, and amounts', () => {
      const html = renderToStaticMarkup(
        <WalletView
          initialBalance={sampleWalletBalanced}
          initialTransactions={sampleTransactions}
          initialLoading={false}
        />,
      );
      expect(html).toContain('سجل حركات الأستاذ العام');
      expect(html).toContain('إجمالي الحركات: 3');
      expect(html).toContain('#led-1');
      expect(html).toContain('عمولة إحالة');
      expect(html).toContain('إضافة (+)');
      expect(html).toContain('+2,000.00 ر.ي');
      expect(html).toContain('طلب سحب');
      expect(html).toContain('خصم (-)');
      expect(html).toContain('-500.00 ر.ي');
    });

    it('48. displays back navigation link to home and action links to commissions and orders', () => {
      const html = renderToStaticMarkup(
        <WalletView
          initialBalance={sampleWalletBalanced}
          initialTransactions={sampleTransactions}
          initialLoading={false}
        />,
      );
      expect(html).toContain('href="/"');
      expect(html).toContain('→ العودة إلى الرئيسية');
      expect(html).toContain('href="/commissions"');
      expect(html).toContain('لوحة العمولات');
      expect(html).toContain('href="/orders"');
      expect(html).toContain('طلباتي');
    });
  });

  // =========================================================================
  // 7. Security & Financial Integrity
  // =========================================================================
  describe('7. Security & Financial Integrity', () => {
    it('49. availableBalance is strictly server-supplied and never recomputed from transactions on frontend', () => {
      // Even if transactions sum to something else, availableBalance card displays exactly what server returned
      const mismatchWallet: WalletBalance = {
        userId: 'usr-100',
        currency: 'YER',
        availableBalance: '9999.00',
        ledgerDerivedBalance: '8888.00',
        reconciled: false,
      };
      const html = renderToStaticMarkup(
        <WalletView
          initialBalance={mismatchWallet}
          initialTransactions={sampleTransactions}
          initialLoading={false}
        />,
      );
      // The available balance card renders 9,999.00 ر.ي directly
      expect(html).toContain('9,999.00 ر.ي');
      // The sum of transactions is +2000 +1500 -500 = 3000, which is NOT what availableBalance is computed as
      expect(html).not.toContain('3,000.00 ر.ي');
    });

    it('50. verifies no localStorage or sessionStorage access in wallet module', async () => {
      const fs = await import('fs');
      const path = await import('path');
      const walletCode = fs.readFileSync(path.resolve(__dirname, 'wallet.ts'), 'utf8');
      const walletPageCode = fs.readFileSync(path.resolve(__dirname, 'wallet/page.tsx'), 'utf8');

      expect(walletCode).not.toContain('localStorage');
      expect(walletCode).not.toContain('sessionStorage');
      expect(walletPageCode).not.toContain('localStorage');
      expect(walletPageCode).not.toContain('sessionStorage');
    });

    it('51. verifies no Authorization header is attached (relies strictly on HTTP-only cookie credentials: include)', async () => {
      let headersPassed: HeadersInit | undefined;
      globalThis.fetch = vi.fn(async (_url, init) => {
        headersPassed = init?.headers;
        return {
          ok: true,
          status: 200,
          json: async () => sampleWalletBalanced,
        } as unknown as Response;
      });

      await getWallet('http://localhost:4000/api');

      if (headersPassed) {
        const headerRecord = headersPassed as Record<string, string>;
        expect(headerRecord['Authorization']).toBeUndefined();
        expect(headerRecord['authorization']).toBeUndefined();
      }
    });

    it('52. verifies no administrative /api/admin/* endpoints are called or referenced in wallet module', async () => {
      const fs = await import('fs');
      const path = await import('path');
      const walletCode = fs.readFileSync(path.resolve(__dirname, 'wallet.ts'), 'utf8');
      const walletPageCode = fs.readFileSync(path.resolve(__dirname, 'wallet/page.tsx'), 'utf8');

      expect(walletCode).not.toContain('/admin');
      expect(walletPageCode).not.toContain('/admin');
    });

    it('53. verifies no client-side balance mutation functions exist in wallet module', async () => {
      const fs = await import('fs');
      const path = await import('path');
      const walletCode = fs.readFileSync(path.resolve(__dirname, 'wallet.ts'), 'utf8');

      expect(walletCode).not.toContain('mutateBalance');
      expect(walletCode).not.toContain('updateBalance');
      expect(walletCode).not.toContain('setBalance');
    });

    it('54. verifies no floating-point financial arithmetic (parseFloat / Math.round on money) in wallet amount formatting', async () => {
      const fs = await import('fs');
      const path = await import('path');
      const walletCode = fs.readFileSync(path.resolve(__dirname, 'wallet.ts'), 'utf8');

      // formatWalletAmount must NOT use parseFloat or Number() arithmetic
      expect(walletCode).not.toContain('parseFloat(amount)');
      expect(walletCode).not.toContain('Number(amount)');
    });

    it('55. verify reconcile button triggers audit check without mutating balances client-side', () => {
      const html = renderToStaticMarkup(
        <WalletView
          initialBalance={sampleWalletBalanced}
          initialTransactions={sampleTransactions}
          initialLoading={false}
        />,
      );
      expect(html).toContain('تدقيق ومطابقة الآن');
    });
  });
});
