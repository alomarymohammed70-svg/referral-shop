export const USER_ROLES = [
  'user',
  'order_employee',
  'finance_employee',
  'product_manager',
  'system_manager',
  'system_owner',
] as const;

export type UserRoleKey = (typeof USER_ROLES)[number];

export interface CurrentUser {
  id: string;
  phoneNumberE164: string;
  phoneVerifiedAt?: string | null | undefined;
  status: string;
  referralCode: string;
  referredByUserId?: string | null | undefined;
  roles: string[];
}

export class AuthError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly details?: unknown | undefined,
  ) {
    super(message);
    this.name = 'AuthError';
  }
}

export function resolveWebApiBase(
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

export const API_BASE = resolveWebApiBase();

export function normalizePhoneNumber(phone: string): string {
  let cleaned = phone.trim().replace(/[\s-]/g, '');
  if (cleaned.startsWith('00')) {
    cleaned = '+' + cleaned.slice(2);
  } else if (cleaned.startsWith('0') && cleaned.length === 10) {
    cleaned = '+967' + cleaned.slice(1);
  } else if (!cleaned.startsWith('+') && cleaned.length === 9) {
    cleaned = '+967' + cleaned;
  }
  return cleaned;
}

export async function apiClient<T = any>(
  path: string,
  init?: RequestInit | undefined,
  apiBase = API_BASE,
): Promise<T> {
  const response = await fetch(`${apiBase}${path}`, {
    ...init,
    credentials: 'include',
    headers: {
      'content-type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    if (response.status === 401) {
      throw new AuthError(401, 'انتهت الجلسة أو يجب تسجيل الدخول للمتابعة');
    }
    if (response.status === 403) {
      throw new AuthError(403, 'ليس لديك صلاحية للوصول إلى هذه الصفحة');
    }
    if (response.status === 429) {
      throw new AuthError(429, 'تم تجاوز عدد المحاولات المسموح بها، يرجى المحاولة لاحقًا');
    }

    let message = `فشل الطلب (HTTP ${response.status})`;
    try {
      const errJson = await response.json();
      if (errJson?.message) {
        message = Array.isArray(errJson.message)
          ? errJson.message.join('، ')
          : String(errJson.message);
      }
    } catch {
      const text = await response.text().catch(() => '');
      if (text) message = text;
    }
    throw new AuthError(response.status, message);
  }

  return response.json();
}

export async function getCurrentUser(apiBase = API_BASE): Promise<CurrentUser | null> {
  try {
    const data = await apiClient<{ user: CurrentUser }>('/auth/me', { method: 'GET' }, apiBase);
    return data?.user ?? null;
  } catch (err: unknown) {
    if (err instanceof AuthError && err.statusCode === 401) {
      return null;
    }
    throw err;
  }
}

export async function loginUser(
  phoneNumber: string,
  password: string,
  apiBase = API_BASE,
): Promise<CurrentUser> {
  const normalizedPhone = normalizePhoneNumber(phoneNumber);
  if (!normalizedPhone || !/^\+[1-9][0-9]{7,14}$/.test(normalizedPhone)) {
    throw new Error('رقم الهاتف يجب أن يكون بالصيغة الدولية، مثال: +967712345678');
  }
  if (!password || !password.trim()) {
    throw new Error('يرجى إدخال كلمة المرور');
  }

  try {
    const data = await apiClient<{ user: CurrentUser }>(
      '/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({
          phoneNumber: normalizedPhone,
          password: password,
        }),
      },
      apiBase,
    );

    return data.user;
  } catch (err: unknown) {
    if (err instanceof AuthError && err.statusCode === 401) {
      throw new AuthError(401, 'رقم الهاتف أو كلمة المرور غير صحيحة');
    }
    throw err;
  }
}

export async function requestOtp(
  phoneNumber: string,
  apiBase = API_BASE,
): Promise<{ success: boolean; message: string }> {
  const normalizedPhone = normalizePhoneNumber(phoneNumber);
  if (!normalizedPhone || !/^\+[1-9][0-9]{7,14}$/.test(normalizedPhone)) {
    throw new Error('رقم الهاتف يجب أن يكون بالصيغة الدولية، مثال: +967712345678');
  }

  await apiClient<{ message?: string }>(
    '/auth/otp/request',
    {
      method: 'POST',
      body: JSON.stringify({ phoneNumber: normalizedPhone }),
    },
    apiBase,
  );

  return { success: true, message: 'تم إرسال رمز التحقق (OTP) بنجاح' };
}

export async function registerUser(
  payload: {
    phoneNumber: string;
    password: string;
    otp: string;
    referralCode?: string | undefined;
  },
  apiBase = API_BASE,
): Promise<CurrentUser> {
  const normalizedPhone = normalizePhoneNumber(payload.phoneNumber);
  if (!normalizedPhone || !/^\+[1-9][0-9]{7,14}$/.test(normalizedPhone)) {
    throw new Error('رقم الهاتف يجب أن يكون بالصيغة الدولية، مثال: +967712345678');
  }
  if (!payload.password || payload.password.length < 12) {
    throw new Error('كلمة المرور يجب ألا تقل عن 12 حرفًا');
  }
  const trimmedOtp = payload.otp.trim();
  if (!trimmedOtp || !/^[0-9]{6}$/.test(trimmedOtp)) {
    throw new Error('رمز التحقق يجب أن يتكون من 6 أرقام');
  }

  const trimmedRef = payload.referralCode?.trim();
  if (trimmedRef && !/^[A-Za-z0-9_-]{6,32}$/.test(trimmedRef)) {
    throw new Error('كود الإحالة غير صالح (يجب أن يكون من 6 إلى 32 حرفًا أو رقمًا)');
  }

  // Strictly send whitelist fields only matching RegisterDto
  const body: {
    phoneNumber: string;
    password: string;
    otp: string;
    referralCode?: string | undefined;
  } = {
    phoneNumber: normalizedPhone,
    password: payload.password,
    otp: trimmedOtp,
    ...(trimmedRef ? { referralCode: trimmedRef } : {}),
  };

  const data = await apiClient<{ user: CurrentUser }>(
    '/auth/register',
    {
      method: 'POST',
      body: JSON.stringify(body),
    },
    apiBase,
  );

  return data.user;
}

export async function logoutUser(apiBase = API_BASE): Promise<void> {
  try {
    await apiClient('/auth/logout', { method: 'POST' }, apiBase);
  } catch {
    // Local session clearing proceeds even if network request fails
  }
}

// Re-export product client functions and types for unified access
export * from './products';
export * from './orders';
export * from './commissions';
export * from './wallet';
export * from './withdrawals';
export { decimalToCents } from './commissions';
