import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { AuditService } from '../audit/audit.service.js';
import type { AuthenticatedUser, RequestContext } from '../auth/auth.types.js';
import { CommissionService } from '../commissions/commission.service.js';
import { pageArgs } from '../common/pagination.js';
import {
  hashTransitionPayload,
  normalizeTransitionIdempotencyKey,
  type TransitionAction,
} from '../common/transition-idempotency.js';
import { CancelOrderDto, CreateOrderDto, RejectOrderDto } from './order.dto.js';
import { OrderRepository } from './order.repository.js';
import { allowedTransitions, type OrderRecord, type OrderStatus } from './order.types.js';
import { NotificationService } from '../notifications/notification.service.js';

@Injectable()
export class OrderService {
  constructor(
    private readonly repository: OrderRepository,
    private readonly audit: AuditService,
    @Optional() private readonly commissions?: CommissionService,
    @Optional() private readonly notifications?: NotificationService,
  ) {}

  async create(
    dto: CreateOrderDto,
    user: AuthenticatedUser,
    idempotencyKey: string | undefined,
    context: RequestContext,
  ) {
    const key = idempotencyKey?.trim();
    if (!key || key.length > 128)
      throw new BadRequestException('A valid Idempotency-Key is required');
    const result = await this.repository.create({
      userId: user.id,
      phoneNumber: user.phoneNumberE164,
      idempotencyKey: key,
      requestFingerprint: fingerprint(dto),
      items: dto.items,
    });
    if (result.created) {
      await this.audit.record({
        actorUserId: user.id,
        action: 'order.created',
        entityType: 'order',
        entityId: result.order.id,
        metadata: { orderNumber: result.order.orderNumber, currency: result.order.currency },
        ...context,
      });
    }
    return result.order;
  }

  listMine(userId: string, limit = 50, offset = 0) {
    const page = pageArgs(limit, offset);
    return this.repository.listForUser(userId, page.limit, page.offset);
  }

  async getMine(userId: string, orderId: string) {
    const order = await this.repository.findForUser(userId, orderId);
    if (!order) throw new NotFoundException('Order not found');
    return order;
  }

  listAdmin(limit = 50, offset = 0) {
    const page = pageArgs(limit, offset);
    return this.repository.listForAdmin(page.limit, page.offset);
  }

  async listAdminPaged(limit = 50, offset = 0) {
    const page = pageArgs(limit, offset);
    const items = await this.repository.listForAdmin(page.limit, page.offset);
    return {
      items,
      limit: page.limit,
      offset: page.offset,
      hasMore: items.length === page.limit,
    };
  }

  async approve(
    orderId: string,
    actorUserId: string,
    context: RequestContext,
    idempotencyKey?: string,
  ) {
    return this.transition(
      orderId,
      actorUserId,
      'APPROVED',
      undefined,
      'order.approved',
      context,
      'approve',
      idempotencyKey,
    );
  }

  async reject(
    orderId: string,
    dto: RejectOrderDto,
    actorUserId: string,
    context: RequestContext,
    idempotencyKey?: string,
  ) {
    return this.transition(
      orderId,
      actorUserId,
      'REJECTED',
      dto.reason,
      'order.rejected',
      context,
      'reject',
      idempotencyKey,
    );
  }

  async complete(
    orderId: string,
    actorUserId: string,
    context: RequestContext,
    idempotencyKey?: string,
  ): Promise<OrderRecord> {
    return this.transition(
      orderId,
      actorUserId,
      'COMPLETED',
      undefined,
      'order.completed',
      context,
      'complete',
      idempotencyKey,
    );
  }

  async cancel(
    orderId: string,
    dto: CancelOrderDto,
    actorUserId: string,
    context: RequestContext,
    idempotencyKey?: string,
  ) {
    return this.transition(
      orderId,
      actorUserId,
      'CANCELLED',
      dto.reason,
      'order.cancelled',
      context,
      'cancel',
      idempotencyKey,
    );
  }

  private async transition(
    orderId: string,
    actorUserId: string,
    nextStatus: OrderStatus,
    reason: string | undefined,
    auditAction: string,
    context: RequestContext,
    action: TransitionAction,
    idempotencyKey?: string,
  ): Promise<OrderRecord> {
    const trimmedReason = reason?.trim();
    if ((nextStatus === 'REJECTED' || nextStatus === 'CANCELLED') && !trimmedReason) {
      throw new BadRequestException('A reason is required');
    }
    const key = normalizeTransitionIdempotencyKey(idempotencyKey);
    const payloadFingerprint = hashTransitionPayload({
      action,
      orderId,
      reason: trimmedReason ?? null,
    });
    const current = await this.repository.findById(orderId);
    if (!current) throw new NotFoundException('Order not found');
    const isSameTargetStatus = current.status === nextStatus;
    if (!isSameTargetStatus && !allowedTransitions[current.status].includes(nextStatus)) {
      throw new ConflictException(
        `Cannot transition order from ${current.status} to ${nextStatus}`,
      );
    }
    const updated = await this.repository.transitionWithCallback(
      orderId,
      actorUserId,
      nextStatus,
      trimmedReason,
      current.status,
      async (client) => {
        await this.audit.recordWithClient(client, {
          actorUserId,
          action: auditAction,
          entityType: 'order',
          entityId: orderId,
          metadata: { from: current.status, to: nextStatus, reason: trimmedReason },
          ...context,
        });
        if (nextStatus === 'COMPLETED') {
          if (!this.commissions) throw new Error('Commission service is not configured');
          await this.commissions.distributeForCompletedOrderInTransaction(client, orderId);
        }
        if (this.notifications) {
          const labels: Record<string, { type: string; title: string }> = {
            APPROVED: { type: 'order.approved', title: 'Order approved' },
            REJECTED: { type: 'order.rejected', title: 'Order rejected' },
            COMPLETED: { type: 'order.completed', title: 'Order completed' },
          };
          const notification = labels[nextStatus];
          if (notification) {
            await this.notifications.createWithClient(client, {
              userId: current.userId,
              type: notification.type,
              title: notification.title,
              body: `Order ${orderId} changed to ${nextStatus}`,
              relatedEntityType: 'order',
              relatedEntityId: orderId,
            });
          }
        }
      },
      { action, key, fingerprint: payloadFingerprint },
    );
    if (!updated) throw new ConflictException('Order changed before transition could be applied');
    return updated;
  }
}

function fingerprint(dto: CreateOrderDto): string {
  const items = [...dto.items]
    .map((item) => ({ productId: item.productId, quantity: item.quantity }))
    .sort((a, b) => a.productId.localeCompare(b.productId));
  return createHash('sha256').update(JSON.stringify({ items })).digest('hex');
}
