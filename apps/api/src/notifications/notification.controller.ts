import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SessionGuard, type AuthenticatedRequest } from '../auth/session.guard.js';
import { ListNotificationsQueryDto } from './dto/list-notifications-query.dto.js';
import { NotificationService } from './notification.service.js';

@ApiTags('notifications')
@ApiCookieAuth()
@Controller('notifications')
@UseGuards(SessionGuard)
export class NotificationController {
  constructor(private readonly notifications: NotificationService) {}

  @Get()
  @ApiOperation({ summary: 'List notifications belonging to the authenticated user' })
  list(
    @Req() request: AuthenticatedRequest,
    @Query() query: ListNotificationsQueryDto,
  ) {
    return this.notifications.listForUser(
      request.user!.id,
      query.limit,
      query.offset,
    );
  }

  @Get('unread-count')
  @ApiOperation({ summary: 'Read unread notification count for the authenticated user' })
  unreadCount(@Req() request: AuthenticatedRequest) {
    return this.notifications.unreadCountForUser(request.user!.id);
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark one notification belonging to the authenticated user as read' })
  markRead(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.notifications.markReadForUser(request.user!.id, id);
  }

  @Post('read-all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark all unread notifications of the authenticated user as read' })
  markAllRead(@Req() request: AuthenticatedRequest) {
    return this.notifications.markAllReadForUser(request.user!.id);
  }
}
