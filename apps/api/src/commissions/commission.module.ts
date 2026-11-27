import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { LedgerModule } from '../ledger/ledger.module.js';
import { CommissionReleaseScheduler } from './commission-release.scheduler.js';
import { CommissionService } from './commission.service.js';

@Module({
  imports: [AuditModule, LedgerModule],
  providers: [CommissionService, CommissionReleaseScheduler],
  exports: [CommissionService, CommissionReleaseScheduler],
})
export class CommissionModule {}
