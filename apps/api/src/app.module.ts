import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from './auth/auth.module.js';
import { CommissionModule } from './commissions/commission.module.js';
import { validateEnv } from './config/env.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthModule } from './health/health.module.js';
import { ProductModule } from './products/product.module.js';
import { OrderModule } from './orders/order.module.js';
import { WalletModule } from './wallet/wallet.module.js';
import { WithdrawalModule } from './withdrawals/withdrawal.module.js';
import { AdminModule } from './admin/admin.module.js';
import { NotificationModule } from './notifications/notification.module.js';
import { ReferralModule } from './referrals/referral.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    DatabaseModule,
    AuthModule,
    CommissionModule,
    ProductModule,
    OrderModule,
    WalletModule,
    WithdrawalModule,
    AdminModule,
    NotificationModule,
    ReferralModule,
    HealthModule,
  ],
})
export class AppModule {}
