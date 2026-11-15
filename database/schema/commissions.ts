import { integer, numeric, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

export const commissions = pgTable('commissions', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderId: uuid('order_id').notNull(),
  beneficiaryUserId: uuid('beneficiary_user_id').notNull(),
  sourceUserId: uuid('source_user_id').notNull(),
  level: integer('level').notNull(),
  rate: numeric('rate', { precision: 5, scale: 4 }).notNull(),
  eligibleBaseAmount: numeric('eligible_base_amount', { precision: 14, scale: 2 }).notNull(),
  commissionAmount: numeric('commission_amount', { precision: 14, scale: 2 }).notNull(),
  currency: varchar('currency', { length: 3 }).notNull(),
  status: varchar('status', { length: 32 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  completedAt: timestamp('completed_at', { withTimezone: true }).notNull(),
  eligibleAt: timestamp('eligible_at', { withTimezone: true }).notNull(),
  reversedAt: timestamp('reversed_at', { withTimezone: true }),
});
