'use client';

import React, { useEffect, useState } from 'react';
import {
  getCurrentUser,
  hasAdminRole,
  loginAdmin,
  normalizeYemenLocalPhone,
  sanitizeLocalPhoneInput,
} from '../auth';

export interface LoginViewProps {
  initialChecking?: boolean;
}

export function LoginView({
  initialChecking = false,
}: LoginViewProps = {}) {
  const [phoneNumber, setPhoneNumber] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [checkingInitialAuth, setCheckingInitialAuth] = useState(initialChecking);

  useEffect(() => {
    let active = true;
    void getCurrentUser()
      .then((user) => {
        if (active && user && hasAdminRole(user.roles)) {
          if (typeof window !== 'undefined') {
            window.location.href = '/dashboard';
          }
        }
      })
      .catch(() => {
        // Not authenticated or network error; stay on login page
      })
      .finally(() => {
        if (active) setCheckingInitialAuth(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!phoneNumber.trim() || !password) {
      setError('يرجى إدخال رقم الهاتف وكلمة المرور');
      return;
    }
    let e164Phone: string;
    try {
      e164Phone = normalizeYemenLocalPhone(phoneNumber);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'يرجى إدخال رقم هاتف يمني محلي صالح');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await loginAdmin(e164Phone, password);
      if (typeof window !== 'undefined') {
        window.location.href = '/dashboard';
      }
    } catch (err: unknown) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError('تعذر تسجيل الدخول، يرجى المحاولة مرة أخرى');
      }
    } finally {
      setLoading(false);
    }
  }

  if (checkingInitialAuth) {
    return (
      <main className="login-shell" dir="rtl">
        <div className="state">جارٍ التحقق من الجلسة…</div>
      </main>
    );
  }

  return (
    <main className="login-shell" dir="rtl">
      <div className="login-card">
        <div className="login-brand">
          <span className="brand-mark">RS</span>
          <div>
            <strong>Referral Shop</strong>
            <small>تسجيل الدخول إلى لوحة الإدارة</small>
          </div>
        </div>

        {error && (
          <div className="alert error" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="login-form">
          <div className="form-group">
            <label htmlFor="phoneNumber">رقم الهاتف</label>
            <div className="phone-input-group" dir="ltr">
              <span className="phone-prefix" aria-hidden="true">
                +967
              </span>
              <input
                id="phoneNumber"
                type="tel"
                inputMode="numeric"
                dir="ltr"
                maxLength={9}
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(sanitizeLocalPhoneInput(e.target.value))}
                placeholder="700000001"
                autoComplete="tel-national"
                required
                disabled={loading}
              />
            </div>
          </div>

          <div className="form-group">
            <label htmlFor="password">كلمة المرور</label>
            <input
              id="password"
              type="password"
              dir="ltr"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              autoComplete="current-password"
              required
              disabled={loading}
            />
          </div>

          <button type="submit" className="login-button" disabled={loading}>
            {loading ? 'جارٍ تسجيل الدخول…' : 'تسجيل الدخول'}
          </button>
        </form>

        <div className="login-security-notice">
          الوصول مقتصر على الموظفين والإدارة المصرح لهم فقط.
          <br />
          <small>الجلسة مشفرة ومحمية عبر بروتوكول HTTP-Only الآمن</small>
        </div>
      </div>
    </main>
  );
}

export default LoginView;
