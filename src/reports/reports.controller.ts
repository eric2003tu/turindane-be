import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, Public } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { ApiPageResponse, type Page } from '../common/pagination.js';
import { ReportLifecycleService } from './report-lifecycle.service.js';
import {
  CategoryChangeDto,
  CreateReportDto,
  EditReportDto,
  FollowUpBatchDto,
  FollowUpStatusDto,
  FollowUpStatusQueryDto,
  MapPinDto,
  MapQueryDto,
  PriorityChangeDto,
  PublicReportDto,
  FollowedReportDto,
  ReportActivityDto,
  ReportBreakdownQueryDto,
  ReportGroupDto,
  ReportDetailDto,
  ReportsQueryDto,
  ReportSummaryDto,
  StatusCountsDto,
  ListSummaryDto,
  StatusChangeDto,
  ViewResultDto,
} from './reports.dto.js';
import { ReportsService } from './reports.service.js';
import { NoSystemLog } from '../audit/request-context.js';

/** Reading reports, sending them, and the main changes to one. Record rules are checked in the services. */
@ApiTags('Reports')
@ApiBearerAuth()
@Can.Anyone()
@Controller('reports')
export class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly lifecycle: ReportLifecycleService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Reports in a scope, filtered, sorted and paged', description: 'Answers are cached for 30 seconds per person and query, and dropped when any report changes.' })
  @ApiPageResponse(ReportSummaryDto)
  @ApiForbiddenResponse({ description: 'The scope is not for your role' })
  list(@CurrentUser() actor: AuthUser, @Query() query: ReportsQueryDto): Promise<Page<ReportSummaryDto>> {
    return this.reports.list(actor, query);
  }

  // Declared before ':id', which would otherwise match these.
  @Get('status-counts')
  @ApiOperation({ summary: 'How many reports match in each status', description: 'Takes the same filters as the list, without status. For the tabs above a list.' })
  @ApiOkResponse({ type: StatusCountsDto })
  @ApiForbiddenResponse({ description: 'The scope is not for your role' })
  statusCounts(@CurrentUser() actor: AuthUser, @Query() query: ReportsQueryDto): Promise<StatusCountsDto> {
    return this.reports.statusCounts(actor, query);
  }

  @Get('breakdown')
  @ApiOperation({ summary: 'How many reports match, by one or two columns', description: 'Takes the same filters as the list, plus by=level or by=level,institutionId. For charts and breakdowns; most first.' })
  @ApiOkResponse({ type: ReportGroupDto, isArray: true })
  @ApiForbiddenResponse({ description: 'The scope is not for your role' })
  breakdown(@CurrentUser() actor: AuthUser, @Query() query: ReportBreakdownQueryDto): Promise<ReportGroupDto[]> {
    return this.reports.breakdown(actor, query);
  }

  @Get('follow-up-status')
  @ApiOperation({ summary: 'Where my institution’s requests for news stand', description: 'Institution staff: for each report asked about, the offices that have not answered and the newest answer. Reports never asked about are left out.' })
  @ApiOkResponse({ type: FollowUpStatusDto, isArray: true })
  @ApiForbiddenResponse({ description: 'Not institution staff' })
  followUpStatus(@CurrentUser() actor: AuthUser, @Query() query: FollowUpStatusQueryDto): Promise<FollowUpStatusDto[]> {
    return this.reports.followUpStatus(actor, query.ids);
  }

  @Get('summary')
  @ApiOperation({ summary: 'The figures above a list', description: 'Open and urgent reports, reports resolved in the last 30 days against the 30 before, and the oldest still open. Takes the same filters as the list.' })
  @ApiOkResponse({ type: ListSummaryDto })
  @ApiForbiddenResponse({ description: 'The scope is not for your role' })
  summary(@CurrentUser() actor: AuthUser, @Query() query: ReportsQueryDto): Promise<ListSummaryDto> {
    return this.reports.listSummary(actor, query);
  }

  @Get('following')
  @ApiOperation({ summary: 'Every report you follow, most recently changed first, with what changed since you last opened each', description: 'At most 500.' })
  @ApiOkResponse({ type: FollowedReportDto, isArray: true })
  following(@CurrentUser() actor: AuthUser): Promise<FollowedReportDto[]> {
    return this.reports.following(actor);
  }

  @Get('showcase')
  @Public()
  @ApiOperation({ summary: 'Three recent public reports for the landing page, those with a photo first', description: 'Public. Never a sensitive report (theft, assault, a medical emergency…). Cached for two minutes.' })
  @ApiOkResponse({ type: ReportSummaryDto, isArray: true })
  showcase(): Promise<ReportSummaryDto[]> {
    return this.reports.showcase();
  }

  @Get('public/:ref')
  @Public()
  @ApiOperation({
    summary: 'A report’s public page, for anyone with the link',
    description: 'By code (TR-3042) or id. Never who sent it. Sensitive reports (theft, assault, a medical emergency…) name only the sector and district, with no photos, address or steps. Hidden reports are a 404. Cached for a minute.',
  })
  @ApiOkResponse({ type: PublicReportDto })
  @ApiNotFoundResponse()
  publicReport(@Param('ref') ref: string): Promise<PublicReportDto> {
    return this.reports.publicReport(ref);
  }

  @Get('activity')
  @Public()
  @ApiOperation({ summary: 'The latest steps leaders and institutions took on reports, one per report, at most five', description: 'Public, for the landing page. Never a sensitive report. Cached for a minute.' })
  @ApiOkResponse({ type: ReportActivityDto, isArray: true })
  activity(): Promise<ReportActivityDto[]> {
    return this.reports.activity();
  }

  @Get('map')
  @Public()
  @ApiOperation({ summary: 'Pins for the map of Rwanda: every public report matching the filters', description: 'Public. Sensitive reports (theft, assault, a medical emergency…) are left out. Cached.' })
  @ApiOkResponse({ type: MapPinDto, isArray: true })
  map(@Query() query: MapQueryDto): Promise<MapPinDto[]> {
    return this.reports.map(query);
  }

  @Post()
  @ApiOperation({
    summary: 'Send a report',
    description:
      'It is public and with the office and the institution in charge as soon as it is sent. The platform settings decide whether a photo is required (never for emergencies), whether it can be anonymous, and which types are open.',
  })
  @ApiCreatedResponse({ type: ReportDetailDto })
  @ApiBadRequestResponse({ description: 'Breaks a platform setting, or a photo is not yours' })
  @ApiConflictResponse({ description: 'The same person sent a report with the same title and type in the last ten minutes' })
  @ApiTooManyRequestsResponse({ description: 'More than ten reports in an hour from one person' })
  // Ten an hour is more than anyone sees on their street; a script sending reports is stopped.
  @Throttle({ default: { limit: 10, ttl: 60 * 60_000 } })
  create(@CurrentUser() actor: AuthUser, @Body() input: CreateReportDto): Promise<ReportDetailDto> {
    return this.lifecycle.create(actor, input);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One report with its photos, timeline, comments, the people it mentions and what you may do with it' })
  @ApiOkResponse({ type: ReportDetailDto })
  @ApiNotFoundResponse()
  detail(@CurrentUser() actor: AuthUser, @Param('id') id: string): Promise<ReportDetailDto> {
    return this.reports.detail(actor, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Correct your report', description: 'The reporter, while nobody has acted on it.' })
  @ApiOkResponse({ type: ReportDetailDto })
  @ApiForbiddenResponse()
  edit(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Body() patch: EditReportDto): Promise<ReportDetailDto> {
    return this.lifecycle.edit(actor, id, patch);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Withdraw or delete a report', description: 'The reporter while nobody has acted on it; administrators any time.' })
  @ApiNoContentResponse()
  @ApiForbiddenResponse()
  remove(@CurrentUser() actor: AuthUser, @Param('id') id: string): Promise<void> {
    return this.lifecycle.remove(actor, id);
  }

  @NoSystemLog()
  @Post(':id/views')
  @HttpCode(200)
  @ApiOperation({ summary: 'Count a view', description: 'Also marks the report as seen, if you follow it. Opening a sensitive report, or an anonymous one with its reporter named, is written in the audit log.' })
  @ApiOkResponse({ type: ViewResultDto })
  // Opening reports one after another stays well under this; a script counting views over and over does not.
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  view(@CurrentUser() actor: AuthUser, @Param('id') id: string): Promise<ViewResultDto> {
    return this.reports.view(actor, id);
  }

  @Post(':id/status')
  @HttpCode(200)
  @ApiOperation({ summary: 'Change the status', description: 'The office handling it, or the institution it was handed to. Closing needs a note: the reporter is shown it.' })
  @ApiOkResponse({ type: ReportDetailDto })
  @ApiForbiddenResponse()
  setStatus(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Body() change: StatusChangeDto): Promise<ReportDetailDto> {
    return this.lifecycle.setStatus(actor, id, change);
  }

  @Put(':id/category')
  @ApiOperation({ summary: 'File it under another type', description: 'The office handling it.' })
  @ApiOkResponse({ type: ReportDetailDto })
  setCategory(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Body() change: CategoryChangeDto): Promise<ReportDetailDto> {
    return this.lifecycle.setCategory(actor, id, change);
  }

  @Put(':id/priority')
  @ApiOperation({ summary: 'Change how urgent it is', description: 'The office handling it.' })
  @ApiOkResponse({ type: ReportDetailDto })
  setPriority(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Body() change: PriorityChangeDto): Promise<ReportDetailDto> {
    return this.lifecycle.setPriority(actor, id, change);
  }

  @Get(':id/follow-ups')
  @ApiOperation({ summary: 'Institutions’ requests to the offices for news, with who answered', description: 'For everyone but residents.' })
  @ApiOkResponse({ type: FollowUpBatchDto, isArray: true })
  followUps(@CurrentUser() actor: AuthUser, @Param('id') id: string): Promise<FollowUpBatchDto[]> {
    return this.reports.followUps(actor, id);
  }
}
