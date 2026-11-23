import type { FastifyRequest } from 'fastify';
import { getCorsOrigins } from './env.js';

export interface CorsConfigOptions {
  delegator: (
    req: FastifyRequest,
    cb: (err: Error | null, corsOptions: { origin: string | false; credentials: boolean }) => void,
  ) => void;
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
