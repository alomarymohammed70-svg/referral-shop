'use client';

import React, { useEffect, useState } from 'react';
import { CurrentUser, getCurrentUser, logoutUser, AuthError } from './auth';
import ProductCatalog from './catalog';
import { ProductDetails } from './products';

export interface HomePageProps {
  initialUser?: CurrentUser | null | undefined;
  initialAuthStatus?: 'checking' | 'authenticated' | 'unauthenticated' | 'forbidden' | undefined;
  initialProducts?: ProductDetails[] | undefined;
}

export function HomeView({
  initialUser = null,
  initialAuthStatus,
  initialProducts,
}: HomePageProps) {
  const [authStatus, setAuthStatus] = useState<'checking' | 'authenticated' | 'unauthenticated' | 'forbidden'>(
    initialAuthStatus ?? (initialUser ? 'authenticated' : 'checking'),
  );
  const [user, setUser] = useState<CurrentUser | null>(initialUser);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (initialAuthStatus) return;

    let active = true;
    async function checkSession() {
      try {
        const currentUser = await getCurrentUser();
        if (!active) return;

        if (!currentUser) {
          setAuthStatus('unauthenticated');
          return;
        }

        setUser(currentUser);
        setAuthStatus('authenticated');
      } catch (err: unknown) {
        if (!active) return;
        if (err instanceof AuthError && err.statusCode === 403) {
          setAuthStatus('forbidden');
        } else {
          setAuthStatus('unauthenticated');
        }
      }
    }

    void checkSession();
    return () => {
      active = false;
    };
  }, [initialAuthStatus]);

  async function handleLogout() {
    try {
      await logoutUser();
    } finally {
      setUser(null);
      setAuthStatus('unauthenticated');
      if (typeof window !== 'undefined') {
        window.location.href = '/login';
      }
    }
  }

  function handleCopyReferralLink() {
    if (!user) return;
    const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
    const link = `${origin}/login?ref=${user.referralCode}`;
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  }

  if (authStatus === 'checking') {
    return (
      <main className="shell" dir="rtl">
        <div className="state-card">
          <div className="spinner" />
          <p>جارٍ التحقق من الجلسة والصلاحيات…</p>
        </div>
      </main>
    );
  }

  if (authStatus === 'unauthenticated') {
    return (
      <main className="shell" dir="rtl">
        <div className="card text-center" style={{ width: '100%', maxWidth: 640 }}>
          <h2>يجب تسجيل الدخول للمتابعة</h2>
          <p>انتهت الجلسة أو لم يتم تسجيل الدخول بعد.</p>
          <a href="/login" className="btn btn-primary" style={{ display: 'inline-block', marginTop: 16 }}>
            الانتقال إلى صفحة تسجيل الدخول
          </a>
        </div>
        <section className="catalog-section" style={{ width: '100%', maxWidth: 1040, marginTop: 32 }}>
          <div className="section-header" style={{ marginBottom: 16 }}>
            <h3>كتالوج المنتجات العامة</h3>
            <p style={{ color: '#6b7280', margin: '4px 0 0' }}>
              تصفح المنتجات بأسعارها المعتمدة بالريال اليمني.
            </p>
          </div>
          <ProductCatalog initialProducts={initialProducts} />
        </section>
      </main>
    );
  }

  if (authStatus === 'forbidden') {
    return (
      <main className="shell" dir="rtl">
        <div className="card text-center">
          <div className="alert-error" role="alert">
            ليس لديك صلاحية للوصول إلى هذه الصفحة
          </div>
          <button type="button" onClick={handleLogout} className="btn btn-secondary" style={{ marginTop: 16 }}>
            تسجيل الخروج
          </button>
        </div>
      </main>
    );
  }

  return (
    <div className="user-layout" dir="rtl">
      <header className="user-header">
        <div className="header-brand">
          <div className="brand-mark">م</div>
          <h1>متجر الإحالة</h1>
        </div>
        <div className="header-user">
          <a href="/withdrawals" className="header-nav-link" style={{ textDecoration: 'none', color: '#1b9b89', fontWeight: 700, marginLeft: 16 }}>
            السحوبات
          </a>
          <a href="/wallet" className="header-nav-link" style={{ textDecoration: 'none', color: '#1b9b89', fontWeight: 700, marginLeft: 16 }}>
            المحفظة
          </a>
          <a href="/commissions" className="header-nav-link" style={{ textDecoration: 'none', color: '#1b9b89', fontWeight: 700, marginLeft: 16 }}>
            العمولات
          </a>
          <a href="/orders" className="header-nav-link" style={{ textDecoration: 'none', color: '#1b9b89', fontWeight: 700, marginLeft: 16 }}>
            طلباتي
          </a>
          <a href="/cart" className="header-nav-link" style={{ textDecoration: 'none', color: '#1b9b89', fontWeight: 700, marginLeft: 20 }}>
            🛒 السلة
          </a>

          <span className="user-phone-badge" dir="ltr">
            {user?.phoneNumberE164}
          </span>
          <button type="button" onClick={handleLogout} className="btn-logout" title="تسجيل الخروج من الحساب">
            تسجيل الخروج
          </button>
        </div>
      </header>

      <main className="user-content">
        <section className="welcome-banner">
          <h2>أهلاً بك في متجر الإحالة الرقمي</h2>
          <p>تسوق المنتجات وشارك كود الإحالة الخاص بك واربح عمولات فورية وموثقة في الأستاذ العام.</p>
        </section>

        <section className="referral-box card">
          <div className="referral-header">
            <h3>برنامج الإحالة والمكافآت</h3>
            <span className="badge-level">L1: 20% | L2: 10% | L3: 5%</span>
          </div>

          <div className="referral-details">
            <div className="referral-item">
              <span className="label">كود الإحالة الخاص بك:</span>
              <strong className="code-text" dir="ltr">{user?.referralCode}</strong>
            </div>

            <div className="referral-item">
              <span className="label">رابط الدعوة المباشر:</span>
              <div className="copy-group">
                <input
                  type="text"
                  dir="ltr"
                  readOnly
                  value={
                    typeof window !== 'undefined'
                      ? `${window.location.origin}/login?ref=${user?.referralCode ?? ''}`
                      : `http://localhost:3000/login?ref=${user?.referralCode ?? ''}`
                  }
                  className="copy-input"
                />
                <button type="button" onClick={handleCopyReferralLink} className="btn-copy">
                  {copied ? 'تم النسخ!' : 'نسخ الرابط'}
                </button>
              </div>
            </div>

            {user?.referredByUserId && (
              <div className="sponsor-info">
                <small className="muted">تم تسجيل حسابك عبر وسيط إحالة معتمد في النظام.</small>
              </div>
            )}

            <div className="referral-dashboard-link" style={{ marginTop: 14 }}>
              <a href="/commissions" className="btn btn-secondary" style={{ display: 'inline-block', fontSize: '0.9rem' }}>
                عرض لوحة العمولات المكتسبة
              </a>
            </div>
          </div>
        </section>


        {/* Real Product Catalog Section */}
        <section className="catalog-section card" style={{ marginTop: 24, marginBottom: 28 }}>
          <div className="section-header" style={{ marginBottom: 20 }}>
            <h3 style={{ margin: 0, fontSize: '1.25rem', color: '#101b31' }}>كتالوج المنتجات</h3>
            <p style={{ color: '#6b7280', margin: '4px 0 0', fontSize: '0.9rem' }}>
              تصفح المنتجات بأسعارها المعتمدة بالريال اليمني مباشرة من النظام المركزي.
            </p>
          </div>
          <ProductCatalog initialProducts={initialProducts} />
        </section>

        <div className="features-grid">
          <a href="/orders" className="feature-card card" style={{ textDecoration: 'none', color: 'inherit' }}>
            <div className="feature-icon">📦</div>
            <h4>طلباتي</h4>
            <p>متابعة وتتبع دورة حياة طلباتك وتحديثاتها.</p>
            <span className="feature-status" style={{ background: '#dcfce7', color: '#166534' }}>مفعل الآن</span>
          </a>

          <a href="/wallet" className="feature-card card" style={{ textDecoration: 'none', color: 'inherit' }}>
            <div className="feature-icon">💳</div>
            <h4>المحفظة والأستاذ العام</h4>
            <p>عرض رصيدك المتاح وسجل الحركات المالية الموثقة.</p>
            <span className="feature-status" style={{ background: '#dcfce7', color: '#166534' }}>مفعل الآن</span>
          </a>

          <a href="/withdrawals" className="feature-card card" style={{ textDecoration: 'none', color: 'inherit' }}>
            <div className="feature-icon">💸</div>
            <h4>طلبات السحب</h4>
            <p>سحب الأرباح بسهولة عبر البنوك أو الصرافات أو المحافظ.</p>
            <span className="feature-status" style={{ background: '#dcfce7', color: '#166534' }}>مفعل الآن</span>
          </a>
        </div>
      </main>
    </div>
  );
}
