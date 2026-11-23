import { API_BASE, apiClient, AuthError } from './auth';

export type CommissionLevel = 1 | 2 | 3;
export type CommissionStatus = 'HELD' | 'ELIGIBLE' | 'REVERSED';

export interface CommissionReadModel {
  id: string;
  orderId: string;
  orderNumber: string;
  level: CommissionLevel;
  rate: string;
  amount: string;
  eligibleBaseAmount: string;
  currency: 'YER';
  status: CommissionStatus;
  createdAt: string;
  completedAt?: string | undefined;
  eligibleAt?: string | undefined;
  ledgerCreatedAt?: string | null | undefined;
}

export class CommissionError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly details?: unknown | undefined,
  ) {
    super(message);
    this.name = 'CommissionError';
  }
}

export const COMMISSION_STATUS_LABELS: Record<CommissionStatus, string> = {
  HELD: 'محتجزة',
  ELIGIBLE: 'مؤهلة للسحب',
  REVERSED: 'مستردة',
};

export function getCommissionStatusLabel(status: CommissionStatus): string {
  return COMMISSION_STATUS_LABELS[status] ?? status;
}

export function getCommissionStatusBadgeClass(status: CommissionStatus): string {
  switch (status) {
    case 'HELD':
      return 'badge-commission-held';
    case 'ELIGIBLE':
      return 'badge-commission-eligible';
    case 'REVERSED':
      return 'badge-commission-reversed';
    default:
      return 'badge-default';
  }
}

export function getCommissionLevelLabel(level: CommissionLevel | number): string {
  switch (level) {
    case 1:
      return 'المستوى الأول (L1)';
    case 2:
      return 'المستوى الثاني (L2)';
    case 3:
      return 'المستوى الثالث (L3)';
    default:
      return `المستوى ${level}`;
  }
}

/**
 * Formats rate string (e.g. "0.2000" -> "20%") strictly from the server-supplied rate.
 */
export function formatCommissionRate(rate: string | number): string {
  const num = typeof rate === 'number' ? rate : parseFloat(rate);
  if (isNaN(num)) return String(rate);
  const percent = Math.round(num * 100);
  return `${percent}%`;
}

/**
 * Safe monetary formatting in YER without floating-point inaccuracies.
 */
export function formatCommissionAmount(amount: string | number | null | undefined): string {
  if (amount === null || amount === undefined || amount === '') return '0 ر.ي';
  const str = String(amount).trim();
  const parts = str.split('.');
  const intPart = parts[0]!.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const formatted =
    parts.length > 1 && parseInt(parts[1]!, 10) > 0 ? `${intPart}.${parts[1]}` : intPart;
  return `${formatted} ر.ي`;
}

/**
 * Converts a decimal string to integer cents for safe BigInt aggregation.
 */
export function decimalToCents(amount: string): bigint {
  const normalized = String(amount).trim();
  if (!normalized) return 0n;
  const [whole = '0', fraction = ''] = normalized.split('.');
  const paddedFraction = fraction.slice(0, 2).padEnd(2, '0');
  const cleanWhole = whole.replace(/,/g, '');
  const isNeg = cleanWhole.startsWith('-');
  const absWhole = isNeg ? cleanWhole.slice(1) : cleanWhole;
  const cents = BigInt(absWhole || '0') * 100n + BigInt(paddedFraction || '0');
  return isNeg ? -cents : cents;
}

/**
 * Converts integer cents back to formatted YER string.
 */
export function centsToFormattedYemenRial(cents: bigint): string {
  const absCents = cents < 0n ? -cents : cents;
  const whole = absCents / 100n;
  const fraction = absCents % 100n;
  const wholeStr = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const sign = cents < 0n ? '-' : '';
  if (fraction > 0n) {
    return `${sign}${wholeStr}.${fraction.toString().padStart(2, '0')} ر.ي`;
  }
  return `${sign}${wholeStr} ر.ي`;
}

/**
 * Calculates aggregate totals from backend commission records safely using BigInt.
 */
export function computeCommissionSummary(commissions: CommissionReadModel[]) {
  let totalCents = 0n;
  let eligibleCents = 0n;
  let heldCents = 0n;
  let reversedCents = 0n;

  for (const c of commissions) {
    const cents = decimalToCents(c.amount);
    if (c.status === 'ELIGIBLE') {
      eligibleCents += cents;
      totalCents += cents;
    } else if (c.status === 'HELD') {
      heldCents += cents;
      totalCents += cents;
    } else if (c.status === 'REVERSED') {
      reversedCents += cents;
    }
  }

  return {
    totalFormatted: centsToFormattedYemenRial(totalCents),
    eligibleFormatted: centsToFormattedYemenRial(eligibleCents),
    heldFormatted: centsToFormattedYemenRial(heldCents),
    reversedFormatted: centsToFormattedYemenRial(reversedCents),
    count: commissions.length,
    eligibleCount: commissions.filter((c) => c.status === 'ELIGIBLE').length,
    heldCount: commissions.filter((c) => c.status === 'HELD').length,
    reversedCount: commissions.filter((c) => c.status === 'REVERSED').length,
  };
}

/**
 * Validates that an incoming commission object strictly adheres to the CommissionReadModel contract.
 */
export function validateCommissionRecord(data: unknown): CommissionReadModel {
  if (!data || typeof data !== 'object') {
    throw new CommissionError(400, 'بيانات سجل العمولة غير صالحة');
  }
  const obj = data as Record<string, unknown>;

  if (typeof obj.id !== 'string' || !obj.id.trim()) {
    throw new CommissionError(400, 'معرف العمولة id غير صالح');
  }

  if (typeof obj.orderId !== 'string' || !obj.orderId.trim()) {
    throw new CommissionError(400, 'معرف الطلب orderId غير صالح');
  }

  if (typeof obj.orderNumber !== 'string' || !obj.orderNumber.trim()) {
    throw new CommissionError(400, 'رقم الطلب orderNumber غير صالح');
  }

  const levelNum = Number(obj.level);
  if (![1, 2, 3].includes(levelNum)) {
    throw new CommissionError(400, `مستوى العمولة level غير صالح: ${String(obj.level)}`);
  }

  if (typeof obj.rate !== 'string' || !obj.rate.trim()) {
    throw new CommissionError(400, 'نسبة العمولة rate غير صالحة');
  }

  if (typeof obj.amount !== 'string' || !/^\d+(\.\d{1,4})?$/.test(obj.amount)) {
    throw new CommissionError(400, 'مبلغ العمولة amount غير صالح');
  }

  if (typeof obj.eligibleBaseAmount !== 'string' || !/^\d+(\.\d{1,4})?$/.test(obj.eligibleBaseAmount)) {
    throw new CommissionError(400, 'المبلغ المؤهل eligibleBaseAmount غير صالح');
  }

  if (obj.currency !== 'YER') {
    throw new CommissionError(400, `عملة العمولة غير مدعومة: ${String(obj.currency)} (يجب أن تكون YER)`);
  }

  const validStatuses: CommissionStatus[] = ['HELD', 'ELIGIBLE', 'REVERSED'];
  if (!validStatuses.includes(obj.status as CommissionStatus)) {
    throw new CommissionError(400, `حالة العمولة status غير صالحة: ${String(obj.status)}`);
  }

  return {
    id: obj.id,
    orderId: obj.orderId,
    orderNumber: obj.orderNumber,
    level: levelNum as CommissionLevel,
    rate: obj.rate,
    amount: obj.amount,
    eligibleBaseAmount: obj.eligibleBaseAmount,
    currency: 'YER',
    status: obj.status as CommissionStatus,
    createdAt: String(obj.createdAt ?? new Date().toISOString()),
    completedAt: obj.completedAt ? String(obj.completedAt) : undefined,
    eligibleAt: obj.eligibleAt ? String(obj.eligibleAt) : undefined,
    ledgerCreatedAt: obj.ledgerCreatedAt ? String(obj.ledgerCreatedAt) : null,
  };
}

export function validateCommissionList(data: unknown): CommissionReadModel[] {
  if (!Array.isArray(data)) {
    throw new CommissionError(400, 'استجابة قائمة العمولات غير صالحة (ليست مصفوفة)');
  }
  return data.map((item) => validateCommissionRecord(item));
}

/**
 * Fetches commissions belonging to the authenticated user from GET /api/commissions.
 * Uses credentials: 'include'.
 */
export async function listCommissions(apiBase = API_BASE): Promise<CommissionReadModel[]> {
  try {
    const raw = await apiClient<unknown>('/commissions', { method: 'GET' }, apiBase);
    return validateCommissionList(raw);
  } catch (err: unknown) {
    if (err instanceof AuthError) {
      if (err.statusCode === 401) {
        throw new CommissionError(401, 'انتهت الجلسة أو يجب تسجيل الدخول للمتابعة');
      }
      if (err.statusCode === 403) {
        throw new CommissionError(403, 'ليس لديك صلاحية لعرض لوحة العمولات');
      }
      throw new CommissionError(err.statusCode, err.message);
    }
    if (err instanceof CommissionError) throw err;
    const msg = err instanceof Error ? err.message : 'تعذر تحميل بيانات العمولات حاليًا. حاول مرة أخرى.';
    throw new CommissionError(500, msg);
  }
}
