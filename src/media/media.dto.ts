import { ApiProperty } from '@nestjs/swagger';

export class MediaDto {
  @ApiProperty() id: string;
  @ApiProperty({ example: '/api/media/0193f5c2-7a4e-7c1e-9f00-2b6f7a1c9e10', description: 'Put this in a report’s photos or an institution’s logo' }) src: string;
  @ApiProperty({ enum: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] }) mime: string;
  @ApiProperty({ description: 'Bytes' }) size: number;
}

/** For Swagger's upload form. */
export class MediaUploadDto {
  @ApiProperty({ type: 'string', format: 'binary', description: 'A JPEG, PNG, WebP or GIF image, up to 5 MB' }) file: unknown;
}
