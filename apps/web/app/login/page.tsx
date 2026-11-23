'use client';

import React, { useState } from 'react';
import { AuthError, loginUser, registerUser, requestOtp } from '../auth';

export default function LoginPage() {
  const [tab, setTab] = useState<'login' | 'register'>('login');

  // Login form state
  const [loginPhone, setLoginPhone] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register form state
  const [registerPhone, setRegisterPhone] = useState('');
  const [registerPassword, setRegisterPassword] = useState('');
  const [registerOtp, setRegisterOtp] = useState('');
  const [registerReferralCode, setRegisterReferralCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);

  // Common UI state
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;

    setError('');
    setSuccess('');
    setLoading(true);

    try {
      await loginUser(loginPhone, loginPassword);
      setSuccess('تم تسجيل الدخول بنجاح! جارٍ التحويل…');
      if (typeof window !== 'undefined') {
        window.location.href = '/';
      }
    } catch (err: unknown) {
      if (err instanceof AuthError) {
        setError(err.message);
      } else if (err instanceof Error) {
        setError(err.message);
      } else {
        setError('تعذر تسجيل الدخول، يرجى المحاولة لاحقًا');
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleRequestOtp(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;

    setError('');
    setSuccess('');
    setLoading(true);

    try {
      const res = await requestOtp(registerPhone);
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
        phoneNumber: registerPhone,
        password: registerPassword,
        otp: registerOtp,
        referralCode: registerReferralCode || undefined,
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
            <small>بوابة العملاء والمحفظة الرقمية</small>
          </div>
        </div>

        <div className="auth-tabs" role="tablist">
          <button
            type="button"
            className={`auth-tab ${tab === 'login' ? 'active' : ''}`}
            onClick={() => {
              setTab('login');
              setError('');
              setSuccess('');
            }}
          >
            تسجيل الدخول
          </button>
          <button
            type="button"
            className={`auth-tab ${tab === 'register' ? 'active' : ''}`}
            onClick={() => {
              setTab('register');
              setError('');
              setSuccess('');
            }}
          >
            إنشاء حساب جديد
          </button>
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

        {tab === 'login' ? (
          <form className="login-form" onSubmit={handleLoginSubmit}>
            <div className="form-group">
              <label htmlFor="login-phone">رقم الهاتف (بالصيغة الدولية):</label>
              <input
                id="login-phone"
                dir="ltr"
                type="tel"
                placeholder="+967712345678"
                value={loginPhone}
                onChange={(e) => setLoginPhone(e.target.value)}
                required
                disabled={loading}
              />
            </div>

            <div className="form-group">
              <label htmlFor="login-password">كلمة المرور:</label>
              <input
                id="login-password"
                type="password"
                placeholder="أدخل كلمة المرور"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                required
                disabled={loading}
              />
            </div>

            <button type="submit" className="login-button" disabled={loading}>
              {loading ? 'جارٍ تسجيل الدخول…' : 'تسجيل الدخول'}
            </button>
          </form>
        ) : (
          <div className="register-flow">
            {!otpSent ? (
              <form className="login-form" onSubmit={handleRequestOtp}>
                <div className="form-group">
                  <label htmlFor="reg-phone">رقم الهاتف (بالصيغة الدولية):</label>
                  <input
                    id="reg-phone"
                    dir="ltr"
                    type="tel"
                    placeholder="+967712345678"
                    value={registerPhone}
                    onChange={(e) => setRegisterPhone(e.target.value)}
                    required
                    disabled={loading}
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="reg-ref">كود الإحالة (اختياري):</label>
                  <input
                    id="reg-ref"
                    dir="ltr"
                    type="text"
                    placeholder="مثال: REF123456"
                    value={registerReferralCode}
                    onChange={(e) => setRegisterReferralCode(e.target.value)}
                    disabled={loading}
                  />
                </div>

                <button type="submit" className="login-button" disabled={loading}>
                  {loading ? 'جارٍ إرسال الرمز…' : 'إرسال رمز التحقق (OTP)'}
                </button>
              </form>
            ) : (
              <form className="login-form" onSubmit={handleRegisterSubmit}>
                <div className="form-group">
                  <label htmlFor="reg-otp">رمز التحقق (6 أرقام):</label>
                  <input
                    id="reg-otp"
                    dir="ltr"
                    type="text"
                    placeholder="123456"
                    maxLength={6}
                    value={registerOtp}
                    onChange={(e) => setRegisterOtp(e.target.value)}
                    required
                    disabled={loading}
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="reg-password">كلمة المرور (12 حرفًا على الأقل):</label>
                  <input
                    id="reg-password"
                    type="password"
                    placeholder="••••••••••••"
                    value={registerPassword}
                    onChange={(e) => setRegisterPassword(e.target.value)}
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
        )}

        <div className="login-security-notice">
          نظام حماية موحد بجلسات مشفرة <small>HTTP-Only</small> لحماية بياناتك وأموالك.
        </div>
      </div>
    </main>
  );
}
