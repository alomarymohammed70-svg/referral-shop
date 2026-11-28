import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  ADMIN_ROLES,
  AuthError,
  formatRoleLabels,
  getCurrentUser,
  hasAdminRole,
  hasAdjustmentMutateRole,
  hasAdjustmentViewRole,
  loginAdmin,
  logoutAdmin,
  normalizeYemenLocalPhone,
  sanitizeLocalPhoneInput,
} from './auth';
import AdminPanel, { api } from './admin-panel';
import LoginPage from './login/page';
import { LoginView } from './login/login-view';

describe('INT-002-A — Admin Web Authentication & Session Handling', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  describe('1. Role Authorization and Labeling', () => {
    it('defines exactly the approved admin roles', () => {
      expect(ADMIN_ROLES).toContain('order_employee');
      expect(ADMIN_ROLES).toContain('finance_employee');
      expect(ADMIN_ROLES).toContain('product_manager');
      expect(ADMIN_ROLES).toContain('system_manager');
      expect(ADMIN_ROLES).toContain('system_owner');
      expect((ADMIN_ROLES as readonly string[]).includes('user')).toBe(false);
    });

    it('identifies admin roles correctly and rejects normal customer role', () => {
      expect(hasAdminRole(['system_manager'])).toBe(true);
      expect(hasAdminRole(['finance_employee'])).toBe(true);
      expect(hasAdminRole(['order_employee'])).toBe(true);
      expect(hasAdminRole(['product_manager'])).toBe(true);
      expect(hasAdminRole(['system_owner'])).toBe(true);
      expect(hasAdminRole(['user'])).toBe(false);
      expect(hasAdminRole([])).toBe(false);
      expect(hasAdminRole(null)).toBe(false);
      expect(hasAdminRole(undefined)).toBe(false);
    });

    it('identifies adjustment roles accurately', () => {
      expect(hasAdjustmentViewRole(['finance_employee'])).toBe(true);
      expect(hasAdjustmentViewRole(['system_manager'])).toBe(true);
      expect(hasAdjustmentViewRole(['system_owner'])).toBe(true);
      expect(hasAdjustmentViewRole(['order_employee'])).toBe(false);
      expect(hasAdjustmentViewRole(['user'])).toBe(false);

      expect(hasAdjustmentMutateRole(['system_owner'])).toBe(true);
      expect(hasAdjustmentMutateRole(['system_manager'])).toBe(false);
      expect(hasAdjustmentMutateRole(['finance_employee'])).toBe(false);
      expect(hasAdjustmentMutateRole(['order_employee'])).toBe(false);
      expect(hasAdjustmentMutateRole(['user'])).toBe(false);
    });

    it('formats role labels to Arabic descriptions', () => {
      expect(formatRoleLabels(['system_manager'])).toBe('مدير نظام');
      expect(formatRoleLabels(['order_employee'])).toBe('موظف طلبات');
      expect(formatRoleLabels(['user'])).toBe('مستخدم (عميل)');
      expect(formatRoleLabels([])).toBe('بدون دور');
    });
  });

  describe('2. Session Check (GET /api/auth/me)', () => {
    it('returns user when session is valid and credentials include is used', async () => {
      const mockUser = {
        id: 'usr-admin-1',
        phoneNumberE164: '+967700000001',
        status: 'active',
        referralCode: 'ADM001',
        roles: ['system_manager'],
      };

      let capturedInit: RequestInit | undefined;
      globalThis.fetch = vi.fn().mockImplementation((_url, init) => {
        capturedInit = init;
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ user: mockUser }),
        });
      });

      const user = await getCurrentUser('http://test-api/api');
      expect(user).toEqual(mockUser);
      expect(capturedInit?.credentials).toBe('include');
    });

    it('returns null when 401 Unauthorized is returned', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
      });

      const user = await getCurrentUser('http://test-api/api');
      expect(user).toBeNull();
    });

    it('throws AuthError 403 with Arabic message when 403 Forbidden is returned', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
      });

      await expect(getCurrentUser('http://test-api/api')).rejects.toThrow(
        'غير مصرح لك بالوصول إلى لوحة الإدارة — يتطلب دورًا إداريًا',
      );
    });
  });

  describe('3. Login Flow (POST /api/auth/login)', () => {
    it('submits credentials with credentials: "include" and returns user for admin role', async () => {
      const mockAdmin = {
        id: 'usr-admin-1',
        phoneNumberE164: '+967700000001',
        status: 'active',
        referralCode: 'ADM001',
        roles: ['system_manager'],
      };

      let capturedUrl = '';
      let capturedInit: RequestInit | undefined;
      globalThis.fetch = vi.fn().mockImplementation((url, init) => {
        capturedUrl = String(url);
        capturedInit = init;
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ user: mockAdmin }),
        });
      });

      const user = await loginAdmin('+967700000001', 'Admin@Secret123', 'http://test-api/api');
      expect(capturedUrl).toBe('http://test-api/api/auth/login');
      expect(capturedInit?.credentials).toBe('include');
      expect(capturedInit?.method).toBe('POST');
      expect(JSON.parse(String(capturedInit?.body))).toEqual({
        phoneNumber: '+967700000001',
        password: 'Admin@Secret123',
      });
      expect(user).toEqual(mockAdmin);
    });

    it('rejects login with 403 if authenticated user lacks admin roles', async () => {
      const mockCustomer = {
        id: 'usr-cust-1',
        phoneNumberE164: '+967799999999',
        status: 'active',
        referralCode: 'CUST01',
        roles: ['user'],
      };

      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ user: mockCustomer }),
      });

      await expect(
        loginAdmin('+967799999999', 'CustomerPass123', 'http://test-api/api'),
      ).rejects.toThrow('غير مصرح لك بالوصول إلى لوحة الإدارة — يتطلب دورًا إداريًا');
    });

    it('translates 401 error to clear Arabic message', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({ statusCode: 401, message: 'Unauthorized' }),
      });

      try {
        await loginAdmin('+967700000001', 'WrongPassword', 'http://test-api/api');
        expect.unreachable();
      } catch (e: any) {
        expect(e).toBeInstanceOf(AuthError);
        expect(e.statusCode).toBe(401);
        expect(e.message).toBe('رقم الهاتف أو كلمة المرور غير صحيحة');
        expect(e.message).not.toContain('{"statusCode":401');
      }
    });

    it('translates 429 rate limit error to Arabic', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 429,
        json: async () => ({ statusCode: 429, message: 'Too Many Requests' }),
      });

      try {
        await loginAdmin('+967700000001', 'AnyPassword', 'http://test-api/api');
        expect.unreachable();
      } catch (e: any) {
        expect(e).toBeInstanceOf(AuthError);
        expect(e.statusCode).toBe(429);
        expect(e.message).toBe('تم تجاوز عدد المحاولات المسموح بها، يرجى المحاولة لاحقًا');
      }
    });

    it('validates required fields before calling API', async () => {
      const fetchSpy = vi.fn();
      globalThis.fetch = fetchSpy;

      await expect(loginAdmin('', 'somepass')).rejects.toThrow('يرجى إدخال رقم الهاتف وكلمة المرور');
      await expect(loginAdmin('+967700000001', '')).rejects.toThrow('يرجى إدخال رقم الهاتف وكلمة المرور');
      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });

  describe('4. Logout Flow (POST /api/auth/logout)', () => {
    it('calls logout endpoint with credentials: "include"', async () => {
      let capturedInit: RequestInit | undefined;
      globalThis.fetch = vi.fn().mockImplementation((_url, init) => {
        capturedInit = init;
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ success: true }),
        });
      });

      await logoutAdmin('http://test-api/api');
      expect(capturedInit?.credentials).toBe('include');
      expect(capturedInit?.method).toBe('POST');
    });
  });

  describe('5. Unified 401 & 403 API Error Interception in Admin Panel', () => {
    it('throws AuthError 401 with Arabic message instead of raw JSON on 401', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        text: async () => '{"statusCode":401,"message":"Unauthorized"}',
      });

      try {
        await api('/admin/dashboard');
        expect.unreachable();
      } catch (err: any) {
        expect(err).toBeInstanceOf(AuthError);
        expect(err.statusCode).toBe(401);
        expect(err.message).toBe('انتهت الجلسة أو يجب تسجيل الدخول للمتابعة');
        expect(err.message).not.toContain('{"statusCode":401');
      }
    });

    it('throws AuthError 403 with Arabic message distinct from 401 on 403', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        text: async () => '{"statusCode":403,"message":"Forbidden"}',
      });

      try {
        await api('/admin/users');
        expect.unreachable();
      } catch (err: any) {
        expect(err).toBeInstanceOf(AuthError);
        expect(err.statusCode).toBe(403);
        expect(err.message).toBe('غير مصرح لك بتنفيذ هذه العملية (صلاحيات غير كافية)');
      }
    });
  });

  describe('6. UI Protection & State Rendering', () => {
    it('renders checking state during initial session verification', () => {
      const html = renderToStaticMarkup(<AdminPanel initialAuthStatus="checking" />);
      expect(html).toContain('جارٍ التحقق من الجلسة والصلاحيات…');
      expect(html).not.toContain('لوحة تحكم الإدارة');
      expect(html).not.toContain('دليل المستخدمين');
    });

    it('renders unauthenticated state with login link when session is missing/expired', () => {
      const html = renderToStaticMarkup(<AdminPanel initialAuthStatus="unauthenticated" />);
      expect(html).toContain('انتهت الجلسة أو يجب تسجيل الدخول للمتابعة');
      expect(html).toContain('/login');
      expect(html).toContain('الانتقال إلى صفحة تسجيل الدخول');
      expect(html).not.toContain('لوحة تحكم الإدارة');
      expect(html).not.toContain('دليل المستخدمين');
    });

    it('renders 403 forbidden state with user info and logout button when user is non-admin', () => {
      const nonAdminUser = {
        id: 'u-cust',
        phoneNumberE164: '+967711223344',
        status: 'active',
        referralCode: 'REG001',
        roles: ['user'],
      };
      const html = renderToStaticMarkup(
        <AdminPanel initialAuthStatus="forbidden" initialUser={nonAdminUser} />,
      );
      expect(html).toContain('403 — غير مصرح');
      expect(html).toContain('+967711223344');
      expect(html).toContain('مستخدم (عميل)');
      expect(html).toContain('تسجيل الخروج والتبديل لحساب إداري');
      expect(html).not.toContain('لوحة تحكم الإدارة');
      expect(html).not.toContain('دليل المستخدمين');
    });

    it('renders admin shell with user details and logout button when authenticated as admin', () => {
      const adminUser = {
        id: 'u-adm',
        phoneNumberE164: '+967700000001',
        status: 'active',
        referralCode: 'ADM999',
        roles: ['system_manager'],
      };
      const html = renderToStaticMarkup(
        <AdminPanel initialAuthStatus="authenticated" initialUser={adminUser} initialSection="dashboard" />,
      );
      expect(html).toContain('لوحة تحكم الإدارة');
      expect(html).toContain('+967700000001');
      expect(html).toContain('مدير نظام');
      expect(html).toContain('تسجيل الخروج');
    });

    it('renders login page with RTL Arabic form and controls', () => {
      // Mock fetch for initial check returning null
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
      });

      const html = renderToStaticMarkup(<LoginPage />);
      expect(html).toContain('تسجيل الدخول');
      expect(html).toContain('dir="rtl"');
    });

    it('supports testable initialChecking state on LoginView component', () => {
      const checkingHtml = renderToStaticMarkup(<LoginView initialChecking={true} />);
      expect(checkingHtml).toContain('جارٍ التحقق من الجلسة…');

      const readyHtml = renderToStaticMarkup(<LoginView initialChecking={false} />);
      expect(readyHtml).toContain('تسجيل الدخول');
      expect(readyHtml).toContain('+967');
      expect(readyHtml).toContain('placeholder="700000001"');
      expect(readyHtml).not.toContain('جارٍ التحقق من الجلسة…');
    });

    it('normalizes local Yemen phone numbers to E.164 and rejects country code/invalid input', () => {
      expect(normalizeYemenLocalPhone('700000001')).toBe('+967700000001');
      expect(normalizeYemenLocalPhone(' 771 234 567 ')).toBe('+967771234567');
      expect(sanitizeLocalPhoneInput('+967700000001')).toBe('967700000');

      expect(() => normalizeYemenLocalPhone('+967700000001')).toThrow(
        'أدخل الرقم المحلي فقط بدون رمز الدولة (+967)',
      );
      expect(() => normalizeYemenLocalPhone('967700000001')).toThrow(
        'أدخل الرقم المحلي فقط بدون رمز الدولة (+967)',
      );
      expect(() => normalizeYemenLocalPhone('00967700000001')).toThrow(
        'أدخل الرقم المحلي فقط بدون رمز الدولة (+967)',
      );
      expect(() => normalizeYemenLocalPhone('12345')).toThrow(
        'يرجى إدخال رقم هاتف يمني محلي صالح (مثال: 700000001)',
      );
    });
  });
});
