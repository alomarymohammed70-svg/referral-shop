import { IsIn, IsString, IsUUID, Matches, MinLength } from 'class-validator';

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
