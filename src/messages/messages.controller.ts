import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiBadRequestResponse, ApiBearerAuth, ApiCreatedResponse, ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { RolePolicy } from '../auth/role.policy.js';
import { ApiPageResponse, type Page } from '../common/pagination.js';
import { AnswersQueryDto, OfficeAnswerDto, MessageDto, MessageFiguresDto, MessagesQueryDto, NewMessageDto, NewReplyDto, ReadFlagDto, RecipientDto, RecipientsQueryDto, ThreadDto, UnreadCountDto } from './messages.dto.js';
import { MessagesService } from './messages.service.js';
import { NoSystemLog } from '../audit/request-context.js';

@ApiTags('Messages')
@ApiBearerAuth()
@Can.Anyone()
@Controller('messages')
export class MessagesController {
  constructor(private readonly messages: MessagesService) {}

  @Get()
  @ApiOperation({ summary: 'Your inbox (with your institution’s shared inbox) or what you sent, most recent activity first' })
  @ApiPageResponse(MessageDto)
  list(@CurrentUser() actor: AuthUser, @Query() query: MessagesQueryDto): Promise<Page<MessageDto>> {
    return this.messages.list(actor, query);
  }

  @Get('counts')
  @ApiOperation({ summary: 'Unread messages, and requests for news you have not answered' })
  @ApiOkResponse({ type: UnreadCountDto })
  counts(@CurrentUser() actor: AuthUser): Promise<UnreadCountDto> {
    return this.messages.counts(actor);
  }

  @Get('figures')
  @ApiOperation({ summary: 'Your inbox in numbers: conversations, unread, sent, waiting for your reply, reply time' })
  @ApiOkResponse({ type: MessageFiguresDto })
  figures(@CurrentUser() actor: AuthUser): Promise<MessageFiguresDto> {
    return this.messages.figures(actor);
  }

  @Get('answers')
  @Can(RolePolicy, 'staff')
  @ApiOperation({ summary: 'The latest answers offices gave to your institution’s requests for news', description: 'Institution staff only; newest first.' })
  @ApiOkResponse({ type: OfficeAnswerDto, isArray: true })
  answers(@CurrentUser() actor: AuthUser, @Query() query: AnswersQueryDto): Promise<OfficeAnswerDto[]> {
    return this.messages.answers(actor, query.limit);
  }

  @Get('recipients')
  @Can(RolePolicy, 'staff')
  @ApiOperation({ summary: 'Leaders and institutions you can write to, matching a name or an area', description: 'At most 8; institutions first when nothing is typed.' })
  @ApiOkResponse({ type: RecipientDto, isArray: true })
  recipients(@CurrentUser() actor: AuthUser, @Query() query: RecipientsQueryDto): Promise<RecipientDto[]> {
    return this.messages.recipients(actor, query.q);
  }

  @Post()
  @Can(RolePolicy, 'staff')
  @ApiOperation({ summary: 'Write to an active leader or to an institution’s shared inbox', description: 'Leaders, institution staff and administrators.' })
  @ApiCreatedResponse({ type: ThreadDto })
  @ApiBadRequestResponse({ description: 'No such recipient' })
  send(@CurrentUser() actor: AuthUser, @Body() input: NewMessageDto): Promise<ThreadDto> {
    return this.messages.send(actor, input);
  }

  @Get(':id')
  @ApiOperation({ summary: 'A thread with its replies', description: 'For its sender and its recipients.' })
  @ApiOkResponse({ type: ThreadDto })
  @ApiNotFoundResponse()
  thread(@CurrentUser() actor: AuthUser, @Param('id') id: string): Promise<ThreadDto> {
    return this.messages.thread(actor, id);
  }

  @Post(':id/replies')
  @ApiOperation({ summary: 'Reply', description: 'A leader’s answer to a request for news also shows on the report, as a progress update.' })
  @ApiCreatedResponse({ type: ThreadDto })
  reply(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Body() body: NewReplyDto): Promise<ThreadDto> {
    return this.messages.reply(actor, id, body);
  }

  @NoSystemLog()
  @Patch(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Mark read or unread', description: 'Its recipient.' })
  @ApiNoContentResponse()
  setRead(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Body() { read }: ReadFlagDto): Promise<void> {
    return this.messages.setRead(actor, id, read);
  }
}
