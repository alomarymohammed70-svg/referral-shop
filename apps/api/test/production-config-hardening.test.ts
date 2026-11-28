import { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import { SessionService } from '../src/auth/session.service.js';
import { createCorsOptions, resolveCorsOriginsForEnv } from '../src/config/cors.js';
import { shouldEnableSwagger, validateEnv } from '../src/config/env.js';

function makeConfig(values: Record<string, unknown>): ConfigService {
  return {
    get: <T>(key: string, defaultValue?: T) =>
      (key in values ? values[key] : defaultValue) as T,
  } as ConfigService;
}

describe('P0-5C — Production Configuration Hardening', () => {
  const validProdEnv = {
    NODE_ENV: 'production',
    OTP_PROVIDER: 'sms',
    REDIS_URL: 'redis://cache.prod.internal:6379',
    DATABASE_URL: 'postgresql://prod_app:prod_pw_9988@pg.prod.internal:5432/referralshop',
    DATABASE_SSL: 'true',
    SESSION_SECRET: 'session_prod_secret_f9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4',
    OTP_HASH_SECRET: 'otp_prod_secret_0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d',
    SESSION_COOKIE_SECURE: 'true',
    CORS_ORIGINS: 'https://app.referralshop.com,https://admin.referralshop.com',
  };

  describe('1. Production CORS & localhost rejection', () => {
    it('rejects localhost and 127.0.0.1 CORS origins in production', () => {
      expect(() =>
        validateEnv({ ...validProdEnv, CORS_ORIGINS: 'http://localhost:3000' }),
      ).toThrow('Production CORS origins must use HTTPS: "http://localhost:3000"');

      expect(() =>
        validateEnv({ ...validProdEnv, CORS_ORIGINS: 'http://127.0.0.1:3001' }),
      ).toThrow('Production CORS origins must use HTTPS: "http://127.0.0.1:3001"');

      expect(() =>
        resolveCorsOriginsForEnv('production', 'http://localhost:3000'),
      ).toThrow('Production CORS origins must use HTTPS: "http://localhost:3000"');
    });

    it('accepts explicit HTTPS production origins and rejects wildcard with credentials', () => {
      const validated = validateEnv(validProdEnv);
      expect(validated.CORS_ORIGINS).toBe(
        'https://app.referralshop.com,https://admin.referralshop.com',
      );
      expect(() => createCorsOptions('*')).toThrow(
        'Wildcard origin "*" is not permitted when credentials are true',
      );
    });
  });

  describe('2. Swagger exposure control', () => {
    it('disables Swagger by default in production and requires explicit opt-in', () => {
      expect(shouldEnableSwagger('production')).toBe(false);
      expect(shouldEnableSwagger('production', 'false')).toBe(false);
      expect(shouldEnableSwagger('production', 'true')).toBe(true);
    });

    it('preserves Swagger in development and test environments', () => {
      expect(shouldEnableSwagger('development')).toBe(true);
      expect(shouldEnableSwagger('test')).toBe(true);
    });
  });

  describe('3. Localhost fallback prevention in production', () => {
    it('throws in production when CORS_ORIGINS is missing instead of falling back to localhost', () => {
      expect(() => resolveCorsOriginsForEnv('production', undefined)).toThrow(
        'CORS_ORIGINS must be explicitly configured in production',
      );
      expect(() => resolveCorsOriginsForEnv('production', '   ')).toThrow(
        'CORS_ORIGINS must be explicitly configured in production',
      );
    });

    it('rejects localhost PUBLIC_WEB_ORIGIN and PUBLIC_ADMIN_ORIGIN in production', () => {
      expect(() =>
        validateEnv({ ...validProdEnv, PUBLIC_WEB_ORIGIN: 'http://localhost:3000' }),
      ).toThrow('PUBLIC_WEB_ORIGIN must use HTTPS in production');

      expect(() =>
        validateEnv({ ...validProdEnv, PUBLIC_ADMIN_ORIGIN: 'http://127.0.0.1:3001' }),
      ).toThrow('PUBLIC_ADMIN_ORIGIN must use HTTPS in production');
    });

    it('preserves localhost fallback in development and test', () => {
      expect(resolveCorsOriginsForEnv('development', undefined)).toBe(
        'http://localhost:3000,http://localhost:3001',
      );
      expect(resolveCorsOriginsForEnv('test', undefined)).toBe(
        'http://localhost:3000,http://localhost:3001',
      );
    });
  });

  describe('4. Session & cookie security', () => {
    it('enforces HttpOnly, Secure=true in production, SameSite=lax, and preserves cookie name', () => {
      const session = new SessionService(
        makeConfig({
          NODE_ENV: 'production',
          SESSION_COOKIE_SECURE: 'false',
          SESSION_COOKIE_SAME_SITE: 'lax',
          SESSION_COOKIE_NAME: 'webdev_app_session',
        }),
        {} as any,
      );

      expect(session.getCookieName()).toBe('webdev_app_session');
      expect(session.getCookieOptions()).toMatchObject({
        httpOnly: true,
        secure: true,
        sameSite: 'lax',
        path: '/',
      });
      expect(session.getClearCookieOptions()).toEqual({
        httpOnly: true,
        secure: true,
        sameSite: 'lax',
        path: '/',
      });
    });

    it('rejects SameSite=none when SESSION_COOKIE_SECURE is false', () => {
      expect(() =>
        validateEnv({
          NODE_ENV: 'development',
          DATABASE_URL: 'postgresql://localhost:5432/dev',
          SESSION_SECRET: 'dev_session_secret_0123456789abcdef',
          OTP_HASH_SECRET: 'dev_otp_secret_0123456789abcdef012',
          SESSION_COOKIE_SAME_SITE: 'none',
          SESSION_COOKIE_SECURE: 'false',
        }),
      ).toThrow('SESSION_COOKIE_SECURE must be true when SESSION_COOKIE_SAME_SITE is none');
    });
  });

  describe('5. Required production config & dev/test fixtures', () => {
    it('rejects missing required production config and allows development/test fixtures', () => {
      expect(() =>
        validateEnv({ ...validProdEnv, OTP_PROVIDER: 'development' }),
      ).toThrow('Development OTP provider is forbidden in production');

      expect(() =>
        validateEnv({
          NODE_ENV: 'test',
          DATABASE_URL: 'postgresql://localhost:5432/test',
          SESSION_SECRET: 'test_session_secret_0123456789abcd',
          OTP_HASH_SECRET: 'test_otp_hash_secret_0123456789ab',
        }),
      ).not.toThrow();
    });
  });
});
