'use client';

import React, { useState } from 'react';
import { AuthError, registerUser, requestOtp } from '../auth';

export default function RegisterPage() {
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  async function handleRequestOtp(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;

    setError('');
    setSuccess('');
    setLoading(true);

    try {
      const res = await requestOtp(phone);
      setOtpSent(true);
      setSuccess(res.message);
    } catch (err: unknown) {
      if (err instanceof AuthError) {
        setError(err.message);
      } else if (err instanceof Error) {
        setError(err.message);
      } else {
        setError('تعذر إرسال رمز التحقق');
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleRegisterSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;

    setError('');
    setSuccess('');
    setLoading(true);

    try {
      await registerUser({
        phoneNumber: phone,
        password,
        otp,
        referralCode: referralCode || undefined,
      });
      setSuccess('تم إنشاء الحساب وتسجيل الدخول بنجاح! جارٍ التحويل…');
      if (typeof window !== 'undefined') {
        window.location.href = '/';
      }
    } catch (err: unknown) {
      if (err instanceof AuthError) {
        setError(err.message);
      } else if (err instanceof Error) {
        setError(err.message);
      } else {
        setError('تعذر إنشاء الحساب، يرجى المحاولة لاحقًا');
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-shell" dir="rtl">
      <div className="login-card">
        <div className="login-brand">
          <div className="brand-mark">م</div>
          <div>
            <strong>متجر الإحالة</strong>
            <small>إنشاء حساب جديد</small>
          </div>
        </div>

        {error && (
          <div className="alert-error" role="alert">
            {error}
          </div>
        )}

        {success && (
          <div className="alert-success" role="status">
            {success}
          </div>
        )}

        <div className="register-flow">
          {!otpSent ? (
            <form className="login-form" onSubmit={handleRequestOtp}>
              <div className="form-group">
                <label htmlFor="reg-page-phone">رقم الهاتف (بالصيغة الدولية):</label>
                <input
                  id="reg-page-phone"
                  dir="ltr"
                  type="tel"
                  placeholder="+967712345678"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  required
                  disabled={loading}
                />
              </div>

              <div className="form-group">
                <label htmlFor="reg-page-ref">كود الإحالة (اختياري):</label>
                <input
                  id="reg-page-ref"
                  dir="ltr"
                  type="text"
                  placeholder="مثال: REF123456"
                  value={referralCode}
                  onChange={(e) => setReferralCode(e.target.value)}
                  disabled={loading}
                />
              </div>

              <button type="submit" className="login-button" disabled={loading}>
                {loading ? 'جارٍ إرسال الرمز…' : 'إرسال رمز التحقق (OTP)'}
              </button>

              <div style={{ textAlign: 'center', marginTop: 12 }}>
                <a href="/login" className="link-button" style={{ fontSize: '0.88rem' }}>
                  لديك حساب بالفعل؟ تسجيل الدخول
                </a>
              </div>
            </form>
          ) : (
            <form className="login-form" onSubmit={handleRegisterSubmit}>
              <div className="form-group">
                <label htmlFor="reg-page-otp">رمز التحقق (6 أرقام):</label>
                <input
                  id="reg-page-otp"
                  dir="ltr"
                  type="text"
                  placeholder="123456"
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  required
                  disabled={loading}
                />
              </div>

              <div className="form-group">
                <label htmlFor="reg-page-password">كلمة المرور (12 حرفًا على الأقل):</label>
                <input
                  id="reg-page-password"
                  type="password"
                  placeholder="••••••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  disabled={loading}
                />
              </div>

              <div className="register-actions">
                <button type="submit" className="login-button" disabled={loading}>
                  {loading ? 'جارٍ إنشاء الحساب…' : 'إتمام إنشاء الحساب'}
                </button>
                <button
                  type="button"
                  className="link-button"
                  disabled={loading}
                  onClick={() => {
                    setOtpSent(false);
                    setError('');
                    setSuccess('');
                  }}
                >
                  تغيير رقم الهاتف أو إعادة الإرسال
                </button>
              </div>
            </form>
          )}
        </div>

        <div className="login-security-notice">
          جلسات مشفرة ومؤمنة بتقنية <small>HTTP-Only</small> لحماية الخصوصية.
        </div>
      </div>
    </main>
  );
}
