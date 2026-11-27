import { Injectable } from '@nestjs/common';
import { pageArgs } from '../common/pagination.js';
import { ReferralRepository } from './referral.repository.js';

export interface DownlineSummary {
  totalCount: number;
  level1Count: number;
  level2Count: number;
  level3Count: number;
}

export interface DownlineItem {
  level: number;
  maskedPhone: string;
  referralCode: string;
  status: string;
  joinedAt: Date;
}

export interface DownlineResponse {
  summary: DownlineSummary;
  items: DownlineItem[];
  limit: number;
  offset: number;
  hasMore: boolean;
}

/**
 * Masks an E.164 phone number so full customer phone numbers are never
 * exposed to upline sponsors.
 */
export function maskPhoneNumber(phoneNumberE164: string): string {
  const trimmed = phoneNumberE164.trim();
  if (trimmed.length <= 4) {
    return `****${trimmed.slice(-2)}`;
  }
  const suffix = trimmed.slice(-2);
  const prefixLength = trimmed.length >= 10 ? 6 : 3;
  const prefix = trimmed.slice(0, prefixLength);
  return `${prefix}****${suffix}`;
}

@Injectable()
export class ReferralService {
  constructor(private readonly repository: ReferralRepository) {}

  async getDownlineForUser(
    userId: string,
    query: { level?: number; limit?: number; offset?: number },
  ): Promise<DownlineResponse> {
    const page = pageArgs(query.limit ?? 20, query.offset ?? 0, 20);
    const { summary, items } = await this.repository.getDownline(userId, {
      ...(query.level !== undefined ? { level: query.level } : {}),
      limit: page.limit,
      offset: page.offset,
    });

    return {
      summary: {
        totalCount: Number(summary.total_count ?? 0),
        level1Count: Number(summary.level1_count ?? 0),
        level2Count: Number(summary.level2_count ?? 0),
        level3Count: Number(summary.level3_count ?? 0),
      },
      items: items.map((row) => ({
        level: row.level,
        maskedPhone: maskPhoneNumber(row.phone_number_e164),
        referralCode: row.referral_code,
        status: row.status,
        joinedAt: row.created_at,
      })),
      limit: page.limit,
      offset: page.offset,
      hasMore: items.length === page.limit,
    };
  }
}
