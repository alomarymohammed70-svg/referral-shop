import { IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';
import type { RoleKey } from '../auth/auth.types.js';

export const ALLOWED_ROLES = [
  'user',
  'order_employee',
  'finance_employee',
  'product_manager',
  'system_manager',
  'system_owner',
] as const;

export class AssignRoleDto {
  @IsIn(ALLOWED_ROLES)
  role!: RoleKey;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class ReasonDto {
  @IsIn(['active', 'suspended'])
  status!: 'active' | 'suspended';

  @IsString()
  @MinLength(5)
  reason!: string;
}

export class AdjustmentDto {
  @IsUUID()
  userId!: string;

  @Matches(/^\d+(?:\.\d{1,2})?$/)
  amount!: string;

  @IsIn(['CREDIT', 'DEBIT'])
  direction!: 'CREDIT' | 'DEBIT';

  @IsString()
  @MinLength(10)
  reason!: string;
}

export class RejectAdjustmentDto {
  @IsString()
  @MinLength(5)
  reason!: string;
}
