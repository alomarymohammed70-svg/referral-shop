import { Logger } from '@nestjs/common';
import { Redis, type RedisOptions } from 'ioredis';

export const DEFAULT_REDIS_MAX_RETRIES = 10;
export const DEFAULT_REDIS_BASE_DELAY_MS = 100;
export const DEFAULT_REDIS_MAX_DELAY_MS = 3_000;
export const DEFAULT_REDIS_CONNECT_TIMEOUT_MS = 1_500;

export interface RedisRetryConfig {
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
}

/**
 * Bounded exponential backoff for ioredis reconnection.
 * Allows automatic recovery after transient outages/restarts while
 * preventing infinite connection storms.
 */
export function createRedisRetryStrategy(
  config: RedisRetryConfig = {},
): (times: number) => number | null {
  const maxRetries = config.maxRetries ?? DEFAULT_REDIS_MAX_RETRIES;
  const baseDelayMs = config.baseDelayMs ?? DEFAULT_REDIS_BASE_DELAY_MS;
  const maxDelayMs = config.maxDelayMs ?? DEFAULT_REDIS_MAX_DELAY_MS;

  return (times: number): number | null => {
    if (times > maxRetries) {
      return null;
    }
    const exponential = baseDelayMs * 2 ** Math.max(0, times - 1);
    return Math.min(exponential, maxDelayMs);
  };
}

export function createRedisClientOptions(retryConfig: RedisRetryConfig = {}): RedisOptions {
  return {
    connectTimeout: DEFAULT_REDIS_CONNECT_TIMEOUT_MS,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
    retryStrategy: createRedisRetryStrategy(retryConfig),
  };
}

export function sanitizeRedisErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? 'Redis error');
  return raw.replace(/rediss?:\/\/[^\s]+/gi, 'redis://[redacted]');
}

export function createRedisClient(
  redisUrl: string,
  logger?: Logger,
  retryConfig: RedisRetryConfig = {},
): Redis {
  const client = new Redis(redisUrl, createRedisClientOptions(retryConfig));
  client.on('error', (err) => {
    if (logger) {
      logger.warn(`Redis client error: ${sanitizeRedisErrorMessage(err)}`);
    }
  });
  return client;
}

export async function verifyRedisStartup(
  redis: Pick<Redis, 'ping'> | undefined,
  nodeEnv: string,
): Promise<void> {
  if (nodeEnv !== 'production') {
    return;
  }
  if (!redis) {
    throw new Error('REDIS_URL is required in production');
  }
  try {
    await redis.ping();
  } catch (error) {
    throw new Error(`Redis startup check failed: ${sanitizeRedisErrorMessage(error)}`);
  }
}
