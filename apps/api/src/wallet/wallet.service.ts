import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { decimalToCents, centsToDecimal } from '../commissions/commission.policy.js';
import { DatabaseService } from '../database/database.service.js';
import { LedgerService, type LedgerEntryRecord } from '../ledger/ledger.service.js';

export interface WalletBalance {
  userId: string;
  currency: 'YER';
  availableBalance: string;
  ledgerDerivedBalance: string;
  reconciled: boolean;
}

@Injectable()
export class WalletService {
  constructor(
    private readonly database: DatabaseService,
    private readonly ledger: LedgerService,
    private readonly audit: AuditService,
  ) {}

  async getBalance(userId: string): Promise<WalletBalance> {
    return this.readBalance(userId);
  }

  async reconcile(userId: string): Promise<WalletBalance> {
    return this.database.transaction(async (client) => {
      const balance = await this.readBalanceWithClient(client, userId);
      await this.audit.recordWithClient(client, {
        action: 'wallet.reconciled',
        entityType: 'wallet_account',
        entityId: userId,
        metadata: {
          ledgerDerivedBalance: balance.ledgerDerivedBalance,
          availableBalance: balance.availableBalance,
          reconciled: balance.reconciled,
        },
      });
      return balance;
    });
  }

  listTransactions(userId: string): Promise<LedgerEntryRecord[]> {
    return this.ledger.listForUser(userId);
  }

  private async readBalance(userId: string): Promise<WalletBalance> {
    return this.database.transaction((client) => this.readBalanceWithClient(client, userId));
  }

  private async readBalanceWithClient(client: import('pg').PoolClient, userId: string) {
    const wallet = await client.query<WalletRow>(
      `SELECT user_id, currency, available_balance
       FROM wallet_accounts WHERE user_id = $1`,
      [userId],
    );
    const derived = await client.query<{ balance: string }>(
      `SELECT COALESCE(SUM(CASE WHEN direction = 'CREDIT' THEN amount ELSE -amount END), 0)::numeric AS balance
       FROM ledger_entries WHERE user_id = $1 AND currency = 'YER'`,
      [userId],
    );
    const availableBalance = wallet.rows[0]?.available_balance ?? '0.00';
    const ledgerDerivedBalance = derived.rows[0]?.balance ?? '0.00';
    return {
      userId,
      currency: 'YER' as const,
      availableBalance,
      ledgerDerivedBalance,
      reconciled: decimalToCents(availableBalance) === decimalToCents(ledgerDerivedBalance),
    };
  }
}

type WalletRow = { user_id: string; currency: 'YER'; available_balance: string };

export function assertReconciled(balance: WalletBalance): void {
  if (!balance.reconciled) {
    throw new Error(
      `Wallet reconciliation mismatch: ${balance.availableBalance} != ${balance.ledgerDerivedBalance}`,
    );
  }
}

export function normalizeWalletAmount(value: string): string {
  return centsToDecimal(decimalToCents(value));
}
