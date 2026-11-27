import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DatabaseService } from '../src/database/database.service.js';
import { ReferralRepository } from '../src/referrals/referral.repository.js';
import { ReferralService } from '../src/referrals/referral.service.js';

const enabled =
  process.env.RUN_POSTGRES_INTEGRATION === 'true' && Boolean(process.env.DATABASE_URL);
const suite = enabled ? describe : describe.skip;
const pool = enabled ? new Pool({ connectionString: process.env.DATABASE_URL }) : undefined;

let database: DatabaseService;
let referrals: ReferralService;

let userAId: string;
let userBId: string;
let userCId: string;
let userDId: string;
let userEId: string;
let unrelatedUserId: string;

const createdUserIds: string[] = [];

suite('referral downline PostgreSQL integration', () => {
  beforeAll(async () => {
    database = new DatabaseService({
      get: <T>(key: string, fallback?: T) => {
        if (key === 'DATABASE_URL') return process.env.DATABASE_URL as T;
        if (key === 'NODE_ENV') return 'test' as T;
        if (key === 'DATABASE_SSL') return 'false' as T;
        return fallback as T;
      },
    } as any);
    referrals = new ReferralService(new ReferralRepository(database));

    const client = await pool!.connect();
    try {
      await client.query('BEGIN');

      const insertUser = async (
        phoneSuffix: string,
        code: string,
        referredBy: string | null = null,
      ) => {
        const id = randomUUID();
        createdUserIds.push(id);
        await client.query(
          `INSERT INTO users (id, phone_number_e164, phone_verified_at, password_hash, status, referral_code, referred_by_user_id)
           VALUES ($1, $2, now(), 'hash', 'active', $3, $4)`,
          [id, `+9677010${phoneSuffix}`, code, referredBy],
        );
        return id;
      };

      const suffixBase = String(Math.floor(1000 + Math.random() * 8999));
      userAId = await insertUser(`${suffixBase}01`, `REFA_${suffixBase}`, null);
      userBId = await insertUser(`${suffixBase}02`, `REFB_${suffixBase}`, userAId);
      userCId = await insertUser(`${suffixBase}03`, `REFC_${suffixBase}`, userBId);
      userDId = await insertUser(`${suffixBase}04`, `REFD_${suffixBase}`, userCId);
      userEId = await insertUser(`${suffixBase}05`, `REFE_${suffixBase}`, userDId);
      unrelatedUserId = await insertUser(`${suffixBase}06`, `REFU_${suffixBase}`, null);

      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  });

  afterAll(async () => {
    if (pool && createdUserIds.length > 0) {
      // Delete from leaves up due to ON DELETE RESTRICT on referred_by_user_id
      for (const id of [...createdUserIds].reverse()) {
        await pool.query('DELETE FROM users WHERE id = $1', [id]);
      }
    }
    await database?.onModuleDestroy();
    await pool?.end();
  });

  it('returns levels 1..3 for user A, excludes level 4 (E) and unrelated users, and masks phones', async () => {
    const res = await referrals.getDownlineForUser(userAId, {});

    expect(res.summary).toEqual({
      totalCount: 3,
      level1Count: 1,
      level2Count: 1,
      level3Count: 1,
    });

    expect(res.items).toHaveLength(3);
    expect(res.items.map((i) => ({ level: i.level, code: i.referralCode.slice(0, 4) }))).toEqual([
      { level: 1, code: 'REFB' },
      { level: 2, code: 'REFC' },
      { level: 3, code: 'REFD' },
    ]);

    for (const item of res.items) {
      expect(item.maskedPhone).toMatch(/^\+96770\*\*\*\*\d{2}$/);
    }

    const serialized = JSON.stringify(res);
    expect(serialized).not.toContain('REFE_');
    expect(serialized).not.toContain('REFU_');
    expect(serialized).not.toContain(userBId);
    expect(serialized).not.toContain(userEId);
    expect(serialized).not.toContain(unrelatedUserId);
  });

  it('supports level filter and pagination while preserving true summary', async () => {
    const level2Only = await referrals.getDownlineForUser(userAId, { level: 2 });
    expect(level2Only.summary).toEqual({
      totalCount: 3,
      level1Count: 1,
      level2Count: 1,
      level3Count: 1,
    });
    expect(level2Only.items).toHaveLength(1);
    expect(level2Only.items[0]?.level).toBe(2);
    expect(level2Only.items[0]?.referralCode.startsWith('REFC_')).toBe(true);

    const paged = await referrals.getDownlineForUser(userAId, { limit: 2, offset: 0 });
    expect(paged.items).toHaveLength(2);
    expect(paged.hasMore).toBe(true);

    const page2 = await referrals.getDownlineForUser(userAId, { limit: 2, offset: 2 });
    expect(page2.items).toHaveLength(1);
    expect(page2.hasMore).toBe(false);
  });
});
