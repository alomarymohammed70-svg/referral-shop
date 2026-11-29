import { BadRequestException, ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { RolesGuard } from '../src/auth/roles.guard.js';
import {
  checkTransitionIdempotency,
  hashTransitionPayload,
  normalizeTransitionIdempotencyKey,
  recordTransitionIdempotency,
} from '../src/common/transition-idempotency.js';
import { OrderAdminController } from '../src/orders/order.controller.js';
import { OrderRepository } from '../src/orders/order.repository.js';
import { OrderService } from '../src/orders/order.service.js';
import { WithdrawalAdminController } from '../src/withdrawals/withdrawal.controller.js';
import { WithdrawalService } from '../src/withdrawals/withdrawal.service.js';

function makeStatefulTransitionDb() {
  const orders = new Map<string, any>([
    [
      'ord-1',
      {
        id: 'ord-1',
        user_id: 'user-1',
        order_number: 'ORD-1',
        idempotency_key: 'create-1',
        request_fingerprint: 'fp-1',
        status: 'PENDING',
        subtotal: '100.00',
        discount_amount: '0.00',
        shipping_amount: '0.00',
        total_amount: '100.00',
        currency: 'YER',
        customer_name_snapshot: null,
        customer_phone_snapshot: '+967700000001',
        customer_address_snapshot: null,
        created_at: new Date(),
        updated_at: new Date(),
        approved_at: null,
        completed_at: null,
        rejected_at: null,
        cancelled_at: null,
        rejection_reason: null,
        cancellation_reason: null,
        created_by: 'user-1',
        updated_by: 'user-1',
      },
    ],
    [
      'ord-2',
      {
        id: 'ord-2',
        user_id: 'user-1',
        order_number: 'ORD-2',
        idempotency_key: 'create-2',
        request_fingerprint: 'fp-2',
        status: 'PENDING',
        subtotal: '100.00',
        discount_amount: '0.00',
        shipping_amount: '0.00',
        total_amount: '100.00',
        currency: 'YER',
        customer_name_snapshot: null,
        customer_phone_snapshot: '+967700000001',
        customer_address_snapshot: null,
        created_at: new Date(),
        updated_at: new Date(),
        approved_at: null,
        completed_at: null,
        rejected_at: null,
        cancelled_at: null,
        rejection_reason: null,
        cancellation_reason: null,
        created_by: 'user-1',
        updated_by: 'user-1',
      },
    ],
  ]);
  const idempotency = new Map<string, any>();
  let txQueue = Promise.resolve();

  const runQuery = async (sql: string, params: any[] = []) => {
    if (sql.includes('SELECT * FROM orders WHERE id = $1')) {
      const row = orders.get(params[0]);
      return { rows: row ? [{ ...row }] : [] };
    }
    if (sql.includes('FROM order_items WHERE order_id = $1')) {
      return { rows: [] };
    }
    if (sql.includes('FROM admin_transition_idempotency')) {
      const key = `${params[0]}:${params[1]}:${params[2]}:${params[3]}`;
      const row = idempotency.get(key);
      return { rows: row ? [row] : [] };
    }
    if (sql.startsWith('INSERT INTO admin_transition_idempotency')) {
      const [actorUserId, entityType, entityId, action, idemKey, fingerprint, resultingStatus] = params;
      const key = `${actorUserId}:${entityType}:${action}:${idemKey}`;
      if (idempotency.has(key)) {
        const err: any = new Error('duplicate key');
        err.code = '23505';
        throw err;
      }
      idempotency.set(key, {
        entity_id: entityId,
        request_fingerprint: fingerprint,
        resulting_status: resultingStatus,
      });
      return { rows: [] };
    }
    if (sql.startsWith('UPDATE orders SET status = $1')) {
      const nextStatus = params[0];
      const actor = params[1];
      const orderId = params.length === 4 ? params[3] : params[2];
      const reason = params.length === 4 ? params[2] : null;
      const row = orders.get(orderId);
      const updated = {
        ...row,
        status: nextStatus,
        updated_by: actor,
        rejection_reason: nextStatus === 'REJECTED' ? reason : row.rejection_reason,
        cancellation_reason: nextStatus === 'CANCELLED' ? reason : row.cancellation_reason,
      };
      orders.set(orderId, updated);
      return { rows: [{ ...updated }] };
    }
    return { rows: [] };
  };

  const database: any = {
    query: runQuery,
    transaction: async <T>(cb: (client: any) => Promise<T>): Promise<T> => {
      const run = txQueue.then(async () => {
        const client = { query: runQuery };
        return cb(client);
      });
      txQueue = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
    },
  };
  return { database, orders, idempotency };
}

describe('P1-3 — Order & Withdrawal Transition Idempotency', () => {
  describe('1. Transition idempotency helper & key validation', () => {
    it('rejects missing or empty Idempotency-Key', () => {
      expect(() => normalizeTransitionIdempotencyKey(undefined)).toThrow(BadRequestException);
      expect(() => normalizeTransitionIdempotencyKey('   ')).toThrow(BadRequestException);
      expect(normalizeTransitionIdempotencyKey('  key-1  ')).toBe('key-1');
    });

    it('detects replay, different target (409), and different payload (409)', async () => {
      const { database } = makeStatefulTransitionDb();
      const fp1 = hashTransitionPayload({ action: 'reject', orderId: 'ord-1', reason: 'A' });
      const fp2 = hashTransitionPayload({ action: 'reject', orderId: 'ord-1', reason: 'B' });

      await database.transaction(async (client: any) => {
        expect(
          await checkTransitionIdempotency(client, {
            actorUserId: 'emp-1',
            entityType: 'order',
            entityId: 'ord-1',
            action: 'reject',
            idempotencyKey: 'k-1',
            fingerprint: fp1,
          }),
        ).toBe('proceed');

        await recordTransitionIdempotency(client, {
          actorUserId: 'emp-1',
          entityType: 'order',
          entityId: 'ord-1',
          action: 'reject',
          idempotencyKey: 'k-1',
          fingerprint: fp1,
          resultingStatus: 'REJECTED',
        });

        expect(
          await checkTransitionIdempotency(client, {
            actorUserId: 'emp-1',
            entityType: 'order',
            entityId: 'ord-1',
            action: 'reject',
            idempotencyKey: 'k-1',
            fingerprint: fp1,
          }),
        ).toBe('replay');

        await expect(
          checkTransitionIdempotency(client, {
            actorUserId: 'emp-1',
            entityType: 'order',
            entityId: 'ord-1',
            action: 'reject',
            idempotencyKey: 'k-1',
            fingerprint: fp2,
          }),
        ).rejects.toThrow(ConflictException);

        await expect(
          checkTransitionIdempotency(client, {
            actorUserId: 'emp-1',
            entityType: 'order',
            entityId: 'ord-2',
            action: 'reject',
            idempotencyKey: 'k-1',
            fingerprint: fp1,
          }),
        ).rejects.toThrow(ConflictException);
      });
    });
  });

  describe('2. OrderService transitions with real OrderRepository idempotency', () => {
    it('replays approve and complete idempotently without duplicate audit or commissions', async () => {
      const { database } = makeStatefulTransitionDb();
      const repo = new OrderRepository(database);
      const audit = { recordWithClient: vi.fn(async () => undefined) };
      const commissions = { distributeForCompletedOrderInTransaction: vi.fn(async () => undefined) };
      const service = new OrderService(repo, audit as any, commissions as any);

      // Approve + replay
      const a1 = await service.approve('ord-1', 'emp-1', {}, 'ord-app-1');
      const a2 = await service.approve('ord-1', 'emp-1', {}, 'ord-app-1');
      expect(a1.status).toBe('APPROVED');
      expect(a2.status).toBe('APPROVED');
      expect(audit.recordWithClient).toHaveBeenCalledTimes(1);

      // Reusing same key on ord-2 -> 409
      await expect(service.approve('ord-2', 'emp-1', {}, 'ord-app-1')).rejects.toThrow(
        ConflictException,
      );

      // Complete + replay -> commission distributed exactly once
      const c1 = await service.complete('ord-1', 'emp-1', {}, 'ord-comp-1');
      const c2 = await service.complete('ord-1', 'emp-1', {}, 'ord-comp-1');
      expect(c1.status).toBe('COMPLETED');
      expect(c2.status).toBe('COMPLETED');
      expect(commissions.distributeForCompletedOrderInTransaction).toHaveBeenCalledTimes(1);
      expect(audit.recordWithClient).toHaveBeenCalledTimes(2);
    });

    it('rejects concurrent completions with different keys and allows only one commission distribution', async () => {
      const { database } = makeStatefulTransitionDb();
      const repo = new OrderRepository(database);
      const audit = { recordWithClient: vi.fn(async () => undefined) };
      const commissions = { distributeForCompletedOrderInTransaction: vi.fn(async () => undefined) };
      const service = new OrderService(repo, audit as any, commissions as any);

      await service.approve('ord-1', 'emp-1', {}, 'ord-app-conc');
      const results = await Promise.allSettled([
        service.complete('ord-1', 'emp-1', {}, 'comp-a'),
        service.complete('ord-1', 'emp-2', {}, 'comp-b'),
      ]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(commissions.distributeForCompletedOrderInTransaction).toHaveBeenCalledTimes(1);
    });

    it('replays reject idempotently and throws 409 when same key is reused with different reason', async () => {
      const { database } = makeStatefulTransitionDb();
      const repo = new OrderRepository(database);
      const audit = { recordWithClient: vi.fn(async () => undefined) };
      const service = new OrderService(repo, audit as any);

      const r1 = await service.reject('ord-1', { reason: 'Out of stock' }, 'emp-1', {}, 'ord-rej-1');
      const r2 = await service.reject('ord-1', { reason: 'Out of stock' }, 'emp-1', {}, 'ord-rej-1');
      expect(r1.status).toBe('REJECTED');
      expect(r2.status).toBe('REJECTED');
      expect(audit.recordWithClient).toHaveBeenCalledTimes(1);

      await expect(
        service.reject('ord-1', { reason: 'Different reason' }, 'emp-1', {}, 'ord-rej-1'),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('3. RBAC enforcement on Order & Withdrawal transition endpoints', () => {
    it('enforces order_employee/system_manager/system_owner on OrderAdminController transitions', async () => {
      const reflector = {
        getAllAndOverride: vi.fn(() => ['order_employee', 'system_manager', 'system_owner']),
      };
      const guard = new RolesGuard(reflector as any, {} as any);
      for (const method of ['approve', 'reject', 'complete', 'cancel'] as const) {
        await expect(
          guard.canActivate({
            getHandler: () => OrderAdminController.prototype[method],
            getClass: () => OrderAdminController,
            switchToHttp: () => ({ getRequest: () => ({ user: { roles: ['finance_employee'] } }) }),
          } as any),
        ).rejects.toThrow();
      }
    });

    it('enforces finance_employee/system_manager/system_owner on WithdrawalAdminController.approve/reject', async () => {
      const reflector = {
        getAllAndOverride: vi.fn(() => ['finance_employee', 'system_manager', 'system_owner']),
      };
      const guard = new RolesGuard(reflector as any, {} as any);
      for (const method of ['approve', 'reject'] as const) {
        await expect(
          guard.canActivate({
            getHandler: () => WithdrawalAdminController.prototype[method],
            getClass: () => WithdrawalAdminController,
            switchToHttp: () => ({ getRequest: () => ({ user: { roles: ['order_employee'] } }) }),
          } as any),
        ).rejects.toThrow();
      }
      // Verify WithdrawalService requires Idempotency-Key on approve/reject
      const ws = new WithdrawalService({} as any, {} as any);
      await expect(ws.approve('w-1', undefined, 'fin-1', {})).rejects.toThrow(BadRequestException);
      await expect(ws.reject('w-1', { reason: 'No' }, undefined, 'fin-1', {})).rejects.toThrow(
        BadRequestException,
      );
    });
  });
});
