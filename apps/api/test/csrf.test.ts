import 'reflect-metadata';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import Fastify from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import { createCorsOptions } from '../src/config/cors.js';
import { createCsrfOriginHook, validateCsrfRequest } from '../src/config/csrf.js';

const TRUSTED_ORIGINS = 'https://app.referralshop.com,https://admin.referralshop.com';

describe('P0-6B — CSRF Security Review & Hardening', () => {
  describe('1. Unit validation rules', () => {
    const allowedSet = new Set([
      'https://app.referralshop.com',
      'https://admin.referralshop.com',
    ]);

    it('allows safe methods (GET, HEAD, OPTIONS) regardless of Origin', () => {
      for (const method of ['GET', 'HEAD', 'OPTIONS']) {
        expect(
          validateCsrfRequest(method, { origin: 'https://evil.example' }, allowedSet),
        ).toEqual({ allowed: true });
      }
    });

    it('allows trusted browser and admin Origins on state-changing methods', () => {
      for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
        expect(
          validateCsrfRequest(method, { origin: 'https://app.referralshop.com' }, allowedSet),
        ).toEqual({ allowed: true });
        expect(
          validateCsrfRequest(method, { origin: 'https://admin.referralshop.com' }, allowedSet),
        ).toEqual({ allowed: true });
      }
    });

    it('rejects untrusted, subdomain, null, and malformed Origins', () => {
      expect(
        validateCsrfRequest('POST', { origin: 'https://evil.example' }, allowedSet),
      ).toEqual({ allowed: false, reason: 'untrusted_origin' });

      expect(
        validateCsrfRequest('POST', { origin: 'https://evil.referralshop.com' }, allowedSet),
      ).toEqual({ allowed: false, reason: 'untrusted_origin' });

      expect(validateCsrfRequest('POST', { origin: 'null' }, allowedSet)).toEqual({
        allowed: false,
        reason: 'invalid_origin',
      });

      expect(validateCsrfRequest('DELETE', { origin: 'not-a-valid-url' }, allowedSet)).toEqual({
        allowed: false,
        reason: 'invalid_origin',
      });
    });

    it('validates Referer and Sec-Fetch-Site when Origin is absent', () => {
      expect(
        validateCsrfRequest(
          'POST',
          { referer: 'https://admin.referralshop.com/withdrawals' },
          allowedSet,
        ),
      ).toEqual({ allowed: true });

      expect(
        validateCsrfRequest('POST', { referer: 'https://evil.example/attack.html' }, allowedSet),
      ).toEqual({ allowed: false, reason: 'untrusted_referer' });

      expect(
        validateCsrfRequest('POST', { 'sec-fetch-site': 'cross-site' }, allowedSet),
      ).toEqual({ allowed: false, reason: 'cross_site' });
    });

    it('allows non-browser mobile requests sending Cookie without Origin/Referer', () => {
      expect(
        validateCsrfRequest(
          'POST',
          { cookie: 'webdev_app_session=mobile-session-token' },
          allowedSet,
        ),
      ).toEqual({ allowed: true });
    });
  });

  describe('2. HTTP Integration — Cookie session + Origin enforcement', () => {
    it('protects state-changing endpoints from cross-site Origin even when CORS is registered and session cookie is present', async () => {
      const app = Fastify({ logger: false });
      await app.register(cookie, { secret: 'test_session_secret_0123456789abcdef' });
      await app.register(cors, createCorsOptions(TRUSTED_ORIGINS));
      app.addHook('onRequest', createCsrfOriginHook(TRUSTED_ORIGINS));

      const orderHandler = vi.fn(async (req: any) => ({
        created: true,
        session: Boolean(req.cookies?.webdev_app_session),
      }));
      const adminHandler = vi.fn(async () => ({ approved: true }));
      const logoutHandler = vi.fn(async () => ({ success: true }));

      app.post('/api/auth/login', async (_req, reply) => {
        reply.setCookie('webdev_app_session', 'secret-session-token-123', {
          httpOnly: true,
          secure: true,
          sameSite: 'lax',
          path: '/',
        });
        return { user: { id: 'u1' } };
      });
      app.post('/api/orders', orderHandler);
      app.post('/api/admin/withdrawals/w1/approve', adminHandler);
      app.post('/api/auth/logout', logoutHandler);
      app.get('/api/products', async () => ({ items: [] }));

      await app.ready();

      try {
        // 1. Login and obtain session cookie
        const loginRes = await app.inject({
          method: 'POST',
          url: '/api/auth/login',
          headers: { origin: 'https://app.referralshop.com' },
        });
        expect(loginRes.statusCode).toBe(200);
        const setCookie = String(loginRes.headers['set-cookie']);
        expect(setCookie).toContain('webdev_app_session=secret-session-token-123');
        expect(setCookie).toContain('HttpOnly');
        expect(setCookie).toContain('SameSite=Lax');
        expect(setCookie).toContain('Secure');

        const cookieHeader = 'webdev_app_session=secret-session-token-123';

        // 2. Trusted user Origin succeeds
        const trustedOrder = await app.inject({
          method: 'POST',
          url: '/api/orders',
          headers: {
            cookie: cookieHeader,
            origin: 'https://app.referralshop.com',
          },
        });
        expect(trustedOrder.statusCode).toBe(200);
        expect(orderHandler).toHaveBeenCalledTimes(1);

        // 3. Trusted admin Origin succeeds
        const trustedAdmin = await app.inject({
          method: 'POST',
          url: '/api/admin/withdrawals/w1/approve',
          headers: {
            cookie: cookieHeader,
            origin: 'https://admin.referralshop.com',
          },
        });
        expect(trustedAdmin.statusCode).toBe(200);
        expect(adminHandler).toHaveBeenCalledTimes(1);

        // 4. Malicious Origin is blocked with 403 and NEVER reaches handler
        const evilOrder = await app.inject({
          method: 'POST',
          url: '/api/orders',
          headers: {
            cookie: cookieHeader,
            origin: 'https://evil.example',
          },
        });
        expect(evilOrder.statusCode).toBe(403);
        expect(orderHandler).toHaveBeenCalledTimes(1);
        const evilBody = JSON.stringify(evilOrder.json());
        expect(evilBody).not.toContain('secret-session-token-123');
        expect(evilBody).not.toContain('app.referralshop.com');
        expect(evilBody).not.toContain('webdev_app_session');

        const evilAdmin = await app.inject({
          method: 'POST',
          url: '/api/admin/withdrawals/w1/approve',
          headers: {
            cookie: cookieHeader,
            origin: 'https://evil.example',
          },
        });
        expect(evilAdmin.statusCode).toBe(403);
        expect(adminHandler).toHaveBeenCalledTimes(1);

        const evilLogout = await app.inject({
          method: 'POST',
          url: '/api/auth/logout',
          headers: {
            cookie: cookieHeader,
            origin: 'https://evil.example',
          },
        });
        expect(evilLogout.statusCode).toBe(403);
        expect(logoutHandler).not.toHaveBeenCalled();

        // 5. Mobile Flutter Cookie request (no Origin/Referer) continues to work
        const mobileOrder = await app.inject({
          method: 'POST',
          url: '/api/orders',
          headers: {
            cookie: cookieHeader,
          },
        });
        expect(mobileOrder.statusCode).toBe(200);
        expect(orderHandler).toHaveBeenCalledTimes(2);

        // 6. Safe GET request is not blocked
        const getProducts = await app.inject({
          method: 'GET',
          url: '/api/products',
          headers: {
            origin: 'https://evil.example',
          },
        });
        expect(getProducts.statusCode).toBe(200);
      } finally {
        await app.close();
      }
    });
  });
});
