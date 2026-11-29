import { randomUUID } from 'node:crypto';
import { ConflictException } from '@nestjs/common';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AdminService } from '../src/admin/admin.service.js';
import { AuditService } from '../src/audit/audit.service.js';
import { AuthRepository } from '../src/auth/auth.repository.js';
import type { AuthenticatedUser } from '../src/auth/auth.types.js';
import { DatabaseService } from '../src/database/database.service.js';

const runIntegration =
  process.env.RUN_POSTGRES_INTEGRATION === 'true' && Boolean(process.env.DATABASE_URL);
const describePostgres = describe.skipIf(!runIntegration);

describePostgres('P1-5 Staff Roles / RBAC (PostgreSQL integration)', () => {
  let pool: Pool;
  let database: DatabaseService;
  let service: AdminService;
  let ownerId: string;
  let staffId: string;
  let ownerActor: AuthenticatedUser;
  const ctx = { ipAddress: '127.0.0.1', userAgent: 'vitest', requestId: 'req-pg-rbac' };

  beforeAll(async () => {
    const databaseUrl = process.env.DATABASE_URL!;
    pool = new Pool({ connectionString: databaseUrl });
    database = new DatabaseService({
      get: <T>(key: string, fallback?: T) => {
        if (key === 'DATABASE_URL') return databaseUrl as T;
        if (key === 'NODE_ENV') return 'test' as T;
        if (key === 'DATABASE_SSL') return 'false' as T;
        return fallback as T;
      },
    } as any);
    service = new AdminService(database, new AuditService(new AuthRepository(database)));

    ownerId = randomUUID();
    staffId = randomUUID();
    const p1 = `+9677${String(Math.floor(Math.random() * 100000000)).padStart(8, '0')}`;
    const p2 = `+9677${String(Math.floor(Math.random() * 100000000)).padStart(8, '0')}`;
    await pool.query(
      `INSERT INTO users (id, phone_number_e164, password_hash, referral_code, status)
       VALUES ($1, $2, 'hash', $3, 'active'), ($4, $5, 'hash', $6, 'active')`,
      [ownerId, p1, `OWN${ownerId.slice(0, 5)}`, staffId, p2, `STF${staffId.slice(0, 5)}`],
    );
    await pool.query(
      `INSERT INTO user_roles (user_id, role_key) VALUES ($1, 'system_owner'), ($2, 'user')`,
      [ownerId, staffId],
    );

    ownerActor = {
      id: ownerId,
      phoneNumberE164: p1,
      phoneVerifiedAt: new Date(),
      status: 'active',
      referralCode: `OWN${ownerId.slice(0, 5)}`,
      referredByUserId: null,
      roles: ['system_owner'],
    };
  });

  afterAll(async () => {
    await pool.query('DELETE FROM audit_logs WHERE entity_id = ANY($1::text[])', [
      [ownerId, staffId],
    ]);
    await pool.query('DELETE FROM user_roles WHERE user_id = ANY($1::uuid[])', [
      [ownerId, staffId],
    ]);
    await pool.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [[ownerId, staffId]]);
    await database.onModuleDestroy();
    await pool.end();
  });

  it('assigns, deduplicates, removes roles, returns roles in userProfile, and audits before/after', async () => {
    const assigned = await service.assignRole(
      staffId,
      'order_employee',
      'Staff onboarding',
      ownerActor,
      ctx,
    );
    expect(assigned.changed).toBe(true);
    expect(assigned.roles).toEqual(['order_employee', 'user']);

    const duplicate = await service.assignRole(staffId, 'order_employee', undefined, ownerActor, ctx);
    expect(duplicate.changed).toBe(false);

    const profile = await service.userProfile(staffId);
    expect(profile.user.roles.sort()).toEqual(['order_employee', 'user']);

    const removed = await service.removeRole(staffId, 'order_employee', ownerActor, ctx);
    expect(removed.changed).toBe(true);
    expect(removed.roles).toEqual(['user']);

    const audits = await pool.query<{ action: string; metadata: any }>(
      `SELECT action, metadata FROM audit_logs WHERE entity_id = $1 ORDER BY created_at ASC`,
      [staffId],
    );
    expect(audits.rows.map((r) => r.action)).toEqual(['user.role_assigned', 'user.role_removed']);
    expect(audits.rows[0]!.metadata.before).toEqual(['user']);
    expect(audits.rows[0]!.metadata.after).toEqual(['order_employee', 'user']);
    expect(audits.rows[1]!.metadata.before).toEqual(['order_employee', 'user']);
    expect(audits.rows[1]!.metadata.after).toEqual(['user']);
  });

  it('handles concurrent role assignments without error or duplicate rows', async () => {
    const [r1, r2] = await Promise.all([
      service.assignRole(staffId, 'finance_employee', undefined, ownerActor, ctx),
      service.assignRole(staffId, 'finance_employee', undefined, ownerActor, ctx),
    ]);
    expect([r1.changed, r2.changed].filter(Boolean).length).toBe(1);

    const rows = await pool.query(
      `SELECT role_key FROM user_roles WHERE user_id = $1 AND role_key = 'finance_employee'`,
      [staffId],
    );
    expect(rows.rowCount).toBe(1);
    await service.removeRole(staffId, 'finance_employee', ownerActor, ctx);
  });

  it('rejects removing the last system_owner when only one exists in DB', async () => {
    const ownersCount = await pool.query<{ count: string }>(
      `SELECT count(*) FROM user_roles WHERE role_key = 'system_owner'`,
    );
    if (Number(ownersCount.rows[0]?.count ?? 0) === 1) {
      await expect(
        service.removeRole(ownerId, 'system_owner', ownerActor, ctx),
      ).rejects.toBeInstanceOf(ConflictException);
    }
  });
});
