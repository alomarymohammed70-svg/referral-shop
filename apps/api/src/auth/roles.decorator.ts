import { SetMetadata } from '@nestjs/common';
import type { RoleKey } from './auth.types.js';

export const REQUIRED_ROLES_KEY = 'required_roles';
export const Roles = (...roles: RoleKey[]) => SetMetadata(REQUIRED_ROLES_KEY, roles);
