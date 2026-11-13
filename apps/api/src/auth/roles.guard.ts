import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthRepository } from './auth.repository.js';
import { REQUIRED_ROLES_KEY } from './roles.decorator.js';
import type { AuthenticatedRequest } from './session.guard.js';
import type { RoleKey } from './auth.types.js';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly repository: AuthRepository,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<RoleKey[]>(REQUIRED_ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required?.length) return true;
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request.user;
    if (!user || !required.some((role) => user.roles.includes(role)))
      throw new ForbiddenException('Insufficient permissions');
    return true;
  }
}
