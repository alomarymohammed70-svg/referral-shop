export const ALL_ROLES = [
  'user',
  'order_employee',
  'finance_employee',
  'product_manager',
  'system_manager',
  'system_owner',
] as const;

export const ADMIN_ROLES = [
  'order_employee',
  'finance_employee',
  'product_manager',
  'system_manager',
  'system_owner',
] as const;

export const PRODUCT_ROLES = ['product_manager', 'system_manager', 'system_owner'] as const;
export const ADJUSTMENT_VIEW_ROLES = ['finance_employee', 'system_manager', 'system_owner'] as const;
export const ADJUSTMENT_CREATE_ROLES = ['finance_employee', 'system_manager', 'system_owner'] as const;
export const ADJUSTMENT_MUTATE_ROLES = ['system_owner'] as const;
export const WITHDRAWAL_MANAGE_ROLES = ['finance_employee', 'system_manager', 'system_owner'] as const;

export type AdminRoleKey = (typeof ADMIN_ROLES)[number];
export type ProductRoleKey = (typeof PRODUCT_ROLES)[number];
export type AdjustmentViewRoleKey = (typeof ADJUSTMENT_VIEW_ROLES)[number];
export type AdjustmentMutateRoleKey = (typeof ADJUSTMENT_MUTATE_ROLES)[number];

export const ROLE_LABELS: Record<string, string> = {
  user: 'مستخدم (عميل)',
  order_employee: 'موظف طلبات',
  finance_employee: 'موظف مالي',
  product_manager: 'مدير منتجات',
  system_manager: 'مدير نظام',
  system_owner: 'مالك النظام',
};

export interface CurrentUser {
  id: string;
  phoneNumberE164: string;
  phoneVerifiedAt?: string | null;
  status: string;
  referralCode: string;
  referredByUserId?: string | null;
  roles: string[];
}

export class AuthError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AuthError';
  }
}

export function resolveAdminApiBase(
  rawUrl = process.env.NEXT_PUBLIC_API_URL,
  nodeEnv = process.env.NODE_ENV,
): string {
  const trimmed = rawUrl?.trim();
  if (nodeEnv === 'production') {
    if (!trimmed) {
      throw new Error('NEXT_PUBLIC_API_URL must be explicitly configured in production');
    }
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw new Error('NEXT_PUBLIC_API_URL must be a valid URL in production');
    }
    if (parsed.protocol !== 'https:') {
      throw new Error('NEXT_PUBLIC_API_URL must use HTTPS in production');
    }
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]') {
      throw new Error('NEXT_PUBLIC_API_URL must not point to localhost or loopback in production');
    }
    return trimmed.replace(/\/+$/, '');
  }
  return (trimmed || 'http://localhost:4000/api').replace(/\/+$/, '');
}

export const API_BASE = resolveAdminApiBase();

export function hasAdminRole(roles?: string[] | null): boolean {
  if (!roles || !Array.isArray(roles)) return false;
  return roles.some((role) => (ADMIN_ROLES as readonly string[]).includes(role));
}

export function hasProductRole(roles?: string[] | null): boolean {
  if (!roles || !Array.isArray(roles)) return false;
  return roles.some((role) => (PRODUCT_ROLES as readonly string[]).includes(role));
}

export function hasAdjustmentViewRole(roles?: string[] | null): boolean {
  if (!roles || !Array.isArray(roles)) return false;
  return roles.some((role) => (ADJUSTMENT_VIEW_ROLES as readonly string[]).includes(role));
}

export function hasAdjustmentCreateRole(roles?: string[] | null): boolean {
  if (!roles || !Array.isArray(roles)) return false;
  return roles.some((role) => (ADJUSTMENT_CREATE_ROLES as readonly string[]).includes(role));
}

export function hasAdjustmentMutateRole(roles?: string[] | null): boolean {
  if (!roles || !Array.isArray(roles)) return false;
  return roles.some((role) => (ADJUSTMENT_MUTATE_ROLES as readonly string[]).includes(role));
}

export function hasWithdrawalManageRole(roles?: string[] | null): boolean {
  if (!roles || !Array.isArray(roles)) return false;
  return roles.some((role) => (WITHDRAWAL_MANAGE_ROLES as readonly string[]).includes(role));
}

export type AdminSection =
  | 'dashboard'
  | 'users'
  | 'orders'
  | 'products'
  | 'commissions'
  | 'wallets'
  | 'ledger-adjustments'
  | 'withdrawals'
  | 'audit'
  | 'notifications';

export function canAccessSection(
  roles: string[] | null | undefined,
  section: AdminSection,
): boolean {
  if (!roles || !Array.isArray(roles)) return false;
  switch (section) {
    case 'dashboard':
    case 'notifications':
      return hasAdminRole(roles);
    case 'products':
      return hasProductRole(roles);
    case 'orders':
      return roles.some((r) => ['order_employee', 'system_manager', 'system_owner'].includes(r));
    case 'commissions':
    case 'wallets':
    case 'ledger-adjustments':
    case 'withdrawals':
      return hasWithdrawalManageRole(roles);
    case 'users':
    case 'audit':
      return roles.some((r) => ['system_manager', 'system_owner'].includes(r));
    default:
      return false;
  }
}

export function hasRoleManageRole(roles?: string[] | null): boolean {
  if (!roles || !Array.isArray(roles)) return false;
  return roles.includes('system_owner');
}

export const YEMEN_COUNTRY_CODE = '+967';

export function sanitizeLocalPhoneInput(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 9);
}

export function normalizeYemenLocalPhone(localNumber: string): string {
  const cleaned = localNumber.trim().replace(/[\s-]/g, '');
  if (!cleaned) {
    throw new Error('يرجى إدخال رقم الهاتف');
  }
  if (cleaned.includes('+') || cleaned.startsWith('967') || cleaned.startsWith('00967')) {
    throw new Error('أدخل الرقم المحلي فقط بدون رمز الدولة (+967)');
  }
  if (!/^[1-9]\d{7,8}$/.test(cleaned)) {
    throw new Error('يرجى إدخال رقم هاتف يمني محلي صالح (مثال: 700000001)');
  }
  return `${YEMEN_COUNTRY_CODE}${cleaned}`;
}

export function formatRoleLabels(roles?: string[] | null): string {
  if (!roles || !roles.length) return 'بدون دور';
  return roles.map((r) => ROLE_LABELS[r] ?? r).join('، ');
}

export async function getCurrentUser(apiBase = API_BASE): Promise<CurrentUser | null> {
  const response = await fetch(`${apiBase}/auth/me`, {
    method: 'GET',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
  });

  if (response.status === 401) {
    return null;
  }

  if (!response.ok) {
    if (response.status === 403) {
      throw new AuthError(403, 'غير مصرح لك بالوصول إلى لوحة الإدارة — يتطلب دورًا إداريًا');
    }
    throw new AuthError(response.status, `فشل التحقق من الجلسة (HTTP ${response.status})`);
  }

  const data = await response.json();
  return (data?.user as CurrentUser) ?? null;
}

export async function loginAdmin(
  phoneNumber: string,
  password: string,
  apiBase = API_BASE,
): Promise<CurrentUser> {
  const trimmedPhone = phoneNumber.trim();
  if (!trimmedPhone || !password) {
    throw new Error('يرجى إدخال رقم الهاتف وكلمة المرور');
  }

  const response = await fetch(`${apiBase}/auth/login`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ phoneNumber: trimmedPhone, password }),
  });

  if (!response.ok) {
    if (response.status === 401) {
      throw new AuthError(401, 'رقم الهاتف أو كلمة المرور غير صحيحة');
    }
    if (response.status === 429) {
      throw new AuthError(429, 'تم تجاوز عدد المحاولات المسموح بها، يرجى المحاولة لاحقًا');
    }
    let msg = 'تعذر تسجيل الدخول، يرجى التحقق من صحة البيانات';
    try {
      const err = await response.json();
      if (err?.message) {
        msg = Array.isArray(err.message) ? err.message.join('، ') : String(err.message);
      }
    } catch {
      // fallback to default msg
    }
    throw new AuthError(response.status, msg);
  }

  const data = await response.json();
  const user = data?.user as CurrentUser;
  if (!user || !hasAdminRole(user.roles)) {
    throw new AuthError(403, 'غير مصرح لك بالوصول إلى لوحة الإدارة — يتطلب دورًا إداريًا');
  }

  return user;
}

export async function logoutAdmin(apiBase = API_BASE): Promise<void> {
  try {
    await fetch(`${apiBase}/auth/logout`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
    });
  } catch {
    // Local session clearing still proceeds if network request fails
  }
}
