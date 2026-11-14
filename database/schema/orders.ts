import { integer, numeric, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

export const orders = pgTable('orders', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull(),
  orderNumber: varchar('order_number', { length: 32 }).notNull().unique(),
  idempotencyKey: varchar('idempotency_key', { length: 128 }).notNull(),
  requestFingerprint: varchar('request_fingerprint', { length: 64 }).notNull(),
  status: varchar('status', { length: 32 }).notNull(),
  subtotal: numeric('subtotal', { precision: 14, scale: 2 }).notNull(),
  discountAmount: numeric('discount_amount', { precision: 14, scale: 2 }).notNull(),
  shippingAmount: numeric('shipping_amount', { precision: 14, scale: 2 }).notNull(),
  totalAmount: numeric('total_amount', { precision: 14, scale: 2 }).notNull(),
  currency: varchar('currency', { length: 3 }).notNull(),
  customerNameSnapshot: varchar('customer_name_snapshot', { length: 160 }),
  customerPhoneSnapshot: varchar('customer_phone_snapshot', { length: 16 }).notNull(),
  customerAddressSnapshot: text('customer_address_snapshot'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  approvedAt: timestamp('approved_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  rejectedAt: timestamp('rejected_at', { withTimezone: true }),
  cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
  rejectionReason: text('rejection_reason'),
  cancellationReason: text('cancellation_reason'),
  createdBy: uuid('created_by').notNull(),
  updatedBy: uuid('updated_by').notNull(),
});

export const orderItems = pgTable('order_items', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderId: uuid('order_id').notNull(),
  productId: uuid('product_id').notNull(),
  productNameSnapshot: varchar('product_name_snapshot', { length: 160 }).notNull(),
  unitPriceSnapshot: numeric('unit_price_snapshot', { precision: 12, scale: 2 }).notNull(),
  quantity: integer('quantity').notNull(),
  lineTotal: numeric('line_total', { precision: 14, scale: 2 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
});
