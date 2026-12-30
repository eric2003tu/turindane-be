import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { Authenticate, CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiBearerAuth, ApiCreatedResponse, ApiForbiddenResponse, ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { RolePolicy } from '../auth/role.policy.js';
import { ApiPageResponse, type Page } from '../common/pagination.js';
import { AlertDto, AlertReachDto, AlertReachQueryDto, AlertsQueryDto, NewAlertDto, SentAlertDto, UpdateAlertDto } from './alerts.dto.js';
import { AlertsService } from './alerts.service.js';

@ApiTags('Alerts')
@ApiBearerAuth()
@Controller('alerts')
export class AlertsController {
  constructor(private readonly alerts: AlertsService) {}

  @Get()
  @Authenticate({ optional: true })
  @Can.Anyone()
  @ApiOperation({ summary: 'Area alerts, pinned first then newest', description: 'Open to everyone; signed in, each says whether you acknowledged it.' })
  @ApiPageResponse(AlertDto)
  list(@CurrentUser() viewer: AuthUser | null, @Query() query: AlertsQueryDto): Promise<Page<AlertDto>> {
    return this.alerts.list(viewer, query);
  }

  @Get('reach')
  @Can(RolePolicy, 'alerts')
  @ApiOperation({ summary: 'Who an alert would reach', description: 'Leaders and administrators, while writing one: whether the area is known, whether they may alert it, and how many residents live there.' })
  @ApiOkResponse({ type: AlertReachDto })
  reach(@CurrentUser() actor: AuthUser, @Query() query: AlertReachQueryDto): Promise<AlertReachDto> {
    return this.alerts.reach(actor, query.area);
  }

  @Get(':id')
  @Authenticate({ optional: true })
  @Can.Anyone()
  @ApiOperation({ summary: 'One alert' })
  @ApiOkResponse({ type: AlertDto })
  @ApiNotFoundResponse()
  get(@CurrentUser() viewer: AuthUser | null, @Param('id') id: string): Promise<AlertDto> {
    return this.alerts.get(viewer, id);
  }

  @Post()
  @Can(RolePolicy, 'alerts')
  @ApiOperation({
    summary: 'Send an alert',
    description: 'Leaders and administrators. Every active resident in the area is notified; critical alerts also count residents who asked for SMS. Leaders alert their own area or part of it.',
  })
  @ApiCreatedResponse({ type: SentAlertDto })
  create(@CurrentUser() actor: AuthUser, @Body() input: NewAlertDto): Promise<SentAlertDto> {
    return this.alerts.create(actor, input);
  }

  @Patch(':id')
  @Can.Anyone()
  @ApiOperation({ summary: 'Edit, pin, end or restart an alert', description: 'Its sender or an administrator; only administrators pin.' })
  @ApiOkResponse({ type: AlertDto })
  @ApiForbiddenResponse()
  update(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Body() patch: UpdateAlertDto): Promise<AlertDto> {
    return this.alerts.update(actor, id, patch);
  }

  @Delete(':id')
  @HttpCode(204)
  @Can.Anyone()
  @ApiOperation({ summary: 'Delete an alert', description: 'Its sender or an administrator.' })
  @ApiNoContentResponse()
  @ApiForbiddenResponse()
  remove(@CurrentUser() actor: AuthUser, @Param('id') id: string): Promise<void> {
    return this.alerts.remove(actor, id);
  }

  @Put(':id/acknowledgment')
  @Can.Anyone()
  @ApiOperation({ summary: 'Mark an alert as seen', description: 'Saying it twice changes nothing.' })
  @ApiOkResponse({ type: AlertDto })
  acknowledge(@CurrentUser() actor: AuthUser, @Param('id') id: string): Promise<AlertDto> {
    return this.alerts.acknowledge(actor, id);
  }
}
