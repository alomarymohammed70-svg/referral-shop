import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { pageArgs } from '../common/pagination.js';
import {
  checkTransitionIdempotency,
  recordTransitionIdempotency,
  type TransitionAction,
} from '../common/transition-idempotency.js';
import { DatabaseService } from '../database/database.service.js';
import type { CreateOrderItemDto } from './order.dto.js';
import type { OrderItemRecord, OrderRecord, OrderStatus } from './order.types.js';

interface CreateOrderInput {
  userId: string;
  phoneNumber: string;
  idempotencyKey: string;
  requestFingerprint: string;
  items: CreateOrderItemDto[];
}

@Injectable()
export class OrderRepository {
  constructor(private readonly database: DatabaseService) {}

  async create(input: CreateOrderInput): Promise<{ order: OrderRecord; created: boolean }> {
    try {
      const orderId = await this.database.transaction(async (client) => {
        const existing = await client.query<OrderRow>(
          'SELECT * FROM orders WHERE user_id = $1 AND idempotency_key = $2 FOR UPDATE',
          [input.userId, input.idempotencyKey],
        );
        if (existing.rows[0]) {
          if (existing.rows[0].request_fingerprint !== input.requestFingerprint) {
            throw new ConflictException(
              'Idempotency key was already used with a different request',
            );
          }
          return { id: existing.rows[0].id, created: false };
        }

        const normalizedItems = normalizeItems(input.items);
        if (!normalizedItems.length) throw new BadRequestException('Order must contain items');
        const pricedItems: PricedItem[] = [];
        let subtotalCents = 0n;
        for (const item of normalizedItems) {
          const product = await client.query<ProductRow>(
            `SELECT id, name, status, availability_status
             FROM products WHERE id = $1 FOR SHARE`,
            [item.productId],
          );
          const productRow = product.rows[0];
          if (!productRow) throw new BadRequestException('Product not found');
          if (productRow.status !== 'active' || productRow.availability_status !== 'available') {
            throw new BadRequestException('Product is not available');
          }
          const price = await client.query<PriceRow>(
            `SELECT amount FROM product_price_versions
             WHERE product_id = $1 AND currency = 'YER' AND valid_from <= now()
               AND (valid_to IS NULL OR valid_to > now())
             ORDER BY valid_from DESC LIMIT 1 FOR SHARE`,
            [item.productId],
          );
          const priceRow = price.rows[0];
          if (!priceRow) throw new BadRequestException('Product has no current price');
          const unitPriceCents = decimalToCents(priceRow.amount);
          const lineTotalCents = unitPriceCents * BigInt(item.quantity);
          subtotalCents += lineTotalCents;
          pricedItems.push({
            ...item,
            productName: productRow.name,
            unitPrice: centsToDecimal(unitPriceCents),
            lineTotal: centsToDecimal(lineTotalCents),
          });
        }

        const sequence = await client.query<{ seq: string }>(
          "SELECT nextval('order_number_seq') AS seq",
        );
        const orderNumber = `ORD-${new Date().getUTCFullYear()}-${String(sequence.rows[0]!.seq).padStart(6, '0')}`;
        const subtotal = centsToDecimal(subtotalCents);
        const result = await client.query<OrderRow>(
          `INSERT INTO orders
           (user_id, order_number, idempotency_key, request_fingerprint, status,
            subtotal, discount_amount, shipping_amount, total_amount, currency,
            customer_name_snapshot, customer_phone_snapshot, customer_address_snapshot,
            created_by, updated_by)
           VALUES ($1, $2, $3, $4, 'PENDING', $5::numeric, 0, 0, $5::numeric, 'YER', NULL, $6, NULL, $1, $1)
           RETURNING *`,
          [
            input.userId,
            orderNumber,
            input.idempotencyKey,
            input.requestFingerprint,
            subtotal,
            input.phoneNumber,
          ],
        );
        const order = result.rows[0]!;
        for (const item of pricedItems) {
          await client.query(
            `INSERT INTO order_items
             (order_id, product_id, product_name_snapshot, unit_price_snapshot, quantity, line_total)
             VALUES ($1, $2, $3, $4::numeric, $5, $6::numeric)`,
            [
              order.id,
              item.productId,
              item.productName,
              item.unitPrice,
              item.quantity,
              item.lineTotal,
            ],
          );
        }
        return { id: order.id, created: true };
      });
      const order = await this.findById(orderId.id);
      if (!order) throw new Error('Created order could not be reloaded');
      return { order, created: orderId.created };
    } catch (error) {
      if (isUniqueViolation(error)) {
        // DatabaseService.transaction has already issued ROLLBACK before this catch runs.
        // The lookup therefore uses a clean pool connection, never an aborted transaction.
        const existing = await this.findByUserAndKey(input.userId, input.idempotencyKey);
        if (!existing) throw error;
        if (existing.request_fingerprint !== input.requestFingerprint) {
          throw new ConflictException('Idempotency key was already used with a different request');
        }
        const order = await this.findById(existing.id);
        if (!order) throw new Error('Idempotent order disappeared after unique conflict');
        return { order, created: false };
      }
      throw error;
    }
  }

  async listForUser(userId: string, limit = 50, offset = 0): Promise<OrderRecord[]> {
    const page = pageArgs(limit, offset);
    const result = await this.database.query<OrderRow>(
      'SELECT * FROM orders WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT $2 OFFSET $3',
      [userId, page.limit, page.offset],
    );
    return this.loadOrdersBatch(result.rows);
  }

  async findForUser(userId: string, orderId: string): Promise<OrderRecord | undefined> {
    const result = await this.database.query<OrderRow>(
      'SELECT * FROM orders WHERE id = $1 AND user_id = $2 LIMIT 1',
      [orderId, userId],
    );
    return result.rows[0] ? this.loadOrder(result.rows[0]) : undefined;
  }

  async listForAdmin(limit = 50, offset = 0): Promise<OrderRecord[]> {
    const page = pageArgs(limit, offset);
    const result = await this.database.query<OrderRow>(
      'SELECT * FROM orders ORDER BY created_at DESC, id DESC LIMIT $1 OFFSET $2',
      [page.limit, page.offset],
    );
    return this.loadOrdersBatch(result.rows);
  }

  async findById(orderId: string): Promise<OrderRecord | undefined> {
    const result = await this.database.query<OrderRow>(
      'SELECT * FROM orders WHERE id = $1 LIMIT 1',
      [orderId],
    );
    return result.rows[0] ? this.loadOrder(result.rows[0]) : undefined;
  }

  async transition(
    orderId: string,
    actorUserId: string,
    nextStatus: OrderStatus,
    reason?: string,
  ): Promise<OrderRecord | undefined> {
    return this.transitionWithCallback(
      orderId,
      actorUserId,
      nextStatus,
      reason,
      undefined,
      async () => undefined,
    );
  }

  async transitionWithCallback(
    orderId: string,
    actorUserId: string,
    nextStatus: OrderStatus,
    reason: string | undefined,
    expectedStatus: OrderStatus | undefined,
    callback: (client: PoolClient, updated: OrderRow) => Promise<void>,
    idempotency?: { action: TransitionAction; key: string; fingerprint: string },
  ): Promise<OrderRecord | undefined> {
    try {
      const result = await this.database.transaction(async (client) => {
        const existing = await client.query<OrderRow>(
          'SELECT * FROM orders WHERE id = $1 FOR UPDATE',
          [orderId],
        );
        if (!existing.rows[0]) return undefined;
        if (idempotency) {
          const decision = await checkTransitionIdempotency(client, {
            actorUserId,
            entityType: 'order',
            entityId: orderId,
            action: idempotency.action,
            idempotencyKey: idempotency.key,
            fingerprint: idempotency.fingerprint,
          });
          if (decision === 'replay') {
            return existing.rows[0];
          }
          if (existing.rows[0].status === nextStatus) {
            return undefined;
          }
        }
        if (expectedStatus && existing.rows[0].status !== expectedStatus) return undefined;
        const timestamps: Record<OrderStatus, string> = {
          PENDING: '',
          APPROVED: 'approved_at = now()',
          REJECTED: 'rejected_at = now(), rejection_reason = $3',
          COMPLETED: 'completed_at = now()',
          CANCELLED: 'cancelled_at = now(), cancellation_reason = $3',
        };
        const usesReason = nextStatus === 'REJECTED' || nextStatus === 'CANCELLED';
        const values = usesReason
          ? [nextStatus, actorUserId, reason ?? null, orderId]
          : [nextStatus, actorUserId, orderId];
        const orderIdParameter = usesReason ? '$4' : '$3';
        const updated = await client.query<OrderRow>(
          `UPDATE orders SET status = $1, updated_by = $2, updated_at = now(), ${timestamps[nextStatus]}
           WHERE id = ${orderIdParameter} RETURNING *`,
          values,
        );
        const updatedRow = updated.rows[0];
        if (updatedRow) {
          await callback(client, updatedRow);
          if (idempotency) {
            await recordTransitionIdempotency(client, {
              actorUserId,
              entityType: 'order',
              entityId: orderId,
              action: idempotency.action,
              idempotencyKey: idempotency.key,
              fingerprint: idempotency.fingerprint,
              resultingStatus: updatedRow.status,
            });
          }
        }
        return updatedRow;
      });
      return result ? this.loadOrder(result) : undefined;
    } catch (error) {
      if ((error as { code?: string } | null)?.code === '23505') {
        throw new ConflictException('Idempotency key was already used');
      }
      throw error;
    }
  }

  private async findByUserAndKey(
    userId: string,
    idempotencyKey: string,
  ): Promise<OrderRow | undefined> {
    const result = await this.database.query<OrderRow>(
      'SELECT * FROM orders WHERE user_id = $1 AND idempotency_key = $2 LIMIT 1',
      [userId, idempotencyKey],
    );
    return result.rows[0];
  }

  private async loadOrdersBatch(rows: OrderRow[]): Promise<OrderRecord[]> {
    if (rows.length === 0) return [];
    const orderIds = rows.map((row) => row.id);
    const itemsResult = await this.database.query<ItemRow>(
      `SELECT * FROM order_items
       WHERE order_id = ANY($1::uuid[])
       ORDER BY order_id, created_at, id`,
      [orderIds],
    );
    const itemsByOrder = new Map<string, OrderItemRecord[]>();
    for (const itemRow of itemsResult.rows) {
      const mapped = mapItem(itemRow);
      const list = itemsByOrder.get(itemRow.order_id);
      if (list) {
        list.push(mapped);
      } else {
        itemsByOrder.set(itemRow.order_id, [mapped]);
      }
    }
    return rows.map((row) => ({
      ...mapOrder(row),
      items: itemsByOrder.get(row.id) ?? [],
    }));
  }

  private async loadOrder(row: OrderRow): Promise<OrderRecord> {
    const [order] = await this.loadOrdersBatch([row]);
    return order!;
  }
}

type ProductRow = { id: string; name: string; status: string; availability_status: string };
type PriceRow = { amount: string };
type PricedItem = CreateOrderItemDto & {
  productName: string;
  unitPrice: string;
  lineTotal: string;
};
type OrderRow = {
  id: string;
  user_id: string;
  order_number: string;
  idempotency_key: string;
  request_fingerprint: string;
  status: OrderStatus;
  subtotal: string;
  discount_amount: string;
  shipping_amount: string;
  total_amount: string;
  currency: 'YER';
  customer_name_snapshot: string | null;
  customer_phone_snapshot: string;
  customer_address_snapshot: string | null;
  created_at: Date;
  updated_at: Date;
  approved_at: Date | null;
  completed_at: Date | null;
  rejected_at: Date | null;
  cancelled_at: Date | null;
  rejection_reason: string | null;
  cancellation_reason: string | null;
  created_by: string;
  updated_by: string;
};
type ItemRow = {
  id: string;
  order_id: string;
  product_id: string;
  product_name_snapshot: string;
  unit_price_snapshot: string;
  quantity: number;
  line_total: string;
  created_at: Date;
};

function normalizeItems(items: CreateOrderItemDto[]): CreateOrderItemDto[] {
  const byProduct = new Map<string, number>();
  for (const item of items) {
    if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
      throw new BadRequestException('Quantity must be a positive integer');
    }
    byProduct.set(item.productId, (byProduct.get(item.productId) ?? 0) + item.quantity);
  }
  return [...byProduct.entries()].map(([productId, quantity]) => ({ productId, quantity }));
}

function decimalToCents(value: string): bigint {
  const normalized = value.trim();
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(normalized);
  if (!match) throw new Error('Invalid database monetary value');
  return BigInt(match[1]!) * 100n + BigInt((match[2] ?? '').padEnd(2, '0') || '0');
}

function centsToDecimal(cents: bigint): string {
  return `${cents / 100n}.${(cents % 100n).toString().padStart(2, '0')}`;
}

function mapOrder(row: OrderRow): Omit<OrderRecord, 'items'> {
  return {
    id: row.id,
    userId: row.user_id,
    orderNumber: row.order_number,
    idempotencyKey: row.idempotency_key,
    status: row.status,
    subtotal: row.subtotal,
    discountAmount: row.discount_amount,
    shippingAmount: row.shipping_amount,
    totalAmount: row.total_amount,
    currency: row.currency,
    customerNameSnapshot: row.customer_name_snapshot,
    customerPhoneSnapshot: row.customer_phone_snapshot,
    customerAddressSnapshot: row.customer_address_snapshot,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    approvedAt: row.approved_at,
    completedAt: row.completed_at,
    rejectedAt: row.rejected_at,
    cancelledAt: row.cancelled_at,
    rejectionReason: row.rejection_reason,
    cancellationReason: row.cancellation_reason,
    createdBy: row.created_by,
    updatedBy: row.updated_by,
  };
}

function mapItem(row: ItemRow): OrderItemRecord {
  return {
    id: row.id,
    orderId: row.order_id,
    productId: row.product_id,
    productNameSnapshot: row.product_name_snapshot,
    unitPriceSnapshot: row.unit_price_snapshot,
    quantity: row.quantity,
    lineTotal: row.line_total,
    createdAt: row.created_at,
  };
}

function isUniqueViolation(error: unknown): error is { code: string } {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: string }).code === '23505'
  );
}
