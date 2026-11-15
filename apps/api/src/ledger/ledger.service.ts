import { BadRequestException, Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { AuditService } from '../audit/audit.service.js';
import { DatabaseService } from '../database/database.service.js';

export interface LedgerEntryRecord {
  id: string;
  userId: string;
  entryType: 'COMMISSION';
  direction: 'CREDIT';
  amount: string;
  currency: 'YER';
  referenceType: 'COMMISSION';
  referenceId: string;
  commissionId: string;
  description: string;
  createdAt: Date;
}

@Injectable()
export class LedgerService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async creditEligibleCommissionInTransaction(
    client: PoolClient,
    commissionId: string,
  ): Promise<LedgerEntryRecord | undefined> {
    const commissionResult = await client.query<CommissionRow>(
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
       ON CONFLICT (reference_type, reference_id, entry_type) DO NOTHING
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

  async listForUser(userId: string): Promise<LedgerEntryRecord[]> {
    const result = await this.database.query<LedgerRow>(
      `SELECT * FROM ledger_entries
       WHERE user_id = $1 ORDER BY created_at DESC, id DESC`,
      [userId],
    );
    return result.rows.map(mapLedger);
  }
}

type CommissionRow = {
  id: string;
  beneficiary_user_id: string;
  commission_amount: string;
  currency: 'YER';
  status: 'HELD' | 'ELIGIBLE' | 'REVERSED';
};
type LedgerRow = {
  id: string;
  user_id: string;
  entry_type: 'COMMISSION';
  direction: 'CREDIT';
  amount: string;
  currency: 'YER';
  reference_type: 'COMMISSION';
  reference_id: string;
  commission_id: string;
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
    description: row.description,
    createdAt: row.created_at,
  };
}
