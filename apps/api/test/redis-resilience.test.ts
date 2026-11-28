import { HttpException, HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import { AuthRateLimitService } from '../src/auth/auth-rate-limit.service.js';
import {
  createRedisClientOptions,
  createRedisRetryStrategy,
  DEFAULT_REDIS_MAX_RETRIES,
  sanitizeRedisErrorMessage,
  verifyRedisStartup,
} from '../src/config/redis.js';

function makeConfig(values: Record<string, unknown>): ConfigService {
  return {
    get: <T>(key: string, defaultValue?: T) =>
      (key in values ? values[key] : defaultValue) as T,
  } as ConfigService;
}

describe('P0-6A — Redis Production Failure Handling & Retry Resilience', () => {
  describe('1. Retry & backoff configuration', () => {
    it('uses bounded exponential backoff and stops after maxRetries', () => {
      const retry = createRedisRetryStrategy({
        maxRetries: 5,
        baseDelayMs: 100,
        maxDelayMs: 1000,
      });

      expect(retry(1)).toBe(100);
      expect(retry(2)).toBe(200);
      expect(retry(3)).toBe(400);
      expect(retry(4)).toBe(800);
      expect(retry(5)).toBe(1000);
      expect(retry(6)).toBeNull();
    });

    it('configures ioredis with fail-closed offline queue and bounded retries', () => {
      const opts = createRedisClientOptions();
      expect(opts.enableOfflineQueue).toBe(false);
      expect(opts.maxRetriesPerRequest).toBe(1);
      expect(opts.connectTimeout).toBe(1500);
      expect(typeof opts.retryStrategy).toBe('function');
      expect(opts.retryStrategy!(1)).toBeGreaterThan(0);
      expect(opts.retryStrategy!(DEFAULT_REDIS_MAX_RETRIES + 1)).toBeNull();
    });
  });

  describe('2. Production startup & configuration requirements', () => {
    it('requires Redis at production startup and verifies connectivity via ping()', async () => {
      await expect(verifyRedisStartup(undefined, 'production')).rejects.toThrow(
        'REDIS_URL is required in production',
      );

      const failingClient = {
        ping: vi.fn(async () => {
          throw new Error('connect ECONNREFUSED redis://:supersecret@10.0.0.5:6379');
        }),
      };

      let err: unknown;
      try {
        await verifyRedisStartup(failingClient, 'production');
      } catch (caught) {
        err = caught;
      }
      expect(err).toBeInstanceOf(Error);
      expect((err as Error).message).toContain('Redis startup check failed');
      expect((err as Error).message).not.toContain('supersecret');
      expect((err as Error).message).toContain('redis://[redacted]');
    });

    it('allows development and test startup without Redis', async () => {
      await expect(verifyRedisStartup(undefined, 'development')).resolves.toBeUndefined();
      await expect(verifyRedisStartup(undefined, 'test')).resolves.toBeUndefined();
    });

    it('forbids silent in-memory fallback in AuthRateLimitService when NODE_ENV=production', () => {
      expect(
        () => new AuthRateLimitService(makeConfig({ NODE_ENV: 'production' })),
      ).toThrow('REDIS_URL is required in production for distributed rate limiting');
    });
  });

  describe('3. Fail-closed runtime behavior & recovery', () => {
    it('fails closed with 503 SERVICE_UNAVAILABLE when Redis fails, and recovers when Redis returns', async () => {
      const service = new AuthRateLimitService(
        makeConfig({ NODE_ENV: 'production', REDIS_URL: 'redis://127.0.0.1:6379' }),
      );

      let isRedisHealthy = false;
      const evalMock = vi.fn(async () => {
        if (!isRedisHealthy) {
          throw new Error('Connection is closed: redis://:secret@cache:6379');
        }
        return 1;
      });
      const delMock = vi.fn(async () => {
        if (!isRedisHealthy) {
          throw new Error('Connection is closed');
        }
        return 1;
      });

      // Disconnect real socket and inject deterministic transport state
      (service as any).redis.disconnect();
      (service as any).redis = {
        eval: evalMock,
        del: delMock,
        disconnect: vi.fn(),
      };

      // Outage: must fail closed with 503 and never leak Redis URL/password
      let caughtError: unknown;
      try {
        await service.allowOtpRequest('otp:ip:203.0.113.5');
      } catch (err) {
        caughtError = err;
      }
      expect(caughtError).toBeInstanceOf(HttpException);
      expect((caughtError as HttpException).getStatus()).toBe(HttpStatus.SERVICE_UNAVAILABLE);
      expect((caughtError as HttpException).message).toBe('Rate limiting service unavailable');

      await expect(service.allowLoginAttempt(['ip:1.2.3.4'])).rejects.toMatchObject({
        status: HttpStatus.SERVICE_UNAVAILABLE,
      });
      await expect(service.reset(['ip:1.2.3.4'])).rejects.toMatchObject({
        status: HttpStatus.SERVICE_UNAVAILABLE,
      });

      // Recovery: once Redis reconnects, rate limiter resumes normally
      isRedisHealthy = true;
      await expect(service.allowOtpRequest('otp:ip:203.0.113.5')).resolves.toBeUndefined();
      await expect(service.allowLoginAttempt(['ip:1.2.3.4'])).resolves.toBeUndefined();
      await expect(service.reset(['ip:1.2.3.4'])).resolves.toBeUndefined();
    });
  });

  describe('4. Secret sanitization & dev/test behavior', () => {
    it('redacts Redis credentials from error messages', () => {
      const sanitized = sanitizeRedisErrorMessage(
        new Error('Failed connecting to rediss://default:top_secret_pw@redis.prod:6380/0'),
      );
      expect(sanitized).not.toContain('top_secret_pw');
      expect(sanitized).toContain('redis://[redacted]');
    });

    it('preserves development/test in-memory rate limiting when REDIS_URL is omitted', async () => {
      const devService = new AuthRateLimitService(
        makeConfig({ NODE_ENV: 'test', OTP_RATE_LIMIT_MAX: 2, OTP_RATE_LIMIT_WINDOW_SECONDS: 60 }),
      );
      await expect(devService.allowOtpRequest('otp:ip:dev-1')).resolves.toBeUndefined();
      await expect(devService.allowOtpRequest('otp:ip:dev-1')).resolves.toBeUndefined();
      await expect(devService.allowOtpRequest('otp:ip:dev-1')).rejects.toMatchObject({
        status: HttpStatus.TOO_MANY_REQUESTS,
      });
      await devService.reset('otp:ip:dev-1');
      await expect(devService.allowOtpRequest('otp:ip:dev-1')).resolves.toBeUndefined();
    });
  });
});
