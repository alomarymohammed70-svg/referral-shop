import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthRepository } from './auth.repository.js';
import { AuthRateLimitService } from './auth-rate-limit.service.js';
import type { LoginDto, RegisterDto } from './auth.dto.js';
import { AuditService } from '../audit/audit.service.js';
import { DatabaseService } from '../database/database.service.js';
import type { RequestContext } from './auth.types.js';
import { OtpService } from './otp.service.js';
import { PasswordService } from './password.service.js';
import { PhoneService } from './phone.service.js';
import { ReferralCodeService } from './referral-code.service.js';
import { SessionService } from './session.service.js';

@Injectable()
export class AuthService {
  constructor(
    private readonly repository: AuthRepository,
    private readonly database: DatabaseService,
    private readonly password: PasswordService,
    private readonly phone: PhoneService,
    private readonly otp: OtpService,
    private readonly referralCodes: ReferralCodeService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    private readonly rateLimit: AuthRateLimitService,
  ) {}

  async register(dto: RegisterDto, context: RequestContext) {
    const phoneNumberE164 = this.phone.normalize(dto.phoneNumber);
    const passwordHash = await this.password.hash(dto.password);
    const authenticatedUser = await this.database.transaction(async (client) => {
      const otpVerified = await this.verifyOtpInsideTransaction(
        client,
        phoneNumberE164,
        dto.otp,
        context.requestId,
      );
      if (!otpVerified) return undefined;
      const existing = await this.repository.findUserByPhone(phoneNumberE164);
      if (existing) throw new ConflictException('Unable to complete registration');

      const sponsor = dto.referralCode
        ? await this.repository.findUserByReferralCode(dto.referralCode, client)
        : undefined;
      if (dto.referralCode && !sponsor)
        throw new ConflictException('Unable to complete registration');
      if (sponsor?.phoneNumberE164 === phoneNumberE164)
        throw new ConflictException('Unable to complete registration');

      const user = await this.repository.insertUser(client, {
        phoneNumberE164,
        passwordHash,
        referralCode: this.referralCodes.generate(),
        referredByUserId: sponsor?.id ?? null,
      });
      await this.repository.assignRole(client, user.id, 'user');
      await this.repository.insertAudit(
        {
          actorUserId: user.id,
          action: 'registration.completed',
          entityType: 'user',
          entityId: user.id,
          requestId: context.requestId,
          ipAddress: context.ipAddress,
          metadata: { referralAttached: Boolean(sponsor) },
        },
        client,
      );
      return {
        id: user.id,
        phoneNumberE164: user.phoneNumberE164,
        phoneVerifiedAt: user.phoneVerifiedAt,
        status: user.status,
        referralCode: user.referralCode,
        referredByUserId: user.referredByUserId,
        roles: ['user' as const],
      };
    });
    if (!authenticatedUser) throw new UnauthorizedException('Unable to complete registration');
    const sessionToken = await this.sessions.create(authenticatedUser, context);
    return { user: authenticatedUser, sessionToken };
  }

  async login(dto: LoginDto, context: RequestContext) {
    const phoneNumberE164 = this.phone.normalize(dto.phoneNumber);
    const rateLimitKeys = [`ip:${context.ipAddress ?? 'unknown'}`, `account:${phoneNumberE164}`];
    await this.rateLimit.allowLoginAttempt(rateLimitKeys);
    const user = await this.repository.findUserByPhone(phoneNumberE164);
    const validPassword = await this.password.verify(dto.password, user?.passwordHash);
    if (!user || !validPassword || user.status !== 'active') {
      await this.audit.record({
        action: 'login.failure',
        entityType: 'auth',
        entityId: 'unknown',
        requestId: context.requestId,
        ipAddress: context.ipAddress,
        metadata: { reason: 'invalid_credentials_or_inactive_account' },
      });
      throw new UnauthorizedException('Invalid credentials');
    }
    const authenticatedUser = await this.repository.findUserById(user.id);
    if (!authenticatedUser) throw new UnauthorizedException('Invalid credentials');
    const sessionToken = await this.sessions.create(authenticatedUser, context);
    this.rateLimit.reset(rateLimitKeys);
    await this.audit.record({
      actorUserId: user.id,
      action: 'login.success',
      entityType: 'user',
      entityId: user.id,
      requestId: context.requestId,
      ipAddress: context.ipAddress,
    });
    return { user: authenticatedUser, sessionToken };
  }

  async logout(token: string | undefined, context: RequestContext, userId?: string): Promise<void> {
    await this.sessions.revoke(token);
    await this.audit.record({
      actorUserId: userId,
      action: 'logout',
      entityType: 'session',
      entityId: 'revoked',
      requestId: context.requestId,
      ipAddress: context.ipAddress,
    });
  }

  private async verifyOtpInsideTransaction(
    client: import('pg').PoolClient,
    phone: string,
    code: string,
    requestId?: string,
  ): Promise<boolean> {
    const challenge = await this.repository.getActiveOtpForUpdate(client, phone, 'registration');
    if (
      !challenge ||
      new Date(challenge.expires_at) <= new Date() ||
      challenge.attempts >= challenge.max_attempts
    ) {
      return false;
    }
    await this.repository.incrementOtpAttempts(client, challenge.id);
    const provided = Buffer.from(this.otp.hashCode(code), 'hex');
    const expected = Buffer.from(challenge.code_hash, 'hex');
    if (
      provided.length !== expected.length ||
      !(await import('node:crypto')).timingSafeEqual(provided, expected)
    ) {
      await this.repository.insertAudit(
        {
          action: 'otp.verification_failure',
          entityType: 'otp_challenge',
          entityId: challenge.id,
          requestId,
          metadata: { purpose: 'registration' },
        },
        client,
      );
      return false;
    }
    await this.repository.consumeOtp(client, challenge.id);
    await this.repository.insertAudit(
      {
        action: 'otp.verified',
        entityType: 'otp_challenge',
        entityId: challenge.id,
        requestId,
        metadata: { purpose: 'registration' },
      },
      client,
    );
    return true;
  }
}
