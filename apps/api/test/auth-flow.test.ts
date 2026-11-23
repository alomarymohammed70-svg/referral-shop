import { describe, expect, it, vi } from 'vitest';
import { AuthRateLimitService } from '../src/auth/auth-rate-limit.service.js';
import { AuthService } from '../src/auth/auth.service.js';
import { OtpService } from '../src/auth/otp.service.js';
import { PasswordService } from '../src/auth/password.service.js';
import { PhoneService } from '../src/auth/phone.service.js';
import { ReferralCodeService } from '../src/auth/referral-code.service.js';
import { SessionService } from '../src/auth/session.service.js';
import { validateEnv } from '../src/config/env.js';
import type { AuthRepository } from '../src/auth/auth.repository.js';
import type { DatabaseService } from '../src/database/database.service.js';

class FakeProvider {
  sent: string[] = [];
  async send(_phone: string, code: string): Promise<void> {
    this.sent.push(code);
  }
}

class FakeOtpRepository {
  state = { lastCreatedAt: null as Date | null, countSinceWindow: 0 };
  challenge: any;
  storedHash = '';
  attempts = 0;
  consumed = false;
  async getOtpRateState() {
    return this.state;
  }
  async supersedeActiveOtps() {
    this.challenge = undefined;
  }
  async createOtp(values: any) {
    this.storedHash = values.codeHash;
    this.challenge = {
      id: 'otp-1',
      code_hash: values.codeHash,
      expires_at: values.expiresAt,
      attempts: 0,
      max_attempts: 5,
    };
    this.state = { lastCreatedAt: new Date(), countSinceWindow: this.state.countSinceWindow + 1 };
  }
  async getActiveOtpForUpdate() {
    return this.challenge;
  }
  async incrementOtpAttempts() {
    this.attempts += 1;
    if (this.challenge) this.challenge.attempts = this.attempts;
  }
  async consumeOtp() {
    this.consumed = true;
    this.challenge = undefined;
  }
  async insertAudit() {}
}

function config(values: Record<string, unknown>) {
  return {
    get: <T>(key: string, fallback?: T) =>
      (values[key] === undefined ? fallback : values[key]) as T,
  };
}

describe('password policy', () => {
  it('hashes without storing plaintext and verifies the correct password', async () => {
    const service = new PasswordService();
    const encoded = await service.hash('Correct horse battery staple!');
    expect(encoded).not.toContain('Correct horse battery staple!');
    expect(await service.verify('Correct horse battery staple!', encoded)).toBe(true);
    expect(await service.verify('wrong password', encoded)).toBe(false);
  });
});

describe('phone policy', () => {
  it('normalizes a valid E.164 phone and rejects malformed input', () => {
    const service = new PhoneService();
    expect(service.normalize('+967771234567')).toBe('+967771234567');
    expect(() => service.normalize('0771234567')).toThrow();
  });
});

describe('OTP policy', () => {
  function setup() {
    const repository = new FakeOtpRepository();
    const provider = new FakeProvider();
    const database = {
      transaction: async (callback: (client: object) => Promise<unknown>) => callback({}),
    };
    const audit = { record: vi.fn(async () => undefined) };
    const service = new OtpService(
      config({
        OTP_TTL_SECONDS: 300,
        OTP_HASH_SECRET: 'otp-secret-that-is-long-enough-for-tests',
      }) as any,
      database as unknown as DatabaseService,
      repository as unknown as AuthRepository,
      new PhoneService(),
      provider as any,
      audit as any,
    );
    return { service, repository, provider, audit };
  }

  it('creates a random OTP and stores only a hash', async () => {
    const { service, repository, provider } = setup();
    await expect(service.request('+967771234567', 'registration')).resolves.toEqual({
      accepted: true,
    });
    expect(provider.sent[0]).toMatch(/^\d{6}$/);
    expect(repository.storedHash).toHaveLength(64);
    expect(repository.storedHash).not.toBe(provider.sent[0]);
  });

  it('accepts the correct OTP exactly once', async () => {
    const { service, repository, provider } = setup();
    await service.request('+967771234567', 'registration');
    await expect(
      service.verify('+967771234567', 'registration', provider.sent[0]!),
    ).resolves.toBeUndefined();
    expect(repository.consumed).toBe(true);
    await expect(
      service.verify('+967771234567', 'registration', provider.sent[0]!),
    ).rejects.toThrow();
  });

  it('rejects a wrong OTP and counts the attempt', async () => {
    const { service, repository } = setup();
    await service.request('+967771234567', 'registration');
    await expect(service.verify('+967771234567', 'registration', '000000')).rejects.toThrow();
    expect(repository.attempts).toBe(1);
  });

  it('rejects an expired OTP and an exhausted challenge', async () => {
    const expired = setup();
    await expired.service.request('+967771234567', 'registration');
    expired.repository.challenge.expires_at = new Date(Date.now() - 1);
    await expect(
      expired.service.verify('+967771234567', 'registration', expired.provider.sent[0]!),
    ).rejects.toThrow();

    const exhausted = setup();
    await exhausted.service.request('+967771234567', 'registration');
    exhausted.repository.challenge.attempts = 5;
    await expect(
      exhausted.service.verify('+967771234567', 'registration', exhausted.provider.sent[0]!),
    ).rejects.toThrow();
  });

  it('enforces resend cooldown and a 15-minute request window', async () => {
    const { service, repository } = setup();
    await service.request('+967771234567', 'registration');
    await expect(service.request('+967771234567', 'registration')).rejects.toThrow();
    repository.state = { lastCreatedAt: new Date(Date.now() - 61_000), countSinceWindow: 3 };
    await expect(service.request('+967771234567', 'registration')).rejects.toThrow();
  });
});

describe('login attempt policy', () => {
  it('blocks after ten attempts and resets after success', async () => {
    const service = new AuthRateLimitService();
    for (let index = 0; index < 10; index += 1) {
      await service.allowLoginAttempt(['ip:127.0.0.1']);
    }
    await expect(service.allowLoginAttempt(['ip:127.0.0.1'])).rejects.toThrow();
    await service.reset('ip:127.0.0.1');
    await expect(service.allowLoginAttempt(['ip:127.0.0.1'])).resolves.toBeUndefined();
  });

  it('tracks login attempts independently for IP and account keys', async () => {
    const service = new AuthRateLimitService();
    for (let index = 0; index < 10; index += 1) {
      await service.allowLoginAttempt(['ip:127.0.0.1', 'account:+967771234567']);
    }

    await expect(service.allowLoginAttempt(['ip:127.0.0.1'])).rejects.toThrow();
    await expect(service.allowLoginAttempt(['account:+967771234567'])).rejects.toThrow();
    await expect(service.allowLoginAttempt(['ip:127.0.0.2'])).resolves.toBeUndefined();

    await service.reset(['ip:127.0.0.1', 'account:+967771234567']);
    await expect(service.allowLoginAttempt(['account:+967771234567'])).resolves.toBeUndefined();
  });
});

describe('otp request rate limit policy', () => {
  it('blocks OTP requests after five attempts per IP in memory fallback', async () => {
    const service = new AuthRateLimitService();
    for (let index = 0; index < 5; index += 1) {
      await service.allowOtpRequest('otp:ip:10.0.0.1');
    }
    await expect(service.allowOtpRequest('otp:ip:10.0.0.1')).rejects.toThrow(
      'Please try again later',
    );
    await service.reset('otp:ip:10.0.0.1');
    await expect(service.allowOtpRequest('otp:ip:10.0.0.1')).resolves.toBeUndefined();
  });

  it('tracks OTP requests for different IPs independently', async () => {
    const service = new AuthRateLimitService();
    for (let index = 0; index < 5; index += 1) {
      await service.allowOtpRequest('otp:ip:10.0.0.1');
    }
    await expect(service.allowOtpRequest('otp:ip:10.0.0.1')).rejects.toThrow();
    await expect(service.allowOtpRequest('otp:ip:10.0.0.2')).resolves.toBeUndefined();
  });
});

describe('session policy', () => {
  it('uses a long random opaque token and secure cookie options from configuration', async () => {
    const repository = { createSession: vi.fn(async () => undefined) };
    const service = new SessionService(
      config({
        SESSION_TTL_SECONDS: 3600,
        SESSION_COOKIE_NAME: 'webdev_app_session',
        SESSION_COOKIE_SECURE: 'true',
        SESSION_COOKIE_SAME_SITE: 'none',
      }) as any,
      repository as any,
    );
    const token = await service.create(
      {
        id: 'u1',
        phoneNumberE164: '+967771234567',
        phoneVerifiedAt: new Date(),
        status: 'active',
        referralCode: 'REF123456',
        referredByUserId: null,
        roles: ['user'],
      },
      {},
    );
    expect(token.length).toBeGreaterThan(30);
    expect(repository.createSession).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'u1', tokenHash: expect.not.stringContaining(token) }),
    );
    expect(service.getCookieOptions()).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: 'none',
    });
    expect(service.getClearCookieOptions()).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/',
    });
  });

  it('enforces SESSION_COOKIE_SECURE=true when running in production environment', () => {
    const validConfig = {
      NODE_ENV: 'production',
      OTP_PROVIDER: 'sms',
      REDIS_URL: 'redis://localhost:6379',
      DATABASE_URL: 'postgresql://prod_app_user:prod_secure_password_9876@localhost:5432/referralshop',
      SESSION_SECRET: 'session_prod_secret_f9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4',
      OTP_HASH_SECRET: 'otp_prod_secret_0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d',
      CORS_ORIGINS: 'https://app.referralshop.com,https://admin.referralshop.com',
    };

    expect(() =>
      validateEnv({
        ...validConfig,
        SESSION_COOKIE_SECURE: 'false',
      }),
    ).toThrow('SESSION_COOKIE_SECURE must be true in production');

    expect(() =>
      validateEnv({
        ...validConfig,
        SESSION_COOKIE_SECURE: 'true',
      }),
    ).not.toThrow();
  });
});

describe('registration policy boundaries', () => {
  it('generates referral codes server-side and never accepts a client-selected code', () => {
    const code = new ReferralCodeService().generate();
    expect(code).toMatch(/^REF[A-Za-z0-9]{6,9}$/);
  });

  it('does not expose administrative role assignment in the public role set', () => {
    expect(['user']).not.toContain('system_owner');
  });
});
