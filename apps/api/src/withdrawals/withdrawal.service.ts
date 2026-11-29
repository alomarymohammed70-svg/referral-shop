import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { AuditService } from '../audit/audit.service.js';
import type { AuthenticatedUser, RequestContext } from '../auth/auth.types.js';
import { decimalToCents, centsToDecimal } from '../commissions/commission.policy.js';
import { pageArgs } from '../common/pagination.js';
import {
  checkTransitionIdempotency,
  recordTransitionIdempotency,
} from '../common/transition-idempotency.js';
import { DatabaseService } from '../database/database.service.js';
import { NotificationService } from '../notifications/notification.service.js';
import type {
  ConfirmTransferDto,
  CreateWithdrawalDto,
  FailWithdrawalDto,
  RejectWithdrawalDto,
  WithdrawalMethod,
} from './withdrawal.dto.js';

const MINIMUM_WITHDRAWAL_CENTS = 1_000_000n;

export interface WithdrawalRecord {
  id: string;
  withdrawalNumber: string;
  userId: string;
  phoneNumber?: string | undefined;
  amount: string;
  currency: 'YER';
  fee: string;
  netAmount: string;
  method: WithdrawalMethod;
  payoutDetailsSnapshot: Record<string, unknown>;
  status: WithdrawalStatus;
  idempotencyKey: string;
  requestedAt: Date;
  approvedAt: Date | null;
  rejectedAt: Date | null;
  transferredAt: Date | null;
  failedAt: Date | null;
  approvedBy: string | null;
  rejectedBy: string | null;
  transferredBy: string | null;
  transferReference: string | null;
  failureReason: string | null;
  rejectionReason: string | null;
}

type WithdrawalStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'TRANSFERRED' | 'FAILED';

type WithdrawalRow = {
  id: string;
  withdrawal_number: string;
  user_id: string;
  amount: string;
  currency: 'YER';
  fee: string;
  net_amount: string;
  method: WithdrawalMethod;
  payout_details_snapshot: Record<string, unknown>;
  status: WithdrawalStatus;
  idempotency_key: string;
  request_fingerprint: string;
  transfer_idempotency_key: string | null;
  transfer_request_fingerprint: string | null;
  fail_idempotency_key?: string | null;
  fail_request_fingerprint?: string | null;
  transfer_reference: string | null;
  failure_reason: string | null;
  rejection_reason: string | null;
  requested_at: Date;
  approved_at: Date | null;
  rejected_at: Date | null;
  transferred_at: Date | null;
  failed_at: Date | null;
  approved_by: string | null;
  rejected_by: string | null;
  transferred_by: string | null;
  phone_number_e164?: string | null;
};

type LedgerRow = { id: string };

@Injectable()
export class WithdrawalService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    @Optional() private readonly notifications?: NotificationService,
  ) {}

  async create(
    dto: CreateWithdrawalDto,
    user: AuthenticatedUser,
    idempotencyKey: string | undefined,
    context: RequestContext,
  ): Promise<WithdrawalRecord> {
    const key = normalizeKey(idempotencyKey);
    validatePayoutDetails(dto.method, dto.payoutDetails);
    const amount = normalizeMoney(dto.amount);
    if (amount < MINIMUM_WITHDRAWAL_CENTS) {
      throw new BadRequestException('Minimum withdrawal is 10000.00 YER');
    }
    const fingerprint = hash({
      amount: centsToDecimal(amount),
      method: dto.method,
      payoutDetails: dto.payoutDetails,
    });

    return this.database.transaction(async (client) => {
      const existingBeforeBalance = await client.query<WithdrawalRow>(
        `SELECT * FROM withdrawals WHERE user_id = $1 AND idempotency_key = $2 FOR UPDATE`,
        [user.id, key],
      );
      if (existingBeforeBalance.rows[0]) {
        const existing = existingBeforeBalance.rows[0];
        if (existing.request_fingerprint !== fingerprint) {
          throw new ConflictException('Idempotency-Key was reused with a different payload');
        }
        return mapWithdrawal(existing);
      }

      const wallet = await client.query<{ available_balance: string }>(
        `SELECT available_balance FROM wallet_accounts WHERE user_id = $1 FOR UPDATE`,
        [user.id],
      );
      const available = decimalToCents(wallet.rows[0]?.available_balance ?? '0.00');
      const derived = await client.query<{ balance: string }>(
        `SELECT COALESCE(SUM(CASE WHEN direction = 'CREDIT' THEN amount ELSE -amount END), 0)::numeric AS balance
         FROM ledger_entries WHERE user_id = $1 AND currency = 'YER'`,
        [user.id],
      );
      if (available !== decimalToCents(derived.rows[0]?.balance ?? '0.00')) {
        throw new ConflictException('Wallet reconciliation mismatch');
      }
      if (available < amount) throw new BadRequestException('Insufficient available balance');

      const inserted = await client.query<WithdrawalRow>(
        `INSERT INTO withdrawals
           (withdrawal_number, user_id, amount, currency, fee, net_amount, method,
            payout_details_snapshot, status, idempotency_key, request_fingerprint)
         VALUES ($1, $2, $3::numeric, 'YER', 0, $3::numeric, $4, $5::jsonb,
                 'PENDING', $6, $7)
         ON CONFLICT (user_id, idempotency_key) DO NOTHING
         RETURNING *`,
        [
          withdrawalNumber(),
          user.id,
          centsToDecimal(amount),
          dto.method,
          JSON.stringify(dto.payoutDetails),
          key,
          fingerprint,
        ],
      );
      if (!inserted.rows[0]) {
        const existing = await client.query<WithdrawalRow>(
          `SELECT * FROM withdrawals WHERE user_id = $1 AND idempotency_key = $2 FOR UPDATE`,
          [user.id, key],
        );
        const row = existing.rows[0];
        if (!row) throw new ConflictException('Withdrawal idempotency conflict');
        if (row.request_fingerprint !== fingerprint) {
          throw new ConflictException('Idempotency-Key was reused with a different payload');
        }
        return mapWithdrawal(row);
      }

      const withdrawal = inserted.rows[0];
      const ledger = await client.query<LedgerRow>(
        `INSERT INTO ledger_entries
           (user_id, entry_type, direction, amount, currency, reference_type,
            reference_id, withdrawal_id, description)
         VALUES ($1, 'WITHDRAWAL', 'DEBIT', $2::numeric, 'YER', 'WITHDRAWAL', $3, $3,
                 'Withdrawal reservation')
         ON CONFLICT (reference_type, reference_id, entry_type, direction) DO NOTHING
         RETURNING id`,
        [user.id, withdrawal.amount, withdrawal.id],
      );
      if (!ledger.rows[0]) throw new ConflictException('Withdrawal reservation already exists');

      const projection = await client.query(
        `UPDATE wallet_accounts
         SET available_balance = available_balance - $2::numeric, updated_at = now()
         WHERE user_id = $1 AND available_balance >= $2::numeric
         RETURNING user_id`,
        [user.id, withdrawal.amount],
      );
      if (!projection.rows[0]) throw new BadRequestException('Insufficient available balance');

      await this.audit.recordWithClient(client, {
        actorUserId: user.id,
        action: 'withdrawal.created',
        entityType: 'withdrawal',
        entityId: withdrawal.id,
        metadata: {
          amount: withdrawal.amount,
          currency: withdrawal.currency,
          method: withdrawal.method,
        },
        ...context,
      });
      await this.audit.recordWithClient(client, {
        actorUserId: user.id,
        action: 'withdrawal.reservation_created',
        entityType: 'withdrawal',
        entityId: withdrawal.id,
        metadata: { amount: withdrawal.amount, ledgerEntryId: ledger.rows[0].id },
        ...context,
      });
      return mapWithdrawal(withdrawal);
    });
  }

  async listMine(userId: string, limit = 50, offset = 0): Promise<WithdrawalRecord[]> {
    const page = pageArgs(limit, offset);
    const result = await this.database.query<WithdrawalRow>(
      `SELECT * FROM withdrawals WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT $2 OFFSET $3`,
      [userId, page.limit, page.offset],
    );
    return result.rows.map(mapWithdrawal);
  }

  async getMine(userId: string, withdrawalId: string): Promise<WithdrawalRecord> {
    const result = await this.database.query<WithdrawalRow>(
      `SELECT * FROM withdrawals WHERE id = $1 AND user_id = $2`,
      [withdrawalId, userId],
    );
    const row = result.rows[0];
    if (!row) throw new NotFoundException('Withdrawal not found');
    return mapWithdrawal(row);
  }

  listAdmin(limit = 50, offset = 0): Promise<WithdrawalRecord[]> {
    const page = pageArgs(limit, offset);
    return this.database
      .query<WithdrawalRow>(
        `SELECT w.*, u.phone_number_e164
         FROM withdrawals w
         JOIN users u ON u.id = w.user_id
         ORDER BY w.created_at DESC, w.id DESC
         LIMIT $1 OFFSET $2`,
        [page.limit, page.offset],
      )
      .then((result) => result.rows.map(mapWithdrawal));
  }

  async listAdminPaged(limit = 50, offset = 0) {
    const page = pageArgs(limit, offset);
    const items = await this.listAdmin(page.limit, page.offset);
    return {
      items,
      limit: page.limit,
      offset: page.offset,
      hasMore: items.length === page.limit,
    };
  }

  async getAdmin(withdrawalId: string): Promise<WithdrawalRecord> {
    const result = await this.database.query<WithdrawalRow>(
      `SELECT w.*, u.phone_number_e164
       FROM withdrawals w
       JOIN users u ON u.id = w.user_id
       WHERE w.id = $1`,
      [withdrawalId],
    );
    const row = result.rows[0];
    if (!row) throw new NotFoundException('Withdrawal not found');
    return mapWithdrawal(row);
  }

  async approve(
    withdrawalId: string,
    idempotencyKey: string | undefined,
    actorUserId: string,
    context: RequestContext,
  ): Promise<WithdrawalRecord> {
    const key = normalizeKey(idempotencyKey);
    const fingerprint = hash({ action: 'approve', withdrawalId });
    try {
      return await this.database.transaction(async (client) => {
        const row = await this.lockWithdrawal(client, withdrawalId);
        const decision = await checkTransitionIdempotency(client, {
          actorUserId,
          entityType: 'withdrawal',
          entityId: withdrawalId,
          action: 'approve',
          idempotencyKey: key,
          fingerprint,
        });
        if (decision === 'replay') {
          return mapWithdrawal(row);
        }
        if (row.status !== 'PENDING')
          throw new ConflictException(`Cannot approve withdrawal from ${row.status}`);
        await this.assertReservation(client, row.id);
        const updated = await client.query<WithdrawalRow>(
          `UPDATE withdrawals SET status = 'APPROVED', approved_at = now(), approved_by = $2, updated_at = now()
           WHERE id = $1 AND status = 'PENDING' RETURNING *`,
          [withdrawalId, actorUserId],
        );
        await recordTransitionIdempotency(client, {
          actorUserId,
          entityType: 'withdrawal',
          entityId: withdrawalId,
          action: 'approve',
          idempotencyKey: key,
          fingerprint,
          resultingStatus: 'APPROVED',
        });
        await this.audit.recordWithClient(client, {
          actorUserId,
          action: 'withdrawal.approved',
          entityType: 'withdrawal',
          entityId: withdrawalId,
          metadata: { amount: row.amount },
          ...context,
        });
        if (this.notifications) {
          await this.notifications.createWithClient(client, {
            userId: row.user_id,
            type: 'withdrawal.approved',
            title: 'Withdrawal approved',
            body: `Withdrawal ${row.withdrawal_number} was approved`,
            relatedEntityType: 'withdrawal',
            relatedEntityId: withdrawalId,
          });
        }
        return mapWithdrawal(updated.rows[0]!);
      });
    } catch (error) {
      if ((error as { code?: string } | null)?.code === '23505') {
        throw new ConflictException('Idempotency key was already used');
      }
      throw error;
    }
  }

  async reject(
    withdrawalId: string,
    dto: RejectWithdrawalDto,
    idempotencyKey: string | undefined,
    actorUserId: string,
    context: RequestContext,
  ): Promise<WithdrawalRecord> {
    const reason = dto.reason?.trim() ?? '';
    if (!reason) {
      throw new BadRequestException('Rejection reason is required');
    }
    const key = normalizeKey(idempotencyKey);
    const fingerprint = hash({ action: 'reject', withdrawalId, reason });
    try {
      return await this.releaseReservation(
        withdrawalId,
        'PENDING',
        actorUserId,
        reason,
        'REJECTED',
        context,
        { key, fingerprint },
      );
    } catch (error) {
      if ((error as { code?: string } | null)?.code === '23505') {
        throw new ConflictException('Idempotency key was already used');
      }
      throw error;
    }
  }

  async fail(
    withdrawalId: string,
    dto: FailWithdrawalDto,
    idempotencyKey: string | undefined,
    actorUserId: string,
    context: RequestContext,
  ): Promise<WithdrawalRecord> {
    const reason = dto.reason?.trim() ?? '';
    if (reason.length < 5) {
      throw new BadRequestException('Failure reason must be at least 5 characters');
    }
    const key = normalizeKey(idempotencyKey);
    const fingerprint = hash({ reason });
    // FAILED means the transfer did not complete; only then is the reservation released.
    // A completed transfer must remain TRANSFERRED and requires a future reversal workflow.
    try {
      return await this.releaseReservation(
        withdrawalId,
        'APPROVED',
        actorUserId,
        reason,
        'FAILED',
        context,
        { key, fingerprint },
      );
    } catch (error) {
      if ((error as { code?: string } | null)?.code === '23505') {
        throw new ConflictException(
          'Fail idempotency key was already used for another withdrawal',
        );
      }
      throw error;
    }
  }

  async confirmTransfer(
    withdrawalId: string,
    dto: ConfirmTransferDto,
    idempotencyKey: string | undefined,
    actorUserId: string,
    context: RequestContext,
  ): Promise<WithdrawalRecord> {
    const key = normalizeKey(idempotencyKey);
    const fingerprint = hash({ transferReference: dto.transferReference?.trim() ?? null });
    try {
      return await this.database.transaction(async (client) => {
        const row = await this.lockWithdrawal(client, withdrawalId);
        if (row.status === 'TRANSFERRED') {
          if (
            row.transfer_idempotency_key !== key ||
            row.transfer_request_fingerprint !== fingerprint
          ) {
            throw new ConflictException(
              'Transfer idempotency key was reused with a different payload',
            );
          }
          return mapWithdrawal(row);
        }
        if (row.status !== 'APPROVED')
          throw new ConflictException(`Cannot confirm transfer from ${row.status}`);
        const reusedElsewhere = await client.query<{ id: string }>(
          `SELECT id FROM withdrawals
           WHERE transfer_idempotency_key = $1 AND id <> $2
           LIMIT 1`,
          [key, withdrawalId],
        );
        if (reusedElsewhere.rows[0]) {
          throw new ConflictException(
            'Transfer idempotency key was already used for another withdrawal',
          );
        }
        // Confirmation finalizes the existing reservation; it deliberately creates no new debit.
        const updated = await client.query<WithdrawalRow>(
          `UPDATE withdrawals
           SET status = 'TRANSFERRED', transferred_at = now(), transferred_by = $2,
               transfer_reference = $3, transfer_idempotency_key = $4,
               transfer_request_fingerprint = $5, updated_at = now()
           WHERE id = $1 AND status = 'APPROVED' RETURNING *`,
          [withdrawalId, actorUserId, dto.transferReference?.trim() ?? null, key, fingerprint],
        );
        await this.audit.recordWithClient(client, {
          actorUserId,
          action: 'withdrawal.transfer_confirmed',
          entityType: 'withdrawal',
          entityId: withdrawalId,
          metadata: { transferReference: dto.transferReference?.trim() ?? null },
          ...context,
        });
        if (this.notifications) {
          await this.notifications.createWithClient(client, {
            userId: row.user_id,
            type: 'withdrawal.transferred',
            title: 'Withdrawal transferred',
            body: `Withdrawal ${row.withdrawal_number} was transferred`,
            relatedEntityType: 'withdrawal',
            relatedEntityId: withdrawalId,
          });
        }
        return mapWithdrawal(updated.rows[0]!);
      });
    } catch (error) {
      if ((error as { code?: string } | null)?.code === '23505') {
        throw new ConflictException(
          'Transfer idempotency key was already used for another withdrawal',
        );
      }
      throw error;
    }
  }

  private async releaseReservation(
    withdrawalId: string,
    expectedStatus: 'PENDING' | 'APPROVED',
    actorUserId: string,
    reason: string,
    finalStatus: 'REJECTED' | 'FAILED',
    context: RequestContext,
    idempotency?: { key: string; fingerprint: string },
  ): Promise<WithdrawalRecord> {
    return this.database.transaction(async (client) => {
      const row = await this.lockWithdrawal(client, withdrawalId);
      if (finalStatus === 'REJECTED' && idempotency) {
        const decision = await checkTransitionIdempotency(client, {
          actorUserId,
          entityType: 'withdrawal',
          entityId: withdrawalId,
          action: 'reject',
          idempotencyKey: idempotency.key,
          fingerprint: idempotency.fingerprint,
        });
        if (decision === 'replay') {
          return mapWithdrawal(row);
        }
      }
      if (finalStatus === 'FAILED' && idempotency && row.status === 'FAILED') {
        if (
          row.fail_idempotency_key !== idempotency.key ||
          row.fail_request_fingerprint !== idempotency.fingerprint
        ) {
          throw new ConflictException(
            'Fail idempotency key was reused with a different payload',
          );
        }
        return mapWithdrawal(row);
      }
      if (row.status !== expectedStatus) {
        throw new ConflictException(
          `Cannot ${finalStatus.toLowerCase()} withdrawal from ${row.status}`,
        );
      }
      if (finalStatus === 'FAILED' && idempotency) {
        const reusedElsewhere = await client.query<{ id: string }>(
          `SELECT id FROM withdrawals
           WHERE fail_idempotency_key = $1 AND id <> $2
           LIMIT 1`,
          [idempotency.key, withdrawalId],
        );
        if (reusedElsewhere.rows[0]) {
          throw new ConflictException(
            'Fail idempotency key was already used for another withdrawal',
          );
        }
      }
      await this.assertReservation(client, row.id);
      // Rejection/failed transfer releases the reservation with a compensating CREDIT.
      // The original DEBIT remains immutable and is never updated or deleted.
      const ledger = await client.query<LedgerRow>(
        `INSERT INTO ledger_entries
           (user_id, entry_type, direction, amount, currency, reference_type,
            reference_id, withdrawal_id, description)
         VALUES ($1, 'WITHDRAWAL', 'CREDIT', $2::numeric, 'YER', 'WITHDRAWAL', $3, $3,
                 'Withdrawal reservation release')
         ON CONFLICT (reference_type, reference_id, entry_type, direction) DO NOTHING
         RETURNING id`,
        [row.user_id, row.amount, row.id],
      );
      if (!ledger.rows[0])
        throw new ConflictException('Withdrawal reservation was already released');
      const projection = await client.query(
        `UPDATE wallet_accounts SET available_balance = available_balance + $2::numeric, updated_at = now()
         WHERE user_id = $1 RETURNING user_id`,
        [row.user_id, row.amount],
      );
      if (!projection.rows[0]) throw new ConflictException('Wallet account not found');
      const update =
        finalStatus === 'REJECTED'
          ? {
              query: `UPDATE withdrawals
         SET status = $2, rejected_at = now(), rejected_by = $3, rejection_reason = $4, updated_at = now()
         WHERE id = $1 AND status = $5 RETURNING *`,
              values: [withdrawalId, finalStatus, actorUserId, reason, expectedStatus],
            }
          : {
              query: `UPDATE withdrawals
         SET status = $2, failed_at = now(), failure_reason = $3,
             fail_idempotency_key = $4, fail_request_fingerprint = $5, updated_at = now()
         WHERE id = $1 AND status = $6 RETURNING *`,
              values: [
                withdrawalId,
                finalStatus,
                reason,
                idempotency?.key ?? null,
                idempotency?.fingerprint ?? null,
                expectedStatus,
              ],
            };
      const updated = await client.query<WithdrawalRow>(update.query, update.values);
      if (finalStatus === 'REJECTED' && idempotency) {
        await recordTransitionIdempotency(client, {
          actorUserId,
          entityType: 'withdrawal',
          entityId: withdrawalId,
          action: 'reject',
          idempotencyKey: idempotency.key,
          fingerprint: idempotency.fingerprint,
          resultingStatus: 'REJECTED',
        });
      }
      await this.audit.recordWithClient(client, {
        actorUserId,
        action: `withdrawal.${finalStatus.toLowerCase()}`,
        entityType: 'withdrawal',
        entityId: withdrawalId,
        metadata: { reason },
        ...context,
      });
      if (this.notifications) {
        await this.notifications.createWithClient(client, {
          userId: row.user_id,
          type: `withdrawal.${finalStatus.toLowerCase()}`,
          title: `Withdrawal ${finalStatus.toLowerCase()}`,
          body: `Withdrawal ${row.withdrawal_number} was ${finalStatus.toLowerCase()}`,
          relatedEntityType: 'withdrawal',
          relatedEntityId: withdrawalId,
        });
      }
      await this.audit.recordWithClient(client, {
        actorUserId,
        action: 'withdrawal.reservation_released',
        entityType: 'withdrawal',
        entityId: withdrawalId,
        metadata: { ledgerEntryId: ledger.rows[0].id, amount: row.amount },
        ...context,
      });
      return mapWithdrawal(updated.rows[0]!);
    });
  }

  private async lockWithdrawal(client: PoolClient, withdrawalId: string): Promise<WithdrawalRow> {
    const result = await client.query<WithdrawalRow>(
      'SELECT * FROM withdrawals WHERE id = $1 FOR UPDATE',
      [withdrawalId],
    );
    const row = result.rows[0];
    if (!row) throw new NotFoundException('Withdrawal not found');
    return row;
  }

  private async assertReservation(client: PoolClient, withdrawalId: string): Promise<void> {
    const result = await client.query(
      `SELECT 1 FROM ledger_entries
       WHERE reference_type = 'WITHDRAWAL' AND reference_id = $1
         AND entry_type = 'WITHDRAWAL' AND direction = 'DEBIT'`,
      [withdrawalId],
    );
    if (!result.rows[0])
      throw new ConflictException('Withdrawal reservation ledger entry is missing');
  }
}

function normalizeKey(value: string | undefined): string {
  const key = value?.trim();
  if (!key || key.length > 128)
    throw new BadRequestException('A valid Idempotency-Key is required');
  return key;
}

function normalizeMoney(value: string): bigint {
  try {
    return decimalToCents(value);
  } catch {
    throw new BadRequestException(
      'Amount must be a positive YER decimal with at most two decimals',
    );
  }
}

function validatePayoutDetails(method: WithdrawalMethod, details: Record<string, unknown>): void {
  const required =
    method === 'BANK_TRANSFER'
      ? ['bankName', 'accountHolderName', 'accountNumber']
      : method === 'EXCHANGE'
        ? ['providerName', 'recipientName', 'recipientPhoneOrReference']
        : ['walletProvider', 'accountNumber', 'recipientName'];
  for (const field of required) {
    if (typeof details[field] !== 'string' || !String(details[field]).trim()) {
      throw new BadRequestException(`Missing payout detail: ${field}`);
    }
  }
}

function hash(value: unknown): string {
  return createHash('sha256')
    .update(JSON.stringify(sortObject(value)))
    .digest('hex');
}

function sortObject(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortObject);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, sortObject(item)]),
    );
  }
  return value;
}

function withdrawalNumber(): string {
  return `WD-${randomUUID().replaceAll('-', '').slice(0, 24).toUpperCase()}`;
}

function mapWithdrawal(row: WithdrawalRow): WithdrawalRecord {
  return {
    id: row.id,
    withdrawalNumber: row.withdrawal_number,
    userId: row.user_id,
    phoneNumber: row.phone_number_e164 ?? undefined,
    amount: row.amount,
    currency: row.currency,
    fee: row.fee,
    netAmount: row.net_amount,
    method: row.method,
    payoutDetailsSnapshot: row.payout_details_snapshot,
    status: row.status,
    idempotencyKey: row.idempotency_key,
    requestedAt: row.requested_at,
    approvedAt: row.approved_at,
    rejectedAt: row.rejected_at,
    transferredAt: row.transferred_at,
    failedAt: row.failed_at,
    approvedBy: row.approved_by,
    rejectedBy: row.rejected_by,
    transferredBy: row.transferred_by,
    transferReference: row.transfer_reference,
    failureReason: row.failure_reason,
    rejectionReason: row.rejection_reason,
  };
}
