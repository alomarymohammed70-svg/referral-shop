import { IsOptional, IsString, Matches, MinLength } from 'class-validator';

const phonePattern = /^\+[1-9][0-9]{7,14}$/;
const otpPattern = /^[0-9]{6}$/;
const referralCodePattern = /^[A-Za-z0-9_-]{6,32}$/;

export class RequestOtpDto {
  @IsString()
  @Matches(phonePattern)
  phoneNumber!: string;
}

export class RegisterDto {
  @IsString()
  @Matches(phonePattern)
  phoneNumber!: string;

  @IsString()
  @MinLength(12)
  password!: string;

  @IsString()
  @Matches(otpPattern)
  otp!: string;

  @IsOptional()
  @IsString()
  @Matches(referralCodePattern)
  referralCode?: string;
}

export class LoginDto {
  @IsString()
  @Matches(phonePattern)
  phoneNumber!: string;

  @IsString()
  @MinLength(1)
  password!: string;
}
