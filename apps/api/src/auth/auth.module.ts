import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditModule } from '../audit/audit.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { AuthRateLimitService } from './auth-rate-limit.service.js';
import { OtpService } from './otp.service.js';
import { DevelopmentOtpProvider, SmsOtpProvider } from './otp.provider.js';
import { PasswordService } from './password.service.js';
import { PhoneService } from './phone.service.js';
import { ReferralCodeService } from './referral-code.service.js';
import { RolesGuard } from './roles.guard.js';
import { SecurityController } from './security.controller.js';
import { SessionGuard } from './session.guard.js';
import { SessionService } from './session.service.js';

@Module({
  imports: [AuditModule],
  controllers: [AuthController, SecurityController],
  providers: [
    AuthService,
    AuthRateLimitService,
    OtpService,
    PasswordService,
    PhoneService,
    ReferralCodeService,
    SessionService,
    SessionGuard,
    RolesGuard,
    DevelopmentOtpProvider,
    SmsOtpProvider,
    {
      provide: 'OTP_DELIVERY_PROVIDER',
      inject: [ConfigService, DevelopmentOtpProvider, SmsOtpProvider],
      useFactory: (
        config: ConfigService,
        development: DevelopmentOtpProvider,
        sms: SmsOtpProvider,
      ) => {
        const nodeEnv = config.get<string>('NODE_ENV');
        const otpProvider = config.get<string>('OTP_PROVIDER');
        return nodeEnv === 'production' || otpProvider === 'sms' ? sms : development;
      },
    },
  ],
  exports: [AuditModule, SessionService, SessionGuard, RolesGuard],
})
export class AuthModule {}
