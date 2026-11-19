import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { CommissionModule } from '../commissions/commission.module.js';
import { LedgerModule } from '../ledger/ledger.module.js';
import { CommissionController, WalletController } from './wallet.controller.js';
import { WalletService } from './wallet.service.js';

@Module({
  imports: [AuditModule, CommissionModule, LedgerModule, AuthModule],
  controllers: [WalletController, CommissionController],
  providers: [WalletService],
  exports: [WalletService],
})
export class WalletModule {}
