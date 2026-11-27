import { BadRequestException, Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { AuditService } from '../audit/audit.service.js';
import { DatabaseService } from '../database/database.service.js';

export interface LedgerEntryRecord {
  id: string;
  userId: string;
  entryType: 'COMMISSION' | 'WITHDRAWAL' | 'ADJUSTMENT';
  direction: 'CREDIT' | 'DEBIT';
  amount: string;
  currency: 'YER';
  referenceType: 'COMMISSION' | 'WITHDRAWAL' | 'ADJUSTMENT';
  referenceId: string;
  commissionId: string | null;
  withdrawalId: string | null;
  adjustmentId: string | null;
  description: string;
  createdAt: Date;
}

export interface ReleasedCommission {
  id: string;
  orderId: string;
  beneficiaryUserId: string;
  sourceUserId: string;
  level: 1 | 2 | 3;
  rate: string;
  eligibleBaseAmount: string;
  commissionAmount: string;
  currency: 'YER';
  status: 'ELIGIBLE';
  completedAt: Date;
  eligibleAt: Date;
  ledgerEntry: LedgerEntryRecord | undefined;
}

@Injectable()
export class LedgerService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Authoritative internal path for HELD -> ELIGIBLE.
   * The status transition, ledger credit, wallet projection, and ledger audit
   * all use the caller's transaction and roll back together on failure.
   */
  async releaseHeldCommissionInTransaction(
    client: PoolClient,
    commissionId: string,
  ): Promise<ReleasedCommission | undefined> {
    const updated = await client.query<CommissionRow>(
      `UPDATE commissions
       SET status = 'ELIGIBLE'
       WHERE id = $1 AND status = 'HELD' AND eligible_at <= now()
       RETURNING id, order_id, beneficiary_user_id, source_user_id, level, rate,
                 eligible_base_amount, commission_amount, currency, status,
                 completed_at, eligible_at`,
      [commissionId],
    );
    const commission = updated.rows[0];
    if (!commission) return undefined;

    const ledgerEntry = await this.creditEligibleCommissionInTransaction(client, commission.id);
    return {
      id: commission.id,
      orderId: commission.order_id,
      beneficiaryUserId: commission.beneficiary_user_id,
      sourceUserId: commission.source_user_id,
      level: commission.level,
      rate: commission.rate,
      eligibleBaseAmount: commission.eligible_base_amount,
      commissionAmount: commission.commission_amount,
      currency: commission.currency,
      status: 'ELIGIBLE',
      completedAt: commission.completed_at,
      eligibleAt: commission.eligible_at,
      ledgerEntry,
    };
  }

  async listForUser(userId: string): Promise<LedgerEntryRecord[]> {
    const result = await this.database.query<LedgerRow>(
      `SELECT * FROM ledger_entries
       WHERE user_id = $1 ORDER BY created_at DESC, id DESC`,
      [userId],
    );
    return result.rows.map(mapLedger);
  }

  private async creditEligibleCommissionInTransaction(
    client: PoolClient,
    commissionId: string,
  ): Promise<LedgerEntryRecord | undefined> {
    const commissionResult = await client.query<CommissionCreditRow>(
      `SELECT id, beneficiary_user_id, commission_amount, currency, status
       FROM commissions WHERE id = $1 FOR UPDATE`,
      [commissionId],
    );
    const commission = commissionResult.rows[0];
    if (!commission) throw new BadRequestException('Commission not found');
    if (commission.status !== 'ELIGIBLE') {
      throw new BadRequestException('Only eligible commissions can enter the ledger');
    }
    if (commission.currency !== 'YER') throw new BadRequestException('Unsupported ledger currency');

    const inserted = await client.query<LedgerRow>(
      `INSERT INTO ledger_entries
         (user_id, entry_type, direction, amount, currency, reference_type,
          reference_id, commission_id, description)
       VALUES ($1, 'COMMISSION', 'CREDIT', $2::numeric, 'YER', 'COMMISSION', $3, $3,
          'Commission credit')
       ON CONFLICT (reference_type, reference_id, entry_type, direction) DO NOTHING
       RETURNING *`,
      [commission.beneficiary_user_id, commission.commission_amount, commission.id],
    );
    const row = inserted.rows[0];
    if (!row) return undefined;

    await client.query(
      `INSERT INTO wallet_accounts (user_id, currency, available_balance)
       VALUES ($1, 'YER', $2::numeric)
       ON CONFLICT (user_id) DO UPDATE
       SET available_balance = wallet_accounts.available_balance + EXCLUDED.available_balance,
           updated_at = now()`,
      [commission.beneficiary_user_id, commission.commission_amount],
    );

    const entry = mapLedger(row);
    await this.audit.recordWithClient(client, {
      action: 'ledger.created',
      entityType: 'ledger_entry',
      entityId: entry.id,
      metadata: {
        userId: entry.userId,
        commissionId: entry.commissionId,
        amount: entry.amount,
        currency: entry.currency,
      },
    });
    return entry;
  }
}

type CommissionCreditRow = {
  id: string;
  beneficiary_user_id: string;
  commission_amount: string;
  currency: 'YER';
  status: 'HELD' | 'ELIGIBLE' | 'REVERSED';
};
type CommissionRow = CommissionCreditRow & {
  order_id: string;
  source_user_id: string;
  level: 1 | 2 | 3;
  rate: string;
  eligible_base_amount: string;
  completed_at: Date;
  eligible_at: Date;
};
type LedgerRow = {
  id: string;
  user_id: string;
  entry_type: 'COMMISSION' | 'WITHDRAWAL' | 'ADJUSTMENT';
  direction: 'CREDIT' | 'DEBIT';
  amount: string;
  currency: 'YER';
  reference_type: 'COMMISSION' | 'WITHDRAWAL' | 'ADJUSTMENT';
  reference_id: string;
  commission_id: string | null;
  withdrawal_id: string | null;
  adjustment_id: string | null;
  description: string;
  created_at: Date;
};

function mapLedger(row: LedgerRow): LedgerEntryRecord {
  return {
    id: row.id,
    userId: row.user_id,
    entryType: row.entry_type,
    direction: row.direction,
    amount: row.amount,
    currency: row.currency,
    referenceType: row.reference_type,
    referenceId: row.reference_id,
    commissionId: row.commission_id,
    withdrawalId: row.withdrawal_id,
    adjustmentId: row.adjustment_id ?? null,
    description: row.description,
    createdAt: row.created_at,
  };
}
