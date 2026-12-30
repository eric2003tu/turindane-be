import { Controller, Get, Module, Query } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RolePolicy } from '../auth/role.policy.js';
import { ApiPageResponse } from '../common/pagination.js';
import { ModActionDto, ModActionsQueryDto, ModCommentDto, ModCommentsQueryDto, ModerationFiguresDto, ModerationService } from './moderation.service.js';

@ApiTags('Moderation')
@ApiBearerAuth()
@Controller('moderation')
export class ModerationController {
  constructor(private readonly moderation: ModerationService) {}

  @Get('figures')
  @Can(RolePolicy, 'admin')
  @ApiOperation({ summary: 'Open flags, what was kept and taken down, recent actions and suspended accounts' })
  @ApiOkResponse({ type: ModerationFiguresDto })
  figures() {
    return this.moderation.figures();
  }

  @Get('comments')
  @Can(RolePolicy, 'admin')
  @ApiOperation({ summary: 'Residents’ comments, newest first', description: 'A comment is removed with DELETE /reports/{id}/comments/{commentId}.' })
  @ApiPageResponse(ModCommentDto)
  comments(@Query() query: ModCommentsQueryDto) {
    return this.moderation.comments(query);
  }

  @Get('actions')
  @Can(RolePolicy, 'admin')
  @ApiOperation({ summary: 'What administrators did about content and accounts, newest first' })
  @ApiPageResponse(ModActionDto)
  list(@Query() query: ModActionsQueryDto) {
    return this.moderation.list(query);
  }
}

@Module({ controllers: [ModerationController], providers: [ModerationService], exports: [ModerationService] })
export class ModerationModule {}
