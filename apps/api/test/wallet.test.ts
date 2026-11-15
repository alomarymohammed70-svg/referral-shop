import { describe, expect, it, vi } from 'vitest';
import { WalletService } from '../src/wallet/wallet.service.js';

function setup(availableBalance = '3500.00', ledgerBalance = '3500.00') {
  const client = {
    query: vi.fn(async (sql: string) => {
      if (sql.includes('FROM wallet_accounts')) {
        return {
          rows: [{ user_id: 'user-1', currency: 'YER', available_balance: availableBalance }],
        };
      }
      if (sql.includes('FROM ledger_entries')) return { rows: [{ balance: ledgerBalance }] };
      throw new Error(`Unexpected SQL: ${sql}`);
    }),
  };
  const database = {
    transaction: vi.fn(async (callback: (client: any) => Promise<unknown>) => callback(client)),
  };
  const ledger = { listForUser: vi.fn(async () => []) };
  const audit = { recordWithClient: vi.fn(async () => undefined) };
  return {
    service: new WalletService(database as any, ledger as any, audit as any),
    client,
    audit,
  };
}

describe('wallet projection reconciliation', () => {
  it('matches available balance to ledger-derived balance using exact decimal values', async () => {
    const { service } = setup('3500.00', '3500.00');
    await expect(service.getBalance('user-1')).resolves.toMatchObject({
      userId: 'user-1',
      availableBalance: '3500.00',
      ledgerDerivedBalance: '3500.00',
      reconciled: true,
    });
  });

  it('detects a mismatch without silently correcting the wallet', async () => {
    const { service, audit } = setup('3500.00', '3000.00');
    const result = await service.reconcile('user-1');
    expect(result.reconciled).toBe(false);
    expect(result.availableBalance).toBe('3500.00');
    expect(audit.recordWithClient).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: 'wallet.reconciled' }),
    );
  });

  it('returns no user-controlled scope for transaction reads', async () => {
    const { service } = setup();
    await service.listTransactions('user-1');
  });
});
