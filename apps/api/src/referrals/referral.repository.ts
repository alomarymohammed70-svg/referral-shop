import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';

export type DownlineRow = {
  level: number;
  phone_number_e164: string;
  referral_code: string;
  status: string;
  created_at: Date;
};

export type DownlineSummaryRow = {
  total_count: number;
  level1_count: number;
  level2_count: number;
  level3_count: number;
};

const DOWNLINE_CTE = `
  WITH RECURSIVE downline AS (
    SELECT
      u.id,
      u.phone_number_e164,
      u.referral_code,
      u.status,
      u.created_at,
      1 AS level,
      ARRAY[$1::uuid, u.id] AS path
    FROM users u
    WHERE u.referred_by_user_id = $1

    UNION ALL

    SELECT
      u.id,
      u.phone_number_e164,
      u.referral_code,
      u.status,
      u.created_at,
      d.level + 1 AS level,
      d.path || u.id
    FROM users u
    INNER JOIN downline d ON u.referred_by_user_id = d.id
    WHERE d.level < 3
      AND NOT (u.id = ANY(d.path))
  )
`;

@Injectable()
export class ReferralRepository {
  constructor(private readonly database: DatabaseService) {}

  async getDownline(
    rootUserId: string,
    options: { level?: number; limit: number; offset: number },
  ): Promise<{ summary: DownlineSummaryRow; items: DownlineRow[] }> {
    const [summaryResult, itemsResult] = await Promise.all([
      this.database.query<DownlineSummaryRow>(
        `${DOWNLINE_CTE}
         SELECT
           COUNT(*)::int AS total_count,
           COUNT(*) FILTER (WHERE level = 1)::int AS level1_count,
           COUNT(*) FILTER (WHERE level = 2)::int AS level2_count,
           COUNT(*) FILTER (WHERE level = 3)::int AS level3_count
         FROM downline`,
        [rootUserId],
      ),
      this.database.query<DownlineRow>(
        `${DOWNLINE_CTE}
         SELECT level, phone_number_e164, referral_code, status, created_at
         FROM downline
         WHERE ($2::int IS NULL OR level = $2)
         ORDER BY level ASC, created_at DESC, id DESC
         LIMIT $3 OFFSET $4`,
        [rootUserId, options.level ?? null, options.limit, options.offset],
      ),
    ]);

    return {
      summary: summaryResult.rows[0] ?? {
        total_count: 0,
        level1_count: 0,
        level2_count: 0,
        level3_count: 0,
      },
      items: itemsResult.rows,
    };
  }
}
