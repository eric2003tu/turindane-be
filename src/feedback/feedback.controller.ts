import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { RolePolicy } from '../auth/role.policy.js';
import { ApiPageResponse, type Page } from '../common/pagination.js';
import { FeedbackDto, FeedbackQueryDto, FeedbackStatsDto, PlatformFeedbackDto } from './feedback.dto.js';
import { FeedbackService } from './feedback.service.js';

@ApiTags('Feedback')
@ApiBearerAuth()
@Controller('feedback')
export class FeedbackController {
  constructor(private readonly feedback: FeedbackService) {}

  @Post()
  @Can.Anyone()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Send a note about the platform', description: 'An idea, a problem or praise. To rate how a report was handled, use POST /reports/:id/feedback.' })
  @ApiCreatedResponse({ type: FeedbackDto })
  send(@CurrentUser() actor: AuthUser, @Body() input: PlatformFeedbackDto): Promise<FeedbackDto> {
    return this.feedback.sendPlatformFeedback(actor, input);
  }

  @Get()
  @Can(RolePolicy, 'admin')
  @ApiOperation({ summary: 'Every verdict and note, newest first', description: 'Administrators.' })
  @ApiPageResponse(FeedbackDto)
  list(@Query() query: FeedbackQueryDto): Promise<Page<FeedbackDto>> {
    return this.feedback.list(query);
  }

  @Get('stats')
  @Can(RolePolicy, 'admin')
  @ApiOperation({ summary: 'Ratings at a glance: averages, the spread, who handles reports best', description: 'Administrators. Cached.' })
  @ApiOkResponse({ type: FeedbackStatsDto })
  stats(): Promise<FeedbackStatsDto> {
    return this.feedback.stats();
  }
}
