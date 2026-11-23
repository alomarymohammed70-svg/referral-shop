import { BadRequestException, HttpException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { AuditService } from '../audit/audit.service.js';
import { DatabaseService } from '../database/database.service.js';
import { AuthRepository } from './auth.repository.js';
import type { OtpPurpose } from './auth.types.js';
import type { OtpDeliveryProvider } from './otp.provider.js';
import { PhoneService } from './phone.service.js';

@Injectable()
export class OtpService {
  private readonly ttlSeconds: number;
  private readonly resendCooldownSeconds = 60;
  private readonly maxResendsPerWindow = 3;
  private readonly maxAttempts = 5;

  constructor(
    private readonly config: ConfigService,
    private readonly database: DatabaseService,
    private readonly repository: AuthRepository,
    private readonly phoneService: PhoneService,
    @Inject('OTP_DELIVERY_PROVIDER') private readonly provider: OtpDeliveryProvider,
    private readonly audit: AuditService,
  ) {
    this.ttlSeconds = config.get<number>('OTP_TTL_SECONDS', 300);
  }

  async request(
    phoneNumber: string,
    purpose: OtpPurpose,
    requestId?: string,
  ): Promise<{ accepted: true }> {
    const normalized = this.phoneService.normalize(phoneNumber);
    const state = await this.repository.getOtpRateState(normalized, purpose);
    const now = Date.now();
    if (state.countSinceWindow >= this.maxResendsPerWindow) {
      throw new HttpException('Please try again later', HttpStatus.TOO_MANY_REQUESTS);
    }
    if (
      state.lastCreatedAt &&
      now - new Date(state.lastCreatedAt).getTime() < this.resendCooldownSeconds * 1000
    ) {
      throw new HttpException('Please try again later', HttpStatus.TOO_MANY_REQUESTS);
    }

    const code = String(randomInt(100000, 1_000_000));
    const expiresAt = new Date(now + this.ttlSeconds * 1000);
    const resendAvailableAt = new Date(now + this.resendCooldownSeconds * 1000);
    await this.repository.supersedeActiveOtps(normalized, purpose);
    await this.repository.createOtp({
      phoneNumberE164: normalized,
      purpose,
      codeHash: this.hashCode(code),
      expiresAt,
      resendAvailableAt,
    });
    await this.provider.send(normalized, code);
    await this.audit.record({
      action: 'otp.requested',
      entityType: 'otp_challenge',
      entityId: normalized,
      requestId,
      metadata: { purpose },
    });
    return { accepted: true };
  }

  async verify(
    phoneNumber: string,
    purpose: OtpPurpose,
    code: string,
    requestId?: string,
  ): Promise<void> {
    const normalized = this.phoneService.normalize(phoneNumber);
    const verified = await this.database.transaction(async (client) => {
      const challenge = await this.repository.getActiveOtpForUpdate(client, normalized, purpose);
      if (
        !challenge ||
        new Date(challenge.expires_at) <= new Date() ||
        challenge.attempts >= challenge.max_attempts
      ) {
        return false;
      }
      await this.repository.incrementOtpAttempts(client, challenge.id);
      const providedHash = Buffer.from(this.hashCode(code), 'hex');
      const expectedHash = Buffer.from(challenge.code_hash, 'hex');
      if (
        providedHash.length !== expectedHash.length ||
        !timingSafeEqual(providedHash, expectedHash)
      ) {
        return false;
      }
      await this.repository.consumeOtp(client, challenge.id);
      await this.repository.insertAudit(
        {
          action: 'otp.verified',
          entityType: 'otp_challenge',
          entityId: challenge.id,
          requestId,
          metadata: { purpose },
        },
        client,
      );
      return true;
    });
    if (!verified) throw new BadRequestException('Invalid or expired OTP');
  }

  hashCode(code: string): string {
    return createHmac('sha256', this.config.get<string>('OTP_HASH_SECRET', ''))
      .update(code)
      .digest('hex');
  }
}
