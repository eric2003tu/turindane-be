import { Controller, Get } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { ActivityDto, BadgesDto } from './badges.dto.js';
import { BadgesService } from './badges.service.js';

@ApiTags('My account')
@ApiBearerAuth()
@Controller('me')
export class BadgesController {
  constructor(private readonly badges: BadgesService) {}

  @Get('counts')
  @Can.Anyone()
  @ApiOperation({ summary: 'What waits for me', description: 'The numbers beside the menu items, for the signed-in person’s role.' })
  @ApiOkResponse({ type: BadgesDto })
  counts(@CurrentUser() actor: AuthUser): Promise<BadgesDto> {
    return this.badges.counts(actor);
  }

  @Get('activity')
  @Can.Anyone()
  @ApiOperation({ summary: 'My figures', description: 'The numbers at the top of the profile page, for the signed-in person’s role.' })
  @ApiOkResponse({ type: ActivityDto })
  activity(@CurrentUser() actor: AuthUser): Promise<ActivityDto> {
    return this.badges.activity(actor);
  }
}
