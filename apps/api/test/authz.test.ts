import { describe, expect, it, vi } from 'vitest';
import { RolesGuard } from '../src/auth/roles.guard.js';
import { SessionGuard } from '../src/auth/session.guard.js';

function executionContext(user: any, requiredRoles: string[]) {
  return {
    getHandler: () => 'handler',
    getClass: () => 'class',
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as any;
}

describe('RBAC authorization', () => {
  it('allows system owner and rejects ordinary users for owner-only endpoints', async () => {
    const reflector = { getAllAndOverride: vi.fn(() => ['system_owner']) };
    const guard = new RolesGuard(reflector as any, {} as any);
    await expect(
      guard.canActivate(
        executionContext({ id: 'owner', roles: ['system_owner'] }, ['system_owner']),
      ),
    ).resolves.toBe(true);
    await expect(
      guard.canActivate(executionContext({ id: 'user', roles: ['user'] }, ['system_owner'])),
    ).rejects.toThrow();
  });

  it('does not grant access when a request has no authenticated user', async () => {
    const reflector = { getAllAndOverride: vi.fn(() => ['system_owner']) };
    const guard = new RolesGuard(reflector as any, {} as any);
    await expect(
      guard.canActivate(executionContext(undefined, ['system_owner'])),
    ).rejects.toThrow();
  });
});

describe('session guard', () => {
  it('rejects missing or revoked sessions', async () => {
    const sessions = {
      getCookieName: () => 'webdev_app_session',
      resolve: vi.fn(async () => undefined),
    };
    const guard = new SessionGuard(sessions as any);
    const context = { switchToHttp: () => ({ getRequest: () => ({ cookies: {} }) }) } as any;
    await expect(guard.canActivate(context)).rejects.toThrow();
  });
});
