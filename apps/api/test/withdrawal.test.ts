import { describe, expect, it, vi } from 'vitest';
import { WithdrawalService } from '../src/withdrawals/withdrawal.service.js';

const user = {
  id: 'user-1',
  phoneNumberE164: '+967700000001',
  phoneVerifiedAt: new Date(),
  passwordHash: 'hash',
  status: 'active' as const,
  referralCode: 'USER001',
  referredByUserId: null,
  roles: ['user'] as const,
};

function withdrawalRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'withdrawal-1',
    withdrawal_number: 'WD-1',
    user_id: 'user-1',
    amount: '15000.00',
    currency: 'YER' as const,
    fee: '0.00',
    net_amount: '15000.00',
    method: 'E_WALLET' as const,
    payout_details_snapshot: { walletProvider: 'wallet', accountNumber: '123', recipientName: 'A' },
    status: 'PENDING' as const,
    idempotency_key: 'key-1',
    request_fingerprint: 'fingerprint',
    transfer_idempotency_key: null,
    transfer_request_fingerprint: null,
    transfer_reference: null,
    failure_reason: null,
    rejection_reason: null,
    requested_at: new Date('2026-01-01T00:00:00.000Z'),
    approved_at: null,
    rejected_at: null,
    transferred_at: null,
    failed_at: null,
    approved_by: null,
    rejected_by: null,
    transferred_by: null,
    ...overrides,
  };
}

function setup(options: { existing?: any; derived?: string; insert?: boolean } = {}) {
  const row = withdrawalRow();
  const client = {
    query: vi.fn(async (sql: string) => {
      if (sql.includes('FROM withdrawals WHERE user_id'))
        return { rows: options.existing ? [options.existing] : [] };
      if (sql.includes('SELECT available_balance'))
        return { rows: [{ available_balance: '20000.00' }] };
      if (sql.includes('SUM(CASE')) return { rows: [{ balance: options.derived ?? '20000.00' }] };
      if (sql.includes('INSERT INTO withdrawals'))
        return { rows: options.insert === false ? [] : [row] };
      if (sql.includes('SELECT * FROM withdrawals WHERE idempotency_key'))
        return { rows: options.existing ? [options.existing] : [] };
      if (sql.includes('INSERT INTO ledger_entries')) return { rows: [{ id: 'ledger-1' }] };
      if (sql.includes('UPDATE wallet_accounts')) return { rows: [{ user_id: 'user-1' }] };
      return { rows: [] };
    }),
  };
  const database = {
    transaction: vi.fn(async (callback: (client: any) => Promise<unknown>) => callback(client)),
    query: vi.fn(async () => ({ rows: [] })),
  };
  const audit = { recordWithClient: vi.fn(async () => undefined) };
  return {
    service: new WithdrawalService(database as any, audit as any),
    client,
    database,
    audit,
    row,
  };
}

const dto = {
  amount: '15000.00',
  method: 'E_WALLET' as const,
  payoutDetails: { walletProvider: 'wallet', accountNumber: '123', recipientName: 'A' },
};

const context = { requestId: 'request-1' };

describe('withdrawal financial safety', () => {
  it('creates one withdrawal, one reservation debit, and audits atomically', async () => {
    const { service, client, audit } = setup();
    const result = await service.create(dto, user, 'key-1', context);

    expect(result.status).toBe('PENDING');
    expect(result.amount).toBe('15000.00');
    expect(
      client.query.mock.calls.some(([sql]) => String(sql).includes("'WITHDRAWAL', 'DEBIT'")),
    ).toBe(true);
    expect(client.query).toHaveBeenCalledWith(
      expect.stringContaining('available_balance - $2::numeric'),
      ['user-1', '15000.00'],
    );
    expect(audit.recordWithClient).toHaveBeenCalledWith(
      client,
      expect.objectContaining({ action: 'withdrawal.reservation_created' }),
    );
  });

  it('rejects below minimum and does not start a financial transaction', async () => {
    const { service, database } = setup();
    await expect(
      service.create({ ...dto, amount: '9999.99' }, user, 'key-low', context),
    ).rejects.toThrow('Minimum withdrawal');
    expect(database.transaction).not.toHaveBeenCalled();
  });

  it('does not allow HELD-only or mismatched ledger funds to be withdrawn', async () => {
    const { service } = setup({ derived: '0.00' });
    await expect(service.create(dto, user, 'key-held', context)).rejects.toThrow(
      'Wallet reconciliation mismatch',
    );
  });

  it('returns the original request for the same idempotency key and rejects a different payload', async () => {
    const first = setup();
    await first.service.create(dto, user, 'key-1', context);
    const insertCall = first.client.query.mock.calls.find(([sql]) =>
      String(sql).includes('INSERT INTO withdrawals'),
    );
    const fingerprint = insertCall?.[1]?.[6] as string;

    const retry = setup({ existing: withdrawalRow({ request_fingerprint: fingerprint }) });
    const result = await retry.service.create(dto, user, 'key-1', context);
    expect(result.id).toBe('withdrawal-1');
    expect(
      retry.client.query.mock.calls.some(([sql]) =>
        String(sql).includes('INSERT INTO ledger_entries'),
      ),
    ).toBe(false);

    const different = setup({ existing: withdrawalRow({ request_fingerprint: 'different' }) });
    await expect(
      different.service.create({ ...dto, amount: '16000.00' }, user, 'key-1', context),
    ).rejects.toThrow('different payload');
  });

  it('uses a row lock and database guard for concurrent double-spend protection', async () => {
    const { service, client } = setup();
    await service.create(dto, user, 'key-2', context);
    expect(client.query).toHaveBeenCalledWith(expect.stringContaining('FOR UPDATE'), ['user-1']);
    expect(client.query).toHaveBeenCalledWith(
      expect.stringContaining('available_balance >= $2::numeric'),
      ['user-1', '15000.00'],
    );
  });
});
