import { describe, expect, it, vi } from 'vitest';
import { NotFoundException, ConflictException } from '@nestjs/common';
import { AdminService } from '../src/admin/admin.service.js';

function service(db: any, audit: any = { record: vi.fn(), recordWithClient: vi.fn() }) {
  return new AdminService(db, audit);
}

const actor = { id: 'actor-1', roles: ['system_owner'], status: 'active' } as any;
const context = {};

describe('Phase 9 admin controls', () => {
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
    const db = { query: vi.fn().mockResolvedValue({ rows: [{ id: 'adjustment-1' }] }) };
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
    expect(db.query.mock.calls[0][0]).toContain('ledger_adjustments');
    expect(db.query.mock.calls[0][0]).not.toContain('ledger_entries');
    expect(audit.record).toHaveBeenCalledWith(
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
});
