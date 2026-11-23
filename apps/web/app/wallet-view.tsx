'use client';

import React, { useEffect, useState } from 'react';
import {
  WalletBalance,
  LedgerEntryRecord,
  getWallet,
  getWalletTransactions,
  reconcileWallet,
  formatWalletAmount,
  getLedgerDirectionLabel,
  getLedgerDirectionBadgeClass,
  getLedgerEntryTypeLabel,
  WalletError,
} from './wallet';
import { CurrentUser, getCurrentUser } from './auth';

export interface WalletPageProps {
  initialBalance?: WalletBalance | undefined;
  initialTransactions?: LedgerEntryRecord[] | undefined;
  initialLoading?: boolean | undefined;
  initialError?: string | null | undefined;
  initialUser?: CurrentUser | null | undefined;
  initialUnauthorized?: boolean | undefined;
  initialForbidden?: boolean | undefined;
}

export function WalletView({
  initialBalance,
  initialTransactions,
  initialLoading,
  initialError = null,
  initialUser = null,
  initialUnauthorized = false,
  initialForbidden = false,
}: WalletPageProps) {
  const [wallet, setWallet] = useState<WalletBalance | null>(initialBalance ?? null);
  const [transactions, setTransactions] = useState<LedgerEntryRecord[]>(initialTransactions ?? []);
  const [loading, setLoading] = useState<boolean>(
    initialLoading ?? (initialBalance === undefined && initialError === null && !initialUnauthorized && !initialForbidden),
  );
  const [error, setError] = useState<string | null>(initialError);
  const [user, setUser] = useState<CurrentUser | null>(initialUser);
  const [isUnauthorized, setIsUnauthorized] = useState<boolean>(initialUnauthorized);
  const [isForbidden, setIsForbidden] = useState<boolean>(initialForbidden);
  const [reconciling, setReconciling] = useState<boolean>(false);
  const [reconcileMessage, setReconcileMessage] = useState<string | null>(null);

  const fetchWalletData = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    setIsUnauthorized(false);
    setIsForbidden(false);
    setReconcileMessage(null);
    try {
      const [walletData, txsData] = await Promise.all([
        getWallet(),
        getWalletTransactions(),
      ]);
      setWallet(walletData);
      setTransactions(txsData);
    } catch (err: unknown) {
      if (err instanceof WalletError && err.statusCode === 401) {
        setIsUnauthorized(true);
        setError('يجب تسجيل الدخول لعرض المحفظة.');
      } else if (err instanceof WalletError && err.statusCode === 403) {
        setIsForbidden(true);
        setError('ليس لديك صلاحية لعرض المحفظة.');
      } else {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'تعذر تحميل بيانات المحفظة والأستاذ العام حاليًا. حاول مرة أخرى.';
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
    if (initialBalance !== undefined || initialError !== null) return;
    void fetchWalletData();
  }, [initialBalance, initialError, fetchWalletData]);

  async function handleAuditReconciliation() {
    if (reconciling) return;
    setReconciling(true);
    setReconcileMessage(null);
    try {
      const auditResult = await reconcileWallet();
      setWallet(auditResult);
      setReconcileMessage(
        auditResult.reconciled
          ? 'تم فحص وتدقيق القيود: الحسابات متطابقة مع الأستاذ العام.'
          : 'تنبيه: يوجد عدم تطابق بين الرصيد والأستاذ العام يتطلب مراجعة النظام.',
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'تعذر تدقيق مطابقة الحسابات حاليًا.';
      setReconcileMessage(msg);
    } finally {
      setReconciling(false);
    }
  }

  if (loading) {
    return (
      <main className="wallet-shell shell" dir="rtl">
        <div className="state-card text-center" role="status">
          <div className="spinner" />
          <p>جارٍ تحميل بيانات المحفظة والأستاذ العام…</p>
        </div>
      </main>
    );
  }

  if (isUnauthorized) {
    return (
      <main className="wallet-shell shell" dir="rtl">
        <div className="card text-center" role="alert" style={{ maxWidth: 540, width: '100%' }}>
          <h2>يجب تسجيل الدخول لعرض المحفظة</h2>
          <p style={{ color: '#4b5563', margin: '12px 0 24px' }}>
            يرجى تسجيل الدخول بحسابك للاطلاع على رصيدك المتاح وسجل قيود الأستاذ العام.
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
      <main className="wallet-shell shell" dir="rtl">
        <div className="card text-center" role="alert" style={{ maxWidth: 540, width: '100%' }}>
          <div className="alert-error" style={{ marginBottom: 16 }}>
            ليس لديك صلاحية لعرض المحفظة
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
      <main className="wallet-shell shell" dir="rtl">
        <div className="card text-center" role="alert" style={{ maxWidth: 540, width: '100%' }}>
          <div className="alert-error" style={{ marginBottom: 16 }}>
            {error}
          </div>
          <p style={{ color: '#4b5563', marginBottom: 20 }}>
            تعذر تحميل بيانات المحفظة حاليًا. حاول مرة أخرى.
          </p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
            <button
              type="button"
              onClick={() => void fetchWalletData()}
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

  return (
    <div className="wallet-page" dir="rtl">
      <header className="page-nav-header">
        <a href="/" className="back-link">
          → العودة إلى الرئيسية
        </a>
      </header>

      <main className="wallet-container">
        {/* Page Header */}
        <div
          className="wallet-header-row"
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
              المحفظة والأستاذ العام
            </h1>
            <p style={{ margin: '4px 0 0', color: '#6b7280', fontSize: '0.92rem' }}>
              متابعة الرصيد المتاح والقيود المحاسبية بالريال اليمني الموثقة في الأستاذ العام
            </p>
          </div>
          <div style={{ display: 'flex', gap: 12 }}>
            <a href="/withdrawals" className="btn btn-primary">
              طلب سحب
            </a>
            <a href="/commissions" className="btn btn-secondary">
              لوحة العمولات
            </a>
            <a href="/orders" className="btn btn-secondary">
              طلباتي
            </a>
          </div>
        </div>

        {/* Balance & Audit Cards Grid */}
        <section
          className="wallet-summary-grid"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
            gap: 16,
            marginBottom: 24,
          }}
        >
          {/* Card 1: Available Balance */}
          <div
            className="summary-card card"
            style={{ background: '#f0fdfa', borderColor: '#ccfbf1' }}
          >
            <span
              style={{ fontSize: '0.85rem', color: '#0d9488', display: 'block', marginBottom: 4 }}
            >
              الرصيد المتاح (Available Balance)
            </span>
            <strong
              data-testid="wallet-available-balance"
              style={{ fontSize: '1.75rem', color: '#0f766e', display: 'block' }}
            >
              {wallet ? formatWalletAmount(wallet.availableBalance) : '0.00 ر.ي'}
            </strong>
            <small style={{ color: '#64748b', fontSize: '0.8rem', display: 'block', marginBottom: 10 }}>
              الرصيد الفعلي المعتمد في حسابك
            </small>
            <a
              href="/withdrawals"
              className="btn btn-primary"
              style={{ display: 'inline-block', fontSize: '0.82rem', padding: '6px 14px' }}
            >
              طلب سحب الرصيد ←
            </a>
          </div>

          {/* Card 2: Ledger Derived Balance */}
          <div
            className="summary-card card"
            style={{ background: '#f8fafc', borderColor: '#e2e8f0' }}
          >
            <span
              style={{ fontSize: '0.85rem', color: '#475569', display: 'block', marginBottom: 4 }}
            >
              رصيد الأستاذ العام (Ledger Projection)
            </span>
            <strong
              data-testid="wallet-ledger-balance"
              style={{ fontSize: '1.75rem', color: '#334155', display: 'block' }}
            >
              {wallet ? formatWalletAmount(wallet.ledgerDerivedBalance) : '0.00 ر.ي'}
            </strong>
            <small style={{ color: '#64748b', fontSize: '0.8rem' }}>
              القيمة المستنتجة من مجموع قيود الأستاذ
            </small>
          </div>

          {/* Card 3: Reconciliation State */}
          <div
            className="summary-card card"
            style={{
              background: wallet?.reconciled ? '#f0fdf4' : '#fffbeb',
              borderColor: wallet?.reconciled ? '#bbf7d0' : '#fde68a',
            }}
          >
            <span
              style={{
                fontSize: '0.85rem',
                color: wallet?.reconciled ? '#166534' : '#92400e',
                display: 'block',
                marginBottom: 6,
              }}
            >
              حالة المطابقة المحاسبية (Audit)
            </span>
            <div style={{ marginBottom: 8 }}>
              {wallet?.reconciled ? (
                <span
                  data-testid="wallet-reconciled-badge"
                  className="badge badge-reconciled-true"
                  style={{
                    background: '#dcfce7',
                    color: '#166534',
                    border: '1px solid #bbf7d0',
                    padding: '4px 8px',
                    borderRadius: 6,
                    fontSize: '0.85rem',
                    fontWeight: 700,
                  }}
                >
                  ✓ الحسابات متطابقة
                </span>
              ) : (
                <span
                  data-testid="wallet-reconciled-badge"
                  className="badge badge-reconciled-false"
                  style={{
                    background: '#fef3c7',
                    color: '#92400e',
                    border: '1px solid #fde68a',
                    padding: '4px 8px',
                    borderRadius: 6,
                    fontSize: '0.85rem',
                    fontWeight: 700,
                  }}
                >
                  ⚠️ يحتاج الحساب إلى مراجعة
                </span>
              )}
            </div>
            <div style={{ marginTop: 8 }}>
              <button
                type="button"
                onClick={() => void handleAuditReconciliation()}
                disabled={reconciling}
                className="btn btn-secondary"
                style={{ fontSize: '0.8rem', padding: '4px 10px' }}
              >
                {reconciling ? 'جارٍ التدقيق…' : 'تدقيق ومطابقة الآن'}
              </button>
            </div>
          </div>
        </section>

        {reconcileMessage && (
          <div
            className="alert-info"
            role="status"
            style={{
              marginBottom: 20,
              padding: '10px 14px',
              borderRadius: 8,
              background: '#eff6ff',
              color: '#1e40af',
              border: '1px solid #bfdbfe',
              fontSize: '0.9rem',
            }}
          >
            {reconcileMessage}
          </div>
        )}

        {/* Informational Disclaimer */}
        <section
          className="card"
          style={{
            marginBottom: 24,
            padding: 14,
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            fontSize: '0.86rem',
            color: '#475569',
          }}
        >
          ℹ️ <strong>ملاحظة مالية:</strong> سجل الأستاذ العام (Ledger) هو مصدر الحقيقة المالي
          المركزي في النظام. يتم تسجيل قيود العمولات المستحقة وعمليات السحب فورياً وبشكل ذري،
          ولا يمكن تعديل القيود أو حذفها بعد إنشائها.
        </section>

        {/* Ledger Transactions Section */}
        <section className="wallet-transactions-section card">
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 16,
              flexWrap: 'wrap',
              gap: 8,
            }}
          >
            <div>
              <h3 style={{ margin: 0, fontSize: '1.2rem', color: '#101b31' }}>
                سجل حركات الأستاذ العام
              </h3>
              <p style={{ margin: '2px 0 0', color: '#64748b', fontSize: '0.85rem' }}>
                القيود التراكمية المسجلة لمحفظتك بحسب الترتيب الزمني
              </p>
            </div>
            <span style={{ fontSize: '0.85rem', color: '#64748b' }}>
              إجمالي الحركات: {transactions.length}
            </span>
          </div>

          {transactions.length === 0 ? (
            <div
              className="wallet-empty text-center"
              data-testid="wallet-empty-state"
              style={{ padding: '36px 16px' }}
            >
              <div className="empty-icon" style={{ fontSize: '2.5rem', marginBottom: 10 }}>
                💳
              </div>
              <h4 style={{ margin: '0 0 6px', color: '#1f2937' }}>
                لا توجد حركات مالية حتى الآن.
              </h4>
              <p style={{ color: '#6b7280', margin: 0, fontSize: '0.9rem' }}>
                ستظهر هنا قيود العمولات المعتمدة وعمليات السحب فور تسجيلها في الأستاذ العام.
              </p>
            </div>
          ) : (
            <div className="items-table" style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'right' }}>
                <thead>
                  <tr style={{ background: '#f1f5f9', borderBottom: '1px solid #e2e8f0' }}>
                    <th style={{ padding: '12px 14px', fontSize: '0.85rem', color: '#475569' }}>
                      معرف القيد
                    </th>
                    <th style={{ padding: '12px 14px', fontSize: '0.85rem', color: '#475569' }}>
                      نوع الحركة
                    </th>
                    <th style={{ padding: '12px 14px', fontSize: '0.85rem', color: '#475569' }}>
                      الاتجاه
                    </th>
                    <th style={{ padding: '12px 14px', fontSize: '0.85rem', color: '#475569' }}>
                      المبلغ
                    </th>
                    <th style={{ padding: '12px 14px', fontSize: '0.85rem', color: '#475569' }}>
                      البيان / الوصف
                    </th>
                    <th style={{ padding: '12px 14px', fontSize: '0.85rem', color: '#475569' }}>
                      المرجع
                    </th>
                    <th style={{ padding: '12px 14px', fontSize: '0.85rem', color: '#475569' }}>
                      التاريخ
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {transactions.map((tx) => {
                    const dateStr = new Date(tx.createdAt).toLocaleDateString('ar-YE', {
                      year: 'numeric',
                      month: 'short',
                      day: 'numeric',
                    });

                    const isCredit = tx.direction === 'CREDIT';

                    return (
                      <tr
                        key={tx.id}
                        data-testid={`ledger-row-${tx.id}`}
                        style={{ borderBottom: '1px solid #f1f5f9' }}
                      >
                        <td style={{ padding: '12px 14px', fontWeight: 600 }}>
                          <span dir="ltr" title={tx.id} style={{ color: '#475569' }}>
                            #{tx.id.slice(0, 8)}
                          </span>
                        </td>
                        <td style={{ padding: '12px 14px' }}>
                          {getLedgerEntryTypeLabel(tx.entryType)}
                        </td>
                        <td style={{ padding: '12px 14px' }}>
                          <span className={`badge ${getLedgerDirectionBadgeClass(tx.direction)}`}>
                            {getLedgerDirectionLabel(tx.direction)}
                          </span>
                        </td>
                        <td
                          style={{
                            padding: '12px 14px',
                            fontWeight: 800,
                            color: isCredit ? '#0f766e' : '#b91c1c',
                            fontSize: '1.05rem',
                          }}
                        >
                          {isCredit ? '+' : '-'}
                          {formatWalletAmount(tx.amount)}
                        </td>
                        <td style={{ padding: '12px 14px', color: '#334155' }}>
                          {tx.description || '-'}
                        </td>
                        <td style={{ padding: '12px 14px', color: '#64748b', fontSize: '0.85rem' }}>
                          {tx.referenceType ? (
                            <span dir="ltr">
                              {tx.referenceType}: {tx.referenceId ? tx.referenceId.slice(0, 8) : ''}
                            </span>
                          ) : (
                            '-'
                          )}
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
