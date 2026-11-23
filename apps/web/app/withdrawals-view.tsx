'use client';

import React, { useEffect, useState } from 'react';
import {
  WithdrawalRecord,
  WithdrawalMethod,
  WITHDRAWAL_METHODS,
  createWithdrawal,
  listWithdrawals,
  formatWithdrawalAmount,
  getWithdrawalMethodLabel,
  getWithdrawalStatusLabel,
  getWithdrawalStatusBadgeClass,
  WithdrawalError,
} from './withdrawals';
import { CurrentUser, getCurrentUser } from './auth';
import { WalletBalance, getWallet, formatWalletAmount } from './wallet';

export interface WithdrawalsPageProps {
  initialWithdrawals?: WithdrawalRecord[] | undefined;
  initialLoading?: boolean | undefined;
  initialError?: string | null | undefined;
  initialUser?: CurrentUser | null | undefined;
  initialUnauthorized?: boolean | undefined;
  initialForbidden?: boolean | undefined;
  initialWallet?: WalletBalance | null | undefined;
}

export function WithdrawalsView({
  initialWithdrawals,
  initialLoading,
  initialError = null,
  initialUser = null,
  initialUnauthorized = false,
  initialForbidden = false,
  initialWallet = null,
}: WithdrawalsPageProps) {
  const [withdrawals, setWithdrawals] = useState<WithdrawalRecord[]>(initialWithdrawals ?? []);
  const [loading, setLoading] = useState<boolean>(
    initialLoading ??
      (initialWithdrawals === undefined &&
        initialError === null &&
        !initialUnauthorized &&
        !initialForbidden),
  );
  const [error, setError] = useState<string | null>(initialError);
  const [user, setUser] = useState<CurrentUser | null>(initialUser);
  const [wallet, setWallet] = useState<WalletBalance | null>(initialWallet);
  const [isUnauthorized, setIsUnauthorized] = useState<boolean>(initialUnauthorized);
  const [isForbidden, setIsForbidden] = useState<boolean>(initialForbidden);

  // Form State
  const [amount, setAmount] = useState<string>('10000.00');
  const [method, setMethod] = useState<WithdrawalMethod>('BANK_TRANSFER');
  const [bankName, setBankName] = useState<string>('');
  const [accountHolderName, setAccountHolderName] = useState<string>('');
  const [accountNumber, setAccountNumber] = useState<string>('');
  const [providerName, setProviderName] = useState<string>('');
  const [recipientName, setRecipientName] = useState<string>('');
  const [recipientPhoneOrReference, setRecipientPhoneOrReference] = useState<string>('');
  const [walletProvider, setWalletProvider] = useState<string>('');

  const [submitting, setSubmitting] = useState<boolean>(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [createdWithdrawal, setCreatedWithdrawal] = useState<WithdrawalRecord | null>(null);

  const fetchData = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    setIsUnauthorized(false);
    setIsForbidden(false);
    try {
      const [listData, walletData] = await Promise.all([
        listWithdrawals(),
        getWallet().catch(() => null),
      ]);
      setWithdrawals(listData);
      if (walletData) setWallet(walletData);
    } catch (err: unknown) {
      if (err instanceof WithdrawalError && err.statusCode === 401) {
        setIsUnauthorized(true);
        setError('يجب تسجيل الدخول لعرض وإدارة طلبات السحب.');
      } else if (err instanceof WithdrawalError && err.statusCode === 403) {
        setIsForbidden(true);
        setError('ليس لديك صلاحية لعرض أو إنشاء طلبات السحب.');
      } else {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'تعذر تحميل بيانات السحب حاليًا. حاول مرة أخرى.';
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
    if (initialWithdrawals !== undefined || initialError !== null || initialUnauthorized || initialForbidden)
      return;
    void fetchData();
  }, [initialWithdrawals, initialError, initialUnauthorized, initialForbidden, fetchData]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setValidationError(null);
    setCreatedWithdrawal(null);

    let payoutDetails: Record<string, string> = {};
    if (method === 'BANK_TRANSFER') {
      payoutDetails = { bankName, accountHolderName, accountNumber };
    } else if (method === 'EXCHANGE') {
      payoutDetails = { providerName, recipientName, recipientPhoneOrReference };
    } else if (method === 'E_WALLET') {
      payoutDetails = { walletProvider, accountNumber, recipientName };
    }

    try {
      setSubmitting(true);
      const created = await createWithdrawal({
        amount,
        method,
        payoutDetails,
      });

      setCreatedWithdrawal(created);
      setWithdrawals((prev) => [created, ...prev]);

      // Reset form fields
      setAmount('10000.00');
      setBankName('');
      setAccountHolderName('');
      setAccountNumber('');
      setProviderName('');
      setRecipientName('');
      setRecipientPhoneOrReference('');
      setWalletProvider('');
    } catch (err: unknown) {
      if (err instanceof WithdrawalError && err.statusCode === 401) {
        setIsUnauthorized(true);
      } else if (err instanceof WithdrawalError && err.statusCode === 403) {
        setIsForbidden(true);
      } else {
        const msg = err instanceof Error ? err.message : 'تعذر إرسال طلب السحب حالياً.';
        setValidationError(msg);
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <main className="withdrawals-shell shell" dir="rtl">
        <div className="state-card text-center" role="status">
          <div className="spinner" />
          <p>جارٍ تحميل بيانات السحب…</p>
        </div>
      </main>
    );
  }

  if (isUnauthorized) {
    return (
      <main className="withdrawals-shell shell" dir="rtl">
        <div className="card text-center" role="alert" style={{ maxWidth: 540, width: '100%' }}>
          <h2>يجب تسجيل الدخول لتقديم ومتابعة طلبات السحب</h2>
          <p style={{ color: '#4b5563', margin: '12px 0 24px' }}>
            يرجى تسجيل الدخول بحسابك للوصول إلى خيارات سحب الأرباح.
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
      <main className="withdrawals-shell shell" dir="rtl">
        <div className="card text-center" role="alert" style={{ maxWidth: 540, width: '100%' }}>
          <div className="alert-error" style={{ marginBottom: 16 }}>
            ليس لديك صلاحية لعرض أو إنشاء طلبات السحب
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
      <main className="withdrawals-shell shell" dir="rtl">
        <div className="card text-center" role="alert" style={{ maxWidth: 540, width: '100%' }}>
          <div className="alert-error" style={{ marginBottom: 16 }}>
            {error}
          </div>
          <p style={{ color: '#4b5563', marginBottom: 20 }}>
            تعذر تحميل بيانات السحب حاليًا. حاول مرة أخرى.
          </p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
            <button
              type="button"
              onClick={() => void fetchData()}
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
    <div className="withdrawals-page" dir="rtl">
      <header className="page-nav-header">
        <a href="/" className="back-link">
          → العودة إلى الرئيسية
        </a>
      </header>

      <main className="withdrawals-container">
        {/* Page Header */}
        <div
          className="withdrawals-header-row"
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
            <h1 style={{ margin: 0, fontSize: '1.65rem', color: '#101b31' }}>طلبات السحب</h1>
            <p style={{ margin: '4px 0 0', color: '#6b7280', fontSize: '0.92rem' }}>
              سحب الأرباح والعمولات المعتمدة بالريال اليمني عبر التحويل البنكي أو الصرافات أو المحافظ
            </p>
          </div>
          <div style={{ display: 'flex', gap: 12 }}>
            <a href="/wallet" className="btn btn-secondary">
              المحفظة
            </a>
            <a href="/commissions" className="btn btn-secondary">
              لوحة العمولات
            </a>
          </div>
        </div>

        {/* Current Available Balance Reminder */}
        {wallet && (
          <section
            className="card"
            style={{
              marginBottom: 24,
              padding: '16px 20px',
              background: '#f0fdfa',
              borderColor: '#ccfbf1',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 12,
            }}
          >
            <div>
              <span style={{ fontSize: '0.85rem', color: '#0d9488', display: 'block' }}>
                رصيدك المتاح الحالي في المحفظة:
              </span>
              <strong style={{ fontSize: '1.4rem', color: '#0f766e' }}>
                {formatWalletAmount(wallet.availableBalance)}
              </strong>
            </div>
            <a href="/wallet" className="btn btn-link" style={{ fontSize: '0.88rem' }}>
              عرض تفاصيل المحفظة والأستاذ العام ←
            </a>
          </section>
        )}

        {/* Success Alert */}
        {createdWithdrawal && (
          <div
            className="alert-success"
            role="status"
            data-testid="withdrawal-success-banner"
            style={{
              marginBottom: 24,
              padding: 16,
              background: '#f0fdf4',
              borderColor: '#bbf7d0',
              borderRadius: 12,
              border: '1px solid #bbf7d0',
            }}
          >
            <h4 style={{ margin: '0 0 6px', color: '#166534' }}>
              ✓ تم تقديم طلب السحب بنجاح!
            </h4>
            <p style={{ margin: 0, fontSize: '0.92rem', color: '#15803d' }}>
              رقم الطلب: <strong dir="ltr">{createdWithdrawal.withdrawalNumber}</strong> | الحالة:{' '}
              <span className={`badge ${getWithdrawalStatusBadgeClass(createdWithdrawal.status)}`}>
                {getWithdrawalStatusLabel(createdWithdrawal.status)}
              </span>
            </p>
            <small style={{ color: '#475569', display: 'block', marginTop: 4 }}>
              تم حجز المبلغ في الأستاذ العام وسيتم تدقيق الطلب من قبل الإدارة المالية.
            </small>
          </div>
        )}

        {/* Create Withdrawal Form Card */}
        <section className="card" style={{ marginBottom: 32 }}>
          <h3 style={{ margin: '0 0 16px', fontSize: '1.25rem', color: '#101b31' }}>
            طلب سحب جديد
          </h3>

          {validationError && (
            <div
              className="alert-error"
              role="alert"
              data-testid="withdrawal-validation-error"
              style={{ marginBottom: 20 }}
            >
              {validationError}
            </div>
          )}

          <form onSubmit={handleSubmit}>
            {/* Amount Input */}
            <div className="form-group" style={{ marginBottom: 20 }}>
              <label
                htmlFor="withdrawal-amount"
                style={{ display: 'block', fontWeight: 600, marginBottom: 6, color: '#334155' }}
              >
                المبلغ المطلوب سحبه (بالريال اليمني YER):
              </label>
              <input
                id="withdrawal-amount"
                type="text"
                dir="ltr"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="10000.00"
                className="input-field"
                style={{ width: '100%', maxWidth: 320, fontSize: '1.1rem', fontWeight: 700 }}
              />
              <small style={{ display: 'block', color: '#64748b', marginTop: 4 }}>
                ℹ️ الحد الأدنى لطلب السحب هو <strong>10,000.00 ر.ي</strong>.
              </small>
            </div>

            {/* Method Choice */}
            <div className="form-group" style={{ marginBottom: 20 }}>
              <label
                style={{ display: 'block', fontWeight: 600, marginBottom: 8, color: '#334155' }}
              >
                طريقة استلام المبلغ:
              </label>
              <div className="withdrawal-methods-grid">
                {WITHDRAWAL_METHODS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMethod(m)}
                    className={`method-choice-btn ${method === m ? 'active' : ''}`}
                    data-testid={`method-btn-${m}`}
                  >
                    <strong style={{ display: 'block', fontSize: '1rem', color: '#101b31' }}>
                      {getWithdrawalMethodLabel(m)}
                    </strong>
                    <small style={{ color: '#64748b' }}>
                      {m === 'BANK_TRANSFER'
                        ? 'حساب بنكي محلي'
                        : m === 'EXCHANGE'
                          ? 'حوالة عبر شبكات الصرافة'
                          : 'كريمي جوال، فلوسك، ون كاش، إلخ'}
                    </small>
                  </button>
                ))}
              </div>
            </div>

            {/* Dynamic Method-Specific Payout Fields */}
            <div
              className="payout-details-box"
              style={{
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: 12,
                padding: 18,
                marginBottom: 24,
              }}
            >
              <h4 style={{ margin: '0 0 14px', fontSize: '1rem', color: '#1e293b' }}>
                بيانات الدفع الخاصة بـ {getWithdrawalMethodLabel(method)}:
              </h4>

              {method === 'BANK_TRANSFER' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div>
                    <label
                      htmlFor="bank-name"
                      style={{ display: 'block', fontSize: '0.9rem', marginBottom: 4 }}
                    >
                      اسم البنك:
                    </label>
                    <input
                      id="bank-name"
                      type="text"
                      required
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      placeholder="مثال: بنك الكريمي، بنك التضامن، بنك اليمن والكويت"
                      className="input-field"
                      style={{ width: '100%' }}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="account-holder-name"
                      style={{ display: 'block', fontSize: '0.9rem', marginBottom: 4 }}
                    >
                      اسم صاحب الحساب الرباعي:
                    </label>
                    <input
                      id="account-holder-name"
                      type="text"
                      required
                      value={accountHolderName}
                      onChange={(e) => setAccountHolderName(e.target.value)}
                      placeholder="الاسم الرباعي كما هو مسجل في البنك"
                      className="input-field"
                      style={{ width: '100%' }}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="account-number"
                      style={{ display: 'block', fontSize: '0.9rem', marginBottom: 4 }}
                    >
                      رقم الحساب البنكي / الآيبان:
                    </label>
                    <input
                      id="account-number"
                      type="text"
                      dir="ltr"
                      required
                      value={accountNumber}
                      onChange={(e) => setAccountNumber(e.target.value)}
                      placeholder="123456789"
                      className="input-field"
                      style={{ width: '100%' }}
                    />
                  </div>
                </div>
              )}

              {method === 'EXCHANGE' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div>
                    <label
                      htmlFor="provider-name"
                      style={{ display: 'block', fontSize: '0.9rem', marginBottom: 4 }}
                    >
                      اسم شركة / شبكة الصرافة:
                    </label>
                    <input
                      id="provider-name"
                      type="text"
                      required
                      value={providerName}
                      onChange={(e) => setProviderName(e.target.value)}
                      placeholder="مثال: شبكة النجم، الامتياز، العمقي، يمن إكسبرس"
                      className="input-field"
                      style={{ width: '100%' }}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="recipient-name"
                      style={{ display: 'block', fontSize: '0.9rem', marginBottom: 4 }}
                    >
                      اسم المستلم الرباعي:
                    </label>
                    <input
                      id="recipient-name"
                      type="text"
                      required
                      value={recipientName}
                      onChange={(e) => setRecipientName(e.target.value)}
                      placeholder="الاسم المطابق لبطاقة الهوية الشخصية"
                      className="input-field"
                      style={{ width: '100%' }}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="recipient-phone"
                      style={{ display: 'block', fontSize: '0.9rem', marginBottom: 4 }}
                    >
                      رقم هاتف المستلم أو الرقم المرجعي:
                    </label>
                    <input
                      id="recipient-phone"
                      type="text"
                      dir="ltr"
                      required
                      value={recipientPhoneOrReference}
                      onChange={(e) => setRecipientPhoneOrReference(e.target.value)}
                      placeholder="+967712345678"
                      className="input-field"
                      style={{ width: '100%' }}
                    />
                  </div>
                </div>
              )}

              {method === 'E_WALLET' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div>
                    <label
                      htmlFor="wallet-provider"
                      style={{ display: 'block', fontSize: '0.9rem', marginBottom: 4 }}
                    >
                      اسم مزود المحفظة الإلكترونية:
                    </label>
                    <input
                      id="wallet-provider"
                      type="text"
                      required
                      value={walletProvider}
                      onChange={(e) => setWalletProvider(e.target.value)}
                      placeholder="مثال: كريمي جوال، كاش، فلوسك، جوالي، ون كاش"
                      className="input-field"
                      style={{ width: '100%' }}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="wallet-account-number"
                      style={{ display: 'block', fontSize: '0.9rem', marginBottom: 4 }}
                    >
                      رقم حساب المحفظة / الهاتف:
                    </label>
                    <input
                      id="wallet-account-number"
                      type="text"
                      dir="ltr"
                      required
                      value={accountNumber}
                      onChange={(e) => setAccountNumber(e.target.value)}
                      placeholder="+967712345678"
                      className="input-field"
                      style={{ width: '100%' }}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="wallet-recipient-name"
                      style={{ display: 'block', fontSize: '0.9rem', marginBottom: 4 }}
                    >
                      اسم المستفيد من المحفظة:
                    </label>
                    <input
                      id="wallet-recipient-name"
                      type="text"
                      required
                      value={recipientName}
                      onChange={(e) => setRecipientName(e.target.value)}
                      placeholder="اسم صاحب المحفظة"
                      className="input-field"
                      style={{ width: '100%' }}
                    />
                  </div>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="btn btn-primary"
              style={{ minWidth: 200, fontSize: '1rem', padding: '12px 24px' }}
            >
              {submitting ? 'جارٍ إرسال الطلب…' : 'تأكيد وإرسال طلب السحب'}
            </button>
          </form>
        </section>

        {/* Withdrawals History List */}
        <section className="card">
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 18,
              flexWrap: 'wrap',
              gap: 8,
            }}
          >
            <div>
              <h3 style={{ margin: 0, fontSize: '1.25rem', color: '#101b31' }}>
                سجل طلبات السحب
              </h3>
              <p style={{ margin: '2px 0 0', color: '#64748b', fontSize: '0.85rem' }}>
                متابعة دورة حياة طلبات السحب السابقة وحالات تنفيذها
              </p>
            </div>
            <span style={{ fontSize: '0.85rem', color: '#64748b' }}>
              إجمالي الطلبات: {withdrawals.length}
            </span>
          </div>

          {withdrawals.length === 0 ? (
            <div
              className="withdrawals-empty text-center"
              data-testid="withdrawals-empty-state"
              style={{ padding: '36px 16px' }}
            >
              <div className="empty-icon" style={{ fontSize: '2.5rem', marginBottom: 10 }}>
                💸
              </div>
              <h4 style={{ margin: '0 0 6px', color: '#1f2937' }}>
                لا توجد طلبات سحب سابقة حتى الآن.
              </h4>
              <p style={{ color: '#6b7280', margin: 0, fontSize: '0.9rem' }}>
                عند تقديم طلب سحب جديد، سيتم توثيقه هنا لمتابعة اعتماده والتحويل.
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
                      المبلغ
                    </th>
                    <th style={{ padding: '12px 14px', fontSize: '0.85rem', color: '#475569' }}>
                      الطريقة
                    </th>
                    <th style={{ padding: '12px 14px', fontSize: '0.85rem', color: '#475569' }}>
                      الحالة
                    </th>
                    <th style={{ padding: '12px 14px', fontSize: '0.85rem', color: '#475569' }}>
                      تاريخ الطلب
                    </th>
                    <th style={{ padding: '12px 14px', fontSize: '0.85rem', color: '#475569' }}>
                      ملاحظات / مرجع التحويل
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {withdrawals.map((w) => {
                    const dateStr = new Date(w.requestedAt).toLocaleDateString('ar-YE', {
                      year: 'numeric',
                      month: 'short',
                      day: 'numeric',
                    });

                    return (
                      <tr
                        key={w.id}
                        data-testid={`withdrawal-row-${w.id}`}
                        style={{ borderBottom: '1px solid #f1f5f9' }}
                      >
                        <td style={{ padding: '12px 14px', fontWeight: 600 }}>
                          <span dir="ltr" style={{ color: '#1e293b' }}>
                            {w.withdrawalNumber}
                          </span>
                        </td>
                        <td
                          style={{
                            padding: '12px 14px',
                            fontWeight: 800,
                            color: '#0f766e',
                            fontSize: '1.05rem',
                          }}
                        >
                          {formatWithdrawalAmount(w.amount)}
                        </td>
                        <td style={{ padding: '12px 14px' }}>
                          {getWithdrawalMethodLabel(w.method)}
                        </td>
                        <td style={{ padding: '12px 14px' }}>
                          <span className={`badge ${getWithdrawalStatusBadgeClass(w.status)}`}>
                            {getWithdrawalStatusLabel(w.status)}
                          </span>
                        </td>
                        <td style={{ padding: '12px 14px', color: '#64748b', fontSize: '0.85rem' }}>
                          {dateStr}
                        </td>
                        <td style={{ padding: '12px 14px', fontSize: '0.85rem', color: '#475569' }}>
                          {w.transferReference && (
                            <span style={{ color: '#166534', fontWeight: 600 }}>
                              مرجع التحويل: <span dir="ltr">{w.transferReference}</span>
                            </span>
                          )}
                          {w.rejectionReason && (
                            <span style={{ color: '#991b1b' }}>
                              سبب الرفض: {w.rejectionReason}
                            </span>
                          )}
                          {w.failureReason && (
                            <span style={{ color: '#991b1b' }}>
                              سبب الفشل: {w.failureReason}
                            </span>
                          )}
                          {!w.transferReference && !w.rejectionReason && !w.failureReason && '-'}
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
