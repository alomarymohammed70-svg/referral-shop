import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { OrderAdminController, OrderController } from './order.controller.js';
import { OrderRepository } from './order.repository.js';
import { OrderService } from './order.service.js';

@Module({
  imports: [AuditModule, AuthModule],
  controllers: [OrderController, OrderAdminController],
  providers: [OrderRepository, OrderService],
})
export class OrderModule {}
