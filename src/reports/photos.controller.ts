import { Controller, Get, Query } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RolePolicy } from '../auth/role.policy.js';
import { ApiPageResponse, type Page } from '../common/pagination.js';
import { LibraryPhotoDto, PhotoFiguresDto, PhotosQueryDto } from './photos.dto.js';
import { PhotosService } from './photos.service.js';

@ApiTags('Media')
@ApiBearerAuth()
@Can(RolePolicy, 'admin')
@Controller('photos')
export class PhotosController {
  constructor(private readonly photos: PhotosService) {}

  @Get()
  @ApiOperation({ summary: 'Every photo on every report, newest first, with filters', description: 'Administrators. A photo is taken down with DELETE /reports/{id}/photos/{photoId}.' })
  @ApiPageResponse(LibraryPhotoDto)
  list(@Query() query: PhotosQueryDto): Promise<Page<LibraryPhotoDto>> {
    return this.photos.list(query);
  }

  @Get('figures')
  @ApiOperation({ summary: 'The media library in numbers' })
  @ApiOkResponse({ type: PhotoFiguresDto })
  figures(): Promise<PhotoFiguresDto> {
    return this.photos.figures();
  }
}
