import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { Throttle } from '@nestjs/throttler';
import { ApiAcceptedResponse, ApiOperation, ApiTags, ApiTooManyRequestsResponse } from '@nestjs/swagger';
import { ContactDto } from './messages.dto.js';
import { MessagesService } from './messages.service.js';

@ApiTags('Contact')
@Controller('contact')
export class ContactController {
  constructor(private readonly messages: MessagesService) {}

  @Post()
  @Public()
  @HttpCode(202)
  @Throttle({ default: { limit: 5, ttl: 60 * 60_000 } })
  @ApiOperation({
    summary: 'Writes to Umusanzu Wanjye through the public contact form',
    description: 'Anyone, signed in or not. The message reaches every administrator’s inbox; they answer by email or phone. Five messages an hour from one address.',
  })
  @ApiAcceptedResponse({ description: 'Received' })
  @ApiTooManyRequestsResponse()
  async contact(@Body() body: ContactDto): Promise<void> {
    await this.messages.contact(body);
  }
}
