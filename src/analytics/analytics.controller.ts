import { Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiConflictResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { RolePolicy } from '../auth/role.policy.js';
import { AnalyticsOverviewDto, AnalyticsQueryDto, DigestDto, DigestSentDto, PublicStatsDto } from './analytics.dto.js';
import { AnalyticsService } from './analytics.service.js';

@ApiTags('Analytics')
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get('public')
  @Public()
  @ApiOperation({ summary: 'Figures for the landing page', description: 'The last 30 days across Rwanda. Hidden reports are left out. Cached for five minutes.' })
  @ApiOkResponse({ type: PublicStatsDto })
  publicStats(): Promise<PublicStatsDto> {
    return this.analytics.publicStats();
  }

  @Get('overview')
  @Can.Anyone()
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Dashboard figures for your part of the country',
    description:
      'Administrators see the whole country, or a district or sector they choose; leaders their office’s area; institution staff the reports of their types; residents their district. ' +
      'The period is compared with the one before it, judged as it stood at its end. Cached for a minute.',
  })
  @ApiOkResponse({ type: AnalyticsOverviewDto })
  overview(@CurrentUser() actor: AuthUser, @Query() query: AnalyticsQueryDto): Promise<AnalyticsOverviewDto> {
    return this.analytics.overview(actor, query);
  }
}

@ApiTags('Digest')
@ApiBearerAuth()
@Controller('digest')
export class DigestController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get('me')
  @Can.Anyone()
  @ApiOperation({ summary: 'This week in your area', description: 'Residents get their sector, leaders their office’s area, institution staff the reports of their types, administrators the whole country.' })
  @ApiOkResponse({ type: DigestDto })
  mine(@CurrentUser() actor: AuthUser): Promise<DigestDto> {
    return this.analytics.digest(actor);
  }

  @Post('send')
  @HttpCode(200)
  @Can(RolePolicy, 'admin')
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Send this week’s digest',
    description: 'Administrators. Every active account with the digest on gets a notification that opens it, in place of last week’s, unless nothing happened in its area.',
  })
  @ApiOkResponse({ type: DigestSentDto })
  @ApiConflictResponse({ description: 'The weekly digest is turned off in the platform settings' })
  send(@CurrentUser() actor: AuthUser): Promise<DigestSentDto> {
    return this.analytics.sendDigest(actor);
  }
}
