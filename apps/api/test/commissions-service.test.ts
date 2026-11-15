import { describe, expect, it, vi } from 'vitest';
import { CommissionService } from '../src/commissions/commission.service.js';

const completedAt = new Date('2026-01-01T00:00:00.000Z');

function row(id: string, level: 1 | 2 | 3) {
  return {
    id,
    order_id: 'order-1',
    beneficiary_user_id: `sponsor-${level}`,
    source_user_id: 'buyer-1',
    level,
    rate: level === 1 ? '0.2000' : level === 2 ? '0.1000' : '0.0500',
    eligible_base_amount: '10000.00',
    commission_amount: level === 1 ? '2000.00' : level === 2 ? '1000.00' : '500.00',
    currency: 'YER' as const,
    status: 'HELD' as const,
    completed_at: completedAt,
    eligible_at: new Date('2026-01-08T00:00:00.000Z'),
  };
}

function setup(sponsorIds: Array<string | null>, inserted = true) {
  let sponsorIndex = 0;
  let insertIndex = 0;
  const query = vi.fn(async (sql: string) => {
    if (sql.includes('FROM orders')) {
      return {
        rows: [
          {
            id: 'order-1',
            user_id: 'buyer-1',
            status: 'COMPLETED',
            subtotal: '12000.00',
            discount_amount: '2000.00',
            currency: 'YER',
            completed_at: completedAt,
          },
        ],
      };
    }
    if (sql.includes('FROM users')) {
      const sponsorId = sponsorIds[sponsorIndex++] ?? null;
      return { rows: [{ id: sponsorId ?? 'buyer-1', referred_by_user_id: sponsorId }] };
    }
    if (sql.includes('INSERT INTO commissions')) {
      const level = ++insertIndex as 1 | 2 | 3;
      return { rows: inserted ? [row(`commission-${level}`, level)] : [] };
    }
    throw new Error(`Unexpected SQL: ${sql}`);
  });
  const database = {
    transaction: vi.fn(async (callback: (client: any) => Promise<unknown>) => callback({ query })),
  };
  const audit = {
    record: vi.fn(async () => undefined),
    recordWithClient: vi.fn(async (_client: unknown, event: unknown) => audit.record(event)),
  };
  const ledger = {
    releaseHeldCommissionInTransaction: vi.fn(async () => undefined),
  };
  return {
    service: new CommissionService(database as any, audit as any, ledger as any),
    database,
    audit,
    ledger,
    query,
  };
}

describe('commission distribution', () => {
  it('creates only actual sponsors and stops at a missing level', async () => {
    const { service, audit } = setup(['sponsor-1', null]);
    const records = await service.distributeForCompletedOrder('order-1');
    expect(records).toHaveLength(1);
    expect(records[0]?.level).toBe(1);
    expect(records[0]?.eligibleBaseAmount).toBe('10000.00');
    expect(audit.record).toHaveBeenCalledTimes(2);
  });

  it('is idempotent when all unique inserts conflict', async () => {
    const { service, audit } = setup(['sponsor-1', 'sponsor-2', 'sponsor-3'], false);
    const records = await service.distributeForCompletedOrder('order-1');
    expect(records).toEqual([]);
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('rejects non-completed orders before any commission insert', async () => {
    const { service, query } = setup([]);
    query.mockImplementationOnce(async () => ({
      rows: [
        {
          id: 'order-1',
          user_id: 'buyer-1',
          status: 'APPROVED',
          subtotal: '1.00',
          discount_amount: '0.00',
          currency: 'YER',
          completed_at: null,
        },
      ],
    }));
    await expect(service.distributeForCompletedOrder('order-1')).rejects.toThrow(
      'Only completed orders can generate commissions',
    );
    expect(query.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO commissions'))).toBe(
      false,
    );
  });

  it('releases only due HELD records and audits real transitions', async () => {
    const due = row('commission-due', 1);
    const { service, audit, database, ledger } = setup([]);
    const releaseQuery = vi.fn(async () => ({ rows: [due] }));
    database.transaction.mockImplementationOnce(
      async (callback: (client: any) => Promise<unknown>) => callback({ query: releaseQuery }),
    );
    ledger.releaseHeldCommissionInTransaction.mockResolvedValue({
      id: due.id,
      orderId: due.order_id,
      beneficiaryUserId: due.beneficiary_user_id,
      sourceUserId: due.source_user_id,
      level: due.level,
      rate: due.rate,
      eligibleBaseAmount: due.eligible_base_amount,
      commissionAmount: due.commission_amount,
      currency: due.currency,
      status: 'ELIGIBLE',
      completedAt: due.completed_at,
      eligibleAt: due.eligible_at,
      ledgerEntry: undefined,
    });

    const released = await service.releaseEligibleCommissions();
    expect(released).toHaveLength(1);
    expect(releaseQuery.mock.calls[0]?.[0]).toContain('eligible_at <= now()');
    expect(releaseQuery.mock.calls[0]?.[0]).not.toContain('$1');
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'commission.eligible', entityId: 'commission-due' }),
    );
    expect(ledger.releaseHeldCommissionInTransaction).toHaveBeenCalledWith(
      expect.anything(),
      'commission-due',
    );
  });
});
