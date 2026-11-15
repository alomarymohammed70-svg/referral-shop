import { describe, expect, it, vi } from 'vitest';
import { LedgerService } from '../src/ledger/ledger.service.js';

function ledgerRow() {
  return {
    id: 'ledger-1',
    user_id: 'sponsor-1',
    entry_type: 'COMMISSION' as const,
    direction: 'CREDIT' as const,
    amount: '2000.00',
    currency: 'YER' as const,
    reference_type: 'COMMISSION' as const,
    reference_id: 'commission-1',
    commission_id: 'commission-1',
    description: 'Commission credit',
    created_at: new Date('2026-02-01T00:00:00.000Z'),
  };
}

function commissionRow(status: 'ELIGIBLE' | 'HELD' = 'ELIGIBLE') {
  return {
    id: 'commission-1',
    order_id: 'order-1',
    beneficiary_user_id: 'sponsor-1',
    source_user_id: 'buyer-1',
    level: 1 as const,
    rate: '0.2000',
    eligible_base_amount: '10000.00',
    commission_amount: '2000.00',
    currency: 'YER' as const,
    status,
    completed_at: new Date('2026-01-01T00:00:00.000Z'),
    eligible_at: new Date('2026-01-08T00:00:00.000Z'),
  };
}

function setup(inserted = true, due = true) {
  const client = {
    query: vi.fn(async (sql: string) => {
      if (sql.includes('UPDATE commissions')) {
        return { rows: due ? [commissionRow('ELIGIBLE')] : [] };
      }
      if (sql.includes('FROM commissions')) {
        return { rows: [commissionRow('ELIGIBLE')] };
      }
      if (sql.includes('INSERT INTO ledger_entries')) {
        return { rows: inserted ? [ledgerRow()] : [] };
      }
      if (sql.includes('INSERT INTO wallet_accounts')) return { rows: [] };
      throw new Error(`Unexpected SQL: ${sql}`);
    }),
  };
  const database = {
    query: vi.fn(),
  };
  const audit = { recordWithClient: vi.fn(async () => undefined) };
  return { service: new LedgerService(database as any, audit as any), client, audit };
}

describe('authoritative commission eligibility ledger flow', () => {
  it('transitions HELD and creates exactly one ledger credit and wallet projection', async () => {
    const { service, client, audit } = setup();
    const result = await service.releaseHeldCommissionInTransaction(client as any, 'commission-1');

    expect(result?.status).toBe('ELIGIBLE');
    expect(result?.ledgerEntry?.amount).toBe('2000.00');
    expect(client.query).toHaveBeenCalledWith(expect.stringContaining("SET status = 'ELIGIBLE'"), [
      'commission-1',
    ]);
    expect(client.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO wallet_accounts'),
      ['sponsor-1', '2000.00'],
    );
    expect(audit.recordWithClient).toHaveBeenCalledWith(
      client,
      expect.objectContaining({ action: 'ledger.created', entityId: 'ledger-1' }),
    );
  });

  it('does not transition a commission that is not due', async () => {
    const { service, client, audit } = setup(true, false);
    const result = await service.releaseHeldCommissionInTransaction(client as any, 'commission-1');

    expect(result).toBeUndefined();
    expect(
      client.query.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO ledger_entries')),
    ).toBe(false);
    expect(audit.recordWithClient).not.toHaveBeenCalled();
  });

  it('keeps the operation idempotent when the ledger unique reference already exists', async () => {
    const { service, client, audit } = setup(false);
    const result = await service.releaseHeldCommissionInTransaction(client as any, 'commission-1');

    expect(result?.status).toBe('ELIGIBLE');
    expect(result?.ledgerEntry).toBeUndefined();
    expect(
      client.query.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO wallet_accounts')),
    ).toBe(false);
    expect(audit.recordWithClient).not.toHaveBeenCalled();
  });

  it('propagates a ledger failure before wallet projection or audit can succeed', async () => {
    const { service, client, audit } = setup();
    client.query.mockImplementationOnce(async () => ({ rows: [commissionRow('ELIGIBLE')] }));
    client.query.mockImplementationOnce(async () => ({ rows: [commissionRow('ELIGIBLE')] }));
    client.query.mockImplementationOnce(async () => {
      throw new Error('ledger insert failed');
    });

    await expect(
      service.releaseHeldCommissionInTransaction(client as any, 'commission-1'),
    ).rejects.toThrow('ledger insert failed');
    expect(
      client.query.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO wallet_accounts')),
    ).toBe(false);
    expect(audit.recordWithClient).not.toHaveBeenCalled();
  });

  it('propagates an audit failure after ledger and wallet, for caller transaction rollback', async () => {
    const { service, client, audit } = setup();
    audit.recordWithClient.mockRejectedValueOnce(new Error('ledger audit failed'));

    await expect(
      service.releaseHeldCommissionInTransaction(client as any, 'commission-1'),
    ).rejects.toThrow('ledger audit failed');
    expect(
      client.query.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO wallet_accounts')),
    ).toBe(true);
  });

  it('rejects a non-eligible commission if the guarded credit helper is ever reached incorrectly', async () => {
    const { service, client } = setup();
    client.query
      .mockImplementationOnce(async () => ({ rows: [commissionRow('HELD')] }))
      .mockImplementationOnce(async () => ({ rows: [commissionRow('HELD')] }));

    await expect(
      service.releaseHeldCommissionInTransaction(client as any, 'commission-1'),
    ).rejects.toThrow();
  });
});
