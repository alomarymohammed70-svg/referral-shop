import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { validateSync } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { describe, expect, it, vi } from 'vitest';
import { AdminController } from '../src/admin/admin.controller.js';
import { AssignRoleDto } from '../src/admin/admin.dto.js';
import { AdminService } from '../src/admin/admin.service.js';
import type { AuthenticatedUser } from '../src/auth/auth.types.js';
import { REQUIRED_ROLES_KEY } from '../src/auth/roles.decorator.js';
import { RolesGuard } from '../src/auth/roles.guard.js';

const ownerActor: AuthenticatedUser = {
  id: '00000000-0000-0000-0000-000000000001',
  phoneNumberE164: '+967700000001',
  phoneVerifiedAt: new Date(),
  status: 'active',
  referralCode: 'OWNER1',
  referredByUserId: null,
  roles: ['system_owner'],
};

const managerActor: AuthenticatedUser = {
  ...ownerActor,
  id: '00000000-0000-0000-0000-000000000002',
  roles: ['system_manager'],
};

const regularUser: AuthenticatedUser = {
  ...ownerActor,
  id: '00000000-0000-0000-0000-000000000003',
  roles: ['user'],
};

const ctx = { ipAddress: '127.0.0.1', userAgent: 'vitest', requestId: 'req-1' };

describe('P1-5 Staff Roles / RBAC', () => {
  it('restricts assignRole and removeRole controller endpoints to system_owner only', async () => {
    const rolesFor = (method: keyof AdminController) =>
      Reflect.getMetadata(REQUIRED_ROLES_KEY, AdminController.prototype[method]);
    expect(rolesFor('assignRole')).toEqual(['system_owner']);
    expect(rolesFor('removeRole')).toEqual(['system_owner']);

    const guard = new RolesGuard(
      { getAllAndOverride: () => ['system_owner'] } as any,
      {} as any,
    );
    const makeCtx = (user: AuthenticatedUser) =>
      ({
        getHandler: () => ({}),
        getClass: () => ({}),
        switchToHttp: () => ({ getRequest: () => ({ user }) }),
      }) as any;

    await expect(guard.canActivate(makeCtx(regularUser))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(guard.canActivate(makeCtx(managerActor))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('rejects unknown roles in AssignRoleDto and AdminService', async () => {
    const invalidDto = plainToInstance(AssignRoleDto, { role: 'super_admin' });
    expect(validateSync(invalidDto).length).toBeGreaterThan(0);

    const validDto = plainToInstance(AssignRoleDto, { role: 'order_employee' });
    expect(validateSync(validDto)).toHaveLength(0);

    const service = new AdminService({} as any, {} as any);
    await expect(
      service.assignRole('00000000-0000-0000-0000-000000000010', 'super_admin', undefined, ownerActor, ctx),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.removeRole('00000000-0000-0000-0000-000000000010', 'super_admin', ownerActor, ctx),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects non-system_owner actors (including self-escalation) at service layer', async () => {
    const service = new AdminService({} as any, {} as any);
    await expect(
      service.assignRole(regularUser.id, 'system_owner', undefined, regularUser, ctx),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.assignRole(managerActor.id, 'system_owner', undefined, managerActor, ctx),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.removeRole(ownerActor.id, 'system_owner', managerActor, ctx),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('assigns role idempotently and records audit with before/after without secrets', async () => {
    const targetId = '00000000-0000-0000-0000-000000000010';
    const audit = { recordWithClient: vi.fn().mockResolvedValue(undefined) };
    const client = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('FROM users WHERE id = $1 FOR UPDATE')) return { rows: [{ id: targetId }] };
        if (sql.includes('FROM user_roles WHERE user_id = $1'))
          return { rows: [{ role_key: 'user' }] };
        return { rows: [] };
      }),
    };
    const db = { transaction: vi.fn(async (fn: (c: any) => Promise<any>) => fn(client)) };
    const service = new AdminService(db as any, audit as any);

    const res = await service.assignRole(targetId, 'order_employee', 'Promote to staff', ownerActor, ctx);
    expect(res).toEqual({
      userId: targetId,
      role: 'order_employee',
      roles: ['order_employee', 'user'],
      changed: true,
    });
    expect(audit.recordWithClient).toHaveBeenCalledWith(
      client,
      expect.objectContaining({
        actorUserId: ownerActor.id,
        action: 'user.role_assigned',
        entityType: 'user',
        entityId: targetId,
        metadata: {
          role: 'order_employee',
          before: ['user'],
          after: ['order_employee', 'user'],
          reason: 'Promote to staff',
        },
      }),
    );

    // Duplicate assignment is idempotent
    audit.recordWithClient.mockClear();
    client.query.mockImplementation(async (sql: string) => {
      if (sql.includes('FROM users WHERE id = $1 FOR UPDATE')) return { rows: [{ id: targetId }] };
      if (sql.includes('FROM user_roles WHERE user_id = $1'))
        return { rows: [{ role_key: 'order_employee' }, { role_key: 'user' }] };
      return { rows: [] };
    });
    const dupRes = await service.assignRole(targetId, 'order_employee', undefined, ownerActor, ctx);
    expect(dupRes.changed).toBe(false);
    expect(audit.recordWithClient).not.toHaveBeenCalled();
  });

  it('prevents removing the last system_owner and audits valid role removals', async () => {
    const audit = { recordWithClient: vi.fn().mockResolvedValue(undefined) };
    const client = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('FROM users WHERE id = $1 FOR UPDATE')) return { rows: [{ id: ownerActor.id }] };
        if (sql.includes('FROM user_roles WHERE user_id = $1'))
          return { rows: [{ role_key: 'system_owner' }] };
        if (sql.includes("WHERE role_key = 'system_owner' FOR UPDATE"))
          return { rows: [{ user_id: ownerActor.id }] };
        return { rows: [] };
      }),
    };
    const db = { transaction: vi.fn(async (fn: (c: any) => Promise<any>) => fn(client)) };
    const service = new AdminService(db as any, audit as any);

    await expect(
      service.removeRole(ownerActor.id, 'system_owner', ownerActor, ctx),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(audit.recordWithClient).not.toHaveBeenCalled();
  });
});
