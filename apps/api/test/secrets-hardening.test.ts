import 'reflect-metadata';
import {
  BadGatewayException,
  HttpException,
  InternalServerErrorException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import {
  isPlaceholderOrWeakSecret,
  validateEnv,
} from '../src/config/env.js';
import { HttpErrorFilter } from '../src/common/http-error.filter.js';

describe('SEC-001 — Secrets & Production Configuration Hardening', () => {
  const strongProdConfig = {
    NODE_ENV: 'production',
    OTP_PROVIDER: 'sms',
    REDIS_URL: 'redis://localhost:6379',
    DATABASE_URL: 'postgresql://prod_app_user:prod_secure_password_9876@localhost:5432/referralshop',
    DATABASE_SSL: 'false', // local db
    SESSION_SECRET: 'session_prod_secret_f9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4',
    OTP_HASH_SECRET: 'otp_prod_secret_0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d',
    SESSION_COOKIE_SECURE: 'true',
    CORS_ORIGINS: 'https://app.referralshop.com,https://admin.referralshop.com',
  };

  describe('Test A — Production secret presence', () => {
    it('rejects missing SESSION_SECRET', () => {
      const config = { ...strongProdConfig };
      delete (config as any).SESSION_SECRET;
      expect(() => validateEnv(config)).toThrow('Invalid environment configuration');
    });

    it('rejects missing OTP_HASH_SECRET', () => {
      const config = { ...strongProdConfig };
      delete (config as any).OTP_HASH_SECRET;
      expect(() => validateEnv(config)).toThrow('Invalid environment configuration');
    });

    it('rejects missing REDIS_URL in production', () => {
      const config = { ...strongProdConfig };
      delete (config as any).REDIS_URL;
      expect(() => validateEnv(config)).toThrow('REDIS_URL is required in production');
    });

    it('rejects missing DATABASE_URL', () => {
      const config = { ...strongProdConfig };
      delete (config as any).DATABASE_URL;
      expect(() => validateEnv(config)).toThrow('Invalid environment configuration');
    });
  });

  describe('Test B — Weak/default secret rejection in production', () => {
    it('detects known placeholder secrets', () => {
      expect(isPlaceholderOrWeakSecret('replace-with-a-long-random-secret').weak).toBe(true);
      expect(isPlaceholderOrWeakSecret('replace-with-a-long-random-otp-secret').weak).toBe(true);
      expect(isPlaceholderOrWeakSecret('replace-in-secret-manager').weak).toBe(true);
      expect(isPlaceholderOrWeakSecret('development-session-secret-change-me').weak).toBe(true);
      expect(isPlaceholderOrWeakSecret('something-change-me-please-secret').weak).toBe(true);
    });

    it('detects low entropy and repeated character secrets', () => {
      expect(isPlaceholderOrWeakSecret('0'.repeat(32)).weak).toBe(true);
      expect(isPlaceholderOrWeakSecret('a'.repeat(32)).weak).toBe(true);
      expect(isPlaceholderOrWeakSecret('12341234123412341234123412341234').weak).toBe(true);
    });

    it('rejects placeholder SESSION_SECRET in production environment', () => {
      expect(() =>
        validateEnv({
          ...strongProdConfig,
          SESSION_SECRET: 'replace-with-a-long-random-secret',
        }),
      ).toThrow('Insecure SESSION_SECRET in production');
    });

    it('rejects placeholder OTP_HASH_SECRET in production environment', () => {
      expect(() =>
        validateEnv({
          ...strongProdConfig,
          OTP_HASH_SECRET: 'replace-with-a-long-random-otp-secret',
        }),
      ).toThrow('Insecure OTP_HASH_SECRET in production');
    });

    it('rejects repeated character secret in production environment', () => {
      expect(() =>
        validateEnv({
          ...strongProdConfig,
          SESSION_SECRET: 'a'.repeat(32),
        }),
      ).toThrow('Insecure SESSION_SECRET in production');
    });
  });

  describe('Test C — Cryptographic separation & length', () => {
    it('rejects secrets shorter than 32 characters', () => {
      expect(() =>
        validateEnv({
          ...strongProdConfig,
          SESSION_SECRET: 'short_secret_under_32_chars',
        }),
      ).toThrow('Invalid environment configuration');
    });

    it('rejects identical SESSION_SECRET and OTP_HASH_SECRET (separation of duties)', () => {
      const sharedSecret = 'session_and_otp_shared_secret_1234567890abcdef';
      expect(() =>
        validateEnv({
          ...strongProdConfig,
          SESSION_SECRET: sharedSecret,
          OTP_HASH_SECRET: sharedSecret,
        }),
      ).toThrow('SESSION_SECRET and OTP_HASH_SECRET must not be identical');
    });
  });

  describe('Test D — Valid production secrets', () => {
    it('accepts strong, distinct production secrets', () => {
      expect(() => validateEnv(strongProdConfig)).not.toThrow();
    });
  });

  describe('Test E — Development database credentials rejection in production', () => {
    it('rejects development credentials referralshop_dev in production', () => {
      expect(() =>
        validateEnv({
          ...strongProdConfig,
          DATABASE_URL:
            'postgresql://referralshop:referralshop_dev@localhost:5432/referralshop',
        }),
      ).toThrow('Development database credentials are forbidden in production DATABASE_URL');
    });

    it('requires DATABASE_SSL=true for remote production database', () => {
      expect(() =>
        validateEnv({
          ...strongProdConfig,
          DATABASE_URL:
            'postgresql://remote_user:remote_password@pg-cluster.cloud.internal:5432/referralshop',
          DATABASE_SSL: 'false',
        }),
      ).toThrow('DATABASE_SSL must be true for remote database connections in production');
    });

    it('accepts remote production database when DATABASE_SSL=true', () => {
      expect(() =>
        validateEnv({
          ...strongProdConfig,
          DATABASE_URL:
            'postgresql://remote_user:remote_password@pg-cluster.cloud.internal:5432/referralshop',
          DATABASE_SSL: 'true',
        }),
      ).not.toThrow();
    });
  });

  describe('Test F — Sensitive logging & credential masking', () => {
    it('does not leak secrets in error responses or logs', () => {
      const filter = new HttpErrorFilter();
      let sentBody: any;
      let sentStatus: number | undefined;

      const mockResponse: any = {
        status: (code: number) => {
          sentStatus = code;
          return {
            send: (body: any) => {
              sentBody = body;
            },
          };
        },
      };

      const mockRequest: any = {
        method: 'POST',
        url: '/api/auth/login',
        id: 'req-12345',
      };

      const mockHost: any = {
        switchToHttp: () => ({
          getResponse: () => mockResponse,
          getRequest: () => mockRequest,
        }),
      };

      // Internal database failure with connection string
      const dbError = new InternalServerErrorException(
        'Database connection failed at postgres://user:super_secret_pw@db.prod:5432/prod_db',
      );

      filter.catch(dbError, mockHost);

      expect(sentStatus).toBe(500);
      expect(sentBody.error.statusCode).toBe(500);
      expect(sentBody.error.message).toBe('Internal server error');
      expect(JSON.stringify(sentBody)).not.toContain('super_secret_pw');
      expect(JSON.stringify(sentBody)).not.toContain('postgres://');
      expect(sentBody.error.requestId).toBe('req-12345');
    });

    it('sanitizes BadGateway and generic 500+ errors', () => {
      const filter = new HttpErrorFilter();
      let sentBody: any;

      const mockResponse: any = {
        status: () => ({
          send: (body: any) => {
            sentBody = body;
          },
        }),
      };

      const mockRequest: any = {
        method: 'GET',
        url: '/api/wallet',
        id: 'req-9999',
      };

      const mockHost: any = {
        switchToHttp: () => ({
          getResponse: () => mockResponse,
          getRequest: () => mockRequest,
        }),
      };

      filter.catch(new BadGatewayException('Redis connection failure: redis://:secret@cache:6379'), mockHost);

      expect(sentBody.error.statusCode).toBe(502);
      expect(sentBody.error.message).toBe('Internal server error');
      expect(JSON.stringify(sentBody)).not.toContain('secret@cache');
    });
  });

  describe('Test G — Client 4xx error fidelity', () => {
    it('preserves client-facing validation messages for 4xx errors', () => {
      const filter = new HttpErrorFilter();
      let sentBody: any;
      let sentStatus: number | undefined;

      const mockResponse: any = {
        status: (code: number) => {
          sentStatus = code;
          return {
            send: (body: any) => {
              sentBody = body;
            },
          };
        },
      };

      const mockRequest: any = {
        method: 'POST',
        url: '/api/auth/register',
        id: 'req-400',
      };

      const mockHost: any = {
        switchToHttp: () => ({
          getResponse: () => mockResponse,
          getRequest: () => mockRequest,
        }),
      };

      const clientError = new HttpException('Invalid phone number format', 400);
      filter.catch(clientError, mockHost);

      expect(sentStatus).toBe(400);
      expect(sentBody.error.statusCode).toBe(400);
      expect(sentBody.error.message).toBe('Invalid phone number format');
    });
  });

  describe('Test H — Development / Test compatibility', () => {
    it('permits local development configuration with local credentials', () => {
      const devConfig = {
        NODE_ENV: 'development',
        DATABASE_URL: 'postgresql://referralshop:referralshop_dev@localhost:5432/referralshop',
        SESSION_SECRET: 'dev_session_secret_for_local_testing_only_123',
        OTP_HASH_SECRET: 'dev_otp_secret_for_local_testing_only_456',
      };
      expect(() => validateEnv(devConfig)).not.toThrow();
    });
  });
});
