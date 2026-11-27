import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { globalValidationPipeOptions } from '../src/common/validation.pipe.js';
import { ReferralQueryDto } from '../src/referrals/dto/referral-query.dto.js';
import { ReferralController } from '../src/referrals/referral.controller.js';
import { ReferralRepository } from '../src/referrals/referral.repository.js';
import { maskPhoneNumber, ReferralService } from '../src/referrals/referral.service.js';

describe('Referral Downline Unit Tests', () => {
  it('masks E.164 phone numbers without exposing full numbers', () => {
    expect(maskPhoneNumber('+967770009911')).toBe('+96777****11');
    expect(maskPhoneNumber('+967700001')).toBe('+96770****01');
    expect(maskPhoneNumber('1234')).toBe('****34');
  });

  it('returns summary, masked phones, levels 1..3, and excludes sensitive fields', async () => {
    const joinedAt = new Date('2026-11-27T14:20:00.000Z');
    const repository = {
      getDownline: vi.fn(async () => ({
        summary: {
          total_count: 3,
          level1_count: 1,
          level2_count: 1,
          level3_count: 1,
        },
        items: [
          {
            level: 1,
            phone_number_e164: '+967770001111',
            referral_code: 'REF111',
            status: 'active',
            created_at: joinedAt,
          },
          {
            level: 2,
            phone_number_e164: '+967770002222',
            referral_code: 'REF222',
            status: 'active',
            created_at: joinedAt,
          },
          {
            level: 3,
            phone_number_e164: '+967770003333',
            referral_code: 'REF333',
            status: 'active',
            created_at: joinedAt,
          },
        ],
      })),
    } as unknown as ReferralRepository;

    const service = new ReferralService(repository);
    const controller = new ReferralController(service);

    const res = await controller.downline(
      { user: { id: 'user-a' } } as any,
      { limit: 20, offset: 0 },
    );

    expect(repository.getDownline).toHaveBeenCalledWith('user-a', {
      level: undefined,
      limit: 20,
      offset: 0,
    });
    expect(res.summary).toEqual({
      totalCount: 3,
      level1Count: 1,
      level2Count: 1,
      level3Count: 1,
    });
    expect(res.items).toEqual([
      {
        level: 1,
        maskedPhone: '+96777****11',
        referralCode: 'REF111',
        status: 'active',
        joinedAt,
      },
      {
        level: 2,
        maskedPhone: '+96777****22',
        referralCode: 'REF222',
        status: 'active',
        joinedAt,
      },
      {
        level: 3,
        maskedPhone: '+96777****33',
        referralCode: 'REF333',
        status: 'active',
        joinedAt,
      },
    ]);

    const serialized = JSON.stringify(res);
    expect(serialized).not.toContain('+967770001111');
    expect(serialized).not.toContain('phoneNumberE164');
    expect(serialized).not.toContain('password');
  });

  it('passes level filter and pagination clamping through to repository', async () => {
    const repository = {
      getDownline: vi.fn(async () => ({
        summary: {
          total_count: 5,
          level1_count: 2,
          level2_count: 2,
          level3_count: 1,
        },
        items: [],
      })),
    } as unknown as ReferralRepository;

    const service = new ReferralService(repository);
    const res = await service.getDownlineForUser('user-a', {
      level: 2,
      limit: 200,
      offset: -5,
    });

    expect(repository.getDownline).toHaveBeenCalledWith('user-a', {
      level: 2,
      limit: 100,
      offset: 0,
    });
    expect(res.limit).toBe(100);
    expect(res.offset).toBe(0);
    expect(res.hasMore).toBe(false);
  });

  it('enforces level 1..3 and rejects userId in ReferralQueryDto', async () => {
    const pipe = new ValidationPipe(globalValidationPipeOptions);

    await expect(
      pipe.transform(
        { level: '4' },
        { type: 'query', metatype: ReferralQueryDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      pipe.transform(
        { level: '0' },
        { type: 'query', metatype: ReferralQueryDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      pipe.transform(
        { userId: 'someone-else' },
        { type: 'query', metatype: ReferralQueryDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
