import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from './roles.decorator.js';
import { RolesGuard } from './roles.guard.js';
import { SessionGuard } from './session.guard.js';

@ApiTags('security')
@Controller('admin/security')
@ApiCookieAuth()
@UseGuards(SessionGuard, RolesGuard)
export class SecurityController {
  @Get('check')
  @Roles('system_owner')
  check() {
    return { allowed: true, scope: 'system_owner' };
  }
}
