import 'reflect-metadata';
import { HttpException, HttpStatus, ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { DevelopmentOtpProvider, SmsOtpProvider } from '../src/auth/otp.provider.js';
import { OtpService } from '../src/auth/otp.service.js';
import { PhoneService } from '../src/auth/phone.service.js';

function makeConfig(values: Record<string, unknown>) {
  return {
    get: <T>(key: string, fallback?: T): T =>
      (key in values ? values[key] : fallback) as T,
  } as any;
}

describe('P0-5A — Production SMS & OTP Provider', () => {
  describe('SmsOtpProvider delivery, timeout, and secret protection', () => {
    it('passes normalized phoneNumber and OTP to the configured HTTPS SMS transport', async () => {
      const transport = vi.fn(async (_url: string, _init: RequestInit) => ({
        ok: true,
        status: 202,
      }));
      const provider = new SmsOtpProvider(
        makeConfig({
          NODE_ENV: 'production',
          SMS_WEBHOOK_URL: 'https://sms.example.com/v1/otp',
          SMS_API_KEY: 'super-secret-sms-key-123',
          SMS_SENDER_ID: 'ReferralShop',
          SMS_TIMEOUT_MS: 3000,
        }),
        transport,
      );

      await provider.send('+967700000001', '482910');

      expect(transport).toHaveBeenCalledTimes(1);
      const [url, init] = transport.mock.calls[0]!;
      expect(url).toBe('https://sms.example.com/v1/otp');
      expect(init.method).toBe('POST');
      expect((init.headers as Record<string, string>).authorization).toBe(
        'Bearer super-secret-sms-key-123',
      );
      expect(JSON.parse(String(init.body))).toEqual({
        to: '+967700000001',
        code: '482910',
        senderId: 'ReferralShop',
      });
    });

    it('handles provider non-2xx failure safely without leaking API key or OTP in errors or logs', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const secretKey = 'super-secret-sms-key-xyz';
      const otpCode = '654321';
      const provider = new SmsOtpProvider(
        makeConfig({
          NODE_ENV: 'production',
          SMS_WEBHOOK_URL: 'https://sms.example.com/v1/otp',
          SMS_API_KEY: secretKey,
        }),
        async () => ({ ok: false, status: 502 }),
      );

      try {
        await expect(provider.send('+967700000001', otpCode)).rejects.toThrow(
          ServiceUnavailableException,
        );
        const logged = JSON.stringify(warnSpy.mock.calls);
        expect(logged).not.toContain(secretKey);
        expect(logged).not.toContain(otpCode);
      } finally {
        warnSpy.mockRestore();
      }
    });

    it('handles SMS transport timeout safely without leaking secrets', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const secretKey = 'super-secret-timeout-key';
      const provider = new SmsOtpProvider(
        makeConfig({
          NODE_ENV: 'production',
          SMS_WEBHOOK_URL: 'https://sms.example.com/v1/otp',
          SMS_API_KEY: secretKey,
          SMS_TIMEOUT_MS: 50,
        }),
        (_url, init) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener('abort', () => {
              const err = new Error('The operation was aborted');
              err.name = 'AbortError';
              reject(err);
            });
          }),
      );

      try {
        await expect(provider.send('+967700000001', '112233')).rejects.toThrow(
          'Unable to deliver verification code',
        );
        const logged = JSON.stringify(warnSpy.mock.calls);
        expect(logged).toContain('timeout');
        expect(logged).not.toContain(secretKey);
        expect(logged).not.toContain('112233');
      } finally {
        warnSpy.mockRestore();
      }
    });
  });

  describe('Environment enforcement', () => {
    it('forbids DevelopmentOtpProvider in production and never logs OTP', async () => {
      const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
      const devProvider = new DevelopmentOtpProvider(
        makeConfig({ NODE_ENV: 'production' }),
      );

      try {
        await expect(devProvider.send('+967700000001', '999888')).rejects.toThrow(
          ServiceUnavailableException,
        );
        expect(infoSpy).not.toHaveBeenCalled();
      } finally {
        infoSpy.mockRestore();
      }
    });

    it('rejects missing SMS credentials or non-HTTPS webhook URL in production', async () => {
      const unconfigured = new SmsOtpProvider(
        makeConfig({ NODE_ENV: 'production' }),
      );
      await expect(unconfigured.send('+967700000001', '123456')).rejects.toThrow(
        'SMS provider is not configured',
      );

      const insecureHttp = new SmsOtpProvider(
        makeConfig({
          NODE_ENV: 'production',
          SMS_WEBHOOK_URL: 'http://sms.example.com/v1/otp',
          SMS_API_KEY: 'key-123',
        }),
      );
      await expect(insecureHttp.send('+967700000001', '123456')).rejects.toThrow(
        'SMS provider must use HTTPS in production',
      );
    });

    it('allows DevelopmentOtpProvider in development without network calls', async () => {
      const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
      const devProvider = new DevelopmentOtpProvider(
        makeConfig({ NODE_ENV: 'development' }),
      );

      try {
        await expect(devProvider.send('+967700000001', '123456')).resolves.toBeUndefined();
        expect(infoSpy).toHaveBeenCalledTimes(1);
      } finally {
        infoSpy.mockRestore();
      }
    });
  });

  describe('OtpService security & rate limiting', () => {
    it('does not include OTP in API response and enforces resend rate limits', async () => {
      const sentCodes: string[] = [];
      let countSinceWindow = 0;
      let lastCreatedAt: string | null = null;

      const repository = {
        getOtpRateState: vi.fn(async () => ({ countSinceWindow, lastCreatedAt })),
        supersedeActiveOtps: vi.fn(async () => undefined),
        createOtp: vi.fn(async () => {
          countSinceWindow += 1;
          lastCreatedAt = new Date().toISOString();
        }),
      };
      const provider = {
        send: vi.fn(async (_phone: string, code: string) => {
          sentCodes.push(code);
        }),
      };
      const otpService = new OtpService(
        makeConfig({
          OTP_TTL_SECONDS: 300,
          OTP_HASH_SECRET: 'test-otp-hash-secret-minimum-32-chars!!',
        }),
        {} as any,
        repository as any,
        new PhoneService(),
        provider,
        { record: vi.fn(async () => undefined) } as any,
      );

      const response = await otpService.request('+967700000001', 'registration', 'req-1');
      expect(response).toEqual({ accepted: true });
      expect(sentCodes).toHaveLength(1);
      expect(JSON.stringify(response)).not.toContain(sentCodes[0]);

      // Immediate second request hits 60s cooldown -> 429
      try {
        await otpService.request('+967700000001', 'registration', 'req-2');
        expect.unreachable();
      } catch (err) {
        expect(err).toBeInstanceOf(HttpException);
        expect((err as HttpException).getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
      }

      // Max resends per window -> 429
      countSinceWindow = 3;
      lastCreatedAt = null;
      await expect(
        otpService.request('+967700000001', 'registration', 'req-3'),
      ).rejects.toThrow(HttpException);
    });
  });
});
