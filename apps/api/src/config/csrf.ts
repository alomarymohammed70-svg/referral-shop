import type { FastifyReply, FastifyRequest } from 'fastify';
import { getCorsOrigins } from './env.js';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export interface CsrfValidationResult {
  allowed: boolean;
  reason?: 'invalid_origin' | 'untrusted_origin' | 'invalid_referer' | 'untrusted_referer' | 'cross_site';
}

function normalizeHeaderOrigin(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.toLowerCase() === 'null') {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export function validateCsrfRequest(
  method: string,
  headers: Record<string, string | string[] | undefined>,
  allowedOrigins: Set<string>,
): CsrfValidationResult {
  if (!STATE_CHANGING_METHODS.has(method.toUpperCase())) {
    return { allowed: true };
  }

  const rawOrigin = typeof headers.origin === 'string' ? headers.origin : undefined;
  if (rawOrigin !== undefined) {
    const normalized = normalizeHeaderOrigin(rawOrigin);
    if (!normalized) {
      return { allowed: false, reason: 'invalid_origin' };
    }
    if (!allowedOrigins.has(normalized)) {
      return { allowed: false, reason: 'untrusted_origin' };
    }
    return { allowed: true };
  }

  const rawReferer = typeof headers.referer === 'string' ? headers.referer : undefined;
  if (rawReferer !== undefined) {
    const normalized = normalizeHeaderOrigin(rawReferer);
    if (!normalized) {
      return { allowed: false, reason: 'invalid_referer' };
    }
    if (!allowedOrigins.has(normalized)) {
      return { allowed: false, reason: 'untrusted_referer' };
    }
    return { allowed: true };
  }

  const secFetchSite =
    typeof headers['sec-fetch-site'] === 'string'
      ? headers['sec-fetch-site'].trim().toLowerCase()
      : undefined;
  if (secFetchSite === 'cross-site') {
    return { allowed: false, reason: 'cross_site' };
  }

  // Non-browser clients (e.g. Flutter mobile sending explicit Cookie header without Origin/Referer)
  return { allowed: true };
}

export function createCsrfOriginHook(corsOriginsValue: string) {
  const allowedOrigins = new Set(getCorsOrigins(corsOriginsValue));

  return async function csrfOriginHook(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> {
    const result = validateCsrfRequest(
      request.method,
      request.headers as Record<string, string | string[] | undefined>,
      allowedOrigins,
    );
    if (!result.allowed) {
      reply.code(403).send({
        error: {
          statusCode: 403,
          message: 'Cross-site request blocked',
          requestId: request.id,
        },
      });
      return reply;
    }
  };
}
