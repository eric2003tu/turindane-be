import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { Authenticate, CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ApiBody, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { AuthUser } from '../auth/auth.types.js';
import { TranslateDto, TranslationDto } from './translation.dto.js';
import { TranslationService } from './translation.service.js';
import { NoSystemLog } from '../audit/request-context.js';

@ApiTags('Translations')
@Controller('translations')
export class TranslationController {
  constructor(private readonly translations: TranslationService) {}

  @NoSystemLog()
  @Post()
  @HttpCode(200)
  @Authenticate({ optional: true })
  @Can.Anyone()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Translate what people wrote',
    description:
      'Machine translation by MyMemory of report titles, descriptions, comments, messages and notes, into en, fr or rw. ' +
      'Each text is translated once and stored. Signed in, texts not translated yet are translated now; ' +
      'anonymous visitors get only stored translations. A null translation means: show the text as written and ask again later.',
  })
  @ApiBody({ type: TranslateDto })
  @ApiOkResponse({ type: TranslationDto, isArray: true })
  translate(@CurrentUser() viewer: AuthUser | null, @Body() body: TranslateDto): Promise<TranslationDto[]> {
    return this.translations.translate(body.texts, body.to, { fetch: !!viewer });
  }
}
