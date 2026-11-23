import { API_BASE, apiClient, AuthError } from './auth';

export interface WalletBalance {
  userId: string;
  currency: 'YER';
  availableBalance: string;
  ledgerDerivedBalance: string;
  reconciled: boolean;
}

export type LedgerEntryType = 'COMMISSION' | 'WITHDRAWAL' | 'ADJUSTMENT' | string;
export type LedgerDirection = 'CREDIT' | 'DEBIT';

export interface LedgerEntryRecord {
  id: string;
  userId: string;
  entryType: LedgerEntryType;
  direction: LedgerDirection;
  amount: string;
  currency: 'YER';
  referenceType: string;
  referenceId: string;
  commissionId?: string | null | undefined;
  withdrawalId?: string | null | undefined;
  adjustmentId?: string | null | undefined;
  description: string;
  createdAt: string;
}

export class WalletError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly details?: unknown | undefined,
  ) {
    super(message);
    this.name = 'WalletError';
  }
}

/**
 * Safe monetary formatting in YER without floating-point inaccuracies.
 * Preserves decimals and thousands separators without conversion to IEEE-754 Number.
 */
export function formatWalletAmount(amount: string | number | null | undefined): string {
  if (amount === null || amount === undefined || amount === '') return '0.00 ر.ي';
  const str = String(amount).trim();
  if (!str) return '0.00 ر.ي';
  const isNeg = str.startsWith('-');
  const clean = isNeg ? str.slice(1) : str;
  const parts = clean.split('.');
  const intPart = (parts[0] || '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const fracPart = parts.length > 1 ? parts[1] : undefined;
  const formatted = fracPart !== undefined ? `${intPart}.${fracPart}` : intPart;
  const sign = isNeg ? '-' : '';
  return `${sign}${formatted} ر.ي`;
}

export function getLedgerDirectionLabel(direction: LedgerDirection): string {
  switch (direction) {
    case 'CREDIT':
      return 'إضافة (+)';
    case 'DEBIT':
      return 'خصم (-)';
    default:
      return direction;
  }
}

export function getLedgerDirectionBadgeClass(direction: LedgerDirection): string {
  switch (direction) {
    case 'CREDIT':
      return 'badge-ledger-credit';
    case 'DEBIT':
      return 'badge-ledger-debit';
    default:
      return 'badge-default';
  }
}

export function getLedgerEntryTypeLabel(entryType: string): string {
  switch (entryType) {
    case 'COMMISSION':
      return 'عمولة إحالة';
    case 'WITHDRAWAL':
      return 'طلب سحب';
    case 'ADJUSTMENT':
      return 'تسوية يدوية';
    default:
      return entryType;
  }
}

/**
 * Validates that an incoming wallet balance object strictly adheres to the backend contract.
 */
export function validateWalletBalance(data: unknown): WalletBalance {
  if (!data || typeof data !== 'object') {
    throw new WalletError(400, 'بيانات المحفظة غير صالحة');
  }
  const obj = data as Record<string, unknown>;

  if (typeof obj.userId !== 'string' || !obj.userId.trim()) {
    throw new WalletError(400, 'معرف المستخدم userId غير صالح');
  }

  if (obj.currency !== 'YER') {
    throw new WalletError(400, `عملة المحفظة غير مدعومة: ${String(obj.currency)} (يجب أن تكون YER)`);
  }

  if (typeof obj.availableBalance !== 'string' || !/^-?\d+(\.\d{1,4})?$/.test(obj.availableBalance)) {
    throw new WalletError(400, 'الرصيد المتاح availableBalance غير صالح');
  }

  if (
    typeof obj.ledgerDerivedBalance !== 'string' ||
    !/^-?\d+(\.\d{1,4})?$/.test(obj.ledgerDerivedBalance)
  ) {
    throw new WalletError(400, 'رصيد الأستاذ ledgerDerivedBalance غير صالح');
  }

  if (typeof obj.reconciled !== 'boolean') {
    throw new WalletError(400, 'حالة المطابقة reconciled يجب أن تكون boolean');
  }

  return {
    userId: obj.userId,
    currency: 'YER',
    availableBalance: obj.availableBalance,
    ledgerDerivedBalance: obj.ledgerDerivedBalance,
    reconciled: obj.reconciled,
  };
}

/**
 * Validates that an incoming ledger entry record strictly adheres to the LedgerEntryRecord contract.
 */
export function validateLedgerEntryRecord(data: unknown): LedgerEntryRecord {
  if (!data || typeof data !== 'object') {
    throw new WalletError(400, 'بيانات قيد الأستاذ غير صالحة');
  }
  const obj = data as Record<string, unknown>;

  if (typeof obj.id !== 'string' || !obj.id.trim()) {
    throw new WalletError(400, 'معرف قيد الأستاذ id غير صالح');
  }

  if (typeof obj.userId !== 'string' || !obj.userId.trim()) {
    throw new WalletError(400, 'معرف المستخدم userId غير صالح');
  }

  if (typeof obj.entryType !== 'string' || !obj.entryType.trim()) {
    throw new WalletError(400, 'نوع القيد entryType غير صالح');
  }

  if (obj.direction !== 'CREDIT' && obj.direction !== 'DEBIT') {
    throw new WalletError(
      400,
      `اتجاه القيد direction غير صالح: ${String(obj.direction)} (يجب أن يكون CREDIT أو DEBIT)`,
    );
  }

  if (typeof obj.amount !== 'string' || !/^\d+(\.\d{1,4})?$/.test(obj.amount)) {
    throw new WalletError(400, 'مبلغ القيد amount غير صالح');
  }

  if (obj.currency !== 'YER') {
    throw new WalletError(400, `عملة القيد غير مدعومة: ${String(obj.currency)} (يجب أن تكون YER)`);
  }

  if (typeof obj.description !== 'string') {
    throw new WalletError(400, 'وصف القيد description غير صالح');
  }

  return {
    id: obj.id,
    userId: obj.userId,
    entryType: obj.entryType,
    direction: obj.direction,
    amount: obj.amount,
    currency: 'YER',
    referenceType: String(obj.referenceType ?? ''),
    referenceId: String(obj.referenceId ?? ''),
    commissionId: obj.commissionId ? String(obj.commissionId) : null,
    withdrawalId: obj.withdrawalId ? String(obj.withdrawalId) : null,
    adjustmentId: obj.adjustmentId ? String(obj.adjustmentId) : null,
    description: obj.description,
    createdAt: String(obj.createdAt ?? new Date().toISOString()),
  };
}

export function validateLedgerEntryList(data: unknown): LedgerEntryRecord[] {
  if (!Array.isArray(data)) {
    throw new WalletError(400, 'استجابة حركات الأستاذ غير صالحة (ليست مصفوفة)');
  }
  return data.map((item) => validateLedgerEntryRecord(item));
}

/**
 * Fetches the wallet projection and balance for the authenticated user from GET /api/wallet.
 * Uses credentials: 'include'.
 */
export async function getWallet(apiBase = API_BASE): Promise<WalletBalance> {
  try {
    const raw = await apiClient<unknown>('/wallet', { method: 'GET' }, apiBase);
    return validateWalletBalance(raw);
  } catch (err: unknown) {
    if (err instanceof AuthError) {
      if (err.statusCode === 401) {
        throw new WalletError(401, 'انتهت الجلسة أو يجب تسجيل الدخول للمتابعة');
      }
      if (err.statusCode === 403) {
        throw new WalletError(403, 'ليس لديك صلاحية لعرض المحفظة');
      }
      throw new WalletError(err.statusCode, err.message);
    }
    if (err instanceof WalletError) throw err;
    const msg =
      err instanceof Error ? err.message : 'تعذر تحميل بيانات المحفظة حاليًا. حاول مرة أخرى.';
    throw new WalletError(500, msg);
  }
}

/**
 * Fetches the financial ledger entries for the authenticated user from GET /api/wallet/transactions.
 * Uses credentials: 'include'.
 */
export async function getWalletTransactions(apiBase = API_BASE): Promise<LedgerEntryRecord[]> {
  try {
    const raw = await apiClient<unknown>('/wallet/transactions', { method: 'GET' }, apiBase);
    return validateLedgerEntryList(raw);
  } catch (err: unknown) {
    if (err instanceof AuthError) {
      if (err.statusCode === 401) {
        throw new WalletError(401, 'انتهت الجلسة أو يجب تسجيل الدخول للمتابعة');
      }
      if (err.statusCode === 403) {
        throw new WalletError(403, 'ليس لديك صلاحية لعرض حركات الأستاذ');
      }
      throw new WalletError(err.statusCode, err.message);
    }
    if (err instanceof WalletError) throw err;
    const msg =
      err instanceof Error ? err.message : 'تعذر تحميل حركات الأستاذ حاليًا. حاول مرة أخرى.';
    throw new WalletError(500, msg);
  }
}

/**
 * Calls GET /api/wallet/reconcile to trigger server-side audit check and return projection state.
 * Uses credentials: 'include'.
 */
export async function reconcileWallet(apiBase = API_BASE): Promise<WalletBalance> {
  try {
    const raw = await apiClient<unknown>('/wallet/reconcile', { method: 'GET' }, apiBase);
    return validateWalletBalance(raw);
  } catch (err: unknown) {
    if (err instanceof AuthError) {
      if (err.statusCode === 401) {
        throw new WalletError(401, 'انتهت الجلسة أو يجب تسجيل الدخول للمتابعة');
      }
      if (err.statusCode === 403) {
        throw new WalletError(403, 'ليس لديك صلاحية لإجراء مطابقة المحفظة');
      }
      throw new WalletError(err.statusCode, err.message);
    }
    if (err instanceof WalletError) throw err;
    const msg =
      err instanceof Error ? err.message : 'تعذر إجراء مطابقة المحفظة حاليًا. حاول مرة أخرى.';
    throw new WalletError(500, msg);
  }
}
