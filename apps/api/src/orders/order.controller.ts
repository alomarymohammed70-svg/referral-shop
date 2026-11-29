import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Patch,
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
import { CancelOrderDto, CreateOrderDto, RejectOrderDto } from './order.dto.js';
import { OrderService } from './order.service.js';

@ApiTags('orders')
@ApiCookieAuth()
@Controller('orders')
@UseGuards(SessionGuard)
export class OrderController {
  constructor(private readonly orders: OrderService) {}

  @Post()
  @ApiOperation({ summary: 'Create an order from current server prices' })
  create(
    @Body() dto: CreateOrderDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.orders.create(dto, request.user!, idempotencyKey, context(request));
  }

  @Get()
  @ApiOperation({ summary: 'List only the current user orders' })
  list(
    @Req() request: AuthenticatedRequest,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.orders.listMine(request.user!.id, Number(limit), Number(offset));
  }

  @Get(':id')
  @ApiOperation({ summary: 'Read only an order belonging to the current user' })
  get(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.orders.getMine(request.user!.id, id);
  }
}

@ApiTags('admin-orders')
@ApiCookieAuth()
@Controller('admin/orders')
@UseGuards(SessionGuard, RolesGuard)
@Roles('order_employee', 'system_manager', 'system_owner')
export class OrderAdminController {
  constructor(private readonly orders: OrderService) {}

  @Get()
  @ApiOperation({ summary: 'List orders for order administration' })
  list(@Query('limit') limit?: string, @Query('offset') offset?: string) {
    return this.orders.listAdminPaged(Number(limit), Number(offset));
  }

  @Post(':id/approve')
  @ApiOperation({ summary: 'Approve a pending order' })
  approve(
    @Param('id') id: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.orders.approve(id, request.user!.id, context(request), idempotencyKey);
  }

  @Post(':id/reject')
  @ApiOperation({ summary: 'Reject a pending order with a reason' })
  reject(
    @Param('id') id: string,
    @Body() dto: RejectOrderDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.orders.reject(id, dto, request.user!.id, context(request), idempotencyKey);
  }

  @Post(':id/complete')
  @ApiOperation({ summary: 'Complete an approved order' })
  complete(
    @Param('id') id: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.orders.complete(id, request.user!.id, context(request), idempotencyKey);
  }

  @Post(':id/cancel')
  @ApiOperation({ summary: 'Cancel a pending or approved order with a reason' })
  cancel(
    @Param('id') id: string,
    @Body() dto: CancelOrderDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.orders.cancel(id, dto, request.user!.id, context(request), idempotencyKey);
  }
}

function context(request: FastifyRequest) {
  return {
    ipAddress: request.ip,
    userAgent: request.headers['user-agent'],
    requestId: request.id,
  };
}
