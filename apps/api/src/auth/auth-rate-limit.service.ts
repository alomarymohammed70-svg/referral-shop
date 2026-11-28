import {
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  OnModuleDestroy,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import { createRedisClient } from '../config/redis.js';

interface AttemptState {
  count: number;
  windowStartedAt: number;
}

const LOGIN_ATTEMPT_SCRIPT = `
local max_attempts = tonumber(ARGV[1])
local ttl_seconds = tonumber(ARGV[2])
for index, key in ipairs(KEYS) do
  local current = tonumber(redis.call('GET', key) or '0')
  if current >= max_attempts then
    return 0
  end
end
for index, key in ipairs(KEYS) do
  local current = redis.call('INCR', key)
  if current == 1 then
    redis.call('EXPIRE', key, ttl_seconds)
  end
end
return 1
`;

@Injectable()
export class AuthRateLimitService implements OnModuleDestroy {
  private readonly logger = new Logger(AuthRateLimitService.name);
  private readonly attempts = new Map<string, AttemptState>();
  private readonly maxAttempts = 10;
  private readonly windowSeconds = 15 * 60;
  private readonly otpMaxAttempts: number;
  private readonly otpWindowSeconds: number;
  private readonly redis?: Redis;

  constructor(@Optional() config?: ConfigService) {
    const nodeEnv = config?.get<string>('NODE_ENV', 'development') ?? 'development';
    const redisUrl = config?.get<string>('REDIS_URL');
    if (nodeEnv === 'production' && !redisUrl) {
      throw new Error('REDIS_URL is required in production for distributed rate limiting');
    }
    if (redisUrl) {
      this.redis = createRedisClient(redisUrl, this.logger);
    }
    this.otpMaxAttempts = config?.get<number>('OTP_RATE_LIMIT_MAX', 5) ?? 5;
    this.otpWindowSeconds =
      config?.get<number>('OTP_RATE_LIMIT_WINDOW_SECONDS', 15 * 60) ?? 15 * 60;
  }

  async allowLoginAttempt(keys: string | string[]): Promise<void> {
    return this.consumeAttempts(
      this.toKeys(keys),
      this.maxAttempts,
      this.windowSeconds,
    );
  }

  async allowOtpRequest(keys: string | string[]): Promise<void> {
    return this.consumeAttempts(
      this.toKeys(keys),
      this.otpMaxAttempts,
      this.otpWindowSeconds,
    );
  }

  private async consumeAttempts(
    normalizedKeys: string[],
    maxAttempts: number,
    windowSeconds: number,
  ): Promise<void> {
    if (this.redis) {
      try {
        const allowed = await this.redis.eval(
          LOGIN_ATTEMPT_SCRIPT,
          normalizedKeys.length,
          ...normalizedKeys,
          maxAttempts,
          windowSeconds,
        );
        if (Number(allowed) !== 1) this.throwRateLimitError();
        return;
      } catch (error) {
        if (error instanceof HttpException) throw error;
        throw new HttpException(
          'Rate limiting service unavailable',
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      }
    }

    for (const key of normalizedKeys) {
      const state = this.attempts.get(key);
      if (state && Date.now() - state.windowStartedAt < windowSeconds * 1000) {
        if (state.count >= maxAttempts) this.throwRateLimitError();
      }
    }
    for (const key of normalizedKeys) {
      const state = this.attempts.get(key);
      if (!state || Date.now() - state.windowStartedAt >= windowSeconds * 1000) {
        this.attempts.set(key, { count: 1, windowStartedAt: Date.now() });
      } else {
        state.count += 1;
      }
    }
  }

  async reset(keys: string | string[]): Promise<void> {
    const normalizedKeys = this.toKeys(keys);
    if (this.redis) {
      try {
        await this.redis.del(...normalizedKeys);
        return;
      } catch {
        throw new HttpException(
          'Rate limiting service unavailable',
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      }
    }
    for (const key of normalizedKeys) this.attempts.delete(key);
  }

  async onModuleDestroy(): Promise<void> {
    if (this.redis) this.redis.disconnect();
  }

  private toKeys(keys: string | string[]): string[] {
    return Array.isArray(keys) ? keys : [keys];
  }

  private throwRateLimitError(): never {
    throw new HttpException('Please try again later', HttpStatus.TOO_MANY_REQUESTS);
  }
}
