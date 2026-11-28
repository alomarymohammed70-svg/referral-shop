import { ConflictException, BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { AdminController } from '../src/admin/admin.controller.js';
import { AdminService } from '../src/admin/admin.service.js';
import { RolesGuard } from '../src/auth/roles.guard.js';

function createStatefulAdjustmentDb(initialBalance = '100.00') {
  const adjustments = new Map<string, any>();
  const ledgerEntries: any[] = [];
  let walletBalance = initialBalance;
  let seq = 0;

  let txQueue = Promise.resolve();

  const db: any = {
    query: vi.fn(),
    transaction: async <T>(cb: (client: any) => Promise<T>): Promise<T> => {
      const run = txQueue.then(async () => {
        const client = {
          query: async (sql: string, params: any[] = []) => {
            if (sql.includes('FROM ledger_adjustments') && sql.includes('create_idempotency_key')) {
              const [actorId, key] = params;
              const match = [...adjustments.values()].find(
                (a) => a.created_by === actorId && a.create_idempotency_key === key,
              );
              return { rows: match ? [match] : [] };
            }
            if (sql.startsWith('INSERT INTO ledger_adjustments')) {
              const [userId, amount, direction, reason, createdBy, key, fingerprint] = params;
              const id = `adj-${++seq}`;
              const row = {
                id,
                user_id: userId,
                amount,
                direction,
                reason,
                created_by: createdBy,
                status: 'PENDING',
                approved_by: null,
                approved_at: null,
                rejected_by: null,
                rejected_at: null,
                rejection_reason: null,
                ledger_entry_id: null,
                create_idempotency_key: key,
                create_request_fingerprint: fingerprint,
                decision_idempotency_key: null,
                decision_request_fingerprint: null,
              };
              adjustments.set(id, row);
              return { rows: [{ id }] };
            }
            if (sql.includes('SELECT * FROM ledger_adjustments WHERE id = $1 FOR UPDATE')) {
              const row = adjustments.get(params[0]);
              return { rows: row ? [{ ...row }] : [] };
            }
            if (sql.includes('WHERE decision_idempotency_key = $1 AND id <> $2')) {
              const [key, id] = params;
              const match = [...adjustments.values()].find(
                (a) => a.decision_idempotency_key === key && a.id !== id,
              );
              return { rows: match ? [{ id: match.id }] : [] };
            }
            if (sql.includes('FROM wallet_accounts WHERE user_id = $1 FOR UPDATE')) {
              return { rows: [{ available_balance: walletBalance }] };
            }
            if (sql.includes('FROM ledger_entries WHERE user_id = $1')) {
              return { rows: [{ balance: walletBalance }] };
            }
            if (sql.startsWith('INSERT INTO ledger_entries')) {
              const [userId, direction, amount, adjustmentId] = params;
              const entryId = `le-${ledgerEntries.length + 1}`;
              ledgerEntries.push({ id: entryId, user_id: userId, direction, amount, adjustment_id: adjustmentId });
              return { rows: [{ id: entryId }] };
            }
            if (sql.includes("SET status = 'APPLIED'")) {
              const [id, approvedBy, entryId, key, fingerprint] = params;
              const row = adjustments.get(id);
              const updated = {
                ...row,
                status: 'APPLIED',
                approved_by: approvedBy,
                approved_at: new Date(),
                ledger_entry_id: entryId,
                decision_idempotency_key: key,
                decision_request_fingerprint: fingerprint,
              };
              adjustments.set(id, updated);
              return { rows: [updated] };
            }
            if (sql.includes('UPDATE wallet_accounts')) {
              const amount = Number(params[1]);
              const adj = [...adjustments.values()].find((a) => a.user_id === params[0]);
              const current = Number(walletBalance);
              walletBalance = (adj?.direction === 'DEBIT' ? current - amount : current + amount).toFixed(2);
              return { rows: [{ user_id: params[0] }] };
            }
            if (sql.includes("SET status = 'REJECTED'")) {
              const [id, rejectedBy, reason, key, fingerprint] = params;
              const row = adjustments.get(id);
              const updated = {
                ...row,
                status: 'REJECTED',
                rejected_by: rejectedBy,
                rejected_at: new Date(),
                rejection_reason: reason,
                decision_idempotency_key: key,
                decision_request_fingerprint: fingerprint,
              };
              adjustments.set(id, updated);
              return { rows: [updated] };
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
  const service = new AdminService(db, audit as any);
  return {
    service,
    audit,
    ledgerEntries,
    getBalance: () => walletBalance,
    getAdjustment: (id: string) => adjustments.get(id),
  };
}

function makeActor(id: string, roles: string[]) {
  return { id, roles, status: 'active' } as any;
}

describe('P1-1 — Ledger Adjustments Dual-Control, Reject & Idempotency', () => {
  describe('1. RBAC authorization boundaries', () => {
    it.each(['finance_employee', 'system_manager', 'system_owner'])(
      'allows %s to create ledger adjustment',
      async (role) => {
        const reflector = {
          getAllAndOverride: vi.fn(() => ['finance_employee', 'system_manager', 'system_owner']),
        };
        const guard = new RolesGuard(reflector as any, {} as any);
        await expect(
          guard.canActivate({
            getHandler: () => AdminController.prototype.adjustment,
            getClass: () => AdminController,
            switchToHttp: () => ({ getRequest: () => ({ user: { roles: [role] } }) }),
          } as any),
        ).resolves.toBe(true);
      },
    );

    it.each(['user', 'order_employee', 'product_manager'])(
      'rejects unauthorized creator role %s',
      async (role) => {
        const reflector = {
          getAllAndOverride: vi.fn(() => ['finance_employee', 'system_manager', 'system_owner']),
        };
        const guard = new RolesGuard(reflector as any, {} as any);
        await expect(
          guard.canActivate({
            getHandler: () => AdminController.prototype.adjustment,
            getClass: () => AdminController,
            switchToHttp: () => ({ getRequest: () => ({ user: { roles: [role] } }) }),
          } as any),
        ).rejects.toThrow();
      },
    );

    it.each(['user', 'order_employee', 'finance_employee', 'product_manager', 'system_manager'])(
      'restricts approve and reject to system_owner only (rejects %s)',
      async (role) => {
        const reflector = {
          getAllAndOverride: vi.fn(() => ['system_owner']),
        };
        const guard = new RolesGuard(reflector as any, {} as any);
        await expect(
          guard.canActivate({
            getHandler: () => AdminController.prototype.approveAdjustment,
            getClass: () => AdminController,
            switchToHttp: () => ({ getRequest: () => ({ user: { roles: [role] } }) }),
          } as any),
        ).rejects.toThrow();
        await expect(
          guard.canActivate({
            getHandler: () => AdminController.prototype.rejectAdjustment,
            getClass: () => AdminController,
            switchToHttp: () => ({ getRequest: () => ({ user: { roles: [role] } }) }),
          } as any),
        ).rejects.toThrow();
      },
    );
  });

  describe('2. Dual-control, lifecycle transitions, and audit', () => {
    it('allows finance_employee to create, system_owner to approve, blocks self-approval, and records audit', async () => {
      const { service, audit, ledgerEntries, getBalance } = createStatefulAdjustmentDb('100.00');
      const creator = makeActor('finance-1', ['finance_employee']);
      const owner = makeActor('owner-1', ['system_owner']);

      const created = await service.createAdjustment(
        { userId: 'u-1', amount: '25.00', direction: 'CREDIT', reason: 'Manual credit correction' },
        creator,
        {},
        'create-key-1',
      );
      expect(audit.recordWithClient).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ action: 'ledger_adjustment.created', actorUserId: 'finance-1' }),
      );

      await expect(
        service.approveAdjustment(created.id, creator, {}, 'approve-self-key'),
      ).rejects.toThrow('Creator cannot approve adjustment');

      const approved = await service.approveAdjustment(created.id, owner, {}, 'approve-key-1');
      expect(approved.status).toBe('APPLIED');
      expect(ledgerEntries).toHaveLength(1);
      expect(getBalance()).toBe('125.00');
      expect(audit.recordWithClient).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ action: 'ledger_adjustment.approved', actorUserId: 'owner-1' }),
      );

      // APPLIED cannot be rejected
      await expect(
        service.rejectAdjustment(created.id, 'Too late to reject', owner, {}, 'reject-after-approve'),
      ).rejects.toThrow(ConflictException);
    });

    it('rejects PENDING adjustment without ledger/wallet mutation and prevents subsequent approval', async () => {
      const { service, audit, ledgerEntries, getBalance } = createStatefulAdjustmentDb('100.00');
      const creator = makeActor('manager-1', ['system_manager']);
      const owner = makeActor('owner-1', ['system_owner']);

      const created = await service.createAdjustment(
        { userId: 'u-1', amount: '50.00', direction: 'DEBIT', reason: 'Disputed debit adjustment' },
        creator,
        {},
        'create-key-2',
      );

      const rejected = await service.rejectAdjustment(
        created.id,
        'Insufficient supporting evidence',
        owner,
        {},
        'reject-key-1',
      );
      expect(rejected.status).toBe('REJECTED');
      expect(rejected.rejection_reason).toBe('Insufficient supporting evidence');
      expect(ledgerEntries).toHaveLength(0);
      expect(getBalance()).toBe('100.00');
      expect(audit.recordWithClient).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          action: 'ledger_adjustment.rejected',
          actorUserId: 'owner-1',
          metadata: { reason: 'Insufficient supporting evidence' },
        }),
      );

      // REJECTED cannot be approved
      await expect(
        service.approveAdjustment(created.id, owner, {}, 'approve-after-reject'),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('3. Idempotency & concurrency', () => {
    it('requires Idempotency-Key and rejects key reuse with different payload (409)', async () => {
      const { service } = createStatefulAdjustmentDb('100.00');
      const creator = makeActor('finance-1', ['finance_employee']);
      const owner = makeActor('owner-1', ['system_owner']);

      await expect(
        service.createAdjustment(
          { userId: 'u-1', amount: '10.00', direction: 'CREDIT', reason: 'Valid reason >= 10 chars' },
          creator,
          {},
          undefined,
        ),
      ).rejects.toThrow(BadRequestException);

      const first = await service.createAdjustment(
        { userId: 'u-1', amount: '10.00', direction: 'CREDIT', reason: 'Valid reason >= 10 chars' },
        creator,
        {},
        'idem-create-1',
      );
      const replay = await service.createAdjustment(
        { userId: 'u-1', amount: '10.00', direction: 'CREDIT', reason: 'Valid reason >= 10 chars' },
        creator,
        {},
        'idem-create-1',
      );
      expect(replay.id).toBe(first.id);

      await expect(
        service.createAdjustment(
          { userId: 'u-1', amount: '99.00', direction: 'CREDIT', reason: 'Valid reason >= 10 chars' },
          creator,
          {},
          'idem-create-1',
        ),
      ).rejects.toThrow(ConflictException);

      // Duplicate approve with same key is idempotent; different key conflicts
      await service.approveAdjustment(first.id, owner, {}, 'idem-approve-1');
      const approveReplay = await service.approveAdjustment(first.id, owner, {}, 'idem-approve-1');
      expect(approveReplay.status).toBe('APPLIED');
      await expect(
        service.approveAdjustment(first.id, owner, {}, 'idem-approve-other'),
      ).rejects.toThrow(ConflictException);
    });

    it('handles duplicate reject idempotency and concurrent approve/reject safely', async () => {
      const { service, ledgerEntries, getBalance } = createStatefulAdjustmentDb('100.00');
      const creator = makeActor('finance-1', ['finance_employee']);
      const ownerA = makeActor('owner-A', ['system_owner']);
      const ownerB = makeActor('owner-B', ['system_owner']);

      // Concurrent approvals -> exactly 1 succeeds
      const adj1 = await service.createAdjustment(
        { userId: 'u-1', amount: '15.00', direction: 'CREDIT', reason: 'Concurrent approve test' },
        creator,
        {},
        'c-key-1',
      );
      const approveResults = await Promise.allSettled([
        service.approveAdjustment(adj1.id, ownerA, {}, 'c-app-a'),
        service.approveAdjustment(adj1.id, ownerB, {}, 'c-app-b'),
      ]);
      expect(approveResults.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(ledgerEntries).toHaveLength(1);
      expect(getBalance()).toBe('115.00');

      // Concurrent rejections + idempotent retry -> exactly 1 succeeds
      const adj2 = await service.createAdjustment(
        { userId: 'u-1', amount: '20.00', direction: 'DEBIT', reason: 'Concurrent reject test' },
        creator,
        {},
        'c-key-2',
      );
      const rejectResults = await Promise.allSettled([
        service.rejectAdjustment(adj2.id, 'Reason alpha', ownerA, {}, 'c-rej-a'),
        service.rejectAdjustment(adj2.id, 'Reason beta', ownerB, {}, 'c-rej-b'),
      ]);
      expect(rejectResults.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(ledgerEntries).toHaveLength(1);

      // Idempotent retry on whichever reject won
      const winnerKey = rejectResults[0].status === 'fulfilled' ? 'c-rej-a' : 'c-rej-b';
      const winnerReason = rejectResults[0].status === 'fulfilled' ? 'Reason alpha' : 'Reason beta';
      const winnerOwner = rejectResults[0].status === 'fulfilled' ? ownerA : ownerB;
      const rejectReplay = await service.rejectAdjustment(
        adj2.id,
        winnerReason,
        winnerOwner,
        {},
        winnerKey,
      );
      expect(rejectReplay.status).toBe('REJECTED');

      // Concurrent approve vs reject -> exactly 1 succeeds
      const adj3 = await service.createAdjustment(
        { userId: 'u-1', amount: '30.00', direction: 'CREDIT', reason: 'Concurrent race test' },
        creator,
        {},
        'c-key-3',
      );
      const raceResults = await Promise.allSettled([
        service.approveAdjustment(adj3.id, ownerA, {}, 'race-app'),
        service.rejectAdjustment(adj3.id, 'Race reject reason', ownerB, {}, 'race-rej'),
      ]);
      expect(raceResults.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(raceResults.filter((r) => r.status === 'rejected')).toHaveLength(1);
    });
  });
});
