import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import { Roles } from '../auth/roles.decorator.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { SessionGuard, type AuthenticatedRequest } from '../auth/session.guard.js';
import {
  ConfirmTransferDto,
  CreateWithdrawalDto,
  FailWithdrawalDto,
  RejectWithdrawalDto,
} from './withdrawal.dto.js';
import { WithdrawalService } from './withdrawal.service.js';

@ApiTags('withdrawals')
@ApiCookieAuth()
@Controller('withdrawals')
@UseGuards(SessionGuard)
export class WithdrawalController {
  constructor(private readonly withdrawals: WithdrawalService) {}

  @Post()
  @ApiOperation({ summary: 'Create a withdrawal request for the authenticated user' })
  create(
    @Body() dto: CreateWithdrawalDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.withdrawals.create(dto, request.user!, idempotencyKey, context(request));
  }

  @Get()
  @ApiOperation({ summary: 'List withdrawals belonging to the authenticated user' })
  list(
    @Req() request: AuthenticatedRequest,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.withdrawals.listMine(request.user!.id, Number(limit), Number(offset));
  }

  @Get(':id')
  @ApiOperation({ summary: 'Read a withdrawal belonging to the authenticated user' })
  get(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.withdrawals.getMine(request.user!.id, id);
  }
}

@ApiTags('admin-withdrawals')
@ApiCookieAuth()
@Controller('admin/withdrawals')
@UseGuards(SessionGuard, RolesGuard)
@Roles('finance_employee', 'system_manager', 'system_owner')
export class WithdrawalAdminController {
  constructor(private readonly withdrawals: WithdrawalService) {}

  @Get()
  list(@Query('limit') limit?: string, @Query('offset') offset?: string) {
    return this.withdrawals.listAdminPaged(Number(limit), Number(offset));
  }

  @Get(':id')
  getOne(@Param('id') id: string) {
    return this.withdrawals.getAdmin(id);
  }

  @Post(':id/approve')
  approve(
    @Param('id') id: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.withdrawals.approve(id, idempotencyKey, request.user!.id, context(request));
  }

  @Post(':id/reject')
  reject(
    @Param('id') id: string,
    @Body() dto: RejectWithdrawalDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.withdrawals.reject(id, dto, idempotencyKey, request.user!.id, context(request));
  }

  @Post(':id/confirm-transfer')
  confirmTransfer(
    @Param('id') id: string,
    @Body() dto: ConfirmTransferDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.withdrawals.confirmTransfer(
      id,
      dto,
      idempotencyKey,
      request.user!.id,
      context(request),
    );
  }

  @Post(':id/fail')
  fail(
    @Param('id') id: string,
    @Body() dto: FailWithdrawalDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.withdrawals.fail(id, dto, idempotencyKey, request.user!.id, context(request));
  }
}

function context(request: FastifyRequest) {
  return {
    ipAddress: request.ip,
    userAgent: request.headers['user-agent'],
    requestId: request.id,
  };
}
