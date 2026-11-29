import { describe, expect, it, vi } from 'vitest';
import { OrderService } from '../src/orders/order.service.js';
import type { OrderRecord } from '../src/orders/order.types.js';

function approvedOrder(): OrderRecord {
  const now = new Date();
  return {
    id: 'order-atomic-1',
    userId: 'buyer-1',
    orderNumber: 'ORD-ATOMIC-1',
    idempotencyKey: 'atomic-1',
    status: 'APPROVED',
    subtotal: '10000.00',
    discountAmount: '0.00',
    shippingAmount: '0.00',
    totalAmount: '10000.00',
    currency: 'YER',
    customerNameSnapshot: null,
    customerPhoneSnapshot: '+967771234567',
    customerAddressSnapshot: null,
    createdAt: now,
    updatedAt: now,
    approvedAt: now,
    completedAt: null,
    rejectedAt: null,
    cancelledAt: null,
    rejectionReason: null,
    cancellationReason: null,
    createdBy: 'buyer-1',
    updatedBy: 'buyer-1',
    items: [],
  };
}

function setup(options: { commissionFailure?: boolean; auditFailure?: boolean } = {}) {
  let state: 'APPROVED' | 'COMPLETED' = 'APPROVED';
  const commissionRows: string[] = [];
  const auditRows: string[] = [];
  let auditCalls = 0;
  const base = approvedOrder();
  const audit = {
    recordWithClient: vi.fn(async (_client: unknown, event: { action: string }) => {
      auditCalls += 1;
      if (options.auditFailure && auditCalls === 2) throw new Error('audit insert failed');
      auditRows.push(event.action);
    }),
  };
  const commissions = {
    distributeForCompletedOrderInTransaction: vi.fn(async () => {
      if (options.commissionFailure) throw new Error('commission insert failed');
      commissionRows.push('commission-1');
      await audit.recordWithClient({}, { action: 'commission.created' });
      await audit.recordWithClient({}, { action: 'commission.held' });
      return [];
    }),
  };
  const repository = {
    findById: vi.fn(async () => ({ ...base, status: state })),
    transitionWithCallback: vi.fn(
      async (
        _orderId: string,
        _actorUserId: string,
        _nextStatus: 'COMPLETED',
        _reason: string | undefined,
        _expectedStatus: 'APPROVED',
        callback: (client: unknown, updated: OrderRecord) => Promise<void>,
      ) => {
        const previousState = state;
        const previousCommissionCount = commissionRows.length;
        const previousAuditCount = auditRows.length;
        state = 'COMPLETED';
        try {
          await callback({}, { ...base, status: 'COMPLETED' });
          return { ...base, status: state };
        } catch (error) {
          state = previousState;
          commissionRows.splice(previousCommissionCount);
          auditRows.splice(previousAuditCount);
          throw error;
        }
      },
    ),
  };
  const service = new OrderService(repository as any, audit as any, commissions as any);
  return {
    service,
    repository,
    audit,
    commissions,
    commissionRows,
    auditRows,
    getState: () => state,
  };
}

describe('order and commission transaction atomicity', () => {
  it('rolls back the order and all records when commission creation fails', async () => {
    const setupState = setup({ commissionFailure: true });
    await expect(
      setupState.service.complete('order-atomic-1', 'employee-1', {}, 'idem-atomic-1'),
    ).rejects.toThrow('commission insert failed');
    expect(setupState.getState()).toBe('APPROVED');
    expect(setupState.commissionRows).toEqual([]);
    expect(setupState.auditRows).not.toContain('commission.created');
  });

  it('rolls back the order and commission when commission audit fails', async () => {
    const setupState = setup({ auditFailure: true });
    await expect(
      setupState.service.complete('order-atomic-1', 'employee-1', {}, 'idem-atomic-2'),
    ).rejects.toThrow('audit insert failed');
    expect(setupState.getState()).toBe('APPROVED');
    expect(setupState.commissionRows).toEqual([]);
    expect(setupState.auditRows).not.toContain('commission.created');
  });

  it('commits the completed order, all commissions, and matching audits on success', async () => {
    const setupState = setup();
    await setupState.service.complete('order-atomic-1', 'employee-1', {}, 'idem-atomic-3');
    expect(setupState.getState()).toBe('COMPLETED');
    expect(setupState.commissionRows).toEqual(['commission-1']);
    expect(setupState.auditRows).toEqual([
      'order.completed',
      'commission.created',
      'commission.held',
    ]);
  });
});
