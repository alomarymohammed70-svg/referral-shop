import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import { Roles } from '../auth/roles.decorator.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { SessionGuard, type AuthenticatedRequest } from '../auth/session.guard.js';
import { AdminService } from './admin.service.js';
import { AdjustmentDto, AssignRoleDto, ReasonDto, RejectAdjustmentDto } from './admin.dto.js';

const managers = ['system_manager', 'system_owner'] as const;
const finance = ['finance_employee', 'system_manager', 'system_owner'] as const;
const readAll = [
  'order_employee',
  'finance_employee',
  'product_manager',
  'system_manager',
  'system_owner',
] as const;

@ApiTags('admin')
@ApiCookieAuth()
@Controller('admin')
@UseGuards(SessionGuard, RolesGuard)
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('dashboard') @Roles(...readAll) dashboard(@Req() req: AuthenticatedRequest) {
    return this.admin.dashboard(req.user!);
  }
  @Get('users') @Roles(...managers) users(
    @Query('search') search?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.admin.listUsers(search, Number(limit), Number(offset));
  }
  @Get('users/:id') @Roles(...managers) user(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.admin.userProfile(id);
  }
  @Patch('users/:id/status') @Roles(...managers) status(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ReasonDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.admin.setUserStatus(id, dto.status, dto.reason, req.user!, context(req));
  }
  @Post('users/:id/roles') @Roles('system_owner') assignRole(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AssignRoleDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.admin.assignRole(id, dto.role, dto.reason, req.user!, context(req));
  }
  @Delete('users/:id/roles/:role') @Roles('system_owner') removeRole(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('role') role: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.admin.removeRole(id, role, req.user!, context(req));
  }

  @Get('commissions') @Roles(...finance) commissions(
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.admin.listCommissions(Number(limit), Number(offset));
  }
  @Get('wallets') @Roles(...finance) wallets(
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.admin.wallets(Number(limit), Number(offset));
  }
  @Get('wallets/:userId/ledger') @Roles(...finance) ledger(@Param('userId') userId: string) {
    return this.admin.walletLedger(userId);
  }
  @Get('audit') @Roles(...managers) audit(
    @Query('actor') actor?: string,
    @Query('action') action?: string,
    @Query('entity') entity?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.admin.auditLogs(
      {
        ...(actor ? { actor } : {}),
        ...(action ? { action } : {}),
        ...(entity ? { entity } : {}),
      },
      Number(limit),
      Number(offset),
    );
  }

  @Get('ledger-adjustments') @Roles(...finance) adjustments(
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.admin.listAdjustments(Number(limit), Number(offset));
  }

  @Post('ledger-adjustments') @Roles(...finance) adjustment(
    @Body() dto: AdjustmentDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.admin.createAdjustment(dto, req.user!, context(req), idempotencyKey);
  }
  @Post('ledger-adjustments/:id/approve') @Roles('system_owner') approveAdjustment(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.admin.approveAdjustment(id, req.user!, context(req), idempotencyKey);
  }
  @Post('ledger-adjustments/:id/reject') @Roles('system_owner') rejectAdjustment(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: RejectAdjustmentDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.admin.rejectAdjustment(id, dto.reason, req.user!, context(req), idempotencyKey);
  }

  @Get('notifications') @Roles(...readAll) notifications(
    @Req() req: AuthenticatedRequest,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.admin.notifications(req.user!.id, Number(limit), Number(offset));
  }
  @Post('notifications/:id/read') @Roles(...readAll) readNotification(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.admin.readNotification(req.user!.id, id);
  }
  @Post('notifications/read-all') @Roles(...readAll) readAll(@Req() req: AuthenticatedRequest) {
    return this.admin.readAllNotifications(req.user!.id);
  }
}

function context(request: FastifyRequest) {
  return { ipAddress: request.ip, userAgent: request.headers['user-agent'], requestId: request.id };
}
