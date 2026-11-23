import { createHmac } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { AuthService } from '../src/auth/auth.service.js';
import { AuthRateLimitService } from '../src/auth/auth-rate-limit.service.js';
import { PasswordService } from '../src/auth/password.service.js';
import { PhoneService } from '../src/auth/phone.service.js';
import { ReferralCodeService } from '../src/auth/referral-code.service.js';

function makeService(overrides: Record<string, unknown> = {}) {
  const password = new PasswordService();
  const repository: any = {
    findUserByPhone: vi.fn(async () => undefined),
    findUserByReferralCode: vi.fn(async () => ({
      id: 'sponsor-1',
      phoneNumberE164: '+967700000001',
    })),
    getActiveOtpForUpdate: vi.fn(async () => ({
      id: 'otp-1',
      code_hash: createHmac('sha256', 'otp-secret').update('123456').digest('hex'),
      expires_at: new Date(Date.now() + 60_000),
      attempts: 0,
      max_attempts: 5,
    })),
    incrementOtpAttempts: vi.fn(async () => undefined),
    consumeOtp: vi.fn(async () => undefined),
    insertUser: vi.fn(async (_client: object, values: any) => ({
      id: 'user-1',
      phoneNumberE164: values.phoneNumberE164,
      phoneVerifiedAt: new Date(),
      status: 'active',
      referralCode: values.referralCode,
      referredByUserId: values.referredByUserId,
    })),
    assignRole: vi.fn(async () => undefined),
    insertAudit: vi.fn(async () => undefined),
    findUserById: vi.fn(async () => ({
      id: 'user-1',
      phoneNumberE164: '+967771234567',
      phoneVerifiedAt: new Date(),
      status: 'active',
      referralCode: 'REF123456',
      referredByUserId: null,
      roles: ['user'],
    })),
  };
  Object.assign(repository, overrides);
  const database = {
    transaction: async (callback: (client: object) => Promise<unknown>) => callback({}),
  };
  const otp = {
    hashCode: (code: string) => createHmac('sha256', 'otp-secret').update(code).digest('hex'),
  };
  const sessions = { create: vi.fn(async () => 'opaque-session-token') };
  const audit = { record: vi.fn(async () => undefined) };
  const service = new AuthService(
    repository,
    database as any,
    password,
    new PhoneService(),
    otp as any,
    new ReferralCodeService(),
    sessions as any,
    audit as any,
    new AuthRateLimitService(),
  );
  return { service, repository, sessions, audit, password };
}

describe('registration flow', () => {
  it('creates an active user, assigns only user role, and attaches a valid sponsor', async () => {
    const { service, repository, sessions } = makeService();
    const result = await service.register(
      {
        phoneNumber: '+967771234567',
        password: 'Correct password 123!',
        otp: '123456',
        referralCode: 'REF123456',
      },
      { ipAddress: '127.0.0.1', requestId: 'req-1' },
    );
    expect(result.user.status).toBe('active');
    expect(result.user.referredByUserId).toBe('sponsor-1');
    expect(repository.assignRole).toHaveBeenCalledWith(expect.anything(), 'user-1', 'user');
    expect(sessions.create).toHaveBeenCalled();
  });

  it('rejects an unknown referral code without creating a user', async () => {
    const { service, repository } = makeService({
      findUserByReferralCode: vi.fn(async () => undefined),
    });
    await expect(
      service.register(
        {
          phoneNumber: '+967771234567',
          password: 'Correct password 123!',
          otp: '123456',
          referralCode: 'REF999999',
        },
        {},
      ),
    ).rejects.toThrow();
    expect(repository.insertUser).not.toHaveBeenCalled();
  });

  it('rejects a duplicate phone number without changing the existing account', async () => {
    const { service, repository } = makeService({
      findUserByPhone: vi.fn(async () => ({ id: 'existing' })),
    });
    await expect(
      service.register(
        { phoneNumber: '+967771234567', password: 'Correct password 123!', otp: '123456' },
        {},
      ),
    ).rejects.toThrow();
    expect(repository.insertUser).not.toHaveBeenCalled();
  });
});

describe('login flow', () => {
  it('creates a session for valid credentials', async () => {
    const { service, password, sessions } = makeService();
    const hash = await password.hash('Correct password 123!');
    const { service: loginService } = makeService({
      findUserByPhone: vi.fn(async () => ({
        id: 'user-1',
        phoneNumberE164: '+967771234567',
        passwordHash: hash,
        status: 'active',
      })),
    });
    await expect(
      loginService.login(
        { phoneNumber: '+967771234567', password: 'Correct password 123!' },
        { ipAddress: '127.0.0.1' },
      ),
    ).resolves.toEqual(expect.objectContaining({ sessionToken: 'opaque-session-token' }));
    expect(sessions).toBeDefined();
  });

  it('uses the same generic failure for a wrong password and suspended account', async () => {
    const { service } = makeService({
      findUserByPhone: vi.fn(async () => ({
        id: 'user-1',
        phoneNumberE164: '+967771234567',
        passwordHash: 'invalid',
        status: 'suspended',
      })),
    });
    await expect(
      service.login(
        { phoneNumber: '+967771234567', password: 'wrong' },
        { ipAddress: '127.0.0.1' },
      ),
    ).rejects.toThrow('Invalid credentials');
  });

  it('blocks repeated failures for one account across changing IP addresses', async () => {
    const { service } = makeService({
      findUserByPhone: vi.fn(async () => ({
        id: 'user-1',
        phoneNumberE164: '+967771234567',
        passwordHash: 'invalid',
        status: 'active',
      })),
    });

    for (let index = 0; index < 10; index += 1) {
      await expect(
        service.login(
          { phoneNumber: '+967771234567', password: 'wrong' },
          { ipAddress: `127.0.0.${index + 1}` },
        ),
      ).rejects.toThrow('Invalid credentials');
    }

    await expect(
      service.login(
        { phoneNumber: '+967771234567', password: 'wrong' },
        { ipAddress: '127.0.0.99' },
      ),
    ).rejects.toThrow('Please try again later');
  });
});
