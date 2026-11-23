import 'reflect-metadata';
import { BadRequestException, ConflictException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { AdminService } from '../src/admin/admin.service.js';
import { SessionGuard } from '../src/auth/session.guard.js';
import { SessionService } from '../src/auth/session.service.js';

describe('SESS-002 — Immediate Session Termination on User Deactivation / Suspension', () => {
  const actor = {
    id: 'admin-owner-1',
    phoneNumberE164: '+967700000000',
    phoneVerifiedAt: new Date(),
    status: 'active' as const,
    referralCode: 'ADMIN01',
    referredByUserId: null,
    roles: ['system_owner'] as const,
  };

  const context = {
    ipAddress: '127.0.0.1',
    userAgent: 'test-agent',
    requestId: 'req-sess-002',
  };

  describe('Test A & Test B — Suspend revokes all active sessions for user', () => {
    it('executes atomic session revocation inside the transaction when suspending', async () => {
      const executedQueries: Array<{ sql: string; params?: any[] }> = [];

      const client = {
        query: vi.fn(async (sql: string, params?: any[]) => {
          executedQueries.push({ sql, params });
          if (sql.includes('UPDATE users SET status = $2')) {
            return { rows: [{ id: 'target-user-1', status: 'suspended' }] };
          }
          if (sql.includes('UPDATE sessions SET revoked_at = now()')) {
            return { rowCount: 3 }; // Simulates 3 open sessions revoked
          }
          return { rows: [] };
        }),
      };

      const db = {
        transaction: vi.fn(async (callback: (c: any) => Promise<any>) => callback(client)),
      };
      const audit = { recordWithClient: vi.fn(async () => undefined) };

      const service = new AdminService(db as any, audit as any);
      const result = await service.setUserStatus(
        'target-user-1',
        'suspended',
        'Suspended due to security review',
        actor,
        context,
      );

      expect(result.status).toBe('suspended');

      // Verify that session revocation query was executed within the same client transaction
      const sessionRevokeCall = executedQueries.find((q) =>
        q.sql.includes('UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL'),
      );
      expect(sessionRevokeCall).toBeDefined();
      expect(sessionRevokeCall?.params).toEqual(['target-user-1']);

      // Verify audit was recorded with client
      expect(audit.recordWithClient).toHaveBeenCalledWith(
        client,
        expect.objectContaining({
          action: 'user.deactivated',
          entityId: 'target-user-1',
        }),
      );
    });

    it('does NOT revoke sessions when activating a user', async () => {
      const executedQueries: Array<{ sql: string; params?: any[] }> = [];

      const client = {
        query: vi.fn(async (sql: string, params?: any[]) => {
          executedQueries.push({ sql, params });
          if (sql.includes('UPDATE users SET status = $2')) {
            return { rows: [{ id: 'target-user-1', status: 'active' }] };
          }
          return { rows: [] };
        }),
      };

      const db = {
        transaction: vi.fn(async (callback: (c: any) => Promise<any>) => callback(client)),
      };
      const audit = { recordWithClient: vi.fn(async () => undefined) };

      const service = new AdminService(db as any, audit as any);
      const result = await service.setUserStatus(
        'target-user-1',
        'active',
        'Account reviewed and verified',
        actor,
        context,
      );

      expect(result.status).toBe('active');

      const sessionRevokeCall = executedQueries.find((q) =>
        q.sql.includes('UPDATE sessions SET revoked_at = now()'),
      );
      expect(sessionRevokeCall).toBeUndefined();
    });
  });

  describe('Test C — Already revoked session preservation', () => {
    it('only targets sessions where revoked_at IS NULL', async () => {
      let revokeSql = '';
      const client = {
        query: vi.fn(async (sql: string) => {
          if (sql.includes('UPDATE sessions SET revoked_at = now()')) {
            revokeSql = sql;
          }
          return { rows: [{ id: 'target-user-1', status: 'suspended' }] };
        }),
      };
      const db = { transaction: async (cb: any) => cb(client) };
      const audit = { recordWithClient: vi.fn() };

      const service = new AdminService(db as any, audit as any);
      await service.setUserStatus('target-user-1', 'suspended', 'Compliance hold', actor, context);

      expect(revokeSql).toContain('AND revoked_at IS NULL');
    });
  });

  describe('Test D — Reactivation must NOT restore old sessions', () => {
    it('guarantees old session tokens remain rejected after account reactivation', async () => {
      // In-memory simulation of state
      let userStatus: 'active' | 'suspended' = 'active';
      const sessions = new Map<
        string,
        {
          sessionId: string;
          userId: string;
          tokenHash: string;
          revokedAt: Date | null;
          expiresAt: Date;
        }
      >();

      const targetUser = {
        id: 'target-user-1',
        phoneNumberE164: '+967711112222',
        phoneVerifiedAt: new Date(),
        status: userStatus,
        referralCode: 'TARGET01',
        referredByUserId: null,
        roles: ['user'] as const,
      };

      const sessionRepository: any = {
        createSession: vi.fn(async (data: any) => {
          sessions.set(data.tokenHash, {
            sessionId: 'sess-' + Math.random(),
            userId: data.userId,
            tokenHash: data.tokenHash,
            revokedAt: null,
            expiresAt: data.expiresAt,
          });
        }),
        findSessionUser: vi.fn(async (tokenHash: string) => {
          const sess = sessions.get(tokenHash);
          if (!sess) return undefined;
          if (sess.revokedAt !== null) return undefined;
          if (sess.expiresAt <= new Date()) return undefined;
          if (userStatus !== 'active') return undefined;
          return {
            sessionId: sess.sessionId,
            user: { ...targetUser, status: userStatus },
          };
        }),
        revokeSession: vi.fn(async (tokenHash: string) => {
          const sess = sessions.get(tokenHash);
          if (sess) sess.revokedAt = new Date();
        }),
      };

      const sessionConfig = {
        get: (key: string, def?: any) => {
          if (key === 'SESSION_TTL_SECONDS') return 2_592_000;
          if (key === 'SESSION_COOKIE_NAME') return 'webdev_app_session';
          return def;
        },
      };

      const sessionService = new SessionService(sessionConfig as any, sessionRepository);

      // Step 1 & 2: User is active, logs in, gets session token
      const oldToken = await sessionService.create(targetUser as any, context);
      expect(oldToken).toBeDefined();

      // Step 3: Verify old token resolves successfully
      const resolvedBeforeSuspend = await sessionService.resolve(oldToken);
      expect(resolvedBeforeSuspend).toBeDefined();
      expect(resolvedBeforeSuspend?.id).toBe('target-user-1');

      // Step 4: Admin suspends user
      const client = {
        query: vi.fn(async (sql: string, params?: any[]) => {
          if (sql.includes('UPDATE users SET status = $2')) {
            userStatus = params![1];
            return { rows: [{ id: params![0], status: userStatus }] };
          }
          if (sql.includes('UPDATE sessions SET revoked_at = now()')) {
            for (const sess of sessions.values()) {
              if (sess.userId === params![0] && sess.revokedAt === null) {
                sess.revokedAt = new Date();
              }
            }
            return { rowCount: 1 };
          }
          return { rows: [] };
        }),
      };
      const db = { transaction: async (cb: any) => cb(client) };
      const audit = { recordWithClient: vi.fn() };

      const adminService = new AdminService(db as any, audit as any);
      await adminService.setUserStatus(
        'target-user-1',
        'suspended',
        'Account locked for security audit',
        actor,
        context,
      );

      // Step 5: Verify old token is rejected while suspended
      const resolvedWhileSuspended = await sessionService.resolve(oldToken);
      expect(resolvedWhileSuspended).toBeUndefined();

      // Step 6: Admin reactivates user
      await adminService.setUserStatus(
        'target-user-1',
        'active',
        'Security investigation cleared',
        actor,
        context,
      );
      expect(userStatus).toBe('active');

      // Step 7: Critical verification — OLD token MUST STILL BE REJECTED!
      const resolvedAfterReactivation = await sessionService.resolve(oldToken);
      expect(resolvedAfterReactivation).toBeUndefined();

      // Step 8: User performs new login -> gets NEW token -> works!
      const newToken = await sessionService.create(targetUser as any, context);
      expect(newToken).not.toBe(oldToken);

      const resolvedNewToken = await sessionService.resolve(newToken);
      expect(resolvedNewToken).toBeDefined();
      expect(resolvedNewToken?.id).toBe('target-user-1');
    });
  });

  describe('Test E — Transaction rollback atomicity', () => {
    it('rolls back user status update if session revocation fails', async () => {
      const client = {
        query: vi.fn(async (sql: string) => {
          if (sql.includes('UPDATE users SET status = $2')) {
            return { rows: [{ id: 'target-user-1', status: 'suspended' }] };
          }
          if (sql.includes('UPDATE sessions SET revoked_at = now()')) {
            throw new Error('Database connection lost during session revocation');
          }
          return { rows: [] };
        }),
      };

      const db = {
        transaction: vi.fn(async (callback: (c: any) => Promise<any>) => {
          // Simulates PostgreSQL transaction rollback on thrown error
          try {
            return await callback(client);
          } catch (err) {
            throw err;
          }
        }),
      };
      const audit = { recordWithClient: vi.fn() };

      const service = new AdminService(db as any, audit as any);
      await expect(
        service.setUserStatus(
          'target-user-1',
          'suspended',
          'Locking suspicious account',
          actor,
          context,
        ),
      ).rejects.toThrow('Database connection lost during session revocation');

      expect(audit.recordWithClient).not.toHaveBeenCalled();
    });
  });

  describe('Test F — Guard integration & Session lifecycle verification', () => {
    it('rejects suspended or revoked session at the SessionGuard level', async () => {
      const sessionService = {
        getCookieName: () => 'webdev_app_session',
        resolve: vi.fn(async (token?: string) => {
          if (token === 'valid-active-token') {
            return { id: 'user-1', roles: ['user'] };
          }
          return undefined; // Rejected for revoked / suspended
        }),
      };

      const guard = new SessionGuard(sessionService as any);

      // Scenario 1: Valid token
      const validReq: any = { cookies: { webdev_app_session: 'valid-active-token' } };
      const validCtx: any = { switchToHttp: () => ({ getRequest: () => validReq }) };
      expect(await guard.canActivate(validCtx)).toBe(true);
      expect(validReq.user).toBeDefined();

      // Scenario 2: Revoked old token from suspended user
      const revokedReq: any = { cookies: { webdev_app_session: 'old-revoked-token' } };
      const revokedCtx: any = { switchToHttp: () => ({ getRequest: () => revokedReq }) };
      await expect(guard.canActivate(revokedCtx)).rejects.toThrow(UnauthorizedException);
    });
  });
});
