import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import HomePage from './page';
import { HomeView } from './home-view';

describe('INT-003-A — User Web Home & Route Protection', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  describe('Route Protection States', () => {
    it('1. renders loading state while checking session and permissions', () => {
      const html = renderToStaticMarkup(<HomeView initialAuthStatus="checking" />);

      expect(html).toContain('جارٍ التحقق من الجلسة والصلاحيات…');
      expect(html).toContain('spinner');
      expect(html).toContain('dir="rtl"');
    });

    it('2. renders unauthenticated state with direct redirect link to /login on 401', () => {
      const html = renderToStaticMarkup(<HomeView initialAuthStatus="unauthenticated" />);

      expect(html).toContain('يجب تسجيل الدخول للمتابعة');
      expect(html).toContain('انتهت الجلسة أو لم يتم تسجيل الدخول بعد.');
      expect(html).toContain('href="/login"');
      expect(html).toContain('الانتقال إلى صفحة تسجيل الدخول');
    });

    it('3. renders clear Arabic message on 403 forbidden without exposing raw JSON', () => {
      const html = renderToStaticMarkup(<HomeView initialAuthStatus="forbidden" />);

      expect(html).toContain('ليس لديك صلاحية للوصول إلى هذه الصفحة');
      expect(html).toContain('تسجيل الخروج');
      expect(html).not.toContain('statusCode');
      expect(html).not.toContain('403');
    });
  });

  describe('Authenticated Dashboard Rendering', () => {
    const mockUser = {
      id: 'usr-100',
      phoneNumberE164: '+967711223344',
      status: 'active',
      referralCode: 'YEMEN2026',
      referredByUserId: 'usr-sponsor-1',
      roles: ['user'],
    };

    it('4. renders authenticated user dashboard with phone number and logout button', () => {
      const html = renderToStaticMarkup(
        <HomeView initialAuthStatus="authenticated" initialUser={mockUser} />,
      );

      expect(html).toContain('متجر الإحالة');
      expect(html).toContain('+967711223344');
      expect(html).toContain('تسجيل الخروج');
      expect(html).toContain('أهلاً بك في متجر الإحالة الرقمي');
    });

    it('5. displays referral program box with user referral code and direct link', () => {
      const html = renderToStaticMarkup(
        <HomeView initialAuthStatus="authenticated" initialUser={mockUser} />,
      );

      expect(html).toContain('برنامج الإحالة والمكافآت');
      expect(html).toContain('L1: 20% | L2: 10% | L3: 5%');
      expect(html).toContain('كود الإحالة الخاص بك:');
      expect(html).toContain('YEMEN2026');
      expect(html).toContain('نسخ الرابط');
      expect(html).toContain('تم تسجيل حسابك عبر وسيط إحالة معتمد في النظام.');
    });

    it('6. displays user overview cards for upcoming features (Catalog, Orders, Wallet, Withdrawals)', () => {
      const html = renderToStaticMarkup(
        <HomeView initialAuthStatus="authenticated" initialUser={mockUser} />,
      );

      expect(html).toContain('كتالوج المنتجات');
      expect(html).toContain('طلباتي');
      expect(html).toContain('المحفظة والأستاذ العام');
      expect(html).toContain('طلبات السحب');
    });

    it('7. verifies no sensitive tokens or passwords appear in the rendered markup', () => {
      const html = renderToStaticMarkup(
        <HomeView initialAuthStatus="authenticated" initialUser={mockUser} />,
      );

      expect(html).not.toContain('password');
      expect(html).not.toContain('secret');
      expect(html).not.toContain('cookie');
      expect(html).not.toContain('sessionToken');
    });

    it('8. renders default HomePage App Router entry point cleanly', () => {
      const html = renderToStaticMarkup(<HomePage />);
      expect(html).toContain('spinner');
    });
  });
});
