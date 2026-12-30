import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiBearerAuth, ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { ApiPageResponse } from '../common/pagination.js';
import { BulkNotificationsDto, CountDto, NotificationDto, NotificationFiguresDto, NotificationsQueryDto, SetReadDto } from './notifications.dto.js';
import { NotificationsService } from './notifications.service.js';
import { NoSystemLog } from '../audit/request-context.js';

@ApiTags('Notifications')
@ApiBearerAuth()
@Can.Anyone()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'My notifications, newest first' })
  @ApiPageResponse(NotificationDto)
  list(@CurrentUser() user: AuthUser, @Query() query: NotificationsQueryDto) {
    return this.notifications.list(user.id, query);
  }

  @Get('unread-count')
  @ApiOperation({ summary: 'How many of my notifications are unread' })
  @ApiOkResponse({ type: CountDto })
  async unreadCount(@CurrentUser() user: AuthUser): Promise<CountDto> {
    return { count: await this.notifications.unreadCount(user.id) };
  }

  @Get('figures')
  @ApiOperation({ summary: 'My notifications in numbers: all, unread, and the last 7 days by kind' })
  @ApiOkResponse({ type: NotificationFiguresDto })
  figures(@CurrentUser() user: AuthUser): Promise<NotificationFiguresDto> {
    return this.notifications.figures(user.id);
  }

  @Post('bulk')
  @HttpCode(200)
  @ApiOperation({ summary: 'Marks several of my notifications read or unread, or deletes them' })
  @ApiOkResponse({ type: CountDto, description: 'How many changed' })
  async bulk(@CurrentUser() user: AuthUser, @Body() body: BulkNotificationsDto): Promise<CountDto> {
    return { count: await this.notifications.bulk(user.id, body.ids, body.action) };
  }

  @NoSystemLog()
  @Post('read-all')
  @HttpCode(200)
  @ApiOperation({ summary: 'Marks all my notifications as read' })
  @ApiOkResponse({ type: CountDto, description: 'How many changed' })
  async readAll(@CurrentUser() user: AuthUser): Promise<CountDto> {
    return { count: await this.notifications.readAll(user.id) };
  }

  @Post('clear-read')
  @HttpCode(200)
  @ApiOperation({ summary: 'Deletes my notifications that are already read' })
  @ApiOkResponse({ type: CountDto, description: 'How many were deleted' })
  async clearRead(@CurrentUser() user: AuthUser): Promise<CountDto> {
    return { count: await this.notifications.clearRead(user.id) };
  }

  @NoSystemLog()
  @Patch(':id')
  @ApiOperation({ summary: 'Marks one notification read or unread' })
  @ApiOkResponse({ type: NotificationDto })
  @ApiNotFoundResponse()
  setRead(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: SetReadDto) {
    return this.notifications.setRead(user.id, id, body.read);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Deletes one of my notifications' })
  @HttpCode(204)
  @ApiNoContentResponse()
  @ApiNotFoundResponse()
  delete(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.notifications.delete(user.id, id);
  }
}
