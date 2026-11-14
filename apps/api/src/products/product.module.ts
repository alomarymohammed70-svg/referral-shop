import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { ProductAdminController, ProductPublicController } from './product.controller.js';
import { ProductRepository } from './product.repository.js';
import { ProductService } from './product.service.js';
import { ProductStorageService } from './product-storage.js';

@Module({
  imports: [AuditModule, AuthModule],
  controllers: [ProductPublicController, ProductAdminController],
  providers: [ProductRepository, ProductService, ProductStorageService],
})
export class ProductModule {}
