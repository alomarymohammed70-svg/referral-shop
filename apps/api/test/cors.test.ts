import 'reflect-metadata';
import cors from '@fastify/cors';
import Fastify, { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createCorsOptions } from '../src/config/cors.js';
import { getCorsOrigins, parseAndNormalizeOrigin, validateEnv } from '../src/config/env.js';

describe('CORS-001 — CORS Origin Hardening & Credential Protection', () => {
  const baseValidProdConfig = {
    NODE_ENV: 'production',
    OTP_PROVIDER: 'sms',
    REDIS_URL: 'redis://localhost:6379',
    DATABASE_URL: 'postgresql://prod_app_user:prod_secure_password_9876@localhost:5432/referralshop',
    SESSION_SECRET: 'session_prod_secret_f9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4',
    OTP_HASH_SECRET: 'otp_prod_secret_0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d',
    SESSION_COOKIE_SECURE: 'true',
  };

  describe('Test A — Valid production origins', () => {
    it('accepts explicitly configured HTTPS production origins', () => {
      const config = {
        ...baseValidProdConfig,
        CORS_ORIGINS: 'https://app.referralshop.com,https://admin.referralshop.com',
      };
      const validated = validateEnv(config);
      const origins = getCorsOrigins(validated.CORS_ORIGINS);
      expect(origins).toEqual(['https://app.referralshop.com', 'https://admin.referralshop.com']);
    });

    it('normalizes origins by stripping trailing slashes and preserving ports', () => {
      const origins = getCorsOrigins('https://app.referralshop.com/,https://api.referralshop.com:8443/');
      expect(origins).toEqual(['https://app.referralshop.com', 'https://api.referralshop.com:8443']);
    });
  });

  describe('Test B — Unauthorized origin rejection', () => {
    it('does not include unauthorized origins in the parsed list', () => {
      const origins = getCorsOrigins('https://app.referralshop.com,https://admin.referralshop.com');
      expect(origins.includes('https://evil.example')).toBe(false);
      expect(origins.includes('http://attacker.com')).toBe(false);
    });
  });

  describe('Test C — Wildcard + credentials forbidden', () => {
    it('rejects wildcard origin "*" in getCorsOrigins', () => {
      expect(() => getCorsOrigins('*')).toThrow(
        'Wildcard origin "*" is not permitted when credentials are true',
      );
    });

    it('rejects wildcard origin in validateEnv for production', () => {
      expect(() =>
        validateEnv({
          ...baseValidProdConfig,
          CORS_ORIGINS: '*',
        }),
      ).toThrow('Wildcard origin "*" is not permitted when credentials are true');
    });

    it('rejects wildcard origin in validateEnv for development/test', () => {
      expect(() =>
        validateEnv({
          NODE_ENV: 'development',
          DATABASE_URL: 'postgresql://localhost:5432/test',
          SESSION_SECRET: 'a'.repeat(32),
          OTP_HASH_SECRET: 'b'.repeat(32),
          CORS_ORIGINS: '*',
        }),
      ).toThrow('Wildcard origin "*" is not permitted when credentials are true');
    });
  });

  describe('Test D — Empty origin configuration in production', () => {
    it('rejects missing CORS_ORIGINS in production', () => {
      const config = { ...baseValidProdConfig };
      delete (config as any).CORS_ORIGINS;
      expect(() => validateEnv(config)).toThrow(
        'CORS_ORIGINS must be explicitly configured in production',
      );
    });

    it('rejects empty or whitespace CORS_ORIGINS in production', () => {
      expect(() =>
        validateEnv({
          ...baseValidProdConfig,
          CORS_ORIGINS: '   ',
        }),
      ).toThrow('CORS_ORIGINS must be explicitly configured in production');
    });

    it('rejects insecure HTTP origins in production', () => {
      expect(() =>
        validateEnv({
          ...baseValidProdConfig,
          CORS_ORIGINS: 'http://insecure.example.com',
        }),
      ).toThrow('Production CORS origins must use HTTPS: "http://insecure.example.com"');
    });
  });

  describe('Test E — Multiple origins & deduplication', () => {
    it('parses multiple comma-separated origins and removes duplicates', () => {
      const origins = getCorsOrigins(
        'https://app.referralshop.com, https://admin.referralshop.com, https://app.referralshop.com',
      );
      expect(origins).toEqual([
        'https://app.referralshop.com',
        'https://admin.referralshop.com',
      ]);
    });
  });

  describe('Test F — Malformed origin validation', () => {
    it('rejects invalid URLs', () => {
      expect(() => parseAndNormalizeOrigin('not-a-valid-url')).toThrow(
        'Invalid CORS origin URL: "not-a-valid-url"',
      );
    });

    it('rejects unsupported protocols', () => {
      expect(() => parseAndNormalizeOrigin('ftp://ftp.example.com')).toThrow(
        'Invalid CORS origin protocol',
      );
      expect(() => parseAndNormalizeOrigin('file:///etc/passwd')).toThrow(
        'Invalid CORS origin protocol',
      );
    });

    it('rejects origins with URL paths', () => {
      expect(() => parseAndNormalizeOrigin('https://example.com/api/v1')).toThrow(
        'CORS origin must not contain a path',
      );
    });

    it('rejects origins with query parameters or hash fragments', () => {
      expect(() => parseAndNormalizeOrigin('https://example.com?query=1')).toThrow(
        'CORS origin must not contain query parameters or hash',
      );
      expect(() => parseAndNormalizeOrigin('https://example.com#section')).toThrow(
        'CORS origin must not contain query parameters or hash',
      );
    });

    it('rejects empty elements in comma-separated list', () => {
      expect(() =>
        getCorsOrigins('https://app.referralshop.com,,https://admin.referralshop.com'),
      ).toThrow('CORS_ORIGINS contains empty entries');
    });
  });

  describe('Test G — Credential behavior on Fastify HTTP stack', () => {
    let fastify: FastifyInstance;
    const allowedOrigins = [
      'https://app.referralshop.com',
      'https://admin.referralshop.com',
    ];

    beforeAll(async () => {
      fastify = Fastify({ logger: false });
      await fastify.register(
        cors,
        createCorsOptions('https://app.referralshop.com,https://admin.referralshop.com'),
      );

      fastify.get('/api/test', async () => ({ status: 'ok' }));
      fastify.post('/api/test', async () => ({ status: 'created' }));
      await fastify.ready();
    });

    afterAll(async () => {
      await fastify.close();
    });

    it('sets correct CORS headers for authorized origin', async () => {
      const res = await fastify.inject({
        method: 'GET',
        url: '/api/test',
        headers: {
          origin: 'https://app.referralshop.com',
        },
      });

      expect(res.statusCode).toBe(200);
      expect(res.headers['access-control-allow-origin']).toBe('https://app.referralshop.com');
      expect(res.headers['access-control-allow-credentials']).toBe('true');
      expect(res.headers['vary']).toContain('Origin');
    });

    it('does not set CORS headers for unauthorized origin', async () => {
      const res = await fastify.inject({
        method: 'GET',
        url: '/api/test',
        headers: {
          origin: 'https://evil.example',
        },
      });

      expect(res.statusCode).toBe(200);
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
      expect(res.headers['access-control-allow-credentials']).toBeUndefined();
    });

    it('handles preflight OPTIONS request correctly for authorized origin', async () => {
      const res = await fastify.inject({
        method: 'OPTIONS',
        url: '/api/test',
        headers: {
          origin: 'https://admin.referralshop.com',
          'access-control-request-method': 'POST',
        },
      });

      expect(res.statusCode).toBe(204);
      expect(res.headers['access-control-allow-origin']).toBe('https://admin.referralshop.com');
      expect(res.headers['access-control-allow-credentials']).toBe('true');
    });

    it('rejects preflight OPTIONS request for unauthorized origin', async () => {
      const res = await fastify.inject({
        method: 'OPTIONS',
        url: '/api/test',
        headers: {
          origin: 'https://evil.example',
          'access-control-request-method': 'POST',
        },
      });

      expect(res.headers['access-control-allow-origin']).toBeUndefined();
      expect(res.headers['access-control-allow-credentials']).toBeUndefined();
    });

    it('NEVER sets Access-Control-Allow-Origin: * when credentials are true', async () => {
      const res = await fastify.inject({
        method: 'GET',
        url: '/api/test',
        headers: {
          origin: 'https://app.referralshop.com',
        },
      });

      expect(res.headers['access-control-allow-origin']).not.toBe('*');
      expect(res.headers['access-control-allow-origin']).toBe('https://app.referralshop.com');
      expect(res.headers['access-control-allow-credentials']).toBe('true');
    });
  });
});
