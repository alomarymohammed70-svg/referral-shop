import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { CommissionService } from './commission.service.js';

@Module({
  imports: [AuditModule],
  providers: [CommissionService],
  exports: [CommissionService],
})
export class CommissionModule {}
