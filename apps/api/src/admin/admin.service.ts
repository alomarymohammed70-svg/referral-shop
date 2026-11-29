import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { PoolClient } from 'pg';
import { AuditService } from '../audit/audit.service.js';
import type { AuthenticatedUser, RequestContext, RoleKey } from '../auth/auth.types.js';
import { decimalToCents } from '../commissions/commission.policy.js';
import { DatabaseService } from '../database/database.service.js';
import { ALLOWED_ROLES } from './admin.dto.js';
import { pageArgs } from './pagination.js';

@Injectable()
export class AdminService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async dashboard(user: AuthenticatedUser) {
    const counts = await this.db.query<{
      users: string;
      products: string;
      pending: string;
      approved: string;
      completed: string;
      rejected: string;
      withdrawals: string;
      withdrawal_amount: string;
      commissions: string;
    }>(
      `SELECT (SELECT count(*) FROM users) users,
       (SELECT count(*) FROM products WHERE status = 'active') products,
       (SELECT count(*) FROM orders WHERE status = 'PENDING') pending,
       (SELECT count(*) FROM orders WHERE status = 'APPROVED') approved,
       (SELECT count(*) FROM orders WHERE status = 'COMPLETED') completed,
       (SELECT count(*) FROM orders WHERE status = 'REJECTED') rejected,
       (SELECT count(*) FROM withdrawals WHERE status IN ('PENDING','APPROVED')) withdrawals,
       (SELECT COALESCE(sum(amount),0) FROM withdrawals WHERE status IN ('PENDING','APPROVED')) withdrawal_amount,
       (SELECT COALESCE(sum(commission_amount),0) FROM commissions) commissions`,
    );
    const canViewAudit = user.roles.some((role) =>
      ['system_manager', 'system_owner'].includes(role),
    );
    const recent = canViewAudit
      ? await this.db.query(
          `SELECT id, action, entity_type, entity_id, created_at, metadata FROM audit_logs ORDER BY created_at DESC LIMIT 12`,
        )
      : { rows: [] };
    const metrics = { ...counts.rows[0] };
    if (
      !user.roles.some((role) =>
        ['finance_employee', 'system_manager', 'system_owner'].includes(role),
      )
    ) {
      delete metrics.withdrawals;
      delete metrics.withdrawal_amount;
      delete metrics.commissions;
    }
    return { scope: user.roles, metrics, recent: recent.rows };
  }

  async listUsers(search?: string, limit = 50, offset = 0) {
    const term = search?.trim() || null;
    const page = pageArgs(limit, offset);
    const result = await this.db.query(
      `SELECT u.id, u.phone_number_e164, u.status, u.referral_code, u.referred_by_user_id, u.created_at,
        sponsor.referral_code AS sponsor_referral_code,
        (SELECT count(*) FROM users child WHERE child.referred_by_user_id = u.id) AS referral_count,
        COALESCE(array_agg(ur.role_key) FILTER (WHERE ur.role_key IS NOT NULL), '{}') AS roles
       FROM users u LEFT JOIN users sponsor ON sponsor.id = u.referred_by_user_id
       LEFT JOIN user_roles ur ON ur.user_id = u.id
       WHERE ($1::text IS NULL OR u.phone_number_e164 ILIKE '%' || $1 || '%' OR u.referral_code ILIKE '%' || $1 || '%')
       GROUP BY u.id, sponsor.referral_code ORDER BY u.created_at DESC, u.id DESC LIMIT $2 OFFSET $3`,
      [term, page.limit, page.offset],
    );
    return {
      items: result.rows,
      limit: page.limit,
      offset: page.offset,
      hasMore: result.rows.length === page.limit,
    };
  }

  async userProfile(id: string) {
    const user = await this.db.query(
      `SELECT u.id, u.phone_number_e164, u.status, u.referral_code, u.referred_by_user_id, u.created_at, u.updated_at,
        COALESCE(array_agg(ur.role_key) FILTER (WHERE ur.role_key IS NOT NULL), '{}') AS roles
       FROM users u
       LEFT JOIN user_roles ur ON ur.user_id = u.id
       WHERE u.id = $1
       GROUP BY u.id`,
      [id],
    );
    if (!user.rows[0]) throw new NotFoundException('User not found');
    const [children, orders, commissions, wallet, withdrawals, audit] = await Promise.all([
      this.db.query(
        `SELECT id, phone_number_e164, status, referral_code, created_at FROM users WHERE referred_by_user_id = $1 ORDER BY created_at`,
        [id],
      ),
      this.db.query(
        `SELECT id, order_number, status, total_amount, currency, created_at FROM orders WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100`,
        [id],
      ),
      this.db.query(
        `SELECT id, order_id, source_user_id, level, rate, eligible_base_amount, commission_amount, status, eligible_at, completed_at, reversed_at FROM commissions WHERE beneficiary_user_id = $1 ORDER BY created_at DESC LIMIT 100`,
        [id],
      ),
      this.db.query(
        `SELECT user_id, currency, available_balance, updated_at FROM wallet_accounts WHERE user_id = $1`,
        [id],
      ),
      this.db.query(
        `SELECT id, withdrawal_number, amount, fee, net_amount, method, status, created_at, transferred_at FROM withdrawals WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100`,
        [id],
      ),
      this.db.query(
        `SELECT id, action, entity_type, entity_id, metadata, created_at FROM audit_logs WHERE actor_user_id = $1 OR entity_id = $1::text ORDER BY created_at DESC LIMIT 100`,
        [id],
      ),
    ]);
    return {
      user: user.rows[0],
      referrals: children.rows,
      orders: orders.rows,
      commissions: commissions.rows,
      wallet: wallet.rows[0] ?? null,
      withdrawals: withdrawals.rows,
      audit: audit.rows,
    };
  }

  async setUserStatus(
    id: string,
    status: 'active' | 'suspended',
    reason: string,
    actor: AuthenticatedUser,
    context: RequestContext,
  ) {
    if (reason.trim().length < 5) throw new BadRequestException('A reason is required');
    if (id === actor.id) throw new ConflictException('You cannot change your own account status');
    const result = await this.db.transaction(async (client) => {
      const targetRolesResult = await client.query<{ role_key: string }>(
        `SELECT ur.role_key
         FROM users u
         LEFT JOIN user_roles ur ON ur.user_id = u.id
         WHERE u.id = $1
         FOR UPDATE OF u`,
        [id],
      );
      const targetIsSystemOwner = targetRolesResult.rows.some(
        (row) => row.role_key === 'system_owner',
      );
      if (targetIsSystemOwner && !actor.roles.includes('system_owner')) {
        throw new ForbiddenException(
          'Only system_owner can modify the status of a system_owner account',
        );
      }

      const updated = await client.query(
        `UPDATE users SET status = $2, updated_at = now() WHERE id = $1 RETURNING id, status`,
        [id, status],
      );
      if (!updated.rows[0]) throw new NotFoundException('User not found');
      if (status === 'suspended') {
        await client.query(
          `UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`,
          [id],
        );
      }
      await this.audit.recordWithClient(client, {
        actorUserId: actor.id,
        action: `user.${status === 'active' ? 'activated' : 'deactivated'}`,
        entityType: 'user',
        entityId: id,
        metadata: { reason },
        ...context,
      });
      return updated.rows[0];
    });
    return result;
  }

  async assignRole(
    targetUserId: string,
    role: string,
    reason: string | undefined,
    actor: AuthenticatedUser,
    context: RequestContext,
  ) {
    if (!actor.roles.includes('system_owner')) {
      throw new ForbiddenException('Only system_owner can assign roles');
    }
    if (!(ALLOWED_ROLES as readonly string[]).includes(role)) {
      throw new BadRequestException('Invalid role');
    }
    const validRole = role as RoleKey;
    const trimmedReason = reason?.trim() || undefined;

    return this.db.transaction(async (client) => {
      const targetUser = await client.query<{ id: string }>(
        `SELECT id FROM users WHERE id = $1 FOR UPDATE`,
        [targetUserId],
      );
      if (!targetUser.rows[0]) throw new NotFoundException('User not found');

      const current = await client.query<{ role_key: RoleKey }>(
        `SELECT role_key FROM user_roles WHERE user_id = $1 ORDER BY role_key FOR UPDATE`,
        [targetUserId],
      );
      const before = current.rows.map((r) => r.role_key);
      if (before.includes(validRole)) {
        return { userId: targetUserId, role: validRole, roles: before, changed: false };
      }

      await client.query(
        `INSERT INTO user_roles (user_id, role_key, assigned_by_user_id)
         VALUES ($1, $2, $3)
         ON CONFLICT (user_id, role_key) DO NOTHING`,
        [targetUserId, validRole, actor.id],
      );
      const after = [...before, validRole].sort();
      await this.audit.recordWithClient(client, {
        actorUserId: actor.id,
        action: 'user.role_assigned',
        entityType: 'user',
        entityId: targetUserId,
        metadata: {
          role: validRole,
          before,
          after,
          ...(trimmedReason ? { reason: trimmedReason } : {}),
        },
        ...context,
      });
      return { userId: targetUserId, role: validRole, roles: after, changed: true };
    });
  }

  async removeRole(
    targetUserId: string,
    role: string,
    actor: AuthenticatedUser,
    context: RequestContext,
  ) {
    if (!actor.roles.includes('system_owner')) {
      throw new ForbiddenException('Only system_owner can remove roles');
    }
    if (!(ALLOWED_ROLES as readonly string[]).includes(role)) {
      throw new BadRequestException('Invalid role');
    }
    const validRole = role as RoleKey;

    return this.db.transaction(async (client) => {
      const targetUser = await client.query<{ id: string }>(
        `SELECT id FROM users WHERE id = $1 FOR UPDATE`,
        [targetUserId],
      );
      if (!targetUser.rows[0]) throw new NotFoundException('User not found');

      const current = await client.query<{ role_key: RoleKey }>(
        `SELECT role_key FROM user_roles WHERE user_id = $1 ORDER BY role_key FOR UPDATE`,
        [targetUserId],
      );
      const before = current.rows.map((r) => r.role_key);
      if (!before.includes(validRole)) {
        return { userId: targetUserId, role: validRole, roles: before, changed: false };
      }

      if (validRole === 'system_owner') {
        const owners = await client.query<{ user_id: string }>(
          `SELECT user_id FROM user_roles WHERE role_key = 'system_owner' FOR UPDATE`,
        );
        if (owners.rows.length <= 1) {
          throw new ConflictException('Cannot remove the last system_owner');
        }
      }

      await client.query(`DELETE FROM user_roles WHERE user_id = $1 AND role_key = $2`, [
        targetUserId,
        validRole,
      ]);
      const after = before.filter((r) => r !== validRole);
      await this.audit.recordWithClient(client, {
        actorUserId: actor.id,
        action: 'user.role_removed',
        entityType: 'user',
        entityId: targetUserId,
        metadata: {
          role: validRole,
          before,
          after,
        },
        ...context,
      });
      return { userId: targetUserId, role: validRole, roles: after, changed: true };
    });
  }

  listOrders(limit = 50, offset = 0) {
    const page = pageArgs(limit, offset);
    return this.db
      .query(
        `SELECT o.*, u.phone_number_e164 FROM orders o JOIN users u ON u.id = o.user_id ORDER BY o.created_at DESC LIMIT $1 OFFSET $2`,
        [page.limit, page.offset],
      )
      .then((r) => ({
        items: r.rows,
        limit: page.limit,
        offset: page.offset,
        hasMore: r.rows.length === page.limit,
      }));
  }
  listCommissions(limit = 50, offset = 0) {
    const page = pageArgs(limit, offset);
    return this.db
      .query(
        `SELECT c.*, b.phone_number_e164 AS beneficiary_phone, s.phone_number_e164 AS source_phone FROM commissions c JOIN users b ON b.id = c.beneficiary_user_id JOIN users s ON s.id = c.source_user_id ORDER BY c.created_at DESC, c.id DESC LIMIT $1 OFFSET $2`,
        [page.limit, page.offset],
      )
      .then((r) => ({
        items: r.rows,
        limit: page.limit,
        offset: page.offset,
        hasMore: r.rows.length === page.limit,
      }));
  }
  listWithdrawals(limit = 50, offset = 0) {
    const page = pageArgs(limit, offset);
    return this.db
      .query(
        `SELECT w.*, u.phone_number_e164 FROM withdrawals w JOIN users u ON u.id = w.user_id ORDER BY w.created_at DESC LIMIT $1 OFFSET $2`,
        [page.limit, page.offset],
      )
      .then((r) => ({
        items: r.rows,
        limit: page.limit,
        offset: page.offset,
        hasMore: r.rows.length === page.limit,
      }));
  }

  async wallets(limit = 50, offset = 0) {
    const page = pageArgs(limit, offset);
    const result = await this.db.query(
      `SELECT wa.*, u.phone_number_e164 FROM wallet_accounts wa JOIN users u ON u.id = wa.user_id ORDER BY wa.updated_at DESC, wa.user_id DESC LIMIT $1 OFFSET $2`,
      [page.limit, page.offset],
    );
    return {
      items: result.rows,
      limit: page.limit,
      offset: page.offset,
      hasMore: result.rows.length === page.limit,
    };
  }
  async walletLedger(userId: string) {
    const result = await this.db.query(
      `SELECT * FROM ledger_entries WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT 500`,
      [userId],
    );
    return result.rows;
  }

  listAdjustments(limit = 50, offset = 0) {
    const page = pageArgs(limit, offset);
    return this.db
      .query(
        `SELECT la.*,
                u.phone_number_e164 AS user_phone,
                cu.phone_number_e164 AS creator_phone,
                au.phone_number_e164 AS approver_phone,
                ru.phone_number_e164 AS rejector_phone
         FROM ledger_adjustments la
         LEFT JOIN users u ON u.id = la.user_id
         LEFT JOIN users cu ON cu.id = la.created_by
         LEFT JOIN users au ON au.id = la.approved_by
         LEFT JOIN users ru ON ru.id = la.rejected_by
         ORDER BY la.created_at DESC, la.id DESC
         LIMIT $1 OFFSET $2`,
        [page.limit, page.offset],
      )
      .then((r) => ({
        items: r.rows,
        limit: page.limit,
        offset: page.offset,
        hasMore: r.rows.length === page.limit,
      }));
  }

  auditLogs(filters: { actor?: string; action?: string; entity?: string }, limit = 50, offset = 0) {
    const page = pageArgs(limit, offset);
    return this.db
      .query(
        `SELECT al.*, u.phone_number_e164, COALESCE(array_agg(ur.role_key) FILTER (WHERE ur.role_key IS NOT NULL), '{}') roles
      FROM audit_logs al LEFT JOIN users u ON u.id = al.actor_user_id LEFT JOIN user_roles ur ON ur.user_id = al.actor_user_id
      WHERE ($1::uuid IS NULL OR al.actor_user_id = $1) AND ($2::text IS NULL OR al.action ILIKE '%' || $2 || '%')
        AND ($3::text IS NULL OR al.entity_type = $3) GROUP BY al.id, u.phone_number_e164 ORDER BY al.created_at DESC, al.id DESC LIMIT $4 OFFSET $5`,
        [
          filters.actor || null,
          filters.action || null,
          filters.entity || null,
          page.limit,
          page.offset,
        ],
      )
      .then((r) => ({
        items: r.rows,
        limit: page.limit,
        offset: page.offset,
        hasMore: r.rows.length === page.limit,
      }));
  }

  async createAdjustment(
    dto: { userId: string; amount: string; direction: 'CREDIT' | 'DEBIT'; reason: string },
    actor: AuthenticatedUser,
    context: RequestContext,
    idempotencyKey?: string,
  ) {
    const trimmedReason = dto.reason.trim();
    if (trimmedReason.length < 10)
      throw new BadRequestException('Reason must be at least 10 characters');
    const key = normalizeIdempotencyKey(idempotencyKey);
    const fingerprint = hashAdjustmentPayload({
      action: 'create',
      userId: dto.userId,
      amount: dto.amount,
      direction: dto.direction,
      reason: trimmedReason,
    });
    try {
      return await this.db.transaction(async (client) => {
        const existing = await client.query<{
          id: string;
          create_request_fingerprint: string | null;
        }>(
          `SELECT id, create_request_fingerprint
           FROM ledger_adjustments
           WHERE created_by = $1 AND create_idempotency_key = $2
           FOR UPDATE`,
          [actor.id, key],
        );
        if (existing.rows[0]) {
          if (existing.rows[0].create_request_fingerprint !== fingerprint) {
            throw new ConflictException('Idempotency key was reused with a different payload');
          }
          return { id: existing.rows[0].id };
        }
        const created = await client.query<{ id: string }>(
          `INSERT INTO ledger_adjustments
             (user_id, amount, direction, reason, created_by, create_idempotency_key, create_request_fingerprint)
           VALUES ($1, $2::numeric, $3, $4, $5, $6, $7)
           RETURNING id`,
          [dto.userId, dto.amount, dto.direction, trimmedReason, actor.id, key, fingerprint],
        );
        const adjustmentId = created.rows[0]?.id;
        if (!adjustmentId) throw new ConflictException('Adjustment was not created');
        await this.audit.recordWithClient(client, {
          actorUserId: actor.id,
          action: 'ledger_adjustment.created',
          entityType: 'ledger_adjustment',
          entityId: adjustmentId,
          metadata: { direction: dto.direction, amount: dto.amount },
          ...context,
        });
        return { id: adjustmentId };
      });
    } catch (error) {
      if ((error as { code?: string } | null)?.code === '23505') {
        throw new ConflictException('Idempotency key was reused');
      }
      throw error;
    }
  }

  async approveAdjustment(
    id: string,
    actor: AuthenticatedUser,
    context: RequestContext,
    idempotencyKey?: string,
  ) {
    const key = normalizeIdempotencyKey(idempotencyKey);
    const fingerprint = hashAdjustmentPayload({ action: 'approve', id });
    try {
      return await this.db.transaction(async (client) => {
        const current = await client.query(
          `SELECT * FROM ledger_adjustments WHERE id = $1 FOR UPDATE`,
          [id],
        );
        const adjustment = current.rows[0];
        if (!adjustment) throw new NotFoundException('Adjustment not found');
        if (adjustment.status === 'APPLIED') {
          if (
            adjustment.decision_idempotency_key === key &&
            adjustment.decision_request_fingerprint === fingerprint
          ) {
            return adjustment;
          }
          throw new ConflictException('Adjustment is not pending');
        }
        if (adjustment.status !== 'PENDING') throw new ConflictException('Adjustment is not pending');
        if (adjustment.created_by === actor.id)
          throw new ConflictException('Creator cannot approve adjustment');
        const reusedElsewhere = await client.query<{ id: string }>(
          `SELECT id FROM ledger_adjustments
           WHERE decision_idempotency_key = $1 AND id <> $2
           LIMIT 1`,
          [key, id],
        );
        if (reusedElsewhere.rows[0]) {
          throw new ConflictException('Idempotency key was already used for another adjustment');
        }
        const wallet = await client.query<{ available_balance: string }>(
          'SELECT available_balance FROM wallet_accounts WHERE user_id = $1 FOR UPDATE',
          [adjustment.user_id],
        );
        const walletRow = wallet.rows[0];
        if (!walletRow) throw new ConflictException('Wallet account not found');
        const derived = await client.query<{ balance: string }>(
          `SELECT COALESCE(SUM(CASE WHEN direction = 'CREDIT' THEN amount ELSE -amount END), 0)::numeric AS balance
           FROM ledger_entries WHERE user_id = $1 AND currency = 'YER'`,
          [adjustment.user_id],
        );
        if (
          decimalToCents(walletRow.available_balance) !==
          decimalToCents(derived.rows[0]?.balance ?? '0')
        ) {
          throw new ConflictException('Wallet reconciliation mismatch');
        }
        if (
          adjustment.direction === 'DEBIT' &&
          decimalToCents(walletRow.available_balance) < decimalToCents(adjustment.amount)
        ) {
          throw new ConflictException('Insufficient authoritative ledger balance');
        }
        const entry = await client.query(
          `INSERT INTO ledger_entries (user_id, entry_type, direction, amount, currency, reference_type, reference_id, adjustment_id, description)
          VALUES ($1, 'ADJUSTMENT', $2, $3, 'YER', 'ADJUSTMENT', $4, $4, $5) RETURNING id`,
          [
            adjustment.user_id,
            adjustment.direction,
            adjustment.amount,
            adjustment.id,
            `Approved ledger adjustment: ${adjustment.reason}`,
          ],
        );
        const updated = await client.query(
          `UPDATE ledger_adjustments
           SET status = 'APPLIED', approved_by = $2, approved_at = now(), ledger_entry_id = $3,
               decision_idempotency_key = $4, decision_request_fingerprint = $5
           WHERE id = $1 AND status = 'PENDING'
           RETURNING *`,
          [id, actor.id, entry.rows[0].id, key, fingerprint],
        );
        const projection = await client.query(
          `UPDATE wallet_accounts SET available_balance = available_balance ${adjustment.direction === 'CREDIT' ? '+' : '-'} $2::numeric, updated_at = now() WHERE user_id = $1 AND (available_balance ${adjustment.direction === 'CREDIT' ? '>= 0' : '>= $2::numeric'}) RETURNING user_id`,
          [adjustment.user_id, adjustment.amount],
        );
        if (!projection.rows[0])
          throw new ConflictException('Wallet account not found or insufficient balance');
        await this.audit.recordWithClient(client, {
          actorUserId: actor.id,
          action: 'ledger_adjustment.approved',
          entityType: 'ledger_adjustment',
          entityId: id,
          metadata: { ledgerEntryId: entry.rows[0].id },
          ...context,
        });
        return updated.rows[0];
      });
    } catch (error) {
      if ((error as { code?: string } | null)?.code === '23505') {
        throw new ConflictException('Idempotency key was already used');
      }
      throw error;
    }
  }

  async rejectAdjustment(
    id: string,
    reason: string,
    actor: AuthenticatedUser,
    context: RequestContext,
    idempotencyKey?: string,
  ) {
    const trimmedReason = reason.trim();
    if (trimmedReason.length < 5) {
      throw new BadRequestException('Rejection reason must be at least 5 characters');
    }
    const key = normalizeIdempotencyKey(idempotencyKey);
    const fingerprint = hashAdjustmentPayload({ action: 'reject', id, reason: trimmedReason });
    try {
      return await this.db.transaction(async (client) => {
        const current = await client.query(
          `SELECT * FROM ledger_adjustments WHERE id = $1 FOR UPDATE`,
          [id],
        );
        const adjustment = current.rows[0];
        if (!adjustment) throw new NotFoundException('Adjustment not found');
        if (adjustment.status === 'REJECTED') {
          if (
            adjustment.decision_idempotency_key === key &&
            adjustment.decision_request_fingerprint === fingerprint
          ) {
            return adjustment;
          }
          throw new ConflictException('Adjustment is not pending');
        }
        if (adjustment.status !== 'PENDING') throw new ConflictException('Adjustment is not pending');
        if (adjustment.created_by === actor.id)
          throw new ConflictException('Creator cannot reject adjustment');
        const reusedElsewhere = await client.query<{ id: string }>(
          `SELECT id FROM ledger_adjustments
           WHERE decision_idempotency_key = $1 AND id <> $2
           LIMIT 1`,
          [key, id],
        );
        if (reusedElsewhere.rows[0]) {
          throw new ConflictException('Idempotency key was already used for another adjustment');
        }
        const updated = await client.query(
          `UPDATE ledger_adjustments
           SET status = 'REJECTED', rejected_by = $2, rejected_at = now(), rejection_reason = $3,
               decision_idempotency_key = $4, decision_request_fingerprint = $5
           WHERE id = $1 AND status = 'PENDING'
           RETURNING *`,
          [id, actor.id, trimmedReason, key, fingerprint],
        );
        await this.audit.recordWithClient(client, {
          actorUserId: actor.id,
          action: 'ledger_adjustment.rejected',
          entityType: 'ledger_adjustment',
          entityId: id,
          metadata: { reason: trimmedReason },
          ...context,
        });
        return updated.rows[0];
      });
    } catch (error) {
      if ((error as { code?: string } | null)?.code === '23505') {
        throw new ConflictException('Idempotency key was already used');
      }
      throw error;
    }
  }

  async createNotification(
    userId: string,
    type: string,
    title: string,
    body: string,
    relatedEntityType?: string,
    relatedEntityId?: string,
  ) {
    const result = await this.db.query(
      `INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [userId, type, title, body, relatedEntityType ?? null, relatedEntityId ?? null],
    );
    return result.rows[0];
  }
  notifications(userId: string, limit = 50, offset = 0) {
    const page = pageArgs(limit, offset);
    return this.db
      .query(
        `SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
        [userId, page.limit, page.offset],
      )
      .then((r) => ({
        items: r.rows,
        limit: page.limit,
        offset: page.offset,
        hasMore: r.rows.length === page.limit,
      }));
  }
  async readNotification(userId: string, id: string) {
    const r = await this.db.query(
      `UPDATE notifications SET is_read = true, read_at = now() WHERE id = $1 AND user_id = $2 RETURNING *`,
      [id, userId],
    );
    if (!r.rows[0]) throw new NotFoundException('Notification not found');
    await this.audit.record({
      actorUserId: userId,
      action: 'notification.read',
      entityType: 'notification',
      entityId: id,
    });
    return r.rows[0];
  }
  readAllNotifications(userId: string) {
    return this.db
      .query(
        `UPDATE notifications SET is_read = true, read_at = COALESCE(read_at, now()) WHERE user_id = $1 AND is_read = false`,
        [userId],
      )
      .then(async () => {
        await this.audit.record({
          actorUserId: userId,
          action: 'notification.read_all',
          entityType: 'notification',
          entityId: userId,
        });
        return { success: true };
      });
  }
}

function normalizeIdempotencyKey(value: string | undefined): string {
  const key = value?.trim();
  if (!key || key.length > 128) {
    throw new BadRequestException('A valid Idempotency-Key is required');
  }
  return key;
}

function hashAdjustmentPayload(value: Record<string, unknown>): string {
  const sorted = Object.fromEntries(
    Object.entries(value).sort(([a], [b]) => a.localeCompare(b)),
  );
  return createHash('sha256').update(JSON.stringify(sorted)).digest('hex');
}
