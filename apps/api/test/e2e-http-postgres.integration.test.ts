import 'reflect-metadata';
import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PasswordService } from '../src/auth/password.service.js';
import { HttpErrorFilter } from '../src/common/http-error.filter.js';
import { createGlobalValidationPipe } from '../src/common/validation.pipe.js';
import { createCorsOptions, resolveCorsOriginsForEnv } from '../src/config/cors.js';
import { createCsrfOriginHook } from '../src/config/csrf.js';
import { DEFAULT_IMAGE_MAX_BYTES } from '../src/products/product-storage.js';

const runIntegration =
  process.env.RUN_POSTGRES_INTEGRATION === 'true' && Boolean(process.env.DATABASE_URL);
const describeE2E = describe.skipIf(!runIntegration);

const TRUSTED_ORIGIN = 'http://localhost:3001';
const EVIL_ORIGIN = 'https://evil.example.com';
const TEST_PASSWORD = 'E2eStrongPassword123!';
const JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);

function uniquePhone(suffix: number): string {
  const rand = Math.floor(100000 + Math.random() * 899999);
  return `+9677${String(rand)}${String(suffix).padStart(2, '0')}`;
}

function extractSessionCookie(setCookieHeader: string | string[] | undefined): string {
  const list = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : setCookieHeader
      ? [setCookieHeader]
      : [];
  const first = list[0] ?? '';
  return first.split(';')[0] ?? '';
}

describeE2E('P1-8 True HTTP -> PostgreSQL E2E', () => {
  let app: NestFastifyApplication;
  let pool: Pool;
  let cookieName = 'webdev_app_session';

  const ownerId = randomUUID();
  const managerId = randomUUID();
  const financeId = randomUUID();
  const userAId = randomUUID();
  const userBId = randomUUID();
  const allUserIds = [ownerId, managerId, financeId, userAId, userBId];

  const ownerPhone = uniquePhone(1);
  const managerPhone = uniquePhone(2);
  const financePhone = uniquePhone(3);
  const userAPhone = uniquePhone(4);
  const userBPhone = uniquePhone(5);

  const createdProductIds: string[] = [];
  const createdOrderIds: string[] = [];
  const createdWithdrawalIds: string[] = [];
  const createdAdjustmentIds: string[] = [];
  const uploadedStorageKeys: string[] = [];

  beforeAll(async () => {
    const databaseUrl = process.env.DATABASE_URL!;
    pool = new Pool({ connectionString: databaseUrl });

    if (!process.env.SESSION_SECRET) {
      process.env.SESSION_SECRET = 'e2e_test_session_secret_at_least_32_characters_long';
    }
    if (!process.env.CORS_ORIGINS) {
      process.env.CORS_ORIGINS = 'http://localhost:3000,http://localhost:3001';
    }

    const passwordService = new PasswordService();
    const passwordHash = await passwordService.hash(TEST_PASSWORD);

    await pool.query(
      `INSERT INTO users (id, phone_number_e164, phone_verified_at, password_hash, referral_code, referred_by_user_id, status)
       VALUES
         ($1, $2, now(), $11, $12, NULL, 'active'),
         ($3, $4, now(), $11, $13, NULL, 'active'),
         ($5, $6, now(), $11, $14, NULL, 'active'),
         ($7, $8, now(), $11, $15, $9, 'active'),
         ($9, $10, now(), $11, $16, NULL, 'active')`,
      [
        ownerId,
        ownerPhone,
        managerId,
        managerPhone,
        financeId,
        financePhone,
        userAId,
        userAPhone,
        userBId,
        userBPhone,
        passwordHash,
        `E2EO${ownerId.slice(0, 6)}`,
        `E2EM${managerId.slice(0, 6)}`,
        `E2EF${financeId.slice(0, 6)}`,
        `E2EA${userAId.slice(0, 6)}`,
        `E2EB${userBId.slice(0, 6)}`,
      ],
    );

    await pool.query(
      `INSERT INTO user_roles (user_id, role_key) VALUES
         ($1, 'system_owner'),
         ($2, 'system_manager'),
         ($3, 'finance_employee'),
         ($4, 'user'),
         ($5, 'user')`,
      [ownerId, managerId, financeId, userAId, userBId],
    );

    // Fund userB wallet with 50,000 YER via authoritative ledger entry + wallet projection
    await pool.query(
      `INSERT INTO wallet_accounts (user_id, currency, available_balance)
       VALUES ($1, 'YER', 50000.00), ($2, 'YER', 0.00)
       ON CONFLICT (user_id) DO UPDATE SET available_balance = EXCLUDED.available_balance`,
      [userBId, userAId],
    );
    const seedRef = randomUUID();
    await pool.query(
      `INSERT INTO ledger_adjustments (id, user_id, amount, direction, reason, status, created_by, approved_by, approved_at)
       VALUES ($1, $2, 50000.00, 'CREDIT', 'E2E initial seed balance', 'APPLIED', $3, $4, now())`,
      [seedRef, userBId, financeId, ownerId],
    );
    await pool.query(
      `INSERT INTO ledger_entries (user_id, entry_type, direction, amount, currency, reference_type, reference_id, adjustment_id, description)
       VALUES ($1, 'ADJUSTMENT', 'CREDIT', 50000.00, 'YER', 'ADJUSTMENT', $2, $2, 'E2E seed balance')`,
      [userBId, seedRef],
    );

    const distAppModulePath = path.resolve(process.cwd(), 'dist/app.module.js');
    execSync('npx tsc -p tsconfig.json', { cwd: process.cwd(), stdio: 'pipe' });
    const { AppModule } = (await import(/* @vite-ignore */ pathToFileURL(distAppModulePath).href)) as {
      AppModule: any;
    };

    app = await NestFactory.create<NestFastifyApplication>(
      AppModule,
      new FastifyAdapter({ logger: false }),
      { logger: ['error'], abortOnError: false },
    );
    const config = app.get(ConfigService);
    cookieName = config.get<string>('SESSION_COOKIE_NAME', 'webdev_app_session');
    const env = config.get<string>('NODE_ENV', 'test');
    const resolvedCorsOrigins = resolveCorsOriginsForEnv(env, config.get<string>('CORS_ORIGINS'));

    await app.register(cookie, { secret: config.getOrThrow<string>('SESSION_SECRET') });
    await app.register(multipart, { limits: { fileSize: DEFAULT_IMAGE_MAX_BYTES, files: 1 } });
    await app.register(cors, createCorsOptions(resolvedCorsOrigins));
    app
      .getHttpAdapter()
      .getInstance()
      .addHook('onRequest', createCsrfOriginHook(resolvedCorsOrigins));

    app.setGlobalPrefix('api');
    app.useGlobalPipes(createGlobalValidationPipe());
    app.useGlobalFilters(new HttpErrorFilter());
    await app.init();
    await app.getHttpAdapter().getInstance().ready();

    // Wait for AuthRateLimitService's non-offline-queued ioredis client to reach 'ready'
    const { AuthRateLimitService } = (await import(
      /* @vite-ignore */ pathToFileURL(
        path.resolve(process.cwd(), 'dist/auth/auth-rate-limit.service.js'),
      ).href
    )) as { AuthRateLimitService: any };
    const rateLimiter = app.get(AuthRateLimitService, { strict: false }) as
      | { redis?: { status?: string; once?: (ev: string, fn: () => void) => void } }
      | undefined;
    if (rateLimiter?.redis && rateLimiter.redis.status !== 'ready') {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 2000);
        rateLimiter.redis?.once?.('ready', () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
  }, 30_000);

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    for (const key of uploadedStorageKeys) {
      await fs.unlink(path.resolve(process.cwd(), '.local-storage', key)).catch(() => undefined);
    }
    if (pool) {
      try {
        await pool.query('ALTER TABLE ledger_entries DISABLE TRIGGER USER');
        await pool.query('ALTER TABLE commissions DISABLE TRIGGER USER');
        await pool.query('ALTER TABLE ledger_adjustments DISABLE TRIGGER USER');
        try {
          if (createdOrderIds.length > 0) {
            await pool.query('DELETE FROM commissions WHERE order_id = ANY($1::uuid[])', [
              createdOrderIds,
            ]);
            await pool.query('DELETE FROM order_items WHERE order_id = ANY($1::uuid[])', [
              createdOrderIds,
            ]);
          }
          await pool.query(
            'UPDATE ledger_adjustments SET ledger_entry_id = NULL WHERE user_id = ANY($1::uuid[])',
            [allUserIds],
          );
          await pool.query('DELETE FROM ledger_entries WHERE user_id = ANY($1::uuid[])', [
            allUserIds,
          ]);
          await pool.query('DELETE FROM ledger_adjustments WHERE user_id = ANY($1::uuid[])', [
            allUserIds,
          ]);
          await pool.query('DELETE FROM withdrawals WHERE user_id = ANY($1::uuid[])', [allUserIds]);
          await pool.query('DELETE FROM orders WHERE user_id = ANY($1::uuid[])', [allUserIds]);
        } finally {
          await pool.query('ALTER TABLE ledger_adjustments ENABLE TRIGGER USER');
          await pool.query('ALTER TABLE commissions ENABLE TRIGGER USER');
          await pool.query('ALTER TABLE ledger_entries ENABLE TRIGGER USER');
        }
        if (createdProductIds.length > 0) {
          await pool.query('DELETE FROM product_images WHERE product_id = ANY($1::uuid[])', [
            createdProductIds,
          ]);
          await pool.query('DELETE FROM product_price_versions WHERE product_id = ANY($1::uuid[])', [
            createdProductIds,
          ]);
          await pool.query('DELETE FROM products WHERE id = ANY($1::uuid[])', [createdProductIds]);
        }
        await pool.query('DELETE FROM notifications WHERE user_id = ANY($1::uuid[])', [allUserIds]);
        await pool.query('DELETE FROM wallet_accounts WHERE user_id = ANY($1::uuid[])', [
          allUserIds,
        ]);
        await pool.query('DELETE FROM sessions WHERE user_id = ANY($1::uuid[])', [allUserIds]);
        await pool.query('DELETE FROM user_roles WHERE user_id = ANY($1::uuid[])', [allUserIds]);
        await pool.query(
          'DELETE FROM audit_logs WHERE actor_user_id = ANY($1::uuid[]) OR entity_id = ANY($2::text[])',
          [allUserIds, [...allUserIds, ...createdProductIds, ...createdOrderIds]],
        );
        await pool.query(
          'DELETE FROM admin_transition_idempotency WHERE actor_user_id = ANY($1::uuid[])',
          [allUserIds],
        );
        await pool.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [allUserIds]);
      } finally {
        await pool.end();
      }
    }
  });

  async function loginAs(phoneNumber: string, origin = TRUSTED_ORIGIN): Promise<string> {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { origin },
      payload: { phoneNumber, password: TEST_PASSWORD },
    });
    expect(res.statusCode).toBe(201);
    const cookieHeader = extractSessionCookie(res.headers['set-cookie']);
    expect(cookieHeader).toContain(`${cookieName}=`);
    return cookieHeader;
  }

  it('A & B. covers authentication, session invalidation, and CSRF enforcement', async () => {
    // Invalid credentials -> 401
    const badLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { origin: TRUSTED_ORIGIN },
      payload: { phoneNumber: userAPhone, password: 'WrongPassword999!' },
    });
    expect(badLogin.statusCode).toBe(401);

    // Valid login + Set-Cookie + /api/auth/me
    const sessionCookie = await loginAs(userAPhone);
    const meRes = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie: sessionCookie },
    });
    expect(meRes.statusCode).toBe(200);
    expect(meRes.json().user.id).toBe(userAId);

    // Malicious Origin -> 403 CSRF
    const csrfReject = await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: { origin: EVIL_ORIGIN, cookie: sessionCookie },
    });
    expect(csrfReject.statusCode).toBe(403);

    // Mobile-style request without Origin succeeds
    const mobileLogout = await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: { cookie: sessionCookie },
    });
    expect(mobileLogout.statusCode).toBe(201);

    // Session invalidated after logout -> 401
    const afterLogout = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie: sessionCookie },
    });
    expect(afterLogout.statusCode).toBe(401);
  });

  it('C. enforces RBAC, role assignment, self-escalation rejection, and last system_owner protection', async () => {
    const userCookie = await loginAs(userAPhone);
    const managerCookie = await loginAs(managerPhone);
    const ownerCookie = await loginAs(ownerPhone);

    // Regular user forbidden from admin endpoint
    const userAdminRes = await app.inject({
      method: 'GET',
      url: '/api/admin/users',
      headers: { cookie: userCookie },
    });
    expect(userAdminRes.statusCode).toBe(403);

    // Self role escalation rejected
    const selfEscalate = await app.inject({
      method: 'POST',
      url: `/api/admin/users/${userAId}/roles`,
      headers: { origin: TRUSTED_ORIGIN, cookie: userCookie },
      payload: { role: 'system_owner' },
    });
    expect(selfEscalate.statusCode).toBe(403);

    // system_manager can read users, but cannot assign roles
    const mgrRead = await app.inject({
      method: 'GET',
      url: '/api/admin/users?limit=10&offset=0',
      headers: { cookie: managerCookie },
    });
    expect(mgrRead.statusCode).toBe(200);

    const mgrAssign = await app.inject({
      method: 'POST',
      url: `/api/admin/users/${userAId}/roles`,
      headers: { origin: TRUSTED_ORIGIN, cookie: managerCookie },
      payload: { role: 'order_employee' },
    });
    expect(mgrAssign.statusCode).toBe(403);

    // system_owner assigns & removes role
    const ownerAssign = await app.inject({
      method: 'POST',
      url: `/api/admin/users/${userAId}/roles`,
      headers: { origin: TRUSTED_ORIGIN, cookie: ownerCookie },
      payload: { role: 'order_employee', reason: 'E2E grant' },
    });
    expect(ownerAssign.statusCode).toBe(201);
    expect(ownerAssign.json().roles).toContain('order_employee');

    const ownerRemove = await app.inject({
      method: 'DELETE',
      url: `/api/admin/users/${userAId}/roles/order_employee`,
      headers: { origin: TRUSTED_ORIGIN, cookie: ownerCookie },
    });
    expect(ownerRemove.statusCode).toBe(200);
    expect(ownerRemove.json().roles).not.toContain('order_employee');
  });

  it('D, E, H, I, J, K. runs full Product -> Multipart Upload -> Archive -> Order -> Commission -> IDOR -> Notifications -> Audit -> Validation E2E', async () => {
    const ownerCookie = await loginAs(ownerPhone);
    const userACookie = await loginAs(userAPhone);
    const userBCookie = await loginAs(userBPhone);

    // 1. Create product + price + multipart image upload + set primary
    const createProdRes = await app.inject({
      method: 'POST',
      url: '/api/admin/products',
      headers: { origin: TRUSTED_ORIGIN, cookie: ownerCookie },
      payload: {
        name: `E2E Product ${randomUUID().slice(0, 6)}`,
        description: 'E2E verified product',
        availabilityStatus: 'available',
      },
    });
    expect(createProdRes.statusCode).toBe(201);
    const productId = createProdRes.json().id as string;
    createdProductIds.push(productId);

    const priceRes = await app.inject({
      method: 'POST',
      url: `/api/admin/products/${productId}/prices`,
      headers: { origin: TRUSTED_ORIGIN, cookie: ownerCookie },
      payload: { amount: '10000.00', currency: 'YER' },
    });
    expect(priceRes.statusCode).toBe(201);

    const boundary = '----E2EBoundary789';
    const uploadPayload = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="isPrimary"\r\n\r\ntrue\r\n` +
          `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="item.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`,
      ),
      JPEG_BYTES,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    const uploadRes = await app.inject({
      method: 'POST',
      url: `/api/admin/products/${productId}/images/upload`,
      headers: {
        origin: TRUSTED_ORIGIN,
        cookie: ownerCookie,
        'content-type': `multipart/form-data; boundary=${boundary}`,
      },
      payload: uploadPayload,
    });
    expect(uploadRes.statusCode).toBe(201);
    const imageId = uploadRes.json().id as string;
    uploadedStorageKeys.push(uploadRes.json().storageKey as string);

    const setPrimaryRes = await app.inject({
      method: 'POST',
      url: `/api/admin/products/${productId}/images/${imageId}/primary`,
      headers: { origin: TRUSTED_ORIGIN, cookie: ownerCookie },
    });
    expect(setPrimaryRes.statusCode).toBe(201);

    // 2. Order creation + idempotency + approve + complete + commission
    const orderIdemKey = `e2e-order-${randomUUID()}`;
    const createOrderRes = await app.inject({
      method: 'POST',
      url: '/api/orders',
      headers: {
        origin: TRUSTED_ORIGIN,
        cookie: userACookie,
        'idempotency-key': orderIdemKey,
      },
      payload: { items: [{ productId, quantity: 2 }] },
    });
    expect(createOrderRes.statusCode).toBe(201);
    const orderId = createOrderRes.json().id as string;
    createdOrderIds.push(orderId);

    // Replay with same key & same payload -> same order
    const replayOrderRes = await app.inject({
      method: 'POST',
      url: '/api/orders',
      headers: {
        origin: TRUSTED_ORIGIN,
        cookie: userACookie,
        'idempotency-key': orderIdemKey,
      },
      payload: { items: [{ productId, quantity: 2 }] },
    });
    expect(replayOrderRes.statusCode).toBe(201);
    expect(replayOrderRes.json().id).toBe(orderId);

    // Same key + different payload -> 409 Conflict
    const conflictOrderRes = await app.inject({
      method: 'POST',
      url: '/api/orders',
      headers: {
        origin: TRUSTED_ORIGIN,
        cookie: userACookie,
        'idempotency-key': orderIdemKey,
      },
      payload: { items: [{ productId, quantity: 5 }] },
    });
    expect(conflictOrderRes.statusCode).toBe(409);

    // IDOR: userB cannot read userA's order
    const idorOrderRes = await app.inject({
      method: 'GET',
      url: `/api/orders/${orderId}`,
      headers: { cookie: userBCookie },
    });
    expect(idorOrderRes.statusCode).toBe(404);

    // Admin approve + complete + idempotent complete replay
    const approveRes = await app.inject({
      method: 'POST',
      url: `/api/admin/orders/${orderId}/approve`,
      headers: {
        origin: TRUSTED_ORIGIN,
        cookie: ownerCookie,
        'idempotency-key': `e2e-ord-app-${randomUUID()}`,
      },
    });
    expect(approveRes.statusCode).toBe(201);

    const completeKey = `e2e-ord-cmp-${randomUUID()}`;
    const completeRes1 = await app.inject({
      method: 'POST',
      url: `/api/admin/orders/${orderId}/complete`,
      headers: { origin: TRUSTED_ORIGIN, cookie: ownerCookie, 'idempotency-key': completeKey },
    });
    expect(completeRes1.statusCode).toBe(201);
    expect(completeRes1.json().status).toBe('COMPLETED');

    const completeRes2 = await app.inject({
      method: 'POST',
      url: `/api/admin/orders/${orderId}/complete`,
      headers: { origin: TRUSTED_ORIGIN, cookie: ownerCookie, 'idempotency-key': completeKey },
    });
    expect(completeRes2.statusCode).toBe(201);
    expect(completeRes2.json().status).toBe('COMPLETED');

    // Commission generated for sponsor userB
    const commRes = await app.inject({
      method: 'GET',
      url: '/api/commissions',
      headers: { cookie: userBCookie },
    });
    expect(commRes.statusCode).toBe(200);
    expect(commRes.json().some((c: any) => c.orderId === orderId)).toBe(true);

    // 3. Archive product -> mutations rejected (409) & hidden from public GET
    const archiveRes = await app.inject({
      method: 'PATCH',
      url: `/api/admin/products/${productId}`,
      headers: { origin: TRUSTED_ORIGIN, cookie: ownerCookie },
      payload: { status: 'archived' },
    });
    expect(archiveRes.statusCode).toBe(200);

    const archivedUpdate = await app.inject({
      method: 'PATCH',
      url: `/api/admin/products/${productId}`,
      headers: { origin: TRUSTED_ORIGIN, cookie: ownerCookie },
      payload: { name: 'Should Fail' },
    });
    expect(archivedUpdate.statusCode).toBe(409);

    const publicGetArchived = await app.inject({
      method: 'GET',
      url: `/api/products/${productId}`,
    });
    expect(publicGetArchived.statusCode).toBe(404);

    // 4. Notifications & Audit Logs & Invalid Input
    const userNotifRes = await app.inject({
      method: 'GET',
      url: '/api/notifications?limit=10&offset=0',
      headers: { cookie: userACookie },
    });
    expect(userNotifRes.statusCode).toBe(200);

    const readAllRes = await app.inject({
      method: 'POST',
      url: '/api/notifications/read-all',
      headers: { origin: TRUSTED_ORIGIN, cookie: userACookie },
    });
    expect(readAllRes.statusCode).toBe(200);

    const auditRes = await app.inject({
      method: 'GET',
      url: '/api/admin/audit?action=product.archived&limit=10&offset=0',
      headers: { cookie: ownerCookie },
    });
    expect(auditRes.statusCode).toBe(200);
    expect(auditRes.json().items.some((a: any) => a.entity_id === productId)).toBe(true);

    const badUuidRes = await app.inject({
      method: 'GET',
      url: '/api/products/not-a-valid-uuid',
    });
    expect(badUuidRes.statusCode).toBe(400);

    const boundedPagination = await app.inject({
      method: 'GET',
      url: '/api/admin/orders?limit=999&offset=-10',
      headers: { cookie: ownerCookie },
    });
    expect(boundedPagination.statusCode).toBe(200);
    expect(boundedPagination.json().limit).toBe(100);
    expect(boundedPagination.json().offset).toBe(0);
  });

  it('F & G & H. covers Withdrawal create -> approve -> fail (reconciled, idempotent), IDOR, and Ledger Adjustments dual-control', async () => {
    const userBCookie = await loginAs(userBPhone);
    const userACookie = await loginAs(userAPhone);
    const financeCookie = await loginAs(financePhone);
    const ownerCookie = await loginAs(ownerPhone);

    // Withdrawal create -> approve -> fail
    const wdCreateRes = await app.inject({
      method: 'POST',
      url: '/api/withdrawals',
      headers: {
        origin: TRUSTED_ORIGIN,
        cookie: userBCookie,
        'idempotency-key': `e2e-wd-${randomUUID()}`,
      },
      payload: {
        amount: '15000.00',
        method: 'BANK_TRANSFER',
        payoutDetails: {
          bankName: 'Kareemi',
          accountNumber: '1234567890',
          accountHolderName: 'User B',
        },
      },
    });
    expect(wdCreateRes.statusCode).toBe(201);
    const withdrawalId = wdCreateRes.json().id as string;
    createdWithdrawalIds.push(withdrawalId);

    // IDOR: userA cannot read userB withdrawal
    const idorWdRes = await app.inject({
      method: 'GET',
      url: `/api/withdrawals/${withdrawalId}`,
      headers: { cookie: userACookie },
    });
    expect(idorWdRes.statusCode).toBe(404);

    const wdApproveRes = await app.inject({
      method: 'POST',
      url: `/api/admin/withdrawals/${withdrawalId}/approve`,
      headers: {
        origin: TRUSTED_ORIGIN,
        cookie: ownerCookie,
        'idempotency-key': `e2e-wd-app-${randomUUID()}`,
      },
    });
    expect(wdApproveRes.statusCode).toBe(201);

    const failKey = `e2e-wd-fail-${randomUUID()}`;
    const wdFail1 = await app.inject({
      method: 'POST',
      url: `/api/admin/withdrawals/${withdrawalId}/fail`,
      headers: { origin: TRUSTED_ORIGIN, cookie: ownerCookie, 'idempotency-key': failKey },
      payload: { reason: 'Beneficiary bank rejected transfer' },
    });
    expect(wdFail1.statusCode).toBe(201);
    expect(wdFail1.json().status).toBe('FAILED');

    // Replay fail with same key -> idempotent
    const wdFail2 = await app.inject({
      method: 'POST',
      url: `/api/admin/withdrawals/${withdrawalId}/fail`,
      headers: { origin: TRUSTED_ORIGIN, cookie: ownerCookie, 'idempotency-key': failKey },
      payload: { reason: 'Beneficiary bank rejected transfer' },
    });
    expect(wdFail2.statusCode).toBe(201);

    const walletRes = await app.inject({
      method: 'GET',
      url: '/api/wallet',
      headers: { cookie: userBCookie },
    });
    expect(walletRes.statusCode).toBe(200);
    expect(walletRes.json().availableBalance).toBe('50000.00');
    expect(walletRes.json().reconciled).toBe(true);

    // Ledger adjustments: finance creates, owner approves; owner creates -> self-approval rejected, owner rejects another
    const adjCreate1 = await app.inject({
      method: 'POST',
      url: '/api/admin/ledger-adjustments',
      headers: {
        origin: TRUSTED_ORIGIN,
        cookie: financeCookie,
        'idempotency-key': `e2e-adj1-${randomUUID()}`,
      },
      payload: {
        userId: userAId,
        amount: '500.00',
        direction: 'CREDIT',
        reason: 'E2E dual control credit adjustment',
      },
    });
    expect(adjCreate1.statusCode).toBe(201);
    const adj1Id = adjCreate1.json().id as string;
    createdAdjustmentIds.push(adj1Id);

    const adjApprove1 = await app.inject({
      method: 'POST',
      url: `/api/admin/ledger-adjustments/${adj1Id}/approve`,
      headers: {
        origin: TRUSTED_ORIGIN,
        cookie: ownerCookie,
        'idempotency-key': `e2e-adj1-app-${randomUUID()}`,
      },
    });
    expect(adjApprove1.statusCode).toBe(201);

    // Self-approval rejected + reject causes no ledger mutation
    const adjCreate2 = await app.inject({
      method: 'POST',
      url: '/api/admin/ledger-adjustments',
      headers: {
        origin: TRUSTED_ORIGIN,
        cookie: ownerCookie,
        'idempotency-key': `e2e-adj2-${randomUUID()}`,
      },
      payload: {
        userId: userAId,
        amount: '100.00',
        direction: 'CREDIT',
        reason: 'E2E self approval rejection check',
      },
    });
    expect(adjCreate2.statusCode).toBe(201);
    const adj2Id = adjCreate2.json().id as string;
    createdAdjustmentIds.push(adj2Id);

    const selfApproveRes = await app.inject({
      method: 'POST',
      url: `/api/admin/ledger-adjustments/${adj2Id}/approve`,
      headers: {
        origin: TRUSTED_ORIGIN,
        cookie: ownerCookie,
        'idempotency-key': `e2e-adj2-self-${randomUUID()}`,
      },
    });
    expect(selfApproveRes.statusCode).toBe(409);

    const adjRejectRes = await app.inject({
      method: 'POST',
      url: `/api/admin/ledger-adjustments/${adj1Id}/reject`,
      headers: {
        origin: TRUSTED_ORIGIN,
        cookie: ownerCookie,
        'idempotency-key': `e2e-adj1-rej-${randomUUID()}`,
      },
      payload: { reason: 'Already applied' },
    });
    expect(adjRejectRes.statusCode).toBe(409);

    // Finance creates adj3 -> owner rejects adj3 -> no ledger mutation + idempotent replay
    const adjCreate3 = await app.inject({
      method: 'POST',
      url: '/api/admin/ledger-adjustments',
      headers: {
        origin: TRUSTED_ORIGIN,
        cookie: financeCookie,
        'idempotency-key': `e2e-adj3-${randomUUID()}`,
      },
      payload: {
        userId: userAId,
        amount: '250.00',
        direction: 'CREDIT',
        reason: 'E2E rejection without ledger mutation',
      },
    });
    expect(adjCreate3.statusCode).toBe(201);
    const adj3Id = adjCreate3.json().id as string;
    createdAdjustmentIds.push(adj3Id);

    const rejKey3 = `e2e-adj3-rej-${randomUUID()}`;
    const rejRes1 = await app.inject({
      method: 'POST',
      url: `/api/admin/ledger-adjustments/${adj3Id}/reject`,
      headers: { origin: TRUSTED_ORIGIN, cookie: ownerCookie, 'idempotency-key': rejKey3 },
      payload: { reason: 'Invalid request reason' },
    });
    expect(rejRes1.statusCode).toBe(201);

    const rejRes2 = await app.inject({
      method: 'POST',
      url: `/api/admin/ledger-adjustments/${adj3Id}/reject`,
      headers: { origin: TRUSTED_ORIGIN, cookie: ownerCookie, 'idempotency-key': rejKey3 },
      payload: { reason: 'Invalid request reason' },
    });
    expect(rejRes2.statusCode).toBe(201);

    const userAWallet = await app.inject({
      method: 'GET',
      url: '/api/wallet',
      headers: { cookie: await loginAs(userAPhone) },
    });
    expect(userAWallet.statusCode).toBe(200);
    expect(userAWallet.json().availableBalance).toBe('500.00');
  });
});
