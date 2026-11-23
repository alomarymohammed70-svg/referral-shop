'use client';

import React, { useEffect, useState } from 'react';
import {
  CommissionReadModel,
  listCommissions,
  computeCommissionSummary,
  getCommissionStatusLabel,
  getCommissionStatusBadgeClass,
  getCommissionLevelLabel,
  formatCommissionRate,
  formatCommissionAmount,
  CommissionError,
} from './commissions';
import { CurrentUser, getCurrentUser } from './auth';

export interface CommissionsPageProps {
  initialCommissions?: CommissionReadModel[] | undefined;
  initialLoading?: boolean | undefined;
  initialError?: string | null | undefined;
  initialUser?: CurrentUser | null | undefined;
}

export function CommissionsView({
  initialCommissions,
  initialLoading,
  initialError = null,
  initialUser = null,
}: CommissionsPageProps) {
  const [commissions, setCommissions] = useState<CommissionReadModel[]>(initialCommissions ?? []);
  const [loading, setLoading] = useState<boolean>(
    initialLoading ?? (initialCommissions === undefined && initialError === null),
  );
  const [error, setError] = useState<string | null>(initialError);
  const [user, setUser] = useState<CurrentUser | null>(initialUser);
  const [copied, setCopied] = useState<boolean>(false);
  const [isUnauthorized, setIsUnauthorized] = useState<boolean>(false);
  const [isForbidden, setIsForbidden] = useState<boolean>(false);

  const fetchCommissions = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    setIsUnauthorized(false);
    setIsForbidden(false);
    try {
      const data = await listCommissions();
      setCommissions(data);
    } catch (err: unknown) {
      if (err instanceof CommissionError && err.statusCode === 401) {
        setIsUnauthorized(true);
        setError('يجب تسجيل الدخول لعرض لوحة العمولات.');
      } else if (err instanceof CommissionError && err.statusCode === 403) {
        setIsForbidden(true);
        setError('ليس لديك صلاحية لعرض لوحة العمولات.');
      } else {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'تعذر تحميل بيانات العمولات حاليًا. حاول مرة أخرى.';
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!initialUser) {
      void getCurrentUser().then((u) => {
        if (u) setUser(u);
      });
    }
  }, [initialUser]);

  useEffect(() => {
    if (initialCommissions !== undefined || initialError !== null) return;
    void fetchCommissions();
  }, [initialCommissions, initialError, fetchCommissions]);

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

  if (loading) {
    return (
      <main className="commissions-shell shell" dir="rtl">
        <div className="state-card text-center" role="status">
          <div className="spinner" />
          <p>جارٍ تحميل بيانات العمولات…</p>
        </div>
      </main>
    );
  }

  if (isUnauthorized) {
    return (
      <main className="commissions-shell shell" dir="rtl">
        <div className="card text-center" role="alert" style={{ maxWidth: 540, width: '100%' }}>
          <h2>يجب تسجيل الدخول لعرض لوحة العمولات</h2>
          <p style={{ color: '#4b5563', margin: '12px 0 24px' }}>
            يرجى تسجيل الدخول بحسابك لمتابعة العمولات وشبكة الإحالة الخاصة بك.
          </p>
          <a href="/login" className="btn btn-primary" style={{ display: 'inline-block' }}>
            الانتقال إلى صفحة تسجيل الدخول
          </a>
        </div>
      </main>
    );
  }

  if (isForbidden) {
    return (
      <main className="commissions-shell shell" dir="rtl">
        <div className="card text-center" role="alert" style={{ maxWidth: 540, width: '100%' }}>
          <div className="alert-error" style={{ marginBottom: 16 }}>
            ليس لديك صلاحية لعرض لوحة العمولات
          </div>
          <a href="/" className="btn btn-secondary">
            العودة للرئيسية
          </a>
        </div>
      </main>
    );
  }

  if (error) {
    return (
      <main className="commissions-shell shell" dir="rtl">
        <div className="card text-center" role="alert" style={{ maxWidth: 540, width: '100%' }}>
          <div className="alert-error" style={{ marginBottom: 16 }}>
            {error}
          </div>
          <p style={{ color: '#4b5563', marginBottom: 20 }}>
            تعذر تحميل بيانات العمولات حاليًا. حاول مرة أخرى.
          </p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
            <button
              type="button"
              onClick={() => void fetchCommissions()}
              className="btn btn-secondary"
            >
              إعادة المحاولة
            </button>
            <a href="/" className="btn btn-link">
              العودة للرئيسية
            </a>
          </div>
        </div>
      </main>
    );
  }

  const summary = computeCommissionSummary(commissions);

  return (
    <div className="commissions-page" dir="rtl">
      <header className="page-nav-header">
        <a href="/" className="back-link">
          → العودة إلى الرئيسية
        </a>
      </header>

      <main className="commissions-container">
        {/* Page Header */}
        <div
          className="commissions-header-row"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 24,
            flexWrap: 'wrap',
            gap: 16,
          }}
        >
          <div>
            <h1 style={{ margin: 0, fontSize: '1.65rem', color: '#101b31' }}>
              لوحة العمولات والإحالات
            </h1>
            <p style={{ margin: '4px 0 0', color: '#6b7280', fontSize: '0.92rem' }}>
              متابعة العمولات المكتسبة والمستحقة بالريال اليمني من شبكة الإحالة
            </p>
          </div>
          <div style={{ display: 'flex', gap: 12 }}>
            <a href="/orders" className="btn btn-secondary">
              قائمة طلباتي
            </a>
          </div>
        </div>

        {/* Summary Cards Grid */}
        <section
          className="commissions-summary-grid"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: 16,
            marginBottom: 24,
          }}
        >
          <div
            className="summary-card card"
            style={{ background: '#f0fdfa', borderColor: '#ccfbf1' }}
          >
            <span
              style={{ fontSize: '0.85rem', color: '#0d9488', display: 'block', marginBottom: 4 }}
            >
              إجمالي العمولات المكتسبة
            </span>
            <strong style={{ fontSize: '1.6rem', color: '#0f766e', display: 'block' }}>
              {summary.totalFormatted}
            </strong>
            <small style={{ color: '#64748b', fontSize: '0.8rem' }}>
              {summary.count} حركة عمولة
            </small>
          </div>

          <div
            className="summary-card card"
            style={{ background: '#f0fdf4', borderColor: '#bbf7d0' }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 4,
              }}
            >
              <span style={{ fontSize: '0.85rem', color: '#166534' }}>مؤهلة للسحب</span>
              <span className="badge badge-commission-eligible">ELIGIBLE</span>
            </div>
            <strong style={{ fontSize: '1.6rem', color: '#15803d', display: 'block' }}>
              {summary.eligibleFormatted}
            </strong>
            <small style={{ color: '#64748b', fontSize: '0.8rem' }}>
              {summary.eligibleCount} عملية مؤكدة
            </small>
          </div>

          <div
            className="summary-card card"
            style={{ background: '#fffbeb', borderColor: '#fde68a' }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 4,
              }}
            >
              <span style={{ fontSize: '0.85rem', color: '#92400e' }}>محتجزة للأمان</span>
              <span className="badge badge-commission-held">HELD</span>
            </div>
            <strong style={{ fontSize: '1.6rem', color: '#b45309', display: 'block' }}>
              {summary.heldFormatted}
            </strong>
            <small style={{ color: '#64748b', fontSize: '0.8rem' }}>
              {summary.heldCount} قيد فترة الأمان
            </small>
          </div>

          <div
            className="summary-card card"
            style={{ background: '#f8fafc', borderColor: '#e2e8f0' }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 4,
              }}
            >
              <span style={{ fontSize: '0.85rem', color: '#64748b' }}>مستردة (ملغاة)</span>
              <span className="badge badge-commission-reversed">REVERSED</span>
            </div>
            <strong style={{ fontSize: '1.6rem', color: '#64748b', display: 'block' }}>
              {summary.reversedFormatted}
            </strong>
            <small style={{ color: '#94a3b8', fontSize: '0.8rem' }}>
              {summary.reversedCount} حركة ملغاة
            </small>
          </div>
        </section>

        {/* Referral Program Performance Section */}
        <section className="referral-box card" style={{ marginBottom: 28 }}>
          <div className="referral-header">
            <h3>بيانات برنامج الإحالة</h3>
            <span className="badge-level">L1: 20% | L2: 10% | L3: 5%</span>
          </div>

          <div className="referral-details">
            <div className="referral-item">
              <span className="label">كود الإحالة الخاص بك:</span>
              <strong className="code-text" dir="ltr">
                {user?.referralCode ?? '---'}
              </strong>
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

            <div
              className="policy-disclaimer"
              style={{
                marginTop: 12,
                padding: 10,
                background: '#f8fafc',
                borderRadius: 8,
                fontSize: '0.84rem',
                color: '#475569',
              }}
            >
              ℹ️ نسب العمولات المعتمدة: المستوى الأول 20%، المستوى الثاني 10%، والمستوى الثالث 5%.
              تُحسب العمولات تلقائيًا وبشكل ذري مع الأستاذ العام عند اكتمال الطلب.
            </div>
          </div>
        </section>

        {/* Commission Records List / Table */}
        <section className="commissions-list-section card">
          <h3 style={{ marginTop: 0, marginBottom: 16 }}>سجل حركات العمولات</h3>

          {commissions.length === 0 ? (
            <div className="commissions-empty text-center" style={{ padding: '32px 16px' }}>
              <div className="empty-icon" style={{ fontSize: '2.5rem', marginBottom: 10 }}>
                🎁
              </div>
              <h4>لا توجد عمولات مسجلة حتى الآن.</h4>
              <p style={{ color: '#6b7280', margin: '6px 0 16px', fontSize: '0.92rem' }}>
                شارك رابط الإحالة الخاص بك مع أصدقائك للحصول على عمولات فورية عند شرائهم المنتجات.
              </p>
            </div>
          ) : (
            <div className="items-table" style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'right' }}>
                <thead>
                  <tr style={{ background: '#f1f5f9', borderBottom: '1px solid #e2e8f0' }}>
                    <th style={{ padding: '12px 14px', fontSize: '0.85rem', color: '#475569' }}>
                      رقم الطلب
                    </th>
                    <th style={{ padding: '12px 14px', fontSize: '0.85rem', color: '#475569' }}>
                      المستوى
                    </th>
                    <th style={{ padding: '12px 14px', fontSize: '0.85rem', color: '#475569' }}>
                      النسبة
                    </th>
                    <th style={{ padding: '12px 14px', fontSize: '0.85rem', color: '#475569' }}>
                      المبلغ المؤهل
                    </th>
                    <th style={{ padding: '12px 14px', fontSize: '0.85rem', color: '#475569' }}>
                      مبلغ العمولة
                    </th>
                    <th style={{ padding: '12px 14px', fontSize: '0.85rem', color: '#475569' }}>
                      الحالة
                    </th>
                    <th style={{ padding: '12px 14px', fontSize: '0.85rem', color: '#475569' }}>
                      التاريخ
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {commissions.map((c) => {
                    const dateStr = new Date(c.createdAt).toLocaleDateString('ar-YE', {
                      year: 'numeric',
                      month: 'short',
                      day: 'numeric',
                    });

                    return (
                      <tr
                        key={c.id}
                        data-testid={`commission-row-${c.id}`}
                        style={{ borderBottom: '1px solid #f1f5f9' }}
                      >
                        <td style={{ padding: '12px 14px', fontWeight: 600 }}>
                          <span dir="ltr">{c.orderNumber}</span>
                        </td>
                        <td style={{ padding: '12px 14px' }}>
                          {getCommissionLevelLabel(c.level)}
                        </td>
                        <td style={{ padding: '12px 14px', fontWeight: 700, color: '#334155' }}>
                          {formatCommissionRate(c.rate)}
                        </td>
                        <td style={{ padding: '12px 14px', color: '#64748b' }}>
                          {formatCommissionAmount(c.eligibleBaseAmount)}
                        </td>
                        <td
                          style={{
                            padding: '12px 14px',
                            fontWeight: 800,
                            color: '#0f766e',
                            fontSize: '1.05rem',
                          }}
                        >
                          {formatCommissionAmount(c.amount)}
                        </td>
                        <td style={{ padding: '12px 14px' }}>
                          <span className={`badge ${getCommissionStatusBadgeClass(c.status)}`}>
                            {getCommissionStatusLabel(c.status)}
                          </span>
                        </td>
                        <td style={{ padding: '12px 14px', color: '#64748b', fontSize: '0.85rem' }}>
                          {dateStr}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
