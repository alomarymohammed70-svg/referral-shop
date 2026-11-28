import {
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  IsDecimal,
  IsNotEmpty,
  MaxLength,
  MinLength,
} from 'class-validator';

export const withdrawalMethods = ['BANK_TRANSFER', 'EXCHANGE', 'E_WALLET'] as const;
export type WithdrawalMethod = (typeof withdrawalMethods)[number];

export class CreateWithdrawalDto {
  @IsString()
  @IsDecimal({ decimal_digits: '0,2' })
  amount!: string;

  @IsIn(withdrawalMethods)
  method!: WithdrawalMethod;

  @IsObject()
  payoutDetails!: Record<string, unknown>;
}

export class RejectWithdrawalDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(2_000)
  reason!: string;
}

export class FailWithdrawalDto {
  @IsString()
  @IsNotEmpty()
  @MinLength(5)
  @MaxLength(2_000)
  reason!: string;
}

export class ConfirmTransferDto {
  @IsString()
  @IsOptional()
  @MaxLength(256)
  transferReference?: string;
}
