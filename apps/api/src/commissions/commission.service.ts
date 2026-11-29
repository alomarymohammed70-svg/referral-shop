import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { AuditService } from '../audit/audit.service.js';
import { pageArgs } from '../common/pagination.js';
import { DatabaseService } from '../database/database.service.js';
import { LedgerService } from '../ledger/ledger.service.js';
import { NotificationService } from '../notifications/notification.service.js';
import {
  calculateCommissionCents,
  centsToDecimal,
  commissionRate,
  decimalToCents,
  type CommissionLevel,
} from './commission.policy.js';

export interface CommissionRecord {
  id: string;
  orderId: string;
  beneficiaryUserId: string;
  sourceUserId: string;
  level: CommissionLevel;
  rate: string;
  eligibleBaseAmount: string;
  commissionAmount: string;
  currency: 'YER';
  status: 'HELD' | 'ELIGIBLE' | 'REVERSED';
  completedAt: Date;
  eligibleAt: Date;
}

@Injectable()
export class CommissionService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly ledger: LedgerService,
    @Optional() private readonly notifications?: NotificationService,
  ) {}

  /** Internal operation only: no public commission-creation endpoint exists. */
  async distributeForCompletedOrder(orderId: string): Promise<CommissionRecord[]> {
    return this.database.transaction((client) =>
      this.distributeForCompletedOrderInTransaction(client, orderId),
    );
  }

  /** Called by the order transition transaction; it does not begin or commit a transaction. */
  async distributeForCompletedOrderInTransaction(
    client: PoolClient,
    orderId: string,
  ): Promise<CommissionRecord[]> {
    const orderResult = await client.query<OrderRow>(
      `SELECT id, user_id, status, subtotal, discount_amount, currency, completed_at
       FROM orders WHERE id = $1 FOR UPDATE`,
      [orderId],
    );
    const order = orderResult.rows[0];
    if (!order) throw new BadRequestException('Order not found');
    if (order.status !== 'COMPLETED' || !order.completed_at) {
      throw new BadRequestException('Only completed orders can generate commissions');
    }
    if (order.currency !== 'YER') throw new BadRequestException('Unsupported commission currency');

    const baseCents = decimalToCents(order.subtotal) - decimalToCents(order.discount_amount);
    if (baseCents < 0n) throw new BadRequestException('Commission base cannot be negative');
    const sponsors = await this.loadSponsors(client, order.user_id);
    const records: CommissionRecord[] = [];
    for (const sponsor of sponsors) {
      const level = sponsor.level as CommissionLevel;
      const inserted = await client.query<CommissionRow>(
        `INSERT INTO commissions
           (order_id, beneficiary_user_id, source_user_id, level, rate,
            eligible_base_amount, commission_amount, currency, status, completed_at, eligible_at)
         VALUES ($1, $2, $3, $4, $5::numeric, $6::numeric, $7::numeric, 'YER', 'HELD', $8::timestamptz, $8::timestamptz + interval '7 days')
         ON CONFLICT (order_id, beneficiary_user_id, level) DO NOTHING
         RETURNING *`,
        [
          order.id,
          sponsor.userId,
          order.user_id,
          level,
          commissionRate(level),
          centsToDecimal(baseCents),
          centsToDecimal(calculateCommissionCents(baseCents, level)),
          order.completed_at,
        ],
      );
      if (inserted.rows[0]) records.push(mapCommission(inserted.rows[0]));
    }

    for (const record of records) {
      await this.audit.recordWithClient(client, {
        action: 'commission.created',
        entityType: 'commission',
        entityId: record.id,
        metadata: { orderId: record.orderId, level: record.level, amount: record.commissionAmount },
      });
      if (this.notifications) {
        await this.notifications.createWithClient(client, {
          userId: record.beneficiaryUserId,
          type: 'commission.created',
          title: 'Commission created',
          body: `Commission ${record.id} is held until eligibility`,
          relatedEntityType: 'commission',
          relatedEntityId: record.id,
        });
      }
      await this.audit.recordWithClient(client, {
        action: 'commission.held',
        entityType: 'commission',
        entityId: record.id,
        metadata: { eligibleAt: record.eligibleAt.toISOString() },
      });
    }
    return records;
  }

  /** Intended for a future worker; it deliberately does not schedule itself. */
  async releaseEligibleCommissions(): Promise<CommissionRecord[]> {
    return this.database.transaction(async (client) => {
      const due = await client.query<{ id: string }>(
        `SELECT id FROM commissions
         WHERE status = 'HELD' AND eligible_at <= now()
         ORDER BY eligible_at, id FOR UPDATE SKIP LOCKED`,
      );
      const released: CommissionRecord[] = [];
      for (const row of due.rows) {
        const releasedCommission = await this.ledger.releaseHeldCommissionInTransaction(
          client,
          row.id,
        );
        if (!releasedCommission) continue;
        const record: CommissionRecord = releasedCommission;
        released.push(record);
        await this.audit.recordWithClient(client, {
          action: 'commission.eligible',
          entityType: 'commission',
          entityId: record.id,
          metadata: { eligibleAt: record.eligibleAt.toISOString() },
        });
        if (this.notifications) {
          await this.notifications.createWithClient(client, {
            userId: record.beneficiaryUserId,
            type: 'commission.eligible',
            title: 'Commission became eligible',
            body: `Commission ${record.id} is now eligible`,
            relatedEntityType: 'commission',
            relatedEntityId: record.id,
          });
        }
      }
      return released;
    });
  }

  async listForUser(
    userId: string,
    limit = 50,
    offset = 0,
  ): Promise<CommissionReadModel[]> {
    const page = pageArgs(limit, offset);
    const result = await this.database.query<CommissionReadRow>(
      `SELECT c.*, o.order_number, le.created_at AS ledger_created_at
       FROM commissions c
       JOIN orders o ON o.id = c.order_id
       LEFT JOIN ledger_entries le
         ON le.reference_type = 'COMMISSION' AND le.reference_id = c.id
       WHERE c.beneficiary_user_id = $1
       ORDER BY c.created_at DESC, c.id DESC
       LIMIT $2 OFFSET $3`,
      [userId, page.limit, page.offset],
    );
    return result.rows.map((row) => ({
      id: row.id,
      orderId: row.order_id,
      orderNumber: row.order_number,
      level: row.level,
      rate: row.rate,
      amount: row.commission_amount,
      eligibleBaseAmount: row.eligible_base_amount,
      currency: row.currency,
      status: row.status,
      createdAt: row.created_at,
      completedAt: row.completed_at,
      eligibleAt: row.eligible_at,
      ledgerCreatedAt: row.ledger_created_at,
    }));
  }

  private async loadSponsors(client: PoolClient, buyerId: string): Promise<Sponsor[]> {
    const result: Sponsor[] = [];
    const visited = new Set<string>([buyerId]);
    let currentId: string | null = buyerId;
    for (let level = 1; level <= 3 && currentId; level += 1) {
      const user: { rows: UserRow[] } = await client.query<UserRow>(
        'SELECT id, referred_by_user_id FROM users WHERE id = $1 FOR SHARE',
        [currentId],
      );
      const sponsorId: string | null = user.rows[0]?.referred_by_user_id ?? null;
      if (!sponsorId) break;
      if (visited.has(sponsorId)) throw new BadRequestException('Referral cycle detected');
      visited.add(sponsorId);
      result.push({ userId: sponsorId, level });
      currentId = sponsorId;
    }
    return result;
  }
}

type OrderRow = {
  id: string;
  user_id: string;
  status: string;
  subtotal: string;
  discount_amount: string;
  currency: string;
  completed_at: Date | null;
};
type UserRow = { id: string; referred_by_user_id: string | null };
type Sponsor = { userId: string; level: number };
type CommissionRow = {
  id: string;
  order_id: string;
  beneficiary_user_id: string;
  source_user_id: string;
  level: CommissionLevel;
  rate: string;
  eligible_base_amount: string;
  commission_amount: string;
  currency: 'YER';
  status: 'HELD' | 'ELIGIBLE' | 'REVERSED';
  created_at: Date;
  completed_at: Date;
  eligible_at: Date;
};
export interface CommissionReadModel {
  id: string;
  orderId: string;
  orderNumber: string;
  level: CommissionLevel;
  rate: string;
  amount: string;
  eligibleBaseAmount: string;
  currency: 'YER';
  status: 'HELD' | 'ELIGIBLE' | 'REVERSED';
  createdAt: Date;
  completedAt: Date;
  eligibleAt: Date;
  ledgerCreatedAt: Date | null;
}
type CommissionReadRow = CommissionRow & { order_number: string; ledger_created_at: Date | null };

function mapCommission(row: CommissionRow): CommissionRecord {
  return {
    id: row.id,
    orderId: row.order_id,
    beneficiaryUserId: row.beneficiary_user_id,
    sourceUserId: row.source_user_id,
    level: row.level,
    rate: row.rate,
    eligibleBaseAmount: row.eligible_base_amount,
    commissionAmount: row.commission_amount,
    currency: row.currency,
    status: row.status,
    completedAt: row.completed_at,
    eligibleAt: row.eligible_at,
  };
}
