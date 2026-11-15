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

function setup(inserted = true, status: 'ELIGIBLE' | 'HELD' = 'ELIGIBLE') {
  const client = {
    query: vi.fn(async (sql: string) => {
      if (sql.includes('FROM commissions')) {
        return {
          rows: [
            {
              id: 'commission-1',
              beneficiary_user_id: 'sponsor-1',
              commission_amount: '2000.00',
              currency: 'YER',
              status,
            },
          ],
        };
      }
      if (sql.includes('INSERT INTO ledger_entries'))
        return { rows: inserted ? [ledgerRow()] : [] };
      if (sql.includes('INSERT INTO wallet_accounts')) return { rows: [] };
      throw new Error(`Unexpected SQL: ${sql}`);
    }),
  };
  const database = {
    transaction: vi.fn(async (callback: (client: any) => Promise<unknown>) => callback(client)),
  };
  const audit = { recordWithClient: vi.fn(async () => undefined) };
  return { service: new LedgerService(database as any, audit as any), client, database, audit };
}

describe('ledger commission credit', () => {
  it('creates one ledger credit, updates wallet, and audits on the same client', async () => {
    const { service, client, audit } = setup();
    const entry = await service.creditEligibleCommissionInTransaction(
      client as any,
      'commission-1',
    );
    expect(entry?.amount).toBe('2000.00');
    expect(client.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO wallet_accounts'),
      ['sponsor-1', '2000.00'],
    );
    expect(audit.recordWithClient).toHaveBeenCalledWith(
      client,
      expect.objectContaining({ action: 'ledger.created', entityId: 'ledger-1' }),
    );
  });

  it('does not update wallet or audit when the unique reference already exists', async () => {
    const { service, client, audit } = setup(false);
    const entry = await service.creditEligibleCommissionInTransaction(
      client as any,
      'commission-1',
    );
    expect(entry).toBeUndefined();
    expect(
      client.query.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO wallet_accounts')),
    ).toBe(false);
    expect(audit.recordWithClient).not.toHaveBeenCalled();
  });

  it('rejects HELD commissions and never creates a credit', async () => {
    const { service, client } = setup(true, 'HELD');
    await expect(
      service.creditEligibleCommissionInTransaction(client as any, 'commission-1'),
    ).rejects.toThrow('Only eligible commissions can enter the ledger');
    expect(
      client.query.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO ledger_entries')),
    ).toBe(false);
  });
});
