import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().min(1024).max(65535).default(4000),
  API_HOST: z.string().default('0.0.0.0'),
  PUBLIC_WEB_ORIGIN: z.string().url().default('http://localhost:3000'),
  PUBLIC_ADMIN_ORIGIN: z.string().url().default('http://localhost:3001'),
  CORS_ORIGINS: z.string().default('http://localhost:3000,http://localhost:3001'),
  TRUST_PROXY: z.enum(['true', 'false']).default('false'),
  DATABASE_URL: z.string().min(1),
  DATABASE_SSL: z.enum(['true', 'false']).default('false'),
  REDIS_URL: z.string().url().optional(),
  SESSION_COOKIE_NAME: z.string().default('webdev_app_session'),
  SESSION_SECRET: z.string().min(32),
  SESSION_TTL_SECONDS: z.coerce.number().int().positive().default(2_592_000),
  SESSION_COOKIE_SECURE: z.enum(['true', 'false']).default('false'),
  SESSION_COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  OTP_PROVIDER: z.enum(['development', 'sms']).default('development'),
  OTP_HASH_SECRET: z.string().min(32),
  OTP_TTL_SECONDS: z.coerce.number().int().positive().default(300),
  OTP_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(5),
  OTP_RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().positive().default(900),
  SMS_WEBHOOK_URL: z.string().url().optional(),
  SMS_API_KEY: z.string().min(1).optional(),
  SMS_SENDER_ID: z.string().min(1).max(32).optional(),
  SMS_TIMEOUT_MS: z.coerce.number().int().min(500).max(30_000).default(5000),
  SWAGGER_ENABLED: z.enum(['true', 'false']).default('false'),
  STORAGE_PROVIDER: z.enum(['local', 's3']).optional(),
  STORAGE_BUCKET: z.string().min(1).optional(),
  STORAGE_ENDPOINT: z.string().url().optional(),
  STORAGE_REGION: z.string().min(1).default('us-east-1'),
  STORAGE_ACCESS_KEY: z.string().min(1).optional(),
  STORAGE_SECRET_KEY: z.string().min(1).optional(),
  STORAGE_PUBLIC_BASE_URL: z.string().url().optional(),
  STORAGE_LOCAL_DIR: z.string().min(1).optional(),
  STORAGE_TIMEOUT_MS: z.coerce.number().int().min(500).max(30_000).default(5000),
  IMAGE_MAX_BYTES: z.coerce.number().int().min(1024).max(20 * 1024 * 1024).default(5 * 1024 * 1024),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(100),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
});

export type AppEnv = z.infer<typeof envSchema>;

export const KNOWN_PLACEHOLDER_SECRETS = [
  'replace-with-a-long-random-secret',
  'replace-with-a-long-random-otp-secret',
  'replace-in-secret-manager',
  'development-session-secret-change-me',
  'replace-me',
  'change-me',
  'default-secret',
];

export function isPlaceholderOrWeakSecret(secret: string): { weak: boolean; reason?: string } {
  const normalized = secret.trim().toLowerCase();
  for (const placeholder of KNOWN_PLACEHOLDER_SECRETS) {
    if (normalized.includes(placeholder)) {
      return { weak: true, reason: `Contains known placeholder: "${placeholder}"` };
    }
  }
  const uniqueChars = new Set(secret).size;
  if (uniqueChars < 8) {
    return {
      weak: true,
      reason: `Insufficient character variety (${uniqueChars} unique characters, minimum 8 required)`,
    };
  }
  return { weak: false };
}

export function validateEnv(config: Record<string, unknown>): AppEnv {
  const parsed = envSchema.safeParse(config);
  if (!parsed.success) {
    throw new Error(`Invalid environment configuration: ${parsed.error.message}`);
  }
  if (parsed.data.SESSION_SECRET === parsed.data.OTP_HASH_SECRET) {
    throw new Error('SESSION_SECRET and OTP_HASH_SECRET must not be identical');
  }
  if (parsed.data.SESSION_COOKIE_SAME_SITE === 'none' && parsed.data.SESSION_COOKIE_SECURE !== 'true') {
    throw new Error('SESSION_COOKIE_SECURE must be true when SESSION_COOKIE_SAME_SITE is none');
  }
  if (parsed.data.NODE_ENV === 'production') {
    if (parsed.data.OTP_PROVIDER !== 'sms') {
      throw new Error('Development OTP provider is forbidden in production');
    }
    if (!parsed.data.REDIS_URL) {
      throw new Error('REDIS_URL is required in production');
    }
    if (parsed.data.SESSION_COOKIE_SECURE !== 'true') {
      throw new Error('SESSION_COOKIE_SECURE must be true in production');
    }
    if (typeof config.PUBLIC_WEB_ORIGIN === 'string' && !config.PUBLIC_WEB_ORIGIN.startsWith('https://')) {
      throw new Error('PUBLIC_WEB_ORIGIN must use HTTPS in production');
    }
    if (typeof config.PUBLIC_ADMIN_ORIGIN === 'string' && !config.PUBLIC_ADMIN_ORIGIN.startsWith('https://')) {
      throw new Error('PUBLIC_ADMIN_ORIGIN must use HTTPS in production');
    }
    const sessionSecretCheck = isPlaceholderOrWeakSecret(parsed.data.SESSION_SECRET);
    if (sessionSecretCheck.weak) {
      throw new Error(`Insecure SESSION_SECRET in production: ${sessionSecretCheck.reason}`);
    }
    const otpSecretCheck = isPlaceholderOrWeakSecret(parsed.data.OTP_HASH_SECRET);
    if (otpSecretCheck.weak) {
      throw new Error(`Insecure OTP_HASH_SECRET in production: ${otpSecretCheck.reason}`);
    }
    if (parsed.data.DATABASE_URL.includes('referralshop_dev')) {
      throw new Error('Development database credentials are forbidden in production DATABASE_URL');
    }
    const isLocalDb =
      parsed.data.DATABASE_URL.includes('localhost') ||
      parsed.data.DATABASE_URL.includes('127.0.0.1');
    if (!isLocalDb && parsed.data.DATABASE_SSL !== 'true') {
      throw new Error('DATABASE_SSL must be true for remote database connections in production');
    }
    if (
      !config.CORS_ORIGINS ||
      typeof config.CORS_ORIGINS !== 'string' ||
      !config.CORS_ORIGINS.trim()
    ) {
      throw new Error('CORS_ORIGINS must be explicitly configured in production');
    }
    const origins = getCorsOrigins(parsed.data.CORS_ORIGINS);
    if (origins.length === 0) {
      throw new Error('CORS_ORIGINS must contain at least one valid origin in production');
    }
    for (const origin of origins) {
      if (!origin.startsWith('https://')) {
        throw new Error(`Production CORS origins must use HTTPS: "${origin}"`);
      }
    }
  } else if (parsed.data.CORS_ORIGINS) {
    getCorsOrigins(parsed.data.CORS_ORIGINS);
  }
  return parsed.data;
}

export function parseAndNormalizeOrigin(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('CORS origin entry cannot be empty');
  }
  if (trimmed === '*') {
    throw new Error('Wildcard origin "*" is not permitted when credentials are true');
  }
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new Error(`Invalid CORS origin URL: "${trimmed}"`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`Invalid CORS origin protocol: "${trimmed}" (must be http: or https:)`);
  }
  if (url.pathname !== '/' && url.pathname !== '') {
    throw new Error(`CORS origin must not contain a path: "${trimmed}"`);
  }
  if (url.search || url.hash) {
    throw new Error(`CORS origin must not contain query parameters or hash: "${trimmed}"`);
  }
  return url.origin;
}

export function shouldEnableSwagger(nodeEnv: string, swaggerEnabled?: string): boolean {
  if (nodeEnv !== 'production') {
    return true;
  }
  return swaggerEnabled === 'true';
}

export function getCorsOrigins(value: string): string[] {
  if (!value || !value.trim()) {
    return [];
  }
  const parts = value.split(',').map((part) => part.trim());
  if (parts.some((part) => part === '')) {
    throw new Error('CORS_ORIGINS contains empty entries');
  }
  const normalized = parts.map(parseAndNormalizeOrigin);
  return Array.from(new Set(normalized));
}
