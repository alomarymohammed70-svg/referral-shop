import { describe, expect, it, vi } from 'vitest';
import { NotFoundException, ConflictException } from '@nestjs/common';
import 'reflect-metadata';
import { REQUIRED_ROLES_KEY } from '../src/auth/roles.decorator.js';
import { AdminController } from '../src/admin/admin.controller.js';
import { AdminService } from '../src/admin/admin.service.js';

function service(db: any, audit: any = { record: vi.fn(), recordWithClient: vi.fn() }) {
  return new AdminService(db, audit);
}

const actor = { id: 'actor-1', roles: ['system_owner'], status: 'active' } as any;
const context = {};

describe('Phase 9 admin controls', () => {
  it('keeps sensitive admin role boundaries explicit', () => {
    const roles = (method: string) =>
      Reflect.getMetadata(
        REQUIRED_ROLES_KEY,
        AdminController.prototype[method as keyof AdminController],
      );
    expect(roles('adjustment')).toEqual(['system_owner']);
    expect(roles('approveAdjustment')).toEqual(['system_owner']);
    expect(roles('adjustments')).toContain('finance_employee');
    expect(roles('adjustments')).toContain('system_owner');
    expect(roles('adjustments')).not.toContain('user');
    expect(roles('wallets')).toContain('finance_employee');
    expect(roles('users')).not.toContain('finance_employee');
    expect(roles('commissions')).not.toContain('product_manager');
    expect(roles('dashboard')).not.toContain('user');
  });

  it('requires a meaningful reason before creating an adjustment', async () => {
    const db = { query: vi.fn() };
    await expect(
      service(db).createAdjustment(
        { userId: 'user-1', amount: '10.00', direction: 'CREDIT', reason: 'short' },
        actor,
        context,
      ),
    ).rejects.toThrow();
    expect(db.query).not.toHaveBeenCalled();
  });

  it('records adjustment creation without mutating ledger directly', async () => {
    const client = { query: vi.fn().mockResolvedValue({ rows: [{ id: 'adjustment-1' }] }) };
    const db = { transaction: vi.fn(async (callback: any) => callback(client)) };
    const audit = { record: vi.fn(), recordWithClient: vi.fn() };
    const result = await service(db, audit).createAdjustment(
      {
        userId: 'user-1',
        amount: '10.00',
        direction: 'CREDIT',
        reason: 'Customer support correction',
      },
      actor,
      context,
    );
    expect(result.id).toBe('adjustment-1');
    expect(client.query.mock.calls[0][0]).toContain('ledger_adjustments');
    expect(client.query.mock.calls[0][0]).not.toContain('ledger_entries');
    expect(audit.recordWithClient).toHaveBeenCalledWith(
      client,
      expect.objectContaining({ action: 'ledger_adjustment.created' }),
    );
  });

  it('rejects self approval before creating an immutable ledger entry', async () => {
    const client = {
      query: vi.fn().mockResolvedValue({
        rows: [{ id: 'adjustment-1', status: 'PENDING', created_by: 'actor-1' }],
      }),
    };
    const db = { transaction: vi.fn(async (callback: any) => callback(client)) };
    await expect(
      service(db).approveAdjustment('adjustment-1', actor, context),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(client.query).toHaveBeenCalledTimes(1);
  });

  it('enforces notification ownership on read', async () => {
    const db = { query: vi.fn().mockResolvedValue({ rows: [] }) };
    await expect(service(db).readNotification('user-1', 'notification-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(db.query.mock.calls[0][1]).toEqual(['notification-1', 'user-1']);
  });

  it('lists ledger adjustments with pagination', async () => {
    const db = {
      query: vi.fn().mockResolvedValue({
        rows: [
          {
            id: 'adj-1',
            user_id: 'user-1',
            amount: '500.00',
            direction: 'CREDIT',
            reason: 'Credit adjustment',
            status: 'PENDING',
          },
        ],
      }),
    };
    const result = await service(db).listAdjustments(10, 0);
    expect(result.items).toHaveLength(1);
    expect(result.limit).toBe(10);
    expect(result.offset).toBe(0);
    expect(db.query).toHaveBeenCalledWith(
      expect.stringContaining('ledger_adjustments'),
      [10, 0],
    );
  });
});
