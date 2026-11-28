import { BadRequestException, ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { RolesGuard } from '../src/auth/roles.guard.js';
import { WithdrawalAdminController } from '../src/withdrawals/withdrawal.controller.js';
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

describe('P1-2 — Withdrawal Fail, Idempotency & RBAC', () => {
  function setupStatefulFail(initialStatus: 'PENDING' | 'APPROVED' | 'REJECTED' | 'TRANSFERRED' | 'FAILED' = 'APPROVED') {
    let row = withdrawalRow({ status: initialStatus });
    const credits: any[] = [];
    let walletBalance = '5000.00';
    let txQueue = Promise.resolve();

    const database: any = {
      query: vi.fn(async () => ({ rows: [row] })),
      transaction: async <T>(cb: (client: any) => Promise<T>): Promise<T> => {
        const run = txQueue.then(async () => {
          const client = {
            query: async (sql: string, params: any[] = []) => {
              if (sql.includes('SELECT * FROM withdrawals WHERE id = $1 FOR UPDATE')) {
                return { rows: [{ ...row }] };
              }
              if (sql.includes('WHERE fail_idempotency_key = $1 AND id <> $2')) {
                return { rows: [] };
              }
              if (sql.includes('SELECT 1 FROM ledger_entries')) {
                return { rows: [{ '?column?': 1 }] };
              }
              if (sql.includes('INSERT INTO ledger_entries')) {
                if (credits.length > 0) return { rows: [] };
                const entry = { id: `credit-${credits.length + 1}`, amount: params[1] };
                credits.push(entry);
                return { rows: [{ id: entry.id }] };
              }
              if (sql.includes('UPDATE wallet_accounts')) {
                walletBalance = (Number(walletBalance) + Number(params[1])).toFixed(2);
                return { rows: [{ user_id: params[0] }] };
              }
              if (sql.includes('UPDATE withdrawals')) {
                row = {
                  ...row,
                  status: 'FAILED',
                  failed_at: new Date(),
                  failure_reason: params[2],
                  fail_idempotency_key: params[3],
                  fail_request_fingerprint: params[4],
                };
                return { rows: [{ ...row }] };
              }
              return { rows: [] };
            },
          };
          return cb(client);
        });
        txQueue = run.then(
          () => undefined,
          () => undefined,
        );
        return run;
      },
    };
    const audit = { recordWithClient: vi.fn(async () => undefined) };
    const service = new WithdrawalService(database, audit as any);
    return { service, audit, credits, getBalance: () => walletBalance, getRow: () => row };
  }

  it('transitions APPROVED -> FAILED with compensating credit, wallet update, audit, and preserved payout snapshot', async () => {
    const { service, audit, credits, getBalance } = setupStatefulFail('APPROVED');
    const result = await service.fail(
      'withdrawal-1',
      { reason: 'Bank rejected beneficiary IBAN' },
      'fail-key-1',
      'finance-1',
      context,
    );

    expect(result.status).toBe('FAILED');
    expect(result.failureReason).toBe('Bank rejected beneficiary IBAN');
    expect(result.payoutDetailsSnapshot).toEqual({
      walletProvider: 'wallet',
      accountNumber: '123',
      recipientName: 'A',
    });
    expect(credits).toHaveLength(1);
    expect(getBalance()).toBe('20000.00');
    expect(audit.recordWithClient).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: 'withdrawal.failed', actorUserId: 'finance-1' }),
    );
    expect(audit.recordWithClient).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: 'withdrawal.reservation_released' }),
    );
  });

  it.each(['PENDING', 'REJECTED', 'TRANSFERRED'] as const)(
    'forbids fail transition from %s status',
    async (status) => {
      const { service, credits } = setupStatefulFail(status);
      await expect(
        service.fail('withdrawal-1', { reason: 'Invalid transition attempt' }, 'fail-key-bad', 'finance-1', context),
      ).rejects.toThrow(ConflictException);
      expect(credits).toHaveLength(0);
    },
  );

  it('rejects missing/short reason and missing Idempotency-Key', async () => {
    const { service } = setupStatefulFail('APPROVED');
    await expect(
      service.fail('withdrawal-1', { reason: '' }, 'fail-key-1', 'finance-1', context),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.fail('withdrawal-1', { reason: 'abc' }, 'fail-key-1', 'finance-1', context),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.fail('withdrawal-1', { reason: 'Valid failure reason' }, undefined, 'finance-1', context),
    ).rejects.toThrow(BadRequestException);
  });

  it('replays fail idempotently for same key + same payload and rejects different payload with 409', async () => {
    const { service, credits, getBalance } = setupStatefulFail('APPROVED');
    const first = await service.fail(
      'withdrawal-1',
      { reason: 'Provider timeout' },
      'fail-idem-1',
      'finance-1',
      context,
    );
    const replay = await service.fail(
      'withdrawal-1',
      { reason: 'Provider timeout' },
      'fail-idem-1',
      'finance-1',
      context,
    );
    expect(replay.id).toBe(first.id);
    expect(replay.status).toBe('FAILED');
    expect(credits).toHaveLength(1);
    expect(getBalance()).toBe('20000.00');

    await expect(
      service.fail('withdrawal-1', { reason: 'Different failure reason' }, 'fail-idem-1', 'finance-1', context),
    ).rejects.toThrow(ConflictException);
  });

  it('allows only one compensating credit under concurrent fail requests', async () => {
    const { service, credits, getBalance } = setupStatefulFail('APPROVED');
    const results = await Promise.allSettled([
      service.fail('withdrawal-1', { reason: 'Concurrent fail A' }, 'fail-conc-a', 'finance-1', context),
      service.fail('withdrawal-1', { reason: 'Concurrent fail B' }, 'fail-conc-b', 'finance-2', context),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(credits).toHaveLength(1);
    expect(getBalance()).toBe('20000.00');
  });

  it('enforces finance/manager/owner RBAC on WithdrawalAdminController.fail', async () => {
    const reflector = {
      getAllAndOverride: vi.fn(() => ['finance_employee', 'system_manager', 'system_owner']),
    };
    const guard = new RolesGuard(reflector as any, {} as any);

    for (const role of ['user', 'order_employee', 'product_manager']) {
      await expect(
        guard.canActivate({
          getHandler: () => WithdrawalAdminController.prototype.fail,
          getClass: () => WithdrawalAdminController,
          switchToHttp: () => ({ getRequest: () => ({ user: { roles: [role] } }) }),
        } as any),
      ).rejects.toThrow();
    }

    for (const role of ['finance_employee', 'system_manager', 'system_owner']) {
      await expect(
        guard.canActivate({
          getHandler: () => WithdrawalAdminController.prototype.fail,
          getClass: () => WithdrawalAdminController,
          switchToHttp: () => ({ getRequest: () => ({ user: { roles: [role] } }) }),
        } as any),
      ).resolves.toBe(true);
    }
  });
});
