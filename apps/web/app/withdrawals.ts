import { API_BASE, apiClient, AuthError } from './auth';

export const WITHDRAWAL_METHODS = ['BANK_TRANSFER', 'EXCHANGE', 'E_WALLET'] as const;
export type WithdrawalMethod = (typeof WITHDRAWAL_METHODS)[number];

export const WITHDRAWAL_STATUSES = [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'TRANSFERRED',
  'FAILED',
] as const;
export type WithdrawalStatus = (typeof WITHDRAWAL_STATUSES)[number];

export interface BankTransferPayoutDetails {
  bankName: string;
  accountHolderName: string;
  accountNumber: string;
}

export interface ExchangePayoutDetails {
  providerName: string;
  recipientName: string;
  recipientPhoneOrReference: string;
}

export interface EWalletPayoutDetails {
  walletProvider: string;
  accountNumber: string;
  recipientName: string;
}

export type PayoutDetails =
  | BankTransferPayoutDetails
  | ExchangePayoutDetails
  | EWalletPayoutDetails
  | Record<string, string>;

export interface CreateWithdrawalRequest {
  amount: string;
  method: WithdrawalMethod;
  payoutDetails: Record<string, string>;
}

export interface WithdrawalRecord {
  id: string;
  withdrawalNumber: string;
  userId: string;
  phoneNumber?: string | undefined;
  amount: string;
  currency: 'YER';
  fee: string;
  netAmount: string;
  method: WithdrawalMethod;
  payoutDetailsSnapshot: Record<string, unknown>;
  status: WithdrawalStatus;
  idempotencyKey: string;
  requestedAt: string;
  approvedAt?: string | null | undefined;
  rejectedAt?: string | null | undefined;
  transferredAt?: string | null | undefined;
  failedAt?: string | null | undefined;
  approvedBy?: string | null | undefined;
  rejectedBy?: string | null | undefined;
  transferredBy?: string | null | undefined;
  transferReference?: string | null | undefined;
  failureReason?: string | null | undefined;
  rejectionReason?: string | null | undefined;
}

export class WithdrawalError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly details?: unknown | undefined,
  ) {
    super(message);
    this.name = 'WithdrawalError';
  }
}

export const WITHDRAWAL_METHOD_LABELS: Record<WithdrawalMethod, string> = {
  BANK_TRANSFER: 'تحويل بنكي',
  EXCHANGE: 'شبكة صرافة',
  E_WALLET: 'محفظة إلكترونية',
};

export const WITHDRAWAL_STATUS_LABELS: Record<WithdrawalStatus, string> = {
  PENDING: 'قيد المراجعة',
  APPROVED: 'تمت الموافقة',
  REJECTED: 'مرفوض',
  TRANSFERRED: 'تم التحويل',
  FAILED: 'فشل التحويل',
};

export function getWithdrawalMethodLabel(method: WithdrawalMethod | string): string {
  return WITHDRAWAL_METHOD_LABELS[method as WithdrawalMethod] ?? method;
}

export function getWithdrawalStatusLabel(status: WithdrawalStatus | string): string {
  return WITHDRAWAL_STATUS_LABELS[status as WithdrawalStatus] ?? status;
}

export function getWithdrawalStatusBadgeClass(status: WithdrawalStatus | string): string {
  switch (status) {
    case 'PENDING':
      return 'badge-withdrawal-pending';
    case 'APPROVED':
      return 'badge-withdrawal-approved';
    case 'TRANSFERRED':
      return 'badge-withdrawal-transferred';
    case 'REJECTED':
      return 'badge-withdrawal-rejected';
    case 'FAILED':
      return 'badge-withdrawal-failed';
    default:
      return 'badge-default';
  }
}

/**
 * Converts a decimal string to integer cents for safe BigInt financial calculations.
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
 * Safe monetary formatting in YER without floating-point inaccuracies.
 */
export function formatWithdrawalAmount(amount: string | number | null | undefined): string {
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

/**
 * Filters payout details strictly to the required fields for the chosen withdrawal method.
 */
export function sanitizePayoutDetails(
  method: WithdrawalMethod,
  details: Record<string, unknown>,
): Record<string, string> {
  const sanitized: Record<string, string> = {};

  if (method === 'BANK_TRANSFER') {
    const bankName = String(details.bankName ?? '').trim();
    const accountHolderName = String(details.accountHolderName ?? '').trim();
    const accountNumber = String(details.accountNumber ?? '').trim();

    if (!bankName) throw new WithdrawalError(400, 'اسم البنك مطلوب للتحويل البنكي');
    if (!accountHolderName) throw new WithdrawalError(400, 'اسم صاحب الحساب مطلوب للتحويل البنكي');
    if (!accountNumber) throw new WithdrawalError(400, 'رقم الحساب مطلوب للتحويل البنكي');

    sanitized.bankName = bankName;
    sanitized.accountHolderName = accountHolderName;
    sanitized.accountNumber = accountNumber;
  } else if (method === 'EXCHANGE') {
    const providerName = String(details.providerName ?? '').trim();
    const recipientName = String(details.recipientName ?? '').trim();
    const recipientPhoneOrReference = String(details.recipientPhoneOrReference ?? '').trim();

    if (!providerName) throw new WithdrawalError(400, 'اسم شبكة / شركة الصرافة مطلوب');
    if (!recipientName) throw new WithdrawalError(400, 'اسم المستفيد الرباعي مطلوب');
    if (!recipientPhoneOrReference)
      throw new WithdrawalError(400, 'رقم هاتف المستفيد أو رقم الهوية مطلوب');

    sanitized.providerName = providerName;
    sanitized.recipientName = recipientName;
    sanitized.recipientPhoneOrReference = recipientPhoneOrReference;
  } else if (method === 'E_WALLET') {
    const walletProvider = String(details.walletProvider ?? '').trim();
    const accountNumber = String(details.accountNumber ?? '').trim();
    const recipientName = String(details.recipientName ?? '').trim();

    if (!walletProvider) throw new WithdrawalError(400, 'اسم مزود المحفظة الإلكترونية مطلوب');
    if (!accountNumber) throw new WithdrawalError(400, 'رقم حساب المحفظة أو رقم الهاتف مطلوب');
    if (!recipientName) throw new WithdrawalError(400, 'اسم المستفيد من المحفظة مطلوب');

    sanitized.walletProvider = walletProvider;
    sanitized.accountNumber = accountNumber;
    sanitized.recipientName = recipientName;
  } else {
    throw new WithdrawalError(400, `طريقة السحب غير مدعومة: ${String(method)}`);
  }

  return sanitized;
}

/**
 * Validates request payload before sending to backend.
 */
export function validateWithdrawalRequest(req: CreateWithdrawalRequest): CreateWithdrawalRequest {
  if (!req || typeof req !== 'object') {
    throw new WithdrawalError(400, 'بيانات طلب السحب غير صالحة');
  }

  if (!WITHDRAWAL_METHODS.includes(req.method)) {
    throw new WithdrawalError(400, `طريقة السحب غير صالحة: ${String(req.method)}`);
  }

  const strAmount = String(req.amount ?? '').trim();
  if (!strAmount || !/^\d+(\.\d{1,2})?$/.test(strAmount)) {
    throw new WithdrawalError(400, 'المبلغ يجب أن يكون رقماً موجباً وبحد أقصى منزلتين عشريتين');
  }

  const cents = decimalToCents(strAmount);
  if (cents <= 0n) {
    throw new WithdrawalError(400, 'مبلغ السحب يجب أن يكون أكبر من صفر');
  }

  if (cents < 1_000_000n) {
    throw new WithdrawalError(400, 'الحد الأدنى لطلب السحب هو 10,000.00 ر.ي');
  }

  const sanitizedDetails = sanitizePayoutDetails(req.method, req.payoutDetails ?? {});

  return {
    amount: strAmount,
    method: req.method,
    payoutDetails: sanitizedDetails,
  };
}

/**
 * Validates that an incoming withdrawal record strictly complies with the backend contract.
 */
export function validateWithdrawalRecord(data: unknown): WithdrawalRecord {
  if (!data || typeof data !== 'object') {
    throw new WithdrawalError(400, 'بيانات سجل السحب غير صالحة');
  }
  const obj = data as Record<string, unknown>;

  if (typeof obj.id !== 'string' || !obj.id.trim()) {
    throw new WithdrawalError(400, 'معرف طلب السحب id غير صالح');
  }

  if (typeof obj.withdrawalNumber !== 'string' || !obj.withdrawalNumber.trim()) {
    throw new WithdrawalError(400, 'رقم طلب السحب withdrawalNumber غير صالح');
  }

  if (typeof obj.userId !== 'string' || !obj.userId.trim()) {
    throw new WithdrawalError(400, 'معرف المستخدم userId غير صالح');
  }

  if (typeof obj.amount !== 'string' || !/^\d+(\.\d{1,4})?$/.test(obj.amount)) {
    throw new WithdrawalError(400, 'مبلغ السحب amount غير صالح');
  }

  if (obj.currency !== 'YER') {
    throw new WithdrawalError(400, `عملة السحب غير مدعومة: ${String(obj.currency)} (يجب أن تكون YER)`);
  }

  if (!WITHDRAWAL_METHODS.includes(obj.method as WithdrawalMethod)) {
    throw new WithdrawalError(400, `طريقة السحب method غير صالحة: ${String(obj.method)}`);
  }

  if (!WITHDRAWAL_STATUSES.includes(obj.status as WithdrawalStatus)) {
    throw new WithdrawalError(400, `حالة طلب السحب status غير صالحة: ${String(obj.status)}`);
  }

  if (!obj.payoutDetailsSnapshot || typeof obj.payoutDetailsSnapshot !== 'object') {
    throw new WithdrawalError(400, 'بيانات تفاصيل الدفع payoutDetailsSnapshot غير صالحة');
  }

  return {
    id: obj.id,
    withdrawalNumber: obj.withdrawalNumber,
    userId: obj.userId,
    phoneNumber: obj.phoneNumber ? String(obj.phoneNumber) : undefined,
    amount: obj.amount,
    currency: 'YER',
    fee: String(obj.fee ?? '0.00'),
    netAmount: String(obj.netAmount ?? obj.amount),
    method: obj.method as WithdrawalMethod,
    payoutDetailsSnapshot: obj.payoutDetailsSnapshot as Record<string, unknown>,
    status: obj.status as WithdrawalStatus,
    idempotencyKey: String(obj.idempotencyKey ?? ''),
    requestedAt: String(obj.requestedAt ?? new Date().toISOString()),
    approvedAt: obj.approvedAt ? String(obj.approvedAt) : null,
    rejectedAt: obj.rejectedAt ? String(obj.rejectedAt) : null,
    transferredAt: obj.transferredAt ? String(obj.transferredAt) : null,
    failedAt: obj.failedAt ? String(obj.failedAt) : null,
    approvedBy: obj.approvedBy ? String(obj.approvedBy) : null,
    rejectedBy: obj.rejectedBy ? String(obj.rejectedBy) : null,
    transferredBy: obj.transferredBy ? String(obj.transferredBy) : null,
    transferReference: obj.transferReference ? String(obj.transferReference) : null,
    failureReason: obj.failureReason ? String(obj.failureReason) : null,
    rejectionReason: obj.rejectionReason ? String(obj.rejectionReason) : null,
  };
}

export function validateWithdrawalList(data: unknown): WithdrawalRecord[] {
  if (!Array.isArray(data)) {
    throw new WithdrawalError(400, 'استجابة قائمة طلبات السحب غير صالحة (ليست مصفوفة)');
  }
  return data.map((item) => validateWithdrawalRecord(item));
}

/**
 * Creates a new withdrawal request for the authenticated user via POST /api/withdrawals.
 * Uses credentials: 'include'.
 * Generates an idempotency-key header automatically if not provided.
 */
export async function createWithdrawal(
  request: CreateWithdrawalRequest,
  idempotencyKey?: string,
  apiBase = API_BASE,
): Promise<WithdrawalRecord> {
  const validated = validateWithdrawalRequest(request);

  // Generate a random UUID idempotency key if not supplied
  const key =
    idempotencyKey?.trim() ||
    (typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `wd-key-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`);

  // Strictly send whitelist fields matching CreateWithdrawalDto (amount, method, payoutDetails)
  // NEVER send userId, balance, commission, fee, or currency
  const body = {
    amount: validated.amount,
    method: validated.method,
    payoutDetails: validated.payoutDetails,
  };

  try {
    const raw = await apiClient<unknown>(
      '/withdrawals',
      {
        method: 'POST',
        headers: {
          'idempotency-key': key,
        },
        body: JSON.stringify(body),
      },
      apiBase,
    );

    return validateWithdrawalRecord(raw);
  } catch (err: unknown) {
    if (err instanceof AuthError) {
      if (err.statusCode === 401) {
        throw new WithdrawalError(401, 'انتهت الجلسة أو يجب تسجيل الدخول لتقديم طلب سحب');
      }
      if (err.statusCode === 403) {
        throw new WithdrawalError(403, 'ليس لديك صلاحية لإنشاء طلب سحب');
      }
      if (err.statusCode === 400) {
        throw new WithdrawalError(400, err.message);
      }
      if (err.statusCode === 409) {
        throw new WithdrawalError(409, 'تم إرسال هذا الطلب مسبقاً بمفتاح عدم تكرار مستخدم');
      }
      throw new WithdrawalError(err.statusCode, err.message);
    }
    if (err instanceof WithdrawalError) throw err;
    const msg =
      err instanceof Error ? err.message : 'تعذر إرسال طلب السحب حاليًا. حاول مرة أخرى.';
    throw new WithdrawalError(500, msg);
  }
}

/**
 * Lists withdrawals belonging to the authenticated user via GET /api/withdrawals.
 * Uses credentials: 'include'.
 */
export async function listWithdrawals(apiBase = API_BASE): Promise<WithdrawalRecord[]> {
  try {
    const raw = await apiClient<unknown>('/withdrawals', { method: 'GET' }, apiBase);
    return validateWithdrawalList(raw);
  } catch (err: unknown) {
    if (err instanceof AuthError) {
      if (err.statusCode === 401) {
        throw new WithdrawalError(401, 'انتهت الجلسة أو يجب تسجيل الدخول لعرض طلبات السحب');
      }
      if (err.statusCode === 403) {
        throw new WithdrawalError(403, 'ليس لديك صلاحية لعرض طلبات السحب');
      }
      throw new WithdrawalError(err.statusCode, err.message);
    }
    if (err instanceof WithdrawalError) throw err;
    const msg =
      err instanceof Error ? err.message : 'تعذر تحميل سجل طلبات السحب حاليًا. حاول مرة أخرى.';
    throw new WithdrawalError(500, msg);
  }
}

/**
 * Reads a single withdrawal belonging to the authenticated user via GET /api/withdrawals/:id.
 * Uses credentials: 'include'.
 */
export async function getWithdrawal(id: string, apiBase = API_BASE): Promise<WithdrawalRecord> {
  const trimmedId = id.trim();
  if (!trimmedId) {
    throw new WithdrawalError(400, 'معرف طلب السحب مطلوب');
  }

  try {
    const raw = await apiClient<unknown>(`/withdrawals/${trimmedId}`, { method: 'GET' }, apiBase);
    return validateWithdrawalRecord(raw);
  } catch (err: unknown) {
    if (err instanceof AuthError) {
      if (err.statusCode === 401) {
        throw new WithdrawalError(401, 'انتهت الجلسة أو يجب تسجيل الدخول لعرض تفاصيل السحب');
      }
      if (err.statusCode === 403) {
        throw new WithdrawalError(403, 'ليس لديك صلاحية لعرض هذا الطلب');
      }
      if (err.statusCode === 404) {
        throw new WithdrawalError(404, 'طلب السحب غير موجود');
      }
      throw new WithdrawalError(err.statusCode, err.message);
    }
    if (err instanceof WithdrawalError) throw err;
    const msg =
      err instanceof Error ? err.message : 'تعذر تحميل تفاصيل طلب السحب حاليًا. حاول مرة أخرى.';
    throw new WithdrawalError(500, msg);
  }
}
