import { Controller, HttpCode, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiConflictResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { RolePolicy } from '../auth/role.policy.js';
import { DemoResetDto } from './demo.dto.js';
import { DemoService } from './demo.service.js';

@ApiTags('Admin')
@ApiBearerAuth()
@Controller('admin/demo')
export class DemoController {
  constructor(private readonly demo: DemoService) {}

  @Post('reset')
  @HttpCode(200)
  @Can(RolePolicy, 'admin')
  @Throttle({ default: { limit: 2, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Reload the sample data',
    description:
      'Administrators, when DEMO_RESET_ENABLED=true. Replaces every row with the demo world in one transaction: ' +
      'everyone is signed out and uploads are removed. The demo accounts use the password demo1234.',
  })
  @ApiOkResponse({ type: DemoResetDto })
  @ApiNotFoundResponse({ description: 'Demo reset is turned off' })
  @ApiConflictResponse({ description: 'A reload is already running' })
  reset(@CurrentUser() actor: AuthUser): Promise<DemoResetDto> {
    return this.demo.reset(actor);
  }
}
