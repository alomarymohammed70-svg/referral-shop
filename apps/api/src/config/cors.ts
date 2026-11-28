import type { FastifyRequest } from 'fastify';
import { getCorsOrigins } from './env.js';

export interface CorsConfigOptions {
  delegator: (
    req: FastifyRequest,
    cb: (err: Error | null, corsOptions: { origin: string | false; credentials: boolean }) => void,
  ) => void;
}

export function resolveCorsOriginsForEnv(nodeEnv: string, rawCorsOrigins?: string): string {
  if (nodeEnv === 'production') {
    if (!rawCorsOrigins || !rawCorsOrigins.trim()) {
      throw new Error('CORS_ORIGINS must be explicitly configured in production');
    }
    const origins = getCorsOrigins(rawCorsOrigins);
    for (const origin of origins) {
      if (!origin.startsWith('https://')) {
        throw new Error(`Production CORS origins must use HTTPS: "${origin}"`);
      }
    }
    return rawCorsOrigins;
  }
  return rawCorsOrigins && rawCorsOrigins.trim()
    ? rawCorsOrigins
    : 'http://localhost:3000,http://localhost:3001';
}

export function createCorsOptions(corsOriginsValue: string): CorsConfigOptions {
  const allowedOrigins = getCorsOrigins(corsOriginsValue);
  const allowedSet = new Set(allowedOrigins);

  return {
    delegator: (req, cb) => {
      const origin = req.headers.origin;
      const isAllowed = Boolean(origin && allowedSet.has(origin));
      cb(null, {
        origin: isAllowed ? origin! : false,
        credentials: isAllowed,
      });
    },
  };
}
