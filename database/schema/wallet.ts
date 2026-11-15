import { numeric, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

export const walletAccounts = pgTable('wallet_accounts', {
  userId: uuid('user_id').primaryKey(),
  currency: varchar('currency', { length: 3 }).notNull(),
  availableBalance: numeric('available_balance', { precision: 14, scale: 2 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
});
