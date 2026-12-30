import { Controller, Get, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { UmugandaOverviewDto, UmugandaQueryDto } from './umuganda.dto.js';
import { UmugandaService } from './umuganda.service.js';

@ApiTags('Umuganda')
@ApiBearerAuth()
@Can.Anyone()
@Controller('umuganda')
export class UmugandaController {
  constructor(private readonly umuganda: UmugandaService) {}

  @Get()
  @ApiOperation({
    summary: 'The next Umuganda mornings, and the reports on the list in an area',
    description: 'Community work on the last Saturday of every month, 8:00 to 11:00 Kigali time. The area defaults to your own: a leader’s unit, a resident’s sector.',
  })
  @ApiOkResponse({ type: UmugandaOverviewDto })
  overview(@CurrentUser() actor: AuthUser, @Query() query: UmugandaQueryDto): Promise<UmugandaOverviewDto> {
    return this.umuganda.overview(actor, query);
  }
}
