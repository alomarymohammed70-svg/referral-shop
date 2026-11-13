import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { DatabaseService } from '../database/database.service.js';
import type {
  AuthenticatedUser,
  OtpPurpose,
  RoleKey,
  UserRecord,
  UserStatus,
} from './auth.types.js';

interface OtpRow {
  id: string;
  code_hash: string;
  expires_at: Date;
  attempts: number;
  max_attempts: number;
  resend_available_at: Date;
}

@Injectable()
export class AuthRepository {
  constructor(private readonly database: DatabaseService) {}

  async findUserByPhone(phoneNumberE164: string): Promise<UserRecord | undefined> {
    const result = await this.database.query<UserRecordRow>(
      'SELECT * FROM users WHERE phone_number_e164 = $1 LIMIT 1',
      [phoneNumberE164],
    );
    return result.rows[0] ? mapUser(result.rows[0]) : undefined;
  }

  async findUserById(id: string): Promise<AuthenticatedUser | undefined> {
    const result = await this.database.query<UserWithRolesRow>(
      `SELECT u.*, COALESCE(array_agg(ur.role_key) FILTER (WHERE ur.role_key IS NOT NULL), '{}') AS roles
       FROM users u LEFT JOIN user_roles ur ON ur.user_id = u.id
       WHERE u.id = $1 GROUP BY u.id LIMIT 1`,
      [id],
    );
    return result.rows[0] ? mapAuthenticatedUser(result.rows[0]) : undefined;
  }

  async findUserByReferralCode(code: string, client?: PoolClient): Promise<UserRecord | undefined> {
    const result = client
      ? await client.query<UserRecordRow>('SELECT * FROM users WHERE referral_code = $1 LIMIT 1', [
          code,
        ])
      : await this.database.query<UserRecordRow>(
          'SELECT * FROM users WHERE referral_code = $1 LIMIT 1',
          [code],
        );
    return result.rows[0] ? mapUser(result.rows[0]) : undefined;
  }

  async insertUser(
    client: PoolClient,
    values: {
      phoneNumberE164: string;
      passwordHash: string;
      referralCode: string;
      referredByUserId: string | null;
    },
  ): Promise<UserRecord> {
    const result = await client.query<UserRecordRow>(
      `INSERT INTO users (phone_number_e164, phone_verified_at, password_hash, status, referral_code, referred_by_user_id)
       VALUES ($1, now(), $2, 'active', $3, $4) RETURNING *`,
      [values.phoneNumberE164, values.passwordHash, values.referralCode, values.referredByUserId],
    );
    const row = result.rows[0];
    if (!row) throw new Error('User insert returned no row');
    return mapUser(row);
  }

  async assignRole(client: PoolClient, userId: string, roleKey: RoleKey): Promise<void> {
    await client.query(
      'INSERT INTO user_roles (user_id, role_key) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [userId, roleKey],
    );
  }

  async getOtpRateState(
    phoneNumberE164: string,
    purpose: OtpPurpose,
  ): Promise<{ lastCreatedAt: Date | null; countSinceWindow: number }> {
    const result = await this.database.query<{
      last_created_at: Date | null;
      count_since_window: string;
    }>(
      `SELECT MAX(created_at) AS last_created_at,
              COUNT(*) FILTER (WHERE created_at >= now() - interval '15 minutes') AS count_since_window
       FROM otp_challenges WHERE phone_number_e164 = $1 AND purpose = $2`,
      [phoneNumberE164, purpose],
    );
    const row = result.rows[0];
    return {
      lastCreatedAt: row?.last_created_at ?? null,
      countSinceWindow: Number(row?.count_since_window ?? 0),
    };
  }

  async supersedeActiveOtps(
    phoneNumberE164: string,
    purpose: OtpPurpose,
    client?: PoolClient,
  ): Promise<void> {
    const sql = `UPDATE otp_challenges SET superseded_at = now()
      WHERE phone_number_e164 = $1 AND purpose = $2 AND consumed_at IS NULL AND superseded_at IS NULL`;
    if (client) await client.query(sql, [phoneNumberE164, purpose]);
    else await this.database.query(sql, [phoneNumberE164, purpose]);
  }

  async createOtp(
    values: {
      phoneNumberE164: string;
      purpose: OtpPurpose;
      codeHash: string;
      expiresAt: Date;
      resendAvailableAt: Date;
    },
    client?: PoolClient,
  ): Promise<void> {
    const sql = `INSERT INTO otp_challenges
      (phone_number_e164, purpose, code_hash, expires_at, max_attempts, resend_available_at)
      VALUES ($1, $2, $3, $4, 5, $5)`;
    const params = [
      values.phoneNumberE164,
      values.purpose,
      values.codeHash,
      values.expiresAt,
      values.resendAvailableAt,
    ];
    if (client) await client.query(sql, params);
    else await this.database.query(sql, params);
  }

  async getActiveOtpForUpdate(
    client: PoolClient,
    phoneNumberE164: string,
    purpose: OtpPurpose,
  ): Promise<OtpRow | undefined> {
    const result = await client.query<OtpRow>(
      `SELECT id, code_hash, expires_at, attempts, max_attempts, resend_available_at
       FROM otp_challenges
       WHERE phone_number_e164 = $1 AND purpose = $2 AND consumed_at IS NULL AND superseded_at IS NULL
       ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
      [phoneNumberE164, purpose],
    );
    return result.rows[0];
  }

  async incrementOtpAttempts(client: PoolClient, id: string): Promise<void> {
    await client.query('UPDATE otp_challenges SET attempts = attempts + 1 WHERE id = $1', [id]);
  }

  async consumeOtp(client: PoolClient, id: string): Promise<void> {
    await client.query(
      'UPDATE otp_challenges SET verified_at = now(), consumed_at = now() WHERE id = $1',
      [id],
    );
  }

  async createSession(values: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
    ipAddress?: string | undefined;
    userAgent?: string | undefined;
  }): Promise<void> {
    await this.database.query(
      `INSERT INTO sessions (user_id, token_hash, expires_at, ip_address, user_agent)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        values.userId,
        values.tokenHash,
        values.expiresAt,
        values.ipAddress ?? null,
        values.userAgent ?? null,
      ],
    );
  }

  async findSessionUser(
    tokenHash: string,
  ): Promise<{ sessionId: string; user: AuthenticatedUser } | undefined> {
    const result = await this.database.query<SessionRow>(
      `SELECT s.id AS session_id, s.expires_at, s.revoked_at, u.*, COALESCE(array_agg(ur.role_key) FILTER (WHERE ur.role_key IS NOT NULL), '{}') AS roles
       FROM sessions s JOIN users u ON u.id = s.user_id
       LEFT JOIN user_roles ur ON ur.user_id = u.id
       WHERE s.token_hash = $1 GROUP BY s.id, u.id LIMIT 1`,
      [tokenHash],
    );
    const row = result.rows[0];
    if (!row || row.revoked_at || new Date(row.expires_at) <= new Date() || row.status !== 'active')
      return undefined;
    await this.database.query('UPDATE sessions SET last_seen_at = now() WHERE id = $1', [
      row.session_id,
    ]);
    return { sessionId: row.session_id, user: mapAuthenticatedUser(row) };
  }

  async revokeSession(tokenHash: string): Promise<void> {
    await this.database.query(
      'UPDATE sessions SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL',
      [tokenHash],
    );
  }

  async insertAudit(
    values: {
      actorUserId?: string | undefined;
      action: string;
      entityType: string;
      entityId: string;
      metadata?: Record<string, unknown> | undefined;
      ipAddress?: string | undefined;
      requestId?: string | undefined;
    },
    client?: PoolClient,
  ): Promise<void> {
    const sql = `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, metadata, ip_address, request_id)
      VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7)`;
    const params = [
      values.actorUserId ?? null,
      values.action,
      values.entityType,
      values.entityId,
      JSON.stringify(values.metadata ?? {}),
      values.ipAddress ?? null,
      values.requestId ?? null,
    ];
    if (client) await client.query(sql, params);
    else await this.database.query(sql, params);
  }

  async hasPermission(userId: string, permissionKey: string): Promise<boolean> {
    const result = await this.database.query<{ allowed: boolean }>(
      `SELECT EXISTS (
        SELECT 1 FROM user_roles ur JOIN role_permissions rp ON rp.role_key = ur.role_key
        WHERE ur.user_id = $1 AND rp.permission_key = $2
      ) AS allowed`,
      [userId, permissionKey],
    );
    return result.rows[0]?.allowed === true;
  }
}

type UserRecordRow = {
  id: string;
  phone_number_e164: string;
  phone_verified_at: Date | null;
  password_hash: string;
  status: UserStatus;
  referral_code: string;
  referred_by_user_id: string | null;
  created_at: Date;
  updated_at: Date;
};

type UserWithRolesRow = UserRecordRow & { roles: RoleKey[] };
type SessionRow = UserWithRolesRow & {
  session_id: string;
  expires_at: Date;
  revoked_at: Date | null;
};

function mapUser(row: UserRecordRow): UserRecord {
  return {
    id: row.id,
    phoneNumberE164: row.phone_number_e164,
    phoneVerifiedAt: row.phone_verified_at,
    passwordHash: row.password_hash,
    status: row.status,
    referralCode: row.referral_code,
    referredByUserId: row.referred_by_user_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapAuthenticatedUser(row: UserWithRolesRow): AuthenticatedUser {
  return {
    id: row.id,
    phoneNumberE164: row.phone_number_e164,
    phoneVerifiedAt: row.phone_verified_at,
    status: row.status,
    referralCode: row.referral_code,
    referredByUserId: row.referred_by_user_id,
    roles: row.roles ?? [],
  };
}
