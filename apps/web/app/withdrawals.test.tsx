import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  WithdrawalRecord,
  WithdrawalMethod,
  WithdrawalStatus,
  WithdrawalError,
  formatWithdrawalAmount,
  getWithdrawalMethodLabel,
  getWithdrawalStatusLabel,
  getWithdrawalStatusBadgeClass,
  decimalToCents,
  sanitizePayoutDetails,
  validateWithdrawalRequest,
  validateWithdrawalRecord,
  validateWithdrawalList,
  createWithdrawal,
  listWithdrawals,
  getWithdrawal,
} from './withdrawals';
import { WithdrawalsView } from './withdrawals-view';
import { WalletView } from './wallet-view';

const sampleWithdrawalPending: WithdrawalRecord = {
  id: 'wd-uuid-1',
  withdrawalNumber: 'WD-2026-000101',
  userId: 'usr-100',
  amount: '15000.00',
  currency: 'YER',
  fee: '0.00',
  netAmount: '15000.00',
  method: 'BANK_TRANSFER',
  payoutDetailsSnapshot: {
    bankName: 'بنك الكريمي للتمويل الأصغر الإسلامي',
    accountHolderName: 'أحمد محمد علي',
    accountNumber: '123456789',
  },
  status: 'PENDING',
  idempotencyKey: 'idemp-key-101',
  requestedAt: '2026-02-01T10:00:00Z',
  approvedAt: null,
  rejectedAt: null,
  transferredAt: null,
  failedAt: null,
  transferReference: null,
  failureReason: null,
  rejectionReason: null,
};

const sampleWithdrawalTransferred: WithdrawalRecord = {
  id: 'wd-uuid-2',
  withdrawalNumber: 'WD-2026-000102',
  userId: 'usr-100',
  amount: '25000.00',
  currency: 'YER',
  fee: '0.00',
  netAmount: '25000.00',
  method: 'EXCHANGE',
  payoutDetailsSnapshot: {
    providerName: 'شبكة النجم للحوالات',
    recipientName: 'خالد صالح أحمد',
    recipientPhoneOrReference: '+967711223344',
  },
  status: 'TRANSFERRED',
  idempotencyKey: 'idemp-key-102',
  requestedAt: '2026-02-02T11:00:00Z',
  approvedAt: '2026-02-02T12:00:00Z',
  rejectedAt: null,
  transferredAt: '2026-02-02T13:00:00Z',
  failedAt: null,
  transferReference: 'TX-NAJM-889900',
  failureReason: null,
  rejectionReason: null,
};

const sampleWithdrawalRejected: WithdrawalRecord = {
  id: 'wd-uuid-3',
  withdrawalNumber: 'WD-2026-000103',
  userId: 'usr-100',
  amount: '10000.00',
  currency: 'YER',
  fee: '0.00',
  netAmount: '10000.00',
  method: 'E_WALLET',
  payoutDetailsSnapshot: {
    walletProvider: 'كريمي جوال',
    accountNumber: '+967700000001',
    recipientName: 'سعيد عبد الله',
  },
  status: 'REJECTED',
  idempotencyKey: 'idemp-key-103',
  requestedAt: '2026-02-03T14:00:00Z',
  approvedAt: null,
  rejectedAt: '2026-02-03T15:00:00Z',
  transferredAt: null,
  failedAt: null,
  transferReference: null,
  failureReason: null,
  rejectionReason: 'رقم حساب المحفظة غير مطابق لاسم المستفيد',
};

const sampleWithdrawalFailed: WithdrawalRecord = {
  id: 'wd-uuid-4',
  withdrawalNumber: 'WD-2026-000104',
  userId: 'usr-100',
  amount: '12000.00',
  currency: 'YER',
  fee: '0.00',
  netAmount: '12000.00',
  method: 'BANK_TRANSFER',
  payoutDetailsSnapshot: {
    bankName: 'بنك التضامن',
    accountHolderName: 'سعيد سالم',
    accountNumber: '998877',
  },
  status: 'FAILED',
  idempotencyKey: 'idemp-key-104',
  requestedAt: '2026-02-04T16:00:00Z',
  approvedAt: '2026-02-04T16:30:00Z',
  rejectedAt: null,
  transferredAt: null,
  failedAt: '2026-02-04T17:00:00Z',
  transferReference: null,
  failureReason: 'خطأ تقني في بوابة التحويل المصرفي',
  rejectionReason: null,
};

describe('INT-003-F — User Web Withdrawals Integration', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  // =========================================================================
  // 1. Validation & Payout Details (Unit Tests)
  // =========================================================================
  describe('1. Validation & Payout Details', () => {
    it('1. validates a compliant WithdrawalRecord object', () => {
      const valid = validateWithdrawalRecord(sampleWithdrawalPending);
      expect(valid.id).toBe('wd-uuid-1');
      expect(valid.withdrawalNumber).toBe('WD-2026-000101');
      expect(valid.userId).toBe('usr-100');
      expect(valid.amount).toBe('15000.00');
      expect(valid.currency).toBe('YER');
      expect(valid.method).toBe('BANK_TRANSFER');
      expect(valid.status).toBe('PENDING');
    });

    it('2. throws WithdrawalError(400) when withdrawal data is null or not an object', () => {
      expect(() => validateWithdrawalRecord(null)).toThrow(WithdrawalError);
      expect(() => validateWithdrawalRecord('invalid')).toThrow(WithdrawalError);
      expect(() => validateWithdrawalRecord(42)).toThrow(WithdrawalError);
    });

    it('3. throws WithdrawalError(400) when id or withdrawalNumber or userId is missing/empty', () => {
      expect(() =>
        validateWithdrawalRecord({ ...sampleWithdrawalPending, id: '' }),
      ).toThrow('معرف طلب السحب id غير صالح');
      expect(() =>
        validateWithdrawalRecord({ ...sampleWithdrawalPending, withdrawalNumber: '   ' }),
      ).toThrow('رقم طلب السحب withdrawalNumber غير صالح');
      expect(() =>
        validateWithdrawalRecord({ ...sampleWithdrawalPending, userId: '' }),
      ).toThrow('معرف المستخدم userId غير صالح');
    });

    it('4. throws WithdrawalError(400) when currency is not YER', () => {
      expect(() =>
        validateWithdrawalRecord({ ...sampleWithdrawalPending, currency: 'USD' as any }),
      ).toThrow('عملة السحب غير مدعومة');
      expect(() =>
        validateWithdrawalRecord({ ...sampleWithdrawalPending, currency: 'SAR' as any }),
      ).toThrow('عملة السحب غير مدعومة');
    });

    it('5. throws WithdrawalError(400) when amount is not a valid positive decimal string', () => {
      expect(() =>
        validateWithdrawalRecord({ ...sampleWithdrawalPending, amount: 'invalid' }),
      ).toThrow('مبلغ السحب amount غير صالح');
      expect(() =>
        validateWithdrawalRecord({ ...sampleWithdrawalPending, amount: '-1000' }),
      ).toThrow('مبلغ السحب amount غير صالح');
    });

    it('6. throws WithdrawalError(400) when method is invalid', () => {
      expect(() =>
        validateWithdrawalRecord({ ...sampleWithdrawalPending, method: 'BITCOIN' as any }),
      ).toThrow('طريقة السحب method غير صالحة');
    });

    it('7. throws WithdrawalError(400) when status is invalid', () => {
      expect(() =>
        validateWithdrawalRecord({ ...sampleWithdrawalPending, status: 'UNKNOWN' as any }),
      ).toThrow('حالة طلب السحب status غير صالحة');
    });

    it('8. validateWithdrawalList handles valid arrays and empty arrays', () => {
      const list = validateWithdrawalList([sampleWithdrawalPending, sampleWithdrawalTransferred]);
      expect(list).toHaveLength(2);

      const empty = validateWithdrawalList([]);
      expect(empty).toEqual([]);
    });

    it('9. validateWithdrawalList throws when input is not an array or has invalid items', () => {
      expect(() => validateWithdrawalList({ items: [] })).toThrow(
        'استجابة قائمة طلبات السحب غير صالحة (ليست مصفوفة)',
      );
      expect(() => validateWithdrawalList([sampleWithdrawalPending, { invalid: true }])).toThrow(
        WithdrawalError,
      );
    });

    it('10. sanitizePayoutDetails accepts valid BANK_TRANSFER fields', () => {
      const res = sanitizePayoutDetails('BANK_TRANSFER', {
        bankName: 'بنك الكريمي',
        accountHolderName: 'أحمد علي',
        accountNumber: '112233',
      });
      expect(res.bankName).toBe('بنك الكريمي');
      expect(res.accountHolderName).toBe('أحمد علي');
      expect(res.accountNumber).toBe('112233');
    });

    it('11. sanitizePayoutDetails throws when required BANK_TRANSFER fields are missing', () => {
      expect(() =>
        sanitizePayoutDetails('BANK_TRANSFER', {
          bankName: '',
          accountHolderName: 'أحمد',
          accountNumber: '123',
        }),
      ).toThrow('اسم البنك مطلوب للتحويل البنكي');

      expect(() =>
        sanitizePayoutDetails('BANK_TRANSFER', {
          bankName: 'بنك',
          accountHolderName: '',
          accountNumber: '123',
        }),
      ).toThrow('اسم صاحب الحساب مطلوب للتحويل البنكي');

      expect(() =>
        sanitizePayoutDetails('BANK_TRANSFER', {
          bankName: 'بنك',
          accountHolderName: 'أحمد',
          accountNumber: '',
        }),
      ).toThrow('رقم الحساب مطلوب للتحويل البنكي');
    });

    it('12. sanitizePayoutDetails accepts valid EXCHANGE fields', () => {
      const res = sanitizePayoutDetails('EXCHANGE', {
        providerName: 'النجم',
        recipientName: 'خالد محمد',
        recipientPhoneOrReference: '+967711223344',
      });
      expect(res.providerName).toBe('النجم');
      expect(res.recipientName).toBe('خالد محمد');
      expect(res.recipientPhoneOrReference).toBe('+967711223344');
    });

    it('13. sanitizePayoutDetails throws when required EXCHANGE fields are missing', () => {
      expect(() =>
        sanitizePayoutDetails('EXCHANGE', {
          providerName: '',
          recipientName: 'خالد',
          recipientPhoneOrReference: '+967711',
        }),
      ).toThrow('اسم شبكة / شركة الصرافة مطلوب');

      expect(() =>
        sanitizePayoutDetails('EXCHANGE', {
          providerName: 'النجم',
          recipientName: '',
          recipientPhoneOrReference: '+967711',
        }),
      ).toThrow('اسم المستفيد الرباعي مطلوب');

      expect(() =>
        sanitizePayoutDetails('EXCHANGE', {
          providerName: 'النجم',
          recipientName: 'خالد',
          recipientPhoneOrReference: '',
        }),
      ).toThrow('رقم هاتف المستفيد أو رقم الهوية مطلوب');
    });

    it('14. sanitizePayoutDetails accepts valid E_WALLET fields', () => {
      const res = sanitizePayoutDetails('E_WALLET', {
        walletProvider: 'فلوسك',
        accountNumber: '+967770000000',
        recipientName: 'سعيد عبد الله',
      });
      expect(res.walletProvider).toBe('فلوسك');
      expect(res.accountNumber).toBe('+967770000000');
      expect(res.recipientName).toBe('سعيد عبد الله');
    });

    it('15. sanitizePayoutDetails throws when required E_WALLET fields are missing', () => {
      expect(() =>
        sanitizePayoutDetails('E_WALLET', {
          walletProvider: '',
          accountNumber: '7700',
          recipientName: 'سعيد',
        }),
      ).toThrow('اسم مزود المحفظة الإلكترونية مطلوب');

      expect(() =>
        sanitizePayoutDetails('E_WALLET', {
          walletProvider: 'كاش',
          accountNumber: '',
          recipientName: 'سعيد',
        }),
      ).toThrow('رقم حساب المحفظة أو رقم الهاتف مطلوب');

      expect(() =>
        sanitizePayoutDetails('E_WALLET', {
          walletProvider: 'كاش',
          accountNumber: '7700',
          recipientName: '',
        }),
      ).toThrow('اسم المستفيد من المحفظة مطلوب');
    });

    it('16. sanitizePayoutDetails strictly strips extra irrelevant fields', () => {
      const res = sanitizePayoutDetails('BANK_TRANSFER', {
        bankName: 'بنك اليمن',
        accountHolderName: 'محمد صالح',
        accountNumber: '556677',
        irrelevantSecret: 'secret-123',
        walletProvider: 'should-not-exist',
        balance: '999999',
      });
      expect(Object.keys(res)).toEqual(['bankName', 'accountHolderName', 'accountNumber']);
      expect((res as any).irrelevantSecret).toBeUndefined();
      expect((res as any).balance).toBeUndefined();
    });

    it('17. validateWithdrawalRequest rejects zero amount', () => {
      expect(() =>
        validateWithdrawalRequest({
          amount: '0.00',
          method: 'BANK_TRANSFER',
          payoutDetails: { bankName: 'B', accountHolderName: 'A', accountNumber: '1' },
        }),
      ).toThrow('مبلغ السحب يجب أن يكون أكبر من صفر');
    });

    it('18. validateWithdrawalRequest rejects negative amount', () => {
      expect(() =>
        validateWithdrawalRequest({
          amount: '-500.00',
          method: 'BANK_TRANSFER',
          payoutDetails: { bankName: 'B', accountHolderName: 'A', accountNumber: '1' },
        }),
      ).toThrow('المبلغ يجب أن يكون رقماً موجباً');
    });

    it('19. validateWithdrawalRequest rejects amount below minimum 10,000 YER', () => {
      expect(() =>
        validateWithdrawalRequest({
          amount: '9999.99',
          method: 'BANK_TRANSFER',
          payoutDetails: { bankName: 'B', accountHolderName: 'A', accountNumber: '1' },
        }),
      ).toThrow('الحد الأدنى لطلب السحب هو 10,000.00 ر.ي');
    });

    it('20. validateWithdrawalRequest accepts exact minimum 10000.00 and 10000.01', () => {
      const min = validateWithdrawalRequest({
        amount: '10000.00',
        method: 'BANK_TRANSFER',
        payoutDetails: { bankName: 'B', accountHolderName: 'A', accountNumber: '1' },
      });
      expect(min.amount).toBe('10000.00');

      const aboveMin = validateWithdrawalRequest({
        amount: '10000.01',
        method: 'BANK_TRANSFER',
        payoutDetails: { bankName: 'B', accountHolderName: 'A', accountNumber: '1' },
      });
      expect(aboveMin.amount).toBe('10000.01');
    });

    it('21. validateWithdrawalRequest rejects amounts with more than 2 decimal digits', () => {
      expect(() =>
        validateWithdrawalRequest({
          amount: '10000.123',
          method: 'BANK_TRANSFER',
          payoutDetails: { bankName: 'B', accountHolderName: 'A', accountNumber: '1' },
        }),
      ).toThrow('بحد أقصى منزلتين عشريتين');
    });
  });

  // =========================================================================
  // 2. Financial Formatting & Integrity
  // =========================================================================
  describe('2. Financial Formatting & Integrity', () => {
    it('22. formats zero amount safely as 0.00 ر.ي', () => {
      expect(formatWithdrawalAmount('0.00')).toBe('0.00 ر.ي');
      expect(formatWithdrawalAmount('0')).toBe('0 ر.ي');
    });

    it('23. formats exact minimum amount 10000.00 correctly with thousands separator', () => {
      expect(formatWithdrawalAmount('10000.00')).toBe('10,000.00 ر.ي');
    });

    it('24. formats boundary amount 10000.01 without floating-point distortion', () => {
      expect(formatWithdrawalAmount('10000.01')).toBe('10,000.01 ر.ي');
    });

    it('25. formats large amounts like 123456789.12 without IEEE-754 precision loss', () => {
      expect(formatWithdrawalAmount('123456789.12')).toBe('123,456,789.12 ر.ي');
    });

    it('26. handles null, undefined, empty string without NaN or Infinity', () => {
      expect(formatWithdrawalAmount(null)).toBe('0.00 ر.ي');
      expect(formatWithdrawalAmount(undefined)).toBe('0.00 ر.ي');
      expect(formatWithdrawalAmount('')).toBe('0.00 ر.ي');
      expect(formatWithdrawalAmount(null)).not.toContain('NaN');
      expect(formatWithdrawalAmount(null)).not.toContain('Infinity');
    });

    it('27. provides correct Arabic label and badge class for all 5 statuses', () => {
      expect(getWithdrawalStatusLabel('PENDING')).toBe('قيد المراجعة');
      expect(getWithdrawalStatusBadgeClass('PENDING')).toBe('badge-withdrawal-pending');

      expect(getWithdrawalStatusLabel('APPROVED')).toBe('تمت الموافقة');
      expect(getWithdrawalStatusBadgeClass('APPROVED')).toBe('badge-withdrawal-approved');

      expect(getWithdrawalStatusLabel('TRANSFERRED')).toBe('تم التحويل');
      expect(getWithdrawalStatusBadgeClass('TRANSFERRED')).toBe('badge-withdrawal-transferred');

      expect(getWithdrawalStatusLabel('REJECTED')).toBe('مرفوض');
      expect(getWithdrawalStatusBadgeClass('REJECTED')).toBe('badge-withdrawal-rejected');

      expect(getWithdrawalStatusLabel('FAILED')).toBe('فشل التحويل');
      expect(getWithdrawalStatusBadgeClass('FAILED')).toBe('badge-withdrawal-failed');
    });

    it('28. provides correct Arabic label for all 3 methods', () => {
      expect(getWithdrawalMethodLabel('BANK_TRANSFER')).toBe('تحويل بنكي');
      expect(getWithdrawalMethodLabel('EXCHANGE')).toBe('شبكة صرافة');
      expect(getWithdrawalMethodLabel('E_WALLET')).toBe('محفظة إلكترونية');
    });
  });

  // =========================================================================
  // 3. Withdrawal API Client
  // =========================================================================
  describe('3. Withdrawal API Client', () => {
    it('29. createWithdrawal calls POST /api/withdrawals with credentials: include', async () => {
      let capturedUrl = '';
      let capturedInit: RequestInit | undefined;

      globalThis.fetch = vi.fn(async (input, init) => {
        capturedUrl = String(input);
        capturedInit = init;
        return {
          ok: true,
          status: 201,
          json: async () => sampleWithdrawalPending,
        } as unknown as Response;
      });

      const res = await createWithdrawal(
        {
          amount: '15000.00',
          method: 'BANK_TRANSFER',
          payoutDetails: {
            bankName: 'بنك الكريمي',
            accountHolderName: 'أحمد',
            accountNumber: '123',
          },
        },
        'custom-key-1',
        'http://localhost:4000/api',
      );

      expect(capturedUrl).toBe('http://localhost:4000/api/withdrawals');
      expect(capturedInit?.credentials).toBe('include');
      expect(capturedInit?.method).toBe('POST');
      expect(res.withdrawalNumber).toBe('WD-2026-000101');
    });

    it('30. createWithdrawal sends idempotency-key header', async () => {
      let headersPassed: HeadersInit | undefined;

      globalThis.fetch = vi.fn(async (_url, init) => {
        headersPassed = init?.headers;
        return {
          ok: true,
          status: 201,
          json: async () => sampleWithdrawalPending,
        } as unknown as Response;
      });

      await createWithdrawal(
        {
          amount: '15000.00',
          method: 'BANK_TRANSFER',
          payoutDetails: {
            bankName: 'بنك الكريمي',
            accountHolderName: 'أحمد',
            accountNumber: '123',
          },
        },
        'idemp-abc-999',
        'http://localhost:4000/api',
      );

      const headerRecord = headersPassed as Record<string, string>;
      expect(headerRecord['idempotency-key']).toBe('idemp-abc-999');
    });

    it('31. createWithdrawal does NOT send userId, balance, commission, fee, or currency', async () => {
      let bodySent: any;

      globalThis.fetch = vi.fn(async (_url, init) => {
        bodySent = JSON.parse(String(init?.body));
        return {
          ok: true,
          status: 201,
          json: async () => sampleWithdrawalPending,
        } as unknown as Response;
      });

      await createWithdrawal(
        {
          amount: '15000.00',
          method: 'BANK_TRANSFER',
          payoutDetails: {
            bankName: 'بنك الكريمي',
            accountHolderName: 'أحمد',
            accountNumber: '123',
          },
        },
        undefined,
        'http://localhost:4000/api',
      );

      expect(bodySent.userId).toBeUndefined();
      expect(bodySent.balance).toBeUndefined();
      expect(bodySent.commission).toBeUndefined();
      expect(bodySent.fee).toBeUndefined();
      expect(bodySent.currency).toBeUndefined();
      expect(bodySent.amount).toBe('15000.00');
      expect(bodySent.method).toBe('BANK_TRANSFER');
    });

    it('32. createWithdrawal throws WithdrawalError(401) on 401 response', async () => {
      globalThis.fetch = vi.fn(async () => {
        return {
          ok: false,
          status: 401,
          json: async () => ({ message: 'Unauthorized' }),
        } as unknown as Response;
      });

      await expect(
        createWithdrawal(
          {
            amount: '15000.00',
            method: 'BANK_TRANSFER',
            payoutDetails: { bankName: 'B', accountHolderName: 'A', accountNumber: '1' },
          },
          undefined,
          'http://localhost:4000/api',
        ),
      ).rejects.toThrow(WithdrawalError);
    });

    it('33. createWithdrawal throws WithdrawalError(403) on 403 response', async () => {
      globalThis.fetch = vi.fn(async () => {
        return {
          ok: false,
          status: 403,
          json: async () => ({ message: 'Forbidden' }),
        } as unknown as Response;
      });

      try {
        await createWithdrawal(
          {
            amount: '15000.00',
            method: 'BANK_TRANSFER',
            payoutDetails: { bankName: 'B', accountHolderName: 'A', accountNumber: '1' },
          },
          undefined,
          'http://localhost:4000/api',
        );
      } catch (err) {
        expect((err as WithdrawalError).statusCode).toBe(403);
      }
    });

    it('34. createWithdrawal throws WithdrawalError(400) on 400 bad request', async () => {
      globalThis.fetch = vi.fn(async () => {
        return {
          ok: false,
          status: 400,
          json: async () => ({ message: 'Insufficient available balance' }),
        } as unknown as Response;
      });

      await expect(
        createWithdrawal(
          {
            amount: '15000.00',
            method: 'BANK_TRANSFER',
            payoutDetails: { bankName: 'B', accountHolderName: 'A', accountNumber: '1' },
          },
          undefined,
          'http://localhost:4000/api',
        ),
      ).rejects.toThrow('Insufficient available balance');
    });

    it('35. createWithdrawal throws WithdrawalError(409) on 409 conflict', async () => {
      globalThis.fetch = vi.fn(async () => {
        return {
          ok: false,
          status: 409,
          json: async () => ({ message: 'Conflict' }),
        } as unknown as Response;
      });

      try {
        await createWithdrawal(
          {
            amount: '15000.00',
            method: 'BANK_TRANSFER',
            payoutDetails: { bankName: 'B', accountHolderName: 'A', accountNumber: '1' },
          },
          undefined,
          'http://localhost:4000/api',
        );
      } catch (err) {
        expect((err as WithdrawalError).statusCode).toBe(409);
      }
    });

    it('36. createWithdrawal throws WithdrawalError(500) on 500 server error', async () => {
      globalThis.fetch = vi.fn(async () => {
        return {
          ok: false,
          status: 500,
          json: async () => ({ message: 'Internal Server Error' }),
        } as unknown as Response;
      });

      await expect(
        createWithdrawal(
          {
            amount: '15000.00',
            method: 'BANK_TRANSFER',
            payoutDetails: { bankName: 'B', accountHolderName: 'A', accountNumber: '1' },
          },
          undefined,
          'http://localhost:4000/api',
        ),
      ).rejects.toThrow(WithdrawalError);
    });

    it('37. createWithdrawal throws when backend returns malformed payload', async () => {
      globalThis.fetch = vi.fn(async () => {
        return {
          ok: true,
          status: 201,
          json: async () => ({ malformed: true }),
        } as unknown as Response;
      });

      await expect(
        createWithdrawal(
          {
            amount: '15000.00',
            method: 'BANK_TRANSFER',
            payoutDetails: { bankName: 'B', accountHolderName: 'A', accountNumber: '1' },
          },
          undefined,
          'http://localhost:4000/api',
        ),
      ).rejects.toThrow(WithdrawalError);
    });

    it('38. listWithdrawals calls GET /api/withdrawals with credentials: include', async () => {
      let capturedUrl = '';
      let capturedInit: RequestInit | undefined;

      globalThis.fetch = vi.fn(async (input, init) => {
        capturedUrl = String(input);
        capturedInit = init;
        return {
          ok: true,
          status: 200,
          json: async () => [sampleWithdrawalPending, sampleWithdrawalTransferred],
        } as unknown as Response;
      });

      const list = await listWithdrawals('http://localhost:4000/api');

      expect(capturedUrl).toBe('http://localhost:4000/api/withdrawals');
      expect(capturedInit?.credentials).toBe('include');
      expect(capturedInit?.method).toBe('GET');
      expect(list).toHaveLength(2);
    });

    it('39. listWithdrawals returns empty array when user has no withdrawals', async () => {
      globalThis.fetch = vi.fn(async () => {
        return {
          ok: true,
          status: 200,
          json: async () => [],
        } as unknown as Response;
      });

      const list = await listWithdrawals('http://localhost:4000/api');
      expect(list).toEqual([]);
    });

    it('40. listWithdrawals throws on 401 response', async () => {
      globalThis.fetch = vi.fn(async () => {
        return {
          ok: false,
          status: 401,
          json: async () => ({ message: 'Unauthorized' }),
        } as unknown as Response;
      });

      await expect(listWithdrawals('http://localhost:4000/api')).rejects.toThrow(WithdrawalError);
    });

    it('41. getWithdrawal calls GET /api/withdrawals/:id with credentials: include', async () => {
      let capturedUrl = '';

      globalThis.fetch = vi.fn(async (input) => {
        capturedUrl = String(input);
        return {
          ok: true,
          status: 200,
          json: async () => sampleWithdrawalPending,
        } as unknown as Response;
      });

      const item = await getWithdrawal('wd-uuid-1', 'http://localhost:4000/api');
      expect(capturedUrl).toBe('http://localhost:4000/api/withdrawals/wd-uuid-1');
      expect(item.id).toBe('wd-uuid-1');
    });

    it('42. getWithdrawal throws 404 when withdrawal is not found', async () => {
      globalThis.fetch = vi.fn(async () => {
        return {
          ok: false,
          status: 404,
          json: async () => ({ message: 'Withdrawal not found' }),
        } as unknown as Response;
      });

      try {
        await getWithdrawal('unknown-id', 'http://localhost:4000/api');
      } catch (err) {
        expect((err as WithdrawalError).statusCode).toBe(404);
        expect((err as WithdrawalError).message).toContain('غير موجود');
      }
    });
  });

  // =========================================================================
  // 4. Withdrawals Page UI
  // =========================================================================
  describe('4. Withdrawals Page UI', () => {
    it('43. renders loading state with Arabic spinner and text', () => {
      const html = renderToStaticMarkup(<WithdrawalsView initialLoading={true} />);
      expect(html).toContain('جارٍ تحميل بيانات السحب…');
      expect(html).toContain('spinner');
      expect(html).toContain('dir="rtl"');
    });

    it('44. renders 401 unauthorized state with prompt and direct link to /login', () => {
      const html = renderToStaticMarkup(
        <WithdrawalsView initialLoading={false} initialUnauthorized={true} />,
      );
      expect(html).toContain('يجب تسجيل الدخول لتقديم ومتابعة طلبات السحب');
      expect(html).toContain('href="/login"');
      expect(html).toContain('الانتقال إلى صفحة تسجيل الدخول');
    });

    it('45. renders 403 forbidden state with clear message', () => {
      const html = renderToStaticMarkup(
        <WithdrawalsView initialLoading={false} initialForbidden={true} />,
      );
      expect(html).toContain('ليس لديك صلاحية لعرض أو إنشاء طلبات السحب');
      expect(html).toContain('العودة للرئيسية');
    });

    it('46. renders error state with retry button', () => {
      const html = renderToStaticMarkup(
        <WithdrawalsView
          initialLoading={false}
          initialError="فشل الاتصال بالخادم. يرجى المحاولة لاحقاً."
        />,
      );
      expect(html).toContain('فشل الاتصال بالخادم');
      expect(html).toContain('إعادة المحاولة');
      expect(html).toContain('العودة للرئيسية');
    });

    it('47. renders current available balance when wallet prop is provided', () => {
      const sampleWallet = {
        userId: 'usr-100',
        currency: 'YER' as const,
        availableBalance: '45000.00',
        ledgerDerivedBalance: '45000.00',
        reconciled: true,
      };
      const html = renderToStaticMarkup(
        <WithdrawalsView
          initialLoading={false}
          initialWallet={sampleWallet}
          initialWithdrawals={[]}
        />,
      );
      expect(html).toContain('رصيدك المتاح الحالي في المحفظة:');
      expect(html).toContain('45,000.00 ر.ي');
    });

    it('48. renders withdrawal form with amount input, method selector, and dynamic payout fields', () => {
      const html = renderToStaticMarkup(
        <WithdrawalsView initialLoading={false} initialWithdrawals={[]} />,
      );
      expect(html).toContain('طلب سحب جديد');
      expect(html).toContain('المبلغ المطلوب سحبه (بالريال اليمني YER):');
      expect(html).toContain('طريقة استلام المبلغ:');
      expect(html).toContain('تحويل بنكي');
      expect(html).toContain('شبكة صرافة');
      expect(html).toContain('محفظة إلكترونية');
      expect(html).toContain('تأكيد وإرسال طلب السحب');
    });

    it('49. renders BANK_TRANSFER payout fields by default', () => {
      const html = renderToStaticMarkup(
        <WithdrawalsView initialLoading={false} initialWithdrawals={[]} />,
      );
      expect(html).toContain('اسم البنك:');
      expect(html).toContain('اسم صاحب الحساب الرباعي:');
      expect(html).toContain('رقم الحساب البنكي / الآيبان:');
    });

    it('50. renders empty state when user has no previous withdrawals', () => {
      const html = renderToStaticMarkup(
        <WithdrawalsView initialLoading={false} initialWithdrawals={[]} />,
      );
      expect(html).toContain('لا توجد طلبات سحب سابقة حتى الآن.');
      expect(html).toContain('عند تقديم طلب سحب جديد، سيتم توثيقه هنا لمتابعة اعتماده والتحويل.');
    });

    it('51. renders previous withdrawals table with withdrawal numbers, methods, amounts, and status badges', () => {
      const html = renderToStaticMarkup(
        <WithdrawalsView
          initialLoading={false}
          initialWithdrawals={[sampleWithdrawalPending, sampleWithdrawalTransferred]}
        />,
      );
      expect(html).toContain('سجل طلبات السحب');
      expect(html).toContain('إجمالي الطلبات: 2');
      expect(html).toContain('WD-2026-000101');
      expect(html).toContain('15,000.00 ر.ي');
      expect(html).toContain('تحويل بنكي');
      expect(html).toContain('قيد المراجعة');
      expect(html).toContain('WD-2026-000102');
      expect(html).toContain('25,000.00 ر.ي');
      expect(html).toContain('شبكة صرافة');
      expect(html).toContain('تم التحويل');
    });

    it('52. renders PENDING badge with badge-withdrawal-pending class', () => {
      const html = renderToStaticMarkup(
        <WithdrawalsView
          initialLoading={false}
          initialWithdrawals={[sampleWithdrawalPending]}
        />,
      );
      expect(html).toContain('badge-withdrawal-pending');
      expect(html).toContain('قيد المراجعة');
    });

    it('53. renders TRANSFERRED, REJECTED, and FAILED states with references and rejection reasons', () => {
      const html = renderToStaticMarkup(
        <WithdrawalsView
          initialLoading={false}
          initialWithdrawals={[
            sampleWithdrawalTransferred,
            sampleWithdrawalRejected,
            sampleWithdrawalFailed,
          ]}
        />,
      );
      expect(html).toContain('badge-withdrawal-transferred');
      expect(html).toContain('TX-NAJM-889900');

      expect(html).toContain('badge-withdrawal-rejected');
      expect(html).toContain('رقم حساب المحفظة غير مطابق لاسم المستفيد');

      expect(html).toContain('badge-withdrawal-failed');
      expect(html).toContain('خطأ تقني في بوابة التحويل المصرفي');
    });

    it('54. displays navigation link to home and wallet', () => {
      const html = renderToStaticMarkup(
        <WithdrawalsView initialLoading={false} initialWithdrawals={[]} />,
      );
      expect(html).toContain('href="/"');
      expect(html).toContain('→ العودة إلى الرئيسية');
      expect(html).toContain('href="/wallet"');
      expect(html).toContain('المحفظة');
    });
  });

  // =========================================================================
  // 5. Security & Financial Integrity
  // =========================================================================
  describe('5. Security & Financial Integrity', () => {
    it('55. verifies no localStorage or sessionStorage access in withdrawals module', async () => {
      const fs = await import('fs');
      const path = await import('path');
      const withdrawalsCode = fs.readFileSync(path.resolve(__dirname, 'withdrawals.ts'), 'utf8');
      const withdrawalsPageCode = fs.readFileSync(
        path.resolve(__dirname, 'withdrawals/page.tsx'),
        'utf8',
      );

      expect(withdrawalsCode).not.toContain('localStorage');
      expect(withdrawalsCode).not.toContain('sessionStorage');
      expect(withdrawalsPageCode).not.toContain('localStorage');
      expect(withdrawalsPageCode).not.toContain('sessionStorage');
    });

    it('56. verifies no Authorization header is attached (relies strictly on HTTP-only cookie credentials: include)', async () => {
      let headersPassed: HeadersInit | undefined;
      globalThis.fetch = vi.fn(async (_url, init) => {
        headersPassed = init?.headers;
        return {
          ok: true,
          status: 200,
          json: async () => [],
        } as unknown as Response;
      });

      await listWithdrawals('http://localhost:4000/api');

      if (headersPassed) {
        const headerRecord = headersPassed as Record<string, string>;
        expect(headerRecord['Authorization']).toBeUndefined();
        expect(headerRecord['authorization']).toBeUndefined();
      }
    });

    it('57. verifies no administrative /api/admin/* endpoints are called or referenced in withdrawals module', async () => {
      const fs = await import('fs');
      const path = await import('path');
      const withdrawalsCode = fs.readFileSync(path.resolve(__dirname, 'withdrawals.ts'), 'utf8');
      const withdrawalsPageCode = fs.readFileSync(
        path.resolve(__dirname, 'withdrawals/page.tsx'),
        'utf8',
      );

      expect(withdrawalsCode).not.toContain('/admin');
      expect(withdrawalsPageCode).not.toContain('/admin');
    });

    it('58. verifies no client-side balance mutation functions exist in withdrawals module', async () => {
      const fs = await import('fs');
      const path = await import('path');
      const withdrawalsCode = fs.readFileSync(path.resolve(__dirname, 'withdrawals.ts'), 'utf8');

      expect(withdrawalsCode).not.toContain('mutateBalance');
      expect(withdrawalsCode).not.toContain('updateBalance');
      expect(withdrawalsCode).not.toContain('setBalance');
    });

    it('59. verifies wallet page contains link to /withdrawals for withdrawals flow without local balance deduction', () => {
      const sampleWallet = {
        userId: 'usr-100',
        currency: 'YER' as const,
        availableBalance: '50000.00',
        ledgerDerivedBalance: '50000.00',
        reconciled: true,
      };
      const html = renderToStaticMarkup(
        <WalletView
          initialBalance={sampleWallet}
          initialTransactions={[]}
          initialLoading={false}
        />,
      );
      expect(html).toContain('href="/withdrawals"');
      expect(html).toContain('طلب سحب');
      expect(html).toContain('50,000.00 ر.ي');
    });
  });
});
