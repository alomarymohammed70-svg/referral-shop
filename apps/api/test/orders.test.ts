import { validate } from 'class-validator';
import { describe, expect, it, vi } from 'vitest';
import { RolesGuard } from '../src/auth/roles.guard.js';
import { CreateOrderDto } from '../src/orders/order.dto.js';
import { OrderService } from '../src/orders/order.service.js';
import type { OrderRecord, OrderStatus } from '../src/orders/order.types.js';

function order(status: OrderStatus = 'PENDING'): OrderRecord {
  return {
    id: 'order-1',
    userId: 'user-1',
    orderNumber: 'ORD-2026-000001',
    idempotencyKey: 'idem-1',
    status,
    subtotal: '10000.00',
    discountAmount: '0.00',
    shippingAmount: '0.00',
    totalAmount: '10000.00',
    currency: 'YER',
    customerNameSnapshot: null,
    customerPhoneSnapshot: '+967771234567',
    customerAddressSnapshot: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    approvedAt: null,
    completedAt: null,
    rejectedAt: null,
    cancelledAt: null,
    rejectionReason: null,
    cancellationReason: null,
    createdBy: 'user-1',
    updatedBy: 'user-1',
    items: [
      {
        id: 'item-1',
        orderId: 'order-1',
        productId: 'product-1',
        productNameSnapshot: 'Product',
        unitPriceSnapshot: '5000.00',
        quantity: 2,
        lineTotal: '10000.00',
        createdAt: new Date(),
      },
    ],
  };
}

function setup(current: OrderRecord = order()) {
  const repository: any = {
    create: vi.fn(async () => ({ order: current, created: true })),
    findForUser: vi.fn(async () => current),
    listForUser: vi.fn(async () => [current]),
    findById: vi.fn(async () => current),
    transition: vi.fn(async (_id: string, _actor: string, status: OrderStatus) => ({
      ...current,
      status,
    })),
    listForAdmin: vi.fn(async () => [current]),
  };
  repository.transitionWithCallback = vi.fn(
    async (
      id: string,
      actor: string,
      status: OrderStatus,
      reason: string | undefined,
      _expectedStatus: OrderStatus | undefined,
      callback: (client: unknown, updated: OrderRecord) => Promise<void>,
    ) => {
      const updated = await repository.transition(id, actor, status, reason);
      if (updated) await callback({}, updated);
      return updated;
    },
  );
  const audit = {
    record: vi.fn(async () => undefined),
    recordWithClient: vi.fn(async (_client: unknown, event: unknown) => audit.record(event)),
  };
  const commissions = {
    distributeForCompletedOrderInTransaction: vi.fn(async () => []),
  };
  return {
    service: new OrderService(repository, audit as any, commissions as any),
    repository,
    audit,
    commissions,
  };
}

const user = {
  id: 'user-1',
  phoneNumberE164: '+967771234567',
  phoneVerifiedAt: new Date(),
  status: 'active' as const,
  referralCode: 'REF123456',
  referredByUserId: null,
  roles: ['user' as const],
};

describe('order creation boundaries', () => {
  it('creates from items with an idempotency key and audits only the first result', async () => {
    const { service, repository, audit } = setup();
    const result = await service.create(
      { items: [{ productId: 'product-1', quantity: 2 }] },
      user,
      'idem-1',
      {},
    );
    expect(result.id).toBe('order-1');
    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        phoneNumber: '+967771234567',
        idempotencyKey: 'idem-1',
      }),
    );
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'order.created' }));
  });

  it('requires an idempotency key', async () => {
    const { service } = setup();
    await expect(
      service.create({ items: [{ productId: 'product-1', quantity: 1 }] }, user, undefined, {}),
    ).rejects.toThrow();
  });

  it('returns the original order without auditing when repository reports a replay', async () => {
    const { service, repository, audit } = setup();
    repository.create.mockResolvedValue({ order: order(), created: false });
    await service.create({ items: [{ productId: 'product-1', quantity: 2 }] }, user, 'idem-1', {});
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('rejects client financial fields and empty or invalid quantities at DTO validation', async () => {
    const empty = Object.assign(new CreateOrderDto(), { items: [] });
    const tampered = Object.assign(new CreateOrderDto(), {
      items: [{ productId: 'product-1', quantity: 1 }],
      price: '1.00',
      subtotal: '1.00',
      total: '1.00',
      commission: '10',
      balance: '10',
    });
    expect((await validate(empty)).length).toBeGreaterThan(0);
    const errors = await validate(tampered, { whitelist: true, forbidNonWhitelisted: true });
    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(['price', 'subtotal', 'total', 'commission', 'balance']),
    );
  });
});

describe('order ownership and state machine', () => {
  it('prevents IDOR by querying the current user scope', async () => {
    const { service, repository } = setup();
    repository.findForUser.mockResolvedValue(undefined);
    await expect(service.getMine('user-a', 'order-of-user-b')).rejects.toThrow('Order not found');
    expect(repository.findForUser).toHaveBeenCalledWith('user-a', 'order-of-user-b');
  });

  it.each([
    ['approve', 'APPROVED', 'order.approved'],
    ['reject', 'REJECTED', 'order.rejected'],
    ['cancel', 'CANCELLED', 'order.cancelled'],
  ])('allows PENDING -> %s and audits it', async (method, next, event) => {
    const { service, audit } = setup();
    if (method === 'approve') await service.approve('order-1', 'employee-1', {}, 'idem-approve-1');
    if (method === 'reject')
      await service.reject('order-1', { reason: 'Invalid request' }, 'employee-1', {}, 'idem-reject-1');
    if (method === 'cancel')
      await service.cancel('order-1', { reason: 'Customer cancelled' }, 'employee-1', {}, 'idem-cancel-1');
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: event }));
    expect(next).toBeDefined();
  });

  it('allows APPROVED -> COMPLETED and emits the completion event without commission', async () => {
    const { service, audit } = setup(order('APPROVED'));
    await service.complete('order-1', 'employee-1', {}, 'idem-complete-1');
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'order.completed' }),
    );
    expect(audit.record.mock.calls[0]?.[0].action).not.toContain('commission');
  });

  it('returns an already COMPLETED order idempotently without duplicate transition or commissions', async () => {
    const completed = { ...order('COMPLETED'), completedAt: new Date('2026-01-01T00:00:00.000Z') };
    const { service, repository, audit, commissions } = setup(completed);
    repository.transitionWithCallback.mockResolvedValueOnce(completed);
    const result = await service.complete('order-1', 'employee-1', {}, 'idem-complete-replay');
    expect(result).toEqual(completed);
    expect(commissions.distributeForCompletedOrderInTransaction).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('returns COMPLETED order when a concurrent completion commits first with same idempotency key', async () => {
    const completed = { ...order('COMPLETED'), completedAt: new Date('2026-01-01T00:00:00.000Z') };
    const { service, repository, audit } = setup(order('APPROVED'));
    repository.transitionWithCallback.mockResolvedValueOnce(completed);

    const result = await service.complete('order-1', 'employee-1', {}, 'idem-complete-conc');
    expect(result).toEqual(completed);
    expect(audit.record).not.toHaveBeenCalled();
  });

  it.each([
    ['PENDING', 'COMPLETED'],
    ['REJECTED', 'APPROVED'],
    ['REJECTED', 'COMPLETED'],
    ['COMPLETED', 'PENDING'],
    ['COMPLETED', 'CANCELLED'],
    ['CANCELLED', 'APPROVED'],
  ] as const)('rejects invalid transition %s -> %s', async (from, to) => {
    const { service, repository } = setup(order(from));
    const call =
      to === 'APPROVED'
        ? service.approve('order-1', 'employee-1', {}, 'idem-inv-1')
        : to === 'COMPLETED'
          ? service.complete('order-1', 'employee-1', {}, 'idem-inv-2')
          : service.cancel('order-1', { reason: 'Reason' }, 'employee-1', {}, 'idem-inv-3');
    await expect(call).rejects.toThrow();
    expect(repository.transition).not.toHaveBeenCalled();
  });

  it('requires a reason when rejecting or cancelling', async () => {
    const { service } = setup();
    await expect(service.reject('order-1', { reason: '' }, 'employee-1', {}, 'idem-r1')).rejects.toThrow();
    await expect(service.cancel('order-1', { reason: '' }, 'employee-1', {}, 'idem-c1')).rejects.toThrow();
  });
});

describe('order RBAC', () => {
  it.each(['user', 'finance_employee', 'product_manager'])(
    'rejects %s from admin order routes',
    async (role) => {
      const reflector = {
        getAllAndOverride: vi.fn(() => ['order_employee', 'system_manager', 'system_owner']),
      };
      const guard = new RolesGuard(reflector as any, {} as any);
      await expect(
        guard.canActivate({
          getHandler: () => 'handler',
          getClass: () => 'class',
          switchToHttp: () => ({ getRequest: () => ({ user: { roles: [role] } }) }),
        } as any),
      ).rejects.toThrow();
    },
  );

  it.each(['order_employee', 'system_manager', 'system_owner'])('allows %s', async (role) => {
    const reflector = {
      getAllAndOverride: vi.fn(() => ['order_employee', 'system_manager', 'system_owner']),
    };
    const guard = new RolesGuard(reflector as any, {} as any);
    await expect(
      guard.canActivate({
        getHandler: () => 'handler',
        getClass: () => 'class',
        switchToHttp: () => ({ getRequest: () => ({ user: { roles: [role] } }) }),
      } as any),
    ).resolves.toBe(true);
  });
});
