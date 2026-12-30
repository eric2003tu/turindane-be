import { Controller, Get, Param, Post, Res, StreamableFile, UploadedFile, UseInterceptors } from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { FileInterceptor } from '@nestjs/platform-express';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiCreatedResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { AuthUser } from '../auth/auth.types.js';
import { MediaDto, MediaUploadDto } from './media.dto.js';
import { MAX_UPLOAD_BYTES, MediaService, type UploadedImage } from './media.service.js';

@ApiTags('Media')
@Controller('media')
export class MediaController {
  constructor(private readonly media: MediaService) {}

  @Post()
  @ApiBearerAuth()
  @Can.Anyone()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 5 } }))
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: MediaUploadDto })
  @ApiOperation({ summary: 'Upload a photo', description: 'Returns the path to use in a report’s photos or an institution’s logo.' })
  @ApiCreatedResponse({ type: MediaDto })
  upload(@CurrentUser() actor: AuthUser, @UploadedFile() file: UploadedImage | undefined): Promise<MediaDto> {
    return this.media.upload(actor, file);
  }

  @Get(':id')
  @Public()
  @SkipThrottle()
  @ApiOperation({ summary: 'An uploaded photo' })
  @ApiOkResponse({ description: 'The image bytes', content: { 'image/*': { schema: { type: 'string', format: 'binary' } } } })
  @ApiNotFoundResponse()
  async get(@Param('id') id: string, @Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    const image = await this.media.get(id);
    res.set({
      'Content-Type': image.mime,
      // An id always names the same bytes.
      'Cache-Control': 'public, max-age=31536000, immutable',
      ETag: `"${id}"`,
      'Last-Modified': image.createdAt.toUTCString(),
      'X-Content-Type-Options': 'nosniff',
      // Served across origins to the frontend's <img> tags.
      'Cross-Origin-Resource-Policy': 'cross-origin',
    });
    return new StreamableFile(Buffer.from(image.data));
  }
}
