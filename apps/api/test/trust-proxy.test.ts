import 'reflect-metadata';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { AuthRateLimitService } from '../src/auth/auth-rate-limit.service.js';

describe('NET-001 — Client IP Resolution & Trust Proxy Hardening', () => {
  describe('Test A — TRUST_PROXY=true', () => {
    it('resolves real client IP from X-Forwarded-For when trustProxy is enabled', async () => {
      const app = Fastify({ logger: false, trustProxy: true });
      let resolvedIp = '';

      app.get('/api/test-ip', async (req) => {
        resolvedIp = req.ip;
        return { ip: req.ip };
      });

      const res = await app.inject({
        method: 'GET',
        url: '/api/test-ip',
        headers: {
          'x-forwarded-for': '203.0.113.195',
        },
      });

      expect(res.statusCode).toBe(200);
      expect(resolvedIp).toBe('203.0.113.195');
      expect(res.json().ip).toBe('203.0.113.195');
      await app.close();
    });
  });

  describe('Test B — TRUST_PROXY=false', () => {
    it('ignores X-Forwarded-For and keeps direct socket IP when trustProxy is disabled', async () => {
      const app = Fastify({ logger: false, trustProxy: false });
      let resolvedIp = '';

      app.get('/api/test-ip', async (req) => {
        resolvedIp = req.ip;
        return { ip: req.ip };
      });

      const res = await app.inject({
        method: 'GET',
        url: '/api/test-ip',
        headers: {
          'x-forwarded-for': '203.0.113.195',
        },
      });

      expect(res.statusCode).toBe(200);
      expect(resolvedIp).toBe('127.0.0.1');
      expect(res.json().ip).toBe('127.0.0.1');
      await app.close();
    });
  });

  describe('Test C — Multiple forwarded addresses handling', () => {
    it('extracts client IP from proxy chain header list', async () => {
      const app = Fastify({ logger: false, trustProxy: true });

      app.get('/api/test-ip', async (req) => ({ ip: req.ip, ips: req.ips }));

      const res = await app.inject({
        method: 'GET',
        url: '/api/test-ip',
        headers: {
          'x-forwarded-for': '203.0.113.50, 198.51.100.1, 10.0.0.1',
        },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().ip).toBe('203.0.113.50');
      await app.close();
    });
  });

  describe('Test D — Rate limiting isolation behind trusted proxy', () => {
    it('isolates rate-limit buckets per real client IP rather than sharing single proxy IP', async () => {
      const app = Fastify({ logger: false, trustProxy: true });
      const rateLimitService = new AuthRateLimitService({
        get: (k: string, def?: any) => {
          if (k === 'OTP_RATE_LIMIT_MAX') return 2;
          if (k === 'OTP_RATE_LIMIT_WINDOW_SECONDS') return 60;
          return def;
        },
      } as any);

      app.post('/api/auth/otp/request', async (req, reply) => {
        const ip = req.ip ?? 'unknown';
        await rateLimitService.allowOtpRequest(`otp:ip:${ip}`);
        return reply.status(200).send({ accepted: true });
      });

      // Client A makes 2 attempts (hits max limit)
      const clientA1 = await app.inject({
        method: 'POST',
        url: '/api/auth/otp/request',
        headers: { 'x-forwarded-for': '203.0.113.10' },
      });
      expect(clientA1.statusCode).toBe(200);

      const clientA2 = await app.inject({
        method: 'POST',
        url: '/api/auth/otp/request',
        headers: { 'x-forwarded-for': '203.0.113.10' },
      });
      expect(clientA2.statusCode).toBe(200);

      // Client A 3rd attempt is blocked (429)
      const clientA3 = await app.inject({
        method: 'POST',
        url: '/api/auth/otp/request',
        headers: { 'x-forwarded-for': '203.0.113.10' },
      });
      expect(clientA3.statusCode).toBe(429);

      // Client B behind the same proxy is NOT blocked!
      const clientB1 = await app.inject({
        method: 'POST',
        url: '/api/auth/otp/request',
        headers: { 'x-forwarded-for': '203.0.113.20' },
      });
      expect(clientB1.statusCode).toBe(200);

      await app.close();
    });
  });

  describe('Test E — Audit IP accuracy', () => {
    it('passes client IP to audit context when trustProxy is enabled', async () => {
      const app = Fastify({ logger: false, trustProxy: true });
      let recordedAuditContext: any;

      app.post('/api/action', async (req) => {
        recordedAuditContext = {
          ipAddress: req.ip,
          userAgent: req.headers['user-agent'],
          requestId: req.id,
        };
        return { success: true };
      });

      await app.inject({
        method: 'POST',
        url: '/api/action',
        headers: {
          'x-forwarded-for': '198.51.100.77',
          'user-agent': 'audit-test-client',
        },
      });

      expect(recordedAuditContext.ipAddress).toBe('198.51.100.77');
      expect(recordedAuditContext.ipAddress).not.toBe('127.0.0.1');
      await app.close();
    });
  });

  describe('Test F — Spoofing protection when TRUST_PROXY is false', () => {
    it('prevents client from spoofing IP via X-Forwarded-For when proxy trust is disabled', async () => {
      const app = Fastify({ logger: false, trustProxy: false });

      app.get('/api/check-ip', async (req) => ({ ip: req.ip }));

      const res = await app.inject({
        method: 'GET',
        url: '/api/check-ip',
        headers: {
          'x-forwarded-for': '1.2.3.4', // Attacker spoof attempt
        },
      });

      expect(res.json().ip).toBe('127.0.0.1');
      expect(res.json().ip).not.toBe('1.2.3.4');
      await app.close();
    });
  });
});
