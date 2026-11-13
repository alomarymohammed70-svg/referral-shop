import { Module } from '@nestjs/common';
import { AuthRepository } from '../auth/auth.repository.js';
import { AuditService } from './audit.service.js';

@Module({ providers: [AuthRepository, AuditService], exports: [AuthRepository, AuditService] })
export class AuditModule {}
