import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { LedgerModule } from '../ledger/ledger.module.js';
import { CommissionService } from './commission.service.js';

@Module({
  imports: [AuditModule, LedgerModule],
  providers: [CommissionService],
  exports: [CommissionService],
})
export class CommissionModule {}
