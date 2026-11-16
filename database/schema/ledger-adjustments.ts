import { index, numeric, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

export const ledgerAdjustments = pgTable(
  'ledger_adjustments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id').notNull(),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    direction: varchar('direction', { length: 8 }).notNull(),
    reason: text('reason').notNull(),
    createdBy: uuid('created_by').notNull(),
    approvedBy: uuid('approved_by'),
    status: varchar('status', { length: 16 }).notNull().default('PENDING'),
    ledgerEntryId: uuid('ledger_entry_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
  },
  (table) => [
    index('ledger_adjustments_status_created_idx').on(table.status, table.createdAt),
    index('ledger_adjustments_user_idx').on(table.userId, table.createdAt),
  ],
);
