import { randomUUID } from 'node:crypto';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthRateLimitService } from '../src/auth/auth-rate-limit.service.js';

const enabled =
  process.env.RUN_REDIS_INTEGRATION === 'true' &&
  Boolean(process.env.REDIS_URL);

const suite = enabled ? describe : describe.skip;

const redis = enabled
  ? new Redis(process.env.REDIS_URL!)
  : undefined;

let service: AuthRateLimitService;
let keys: string[];

async function waitForRedisReady(client: Redis): Promise<void> {
  if (client.status === 'ready') {
    return;
  }

  await new Promise<void>((resolve, reject) => {
    const onReady = () => {
      cleanup();
      resolve();
    };

    const onError = (error: Error) => {
      cleanup();
      reject(error);
    };

    const cleanup = () => {
      client.off('ready', onReady);
      client.off('error', onError);
    };

    client.once('ready', onReady);
    client.once('error', onError);
  });
}

suite('Redis distributed login rate limiting', () => {
  beforeAll(async () => {
    keys = [
      `ip:test:${randomUUID()}`,
      `account:test:${randomUUID()}`,
    ];

    service = new AuthRateLimitService(
      {
        get: <T>(key: string) =>
          (key === 'REDIS_URL'
            ? process.env.REDIS_URL
            : undefined) as T,
      } as any,
    );

    const serviceRedis = (service as any).redis as Redis | undefined;

    if (!serviceRedis) {
      throw new Error('Redis client was not created');
    }

    await Promise.all([
      waitForRedisReady(serviceRedis),
      waitForRedisReady(redis!),
    ]);

    console.log('REDIS_URL:', process.env.REDIS_URL);
    console.log('Redis status:', serviceRedis.status);
  });

  afterAll(async () => {
    if (!redis) return;

    await waitForRedisReady(redis);

    await redis.del(...keys);

    await service.onModuleDestroy();
  });

  it('allows exactly maxAttempts under concurrent requests', async () => {
    const results = await Promise.allSettled(
      Array.from(
        { length: 50 },
        () => service.allowLoginAttempt(keys),
      ),
    );

    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(10);

    expect(
      results.filter((result) => result.status === 'rejected'),
    ).toHaveLength(40);

    expect(await redis!.get(keys[0]!)).toBe('10');
    expect(await redis!.get(keys[1]!)).toBe('10');
  });
});

suite('Redis distributed OTP request rate limiting (RL-002)', () => {
  const otpKeys: string[] = [];
  let otpService1: AuthRateLimitService;
  let otpService2: AuthRateLimitService;

  beforeAll(async () => {
    const config = {
      get: <T>(key: string) =>
        (key === 'REDIS_URL'
          ? process.env.REDIS_URL
          : key === 'OTP_RATE_LIMIT_MAX'
            ? 5
            : undefined) as T,
    } as any;

    otpService1 = new AuthRateLimitService(config);
    otpService2 = new AuthRateLimitService(config);

    const r1 = (otpService1 as any).redis as Redis | undefined;
    const r2 = (otpService2 as any).redis as Redis | undefined;
    if (r1) await waitForRedisReady(r1);
    if (r2) await waitForRedisReady(r2);
  });

  afterAll(async () => {
    if (redis) {
      if (otpKeys.length > 0) {
        await waitForRedisReady(redis);
        await redis.del(...otpKeys);
      }
      redis.disconnect();
    }
    await otpService1.onModuleDestroy();
    await otpService2.onModuleDestroy();
  });

  it('Test A — IP rate limit: rejects requests exceeding limit from the same IP', async () => {
    const ipKey = `otp:ip:test:${randomUUID()}`;
    otpKeys.push(ipKey);

    for (let i = 0; i < 5; i++) {
      await expect(otpService1.allowOtpRequest(ipKey)).resolves.toBeUndefined();
    }

    await expect(otpService1.allowOtpRequest(ipKey)).rejects.toMatchObject({
      status: 429,
    });
  });

  it('Test B — Different IPs: tracks different IP keys independently', async () => {
    const ipA = `otp:ip:test:${randomUUID()}`;
    const ipB = `otp:ip:test:${randomUUID()}`;
    otpKeys.push(ipA, ipB);

    for (let i = 0; i < 5; i++) {
      await expect(otpService1.allowOtpRequest(ipA)).resolves.toBeUndefined();
    }
    await expect(otpService1.allowOtpRequest(ipA)).rejects.toMatchObject({
      status: 429,
    });

    await expect(otpService1.allowOtpRequest(ipB)).resolves.toBeUndefined();
  });

  it('Test C — Concurrent requests: allows exactly maxAttempts under race conditions from same IP', async () => {
    const ipKey = `otp:ip:test:${randomUUID()}`;
    otpKeys.push(ipKey);

    const results = await Promise.allSettled(
      Array.from({ length: 25 }, () => otpService1.allowOtpRequest(ipKey)),
    );

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(5);
    expect(rejected).toHaveLength(20);
    expect(await redis!.get(ipKey)).toBe('5');
  });

  it('Test D — Redis distribution: shares counter across multiple API instances', async () => {
    const sharedIpKey = `otp:ip:test:${randomUUID()}`;
    otpKeys.push(sharedIpKey);

    for (let i = 0; i < 3; i++) {
      await expect(otpService1.allowOtpRequest(sharedIpKey)).resolves.toBeUndefined();
    }

    for (let i = 0; i < 2; i++) {
      await expect(otpService2.allowOtpRequest(sharedIpKey)).resolves.toBeUndefined();
    }

    await expect(otpService1.allowOtpRequest(sharedIpKey)).rejects.toMatchObject({
      status: 429,
    });
    await expect(otpService2.allowOtpRequest(sharedIpKey)).rejects.toMatchObject({
      status: 429,
    });
  });

  it('Test E — Redis failure: fails closed with 503 SERVICE_UNAVAILABLE when Redis fails in production', async () => {
    const failingService = new AuthRateLimitService({
      get: <T>(key: string) =>
        (key === 'REDIS_URL'
          ? 'redis://127.0.0.1:1'
          : undefined) as T,
    } as any);

    const ipKey = `otp:ip:test:${randomUUID()}`;

    try {
      await expect(failingService.allowOtpRequest(ipKey)).rejects.toMatchObject({
        status: 503,
      });
    } finally {
      await failingService.onModuleDestroy();
    }
  });
});