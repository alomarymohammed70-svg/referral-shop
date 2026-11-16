import { numeric, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

export const ledgerEntries = pgTable('ledger_entries', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull(),
  entryType: varchar('entry_type', { length: 32 }).notNull(),
  direction: varchar('direction', { length: 16 }).notNull(),
  amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
  currency: varchar('currency', { length: 3 }).notNull(),
  referenceType: varchar('reference_type', { length: 32 }).notNull(),
  referenceId: uuid('reference_id').notNull(),
  commissionId: uuid('commission_id'),
  withdrawalId: uuid('withdrawal_id'),
  adjustmentId: uuid('adjustment_id'),
  description: text('description').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
});
