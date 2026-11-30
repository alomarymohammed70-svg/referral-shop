import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  apiClient,
  AuthError,
  getCurrentUser,
  loginUser,
  logoutUser,
  normalizePhoneNumber,
  registerUser,
  requestOtp,
  resolveWebApiBase,
} from './auth';

describe('INT-003-A — Auth Helper & Client Integration', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  describe('Phone Number Normalization & Validation', () => {
    it('normalizes local 9-digit Yemeni phones to E.164 (+967)', () => {
      expect(normalizePhoneNumber('771234567')).toBe('+967771234567');
      expect(normalizePhoneNumber('0771234567')).toBe('+967771234567');
      expect(normalizePhoneNumber('00967771234567')).toBe('+967771234567');
      expect(normalizePhoneNumber('+967771234567')).toBe('+967771234567');
      expect(normalizePhoneNumber(' +967 77-123-4567 ')).toBe('+967771234567');
    });

    it('rejects invalid or empty phone numbers in loginUser and registerUser', async () => {
      await expect(loginUser('', 'password123')).rejects.toThrow(
        'رقم الهاتف يجب أن يكون بالصيغة الدولية',
      );
      await expect(loginUser('123', 'password123')).rejects.toThrow(
        'رقم الهاتف يجب أن يكون بالصيغة الدولية',
      );
      await expect(
        registerUser({ phoneNumber: 'invalid', password: 'password123456', otp: '123456' }),
      ).rejects.toThrow('رقم الهاتف يجب أن يكون بالصيغة الدولية');
    });
  });

  describe('API Client & Security Defaults', () => {
    it('always sends credentials: include on all requests', async () => {
      let capturedInit: RequestInit | undefined;
      globalThis.fetch = vi.fn().mockImplementation((_url, init) => {
        capturedInit = init;
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ status: 'ok' }),
        });
      });

      await apiClient('/test-endpoint');
      expect(capturedInit?.credentials).toBe('include');
      expect((capturedInit?.headers as Record<string, string>)['content-type']).toBe(
        'application/json',
      );
    });

    it('handles 401 by throwing AuthError with unified Arabic session expiry message', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
      });

      await expect(apiClient('/protected')).rejects.toThrow(
        'انتهت الجلسة أو يجب تسجيل الدخول للمتابعة',
      );
    });

    it('handles 403 by throwing AuthError with Arabic forbidden message', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
      });

      await expect(apiClient('/forbidden')).rejects.toThrow(
        'ليس لديك صلاحية للوصول إلى هذه الصفحة',
      );
    });

    it('handles 429 by throwing AuthError with rate limit message', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 429,
      });

      await expect(apiClient('/rate-limited')).rejects.toThrow(
        'تم تجاوز عدد المحاولات المسموح بها، يرجى المحاولة لاحقًا',
      );
    });

    it('extracts backend error message and prevents exposing raw JSON traces', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({
          statusCode: 400,
          message: ['Password must be at least 12 characters'],
          error: 'Bad Request',
        }),
      });

      try {
        await apiClient('/test-error');
        expect.unreachable('Should have thrown AuthError');
      } catch (err: unknown) {
        expect(err).toBeInstanceOf(AuthError);
        expect((err as AuthError).message).toBe('Password must be at least 12 characters');
        expect((err as AuthError).message).not.toContain('statusCode');
      }
    });
  });

  describe('Session Verification (GET /api/auth/me)', () => {
    it('returns user when session is valid and authenticated', async () => {
      const mockUser = {
        id: 'usr-001',
        phoneNumberE164: '+967711111111',
        status: 'active',
        referralCode: 'REF123456',
        referredByUserId: null,
        roles: ['user'],
      };

      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ user: mockUser }),
      });

      const user = await getCurrentUser('http://test-api/api');
      expect(user).toEqual(mockUser);
    });

    it('returns null when 401 is received without throwing an unhandled exception', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
      });

      const user = await getCurrentUser('http://test-api/api');
      expect(user).toBeNull();
    });
  });

  describe('Login Flow (POST /api/auth/login)', () => {
    it('calls POST /api/auth/login with credentials: include and exact LoginDto', async () => {
      let capturedUrl = '';
      let capturedInit: RequestInit | undefined;

      const mockUser = {
        id: 'usr-002',
        phoneNumberE164: '+967711223344',
        status: 'active',
        referralCode: 'REF654321',
        roles: ['user'],
      };

      globalThis.fetch = vi.fn().mockImplementation((url, init) => {
        capturedUrl = String(url);
        capturedInit = init;
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ user: mockUser }),
        });
      });

      const user = await loginUser('+967711223344', 'MySecurePassword!123', 'http://test-api/api');

      expect(capturedUrl).toBe('http://test-api/api/auth/login');
      expect(capturedInit?.method).toBe('POST');
      expect(capturedInit?.credentials).toBe('include');
      expect(JSON.parse(capturedInit?.body as string)).toEqual({
        phoneNumber: '+967711223344',
        password: 'MySecurePassword!123',
      });
      expect(user).toEqual(mockUser);
    });

    it('translates 401 to clear Arabic invalid credentials error', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({ statusCode: 401, message: 'Unauthorized' }),
      });

      await expect(
        loginUser('+967711223344', 'WrongPassword', 'http://test-api/api'),
      ).rejects.toThrow('رقم الهاتف أو كلمة المرور غير صحيحة');
    });
  });

  describe('Register & OTP Flow (POST /api/auth/otp/request & POST /api/auth/register)', () => {
    it('requests registration OTP with E.164 phone', async () => {
      let capturedUrl = '';
      let capturedBody: any;

      globalThis.fetch = vi.fn().mockImplementation((url, init) => {
        capturedUrl = String(url);
        capturedBody = JSON.parse(init.body);
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ message: 'OTP sent' }),
        });
      });

      const res = await requestOtp('+967770001122', 'http://test-api/api');
      expect(capturedUrl).toBe('http://test-api/api/auth/otp/request');
      expect(capturedBody).toEqual({ phoneNumber: '+967770001122' });
      expect(res.success).toBe(true);
    });

    it('validates register requirements locally before sending (min 12 chars password, 6 digits OTP)', async () => {
      await expect(
        registerUser(
          { phoneNumber: '+967770001122', password: 'short', otp: '123456' },
          'http://test-api/api',
        ),
      ).rejects.toThrow('كلمة المرور يجب ألا تقل عن 12 حرفًا');

      await expect(
        registerUser(
          { phoneNumber: '+967770001122', password: 'LongPassword123!', otp: '12' },
          'http://test-api/api',
        ),
      ).rejects.toThrow('رمز التحقق يجب أن يتكون من 6 أرقام');
    });

    it('sends whitelist RegisterDto fields with optional referralCode and rejects extra fields', async () => {
      let capturedBody: any;
      let capturedInit: RequestInit | undefined;

      const mockUser = {
        id: 'usr-new',
        phoneNumberE164: '+967770001122',
        status: 'active',
        referralCode: 'NEWREF99',
        referredByUserId: 'usr-sponsor',
        roles: ['user'],
      };

      globalThis.fetch = vi.fn().mockImplementation((_url, init) => {
        capturedInit = init;
        capturedBody = JSON.parse(init.body);
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ user: mockUser }),
        });
      });

      const user = await registerUser(
        {
          phoneNumber: '+967770001122',
          password: 'StrongPassword12345!',
          otp: '654321',
          referralCode: 'SPONSOR123',
        },
        'http://test-api/api',
      );

      expect(capturedInit?.credentials).toBe('include');
      expect(capturedBody).toEqual({
        phoneNumber: '+967770001122',
        password: 'StrongPassword12345!',
        otp: '654321',
        referralCode: 'SPONSOR123',
      });
      expect(user).toEqual(mockUser);
    });
  });

  describe('Logout Flow (POST /api/auth/logout)', () => {
    it('calls POST /api/auth/logout with credentials: include', async () => {
      let capturedUrl = '';
      let capturedMethod = '';
      let capturedCredentials: any;

      globalThis.fetch = vi.fn().mockImplementation((url, init) => {
        capturedUrl = String(url);
        capturedMethod = init.method;
        capturedCredentials = init.credentials;
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ success: true }),
        });
      });

      await logoutUser('http://test-api/api');
      expect(capturedUrl).toBe('http://test-api/api/auth/logout');
      expect(capturedMethod).toBe('POST');
      expect(capturedCredentials).toBe('include');
    });
  });

  describe('Phase 12-B — Production API URL Validation', () => {
    it('fails in production when NEXT_PUBLIC_API_URL is missing', () => {
      expect(() => resolveWebApiBase(undefined, 'production')).toThrow(
        'NEXT_PUBLIC_API_URL must be explicitly configured in production',
      );
      expect(() => resolveWebApiBase('   ', 'production')).toThrow(
        'NEXT_PUBLIC_API_URL must be explicitly configured in production',
      );
    });

    it('fails in production when NEXT_PUBLIC_API_URL uses HTTP', () => {
      expect(() => resolveWebApiBase('http://api.referralshop.com/api', 'production')).toThrow(
        'NEXT_PUBLIC_API_URL must use HTTPS in production',
      );
    });

    it('fails in production when NEXT_PUBLIC_API_URL points to localhost, 127.0.0.1, or ::1', () => {
      expect(() => resolveWebApiBase('https://localhost:4000/api', 'production')).toThrow(
        'NEXT_PUBLIC_API_URL must not point to localhost or loopback in production',
      );
      expect(() => resolveWebApiBase('https://127.0.0.1:4000/api', 'production')).toThrow(
        'NEXT_PUBLIC_API_URL must not point to localhost or loopback in production',
      );
      expect(() => resolveWebApiBase('https://[::1]:4000/api', 'production')).toThrow(
        'NEXT_PUBLIC_API_URL must not point to localhost or loopback in production',
      );
    });

    it('accepts valid HTTPS URL in production and strips trailing slash', () => {
      expect(resolveWebApiBase('https://api.referralshop.com/api/', 'production')).toBe(
        'https://api.referralshop.com/api',
      );
    });

    it('allows local development fallback in development/test', () => {
      expect(resolveWebApiBase(undefined, 'development')).toBe('http://localhost:4000/api');
      expect(resolveWebApiBase('http://localhost:4000/api', 'development')).toBe(
        'http://localhost:4000/api',
      );
    });
  });
});
