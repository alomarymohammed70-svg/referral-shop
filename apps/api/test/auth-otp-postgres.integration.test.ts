import { createHmac, randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthRateLimitService } from '../src/auth/auth-rate-limit.service.js';
import { AuthRepository } from '../src/auth/auth.repository.js';
import { AuthService } from '../src/auth/auth.service.js';
import { PasswordService } from '../src/auth/password.service.js';
import { PhoneService } from '../src/auth/phone.service.js';
import { ReferralCodeService } from '../src/auth/referral-code.service.js';
import { OtpService } from '../src/auth/otp.service.js';
import { DatabaseService } from '../src/database/database.service.js';

const enabled =
  process.env.RUN_POSTGRES_INTEGRATION === 'true' && Boolean(process.env.DATABASE_URL);
const suite = enabled ? describe : describe.skip;
const pool = enabled
  ? new Pool({ connectionString: process.env.DATABASE_URL, max: 12 })
  : undefined;
const challengeIds: string[] = [];
const phones: string[] = [];
let database: DatabaseService;
let repository: AuthRepository;
let otpService: OtpService;

suite('OTP attempt persistence PostgreSQL integration', () => {
  beforeAll(() => {
    database = new DatabaseService({
      get: <T>(key: string, fallback?: T) =>
        key === 'DATABASE_URL'
          ? (process.env.DATABASE_URL as T)
          : key === 'NODE_ENV'
            ? ('test' as T)
            : (fallback as T),
    } as any);
    repository = new AuthRepository(database);
    otpService = makeOtpService();
  });

  afterAll(async () => {
    if (!pool) return;
    if (challengeIds.length > 0) {
      await pool.query('DELETE FROM audit_logs WHERE entity_id = ANY($1::text[])', [challengeIds]);
      await pool.query('DELETE FROM otp_challenges WHERE id = ANY($1::uuid[])', [challengeIds]);
    }
    await pool.query('DELETE FROM users WHERE phone_number_e164 = ANY($1::text[])', [phones]);
    await pool.end();
  });

  it('persists a wrong OTP attempt after the request fails', async () => {
    const challenge = await createChallenge('123456');

    await expect(otpService.verify(challenge.phone, 'registration', '000000')).rejects.toThrow(
      'Invalid or expired OTP',
    );

    const result = await pool!.query<{ attempts: number }>(
      'SELECT attempts FROM otp_challenges WHERE id = $1',
      [challenge.id],
    );
    expect(result.rows[0]?.attempts).toBe(1);
  });

  it('stops at max_attempts and does not increment after exhaustion', async () => {
    const challenge = await createChallenge('123456');

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await expect(otpService.verify(challenge.phone, 'registration', '000000')).rejects.toThrow();
    }
    const exhausted = await pool!.query<{ attempts: number }>(
      'SELECT attempts FROM otp_challenges WHERE id = $1',
      [challenge.id],
    );
    expect(exhausted.rows[0]?.attempts).toBe(5);

    await expect(otpService.verify(challenge.phone, 'registration', '000000')).rejects.toThrow();
    const afterSixth = await pool!.query<{ attempts: number }>(
      'SELECT attempts FROM otp_challenges WHERE id = $1',
      [challenge.id],
    );
    expect(afterSixth.rows[0]?.attempts).toBe(5);
  });

  it('consumes a correct OTP once and rejects reuse', async () => {
    const challenge = await createChallenge('123456');

    await expect(
      otpService.verify(challenge.phone, 'registration', '123456'),
    ).resolves.toBeUndefined();
    await expect(otpService.verify(challenge.phone, 'registration', '123456')).rejects.toThrow();

    const result = await pool!.query<{
      attempts: number;
      consumed_at: Date | null;
      verified_at: Date | null;
    }>('SELECT attempts, consumed_at, verified_at FROM otp_challenges WHERE id = $1', [
      challenge.id,
    ]);
    expect(result.rows[0]?.attempts).toBe(1);
    expect(result.rows[0]?.consumed_at).not.toBeNull();
    expect(result.rows[0]?.verified_at).not.toBeNull();
  });

  it('does not create a user when registration OTP fails, but persists the attempt and audit', async () => {
    const challenge = await createChallenge('123456');
    const sessions = { create: async () => 'unused-session' };
    const audit = { record: async () => undefined };
    const authService = new AuthService(
      repository,
      database,
      new PasswordService(),
      new PhoneService(),
      { hashCode: (code: string) => hashCode(code) } as any,
      new ReferralCodeService(),
      sessions as any,
      audit as any,
      new AuthRateLimitService(),
    );

    await expect(
      authService.register(
        {
          phoneNumber: challenge.phone,
          password: 'Correct password 123!',
          otp: '000000',
        },
        { requestId: `auth-001-${randomUUID()}` },
      ),
    ).rejects.toThrow('Unable to complete registration');

    const attempt = await pool!.query<{ attempts: number }>(
      'SELECT attempts FROM otp_challenges WHERE id = $1',
      [challenge.id],
    );
    expect(attempt.rows[0]?.attempts).toBe(1);
    const user = await pool!.query('SELECT id FROM users WHERE phone_number_e164 = $1', [
      challenge.phone,
    ]);
    expect(user.rows).toHaveLength(0);
    const auditResult = await pool!.query(
      `SELECT id FROM audit_logs WHERE entity_id = $1 AND action = 'otp.verification_failure'`,
      [challenge.id],
    );
    expect(auditResult.rows).toHaveLength(1);
  });

  it('does not exceed max_attempts under concurrent wrong OTP attempts', async () => {
    const challenge = await createChallenge('123456');

    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () =>
        otpService.verify(challenge.phone, 'registration', '000000'),
      ),
    );
    expect(results.every((result) => result.status === 'rejected')).toBe(true);

    const result = await pool!.query<{ attempts: number }>(
      'SELECT attempts FROM otp_challenges WHERE id = $1',
      [challenge.id],
    );
    expect(result.rows[0]?.attempts).toBe(5);
  });
});

function makeOtpService(): OtpService {
  return new OtpService(
    {
      get: <T>(key: string, fallback?: T) =>
        (key === 'OTP_HASH_SECRET' ? 'otp-secret' : fallback) as T,
    } as any,
    database,
    repository,
    new PhoneService(),
    { send: async () => undefined } as any,
    { record: async () => undefined } as any,
  );
}

async function createChallenge(code: string): Promise<{ id: string; phone: string }> {
  const runSuffix = String(Date.now()).slice(-7);
  const phone = `+9677${runSuffix}${phones.length % 10}`;
  const id = randomUUID();

  phones.push(phone);
  challengeIds.push(id);

  await pool!.query(
    `INSERT INTO otp_challenges
      (id, phone_number_e164, purpose, code_hash, expires_at, max_attempts, resend_available_at)
     VALUES ($1, $2, 'registration', $3, now() + interval '5 minutes', 5, now())`,
    [id, phone, hashCode(code)],
  );

  return { id, phone };
}

function hashCode(code: string): string {
  return createHmac('sha256', 'otp-secret').update(code).digest('hex');
}
