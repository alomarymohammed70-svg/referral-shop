export type UserStatus = 'pending' | 'active' | 'suspended' | 'blocked';
export type OtpPurpose = 'registration' | 'login' | 'phone_change';
export type RoleKey =
  | 'user'
  | 'order_employee'
  | 'finance_employee'
  | 'product_manager'
  | 'system_manager'
  | 'system_owner';

export interface UserRecord {
  id: string;
  phoneNumberE164: string;
  phoneVerifiedAt: Date | null;
  passwordHash: string;
  status: UserStatus;
  referralCode: string;
  referredByUserId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuthenticatedUser {
  id: string;
  phoneNumberE164: string;
  phoneVerifiedAt: Date | null;
  status: UserStatus;
  referralCode: string;
  referredByUserId: string | null;
  roles: RoleKey[];
}

export interface SessionUser extends AuthenticatedUser {
  sessionId: string;
}

export interface RequestContext {
  ipAddress?: string | undefined;
  userAgent?: string | undefined;
  requestId?: string | undefined;
}
