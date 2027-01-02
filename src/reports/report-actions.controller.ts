import { Body, Controller, Delete, HttpCode, Param, Post, Put } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Throttle } from '@nestjs/throttler';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { RolePolicy } from '../auth/role.policy.js';
import { ReportCommunityService } from './report-community.service.js';
import { ReportHandlingService } from './report-handling.service.js';
import {
  AddPhotosDto,
  AssignDto,
  EscalateDto,
  FlagReportDto,
  ModerationReasonDto,
  NewCommentDto,
  NoteDto,
  OptionalReasonDto,
  PlanUmugandaDto,
  ReportDetailDto,
  ReportVerdictDto,
  RequiredNoteDto,
  UpdateRequestDto,
} from './reports.dto.js';
import { UmugandaService } from './umuganda.service.js';

/**
 * What people do with a report once it is sent. Each answers with the
 * report as it now stands. Who may do what is the ReportPolicy's call: a 403
 * names no rule, so read `can` on GET /reports/:id to know which buttons to show.
 */
@ApiTags('Report actions')
@ApiBearerAuth()
@Can.Anyone()
@ApiForbiddenResponse({ description: 'Not yours to do' })
@Controller('reports/:id')
export class ReportActionsController {
  constructor(
    private readonly handling: ReportHandlingService,
    private readonly community: ReportCommunityService,
    private readonly umuganda: UmugandaService,
  ) {}

  /* ── Handling ── */

  @Post('escalate')
  @HttpCode(200)
  @ApiOperation({ summary: 'Hand it to an institution', description: 'The office handling it. Its team gets a message in their shared inbox.' })
  @ApiOkResponse({ type: ReportDetailDto })
  escalate(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Body() body: EscalateDto) {
    return this.handling.escalate(actor, id, body);
  }

  @Post('escalate-up')
  @HttpCode(200)
  @ApiOperation({ summary: 'Pass it to the next office up', description: 'The office handling it, with a reason.' })
  @ApiOkResponse({ type: ReportDetailDto })
  escalateUp(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Body() body: RequiredNoteDto) {
    return this.handling.escalateUp(actor, id, body);
  }

  @Post('take-over')
  @HttpCode(200)
  @ApiOperation({ summary: 'Take it over at your level', description: 'A leader above the office handling it, in whose area it is.' })
  @ApiOkResponse({ type: ReportDetailDto })
  takeOver(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Body() body: NoteDto) {
    return this.handling.takeOver(actor, id, body);
  }

  @Post('take-charge')
  @HttpCode(200)
  @ApiOperation({ summary: 'Take charge and start work', description: 'The institution in charge of its type, without waiting for a leader to hand it over.' })
  @ApiOkResponse({ type: ReportDetailDto })
  takeCharge(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.handling.takeCharge(actor, id);
  }

  @Put('assignee')
  @ApiOperation({ summary: 'Give it to a member of the institution handling it, or to nobody in particular' })
  @ApiOkResponse({ type: ReportDetailDto })
  assign(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Body() body: AssignDto) {
    return this.handling.assign(actor, id, body);
  }

  @Post('return')
  @HttpCode(200)
  @ApiOperation({ summary: 'Return it to the community leader', description: 'The institution it was handed to, with a reason.' })
  @ApiOkResponse({ type: ReportDetailDto })
  returnToLeader(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Body() body: RequiredNoteDto) {
    return this.handling.returnToLeader(actor, id, body);
  }

  @Post('follow-ups')
  @ApiOperation({ summary: 'Ask the offices how far it has got', description: 'An institution following it. Each office gets its own message; their replies show on the report.' })
  @ApiCreatedResponse({ type: ReportDetailDto })
  requestUpdate(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Body() body: UpdateRequestDto) {
    return this.handling.requestUpdate(actor, id, body);
  }

  /* ── Community ── */

  @Post('comments')
  @ApiOperation({ summary: 'Comment', description: 'From a leader, institution staff or an administrator it is an official update.' })
  @ApiCreatedResponse({ type: ReportDetailDto })
  @ApiConflictResponse({ description: 'The same person posted the same words on this report in the last ten minutes' })
  @ApiTooManyRequestsResponse({ description: 'More than thirty comments in an hour from one person' })
  // Each comment notifies the reporter and every follower: a flood of them is a flood of notifications.
  @Throttle({ default: { limit: 30, ttl: 60 * 60_000 } })
  comment(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Body() body: NewCommentDto) {
    return this.community.addComment(actor, id, body);
  }

  @Delete('comments/:commentId')
  @Can(RolePolicy, 'admin')
  @ApiOperation({ summary: 'Remove a comment', description: 'Administrators, with a reason for the moderation log.' })
  @ApiOkResponse({ type: ReportDetailDto })
  removeComment(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Param('commentId') commentId: string, @Body() body: ModerationReasonDto) {
    return this.community.removeComment(actor, id, commentId, body);
  }

  @Put('upvote')
  @ApiOperation({ summary: 'Confirm the problem', description: 'Anyone but the reporter. Confirmations help leaders prioritize.' })
  @ApiOkResponse({ type: ReportDetailDto })
  upvote(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.community.setUpvote(actor, id, true);
  }

  @Delete('upvote')
  @ApiOperation({ summary: 'Take back your confirmation' })
  @ApiOkResponse({ type: ReportDetailDto })
  removeUpvote(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.community.setUpvote(actor, id, false);
  }

  @Put('follow')
  @ApiOperation({ summary: 'Follow it, to hear about every change' })
  @ApiOkResponse({ type: ReportDetailDto })
  follow(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.community.setFollow(actor, id, true);
  }

  @Delete('follow')
  @ApiOperation({ summary: 'Stop following it' })
  @ApiOkResponse({ type: ReportDetailDto })
  unfollow(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.community.setFollow(actor, id, false);
  }

  @Post('flag')
  @HttpCode(200)
  @ApiOperation({ summary: 'Tell the administrators something is wrong with this post', description: 'Anyone but the reporter.' })
  @ApiOkResponse({ type: ReportDetailDto })
  @ApiTooManyRequestsResponse({ description: 'More than ten flags in an hour from one person' })
  @Throttle({ default: { limit: 10, ttl: 60 * 60_000 } })
  flag(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Body() body: FlagReportDto) {
    return this.community.flag(actor, id, body);
  }

  @Delete('flag')
  @Can(RolePolicy, 'admin')
  @ApiOperation({ summary: 'Clear a flag', description: 'Administrators.' })
  @ApiOkResponse({ type: ReportDetailDto })
  clearFlag(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Body() body: OptionalReasonDto) {
    return this.community.clearFlag(actor, id, body);
  }

  @Post('unpublish')
  @HttpCode(200)
  @Can(RolePolicy, 'admin')
  @ApiOperation({ summary: 'Take it off the public list', description: 'Administrators. Its reporter still sees it, and why.' })
  @ApiOkResponse({ type: ReportDetailDto })
  unpublish(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Body() body: ModerationReasonDto) {
    return this.community.unpublish(actor, id, body);
  }

  @Post('photos')
  @ApiOperation({ summary: 'Add photos', description: 'The reporter and the people handling it. Photos of the finished fix (stage "after") come from the people handling it.' })
  @ApiCreatedResponse({ type: ReportDetailDto })
  addPhotos(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Body() body: AddPhotosDto) {
    return this.community.addPhotos(actor, id, body);
  }

  @Delete('photos/:photoId')
  @ApiOperation({ summary: 'Remove a photo', description: 'The person who added it, or an administrator (who is asked for a reason).' })
  @ApiOkResponse({ type: ReportDetailDto })
  removePhoto(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Param('photoId') photoId: string, @Body() body: OptionalReasonDto) {
    return this.community.removePhoto(actor, id, photoId, body);
  }

  @Post('feedback')
  @ApiOperation({ summary: 'Rate how it was handled', description: 'The reporter, once it is resolved or closed. Saying a resolved report is not fixed sends it back to the office.' })
  @ApiCreatedResponse({ type: ReportDetailDto })
  feedback(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Body() body: ReportVerdictDto) {
    return this.community.giveFeedback(actor, id, body);
  }

  /* ── Umuganda ── */

  @Post('umuganda')
  @ApiOperation({ summary: 'Plan it for an Umuganda morning', description: 'A leader whose area holds it, for types neighbours can fix themselves.' })
  @ApiCreatedResponse({ type: ReportDetailDto })
  planUmuganda(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Body() body: PlanUmugandaDto) {
    return this.umuganda.plan(actor, id, body);
  }

  @Delete('umuganda')
  @ApiOperation({ summary: 'Take it off the Umuganda list' })
  @ApiOkResponse({ type: ReportDetailDto })
  cancelUmuganda(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.umuganda.cancel(actor, id);
  }

  @Post('umuganda/done')
  @HttpCode(200)
  @ApiOperation({ summary: 'Mark the Umuganda work as done', description: 'The report is resolved, and the reporter is asked whether it is really fixed.' })
  @ApiOkResponse({ type: ReportDetailDto })
  completeUmuganda(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Body() body: NoteDto) {
    return this.umuganda.complete(actor, id, body);
  }
}
