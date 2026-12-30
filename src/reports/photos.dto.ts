import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsDateString, IsIn, IsString, MaxLength, ValidateIf } from 'class-validator';
import { PageQueryDto } from '../common/pagination.js';
import { optional } from '../common/query.js';
import type { CategoryId } from '../domain/types.js';
import { CATEGORY_IDS } from '../settings/settings.dto.js';
import { PersonDto } from '../users/users.dto.js';

export const PHOTO_STAGES = ['report', 'update', 'after'] as const;
export type PhotoStage = (typeof PHOTO_STAGES)[number];

export class PhotosQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: PHOTO_STAGES }) @ValidateIf(optional) @IsIn(PHOTO_STAGES) stage?: PhotoStage;
  @ApiPropertyOptional({ enum: CATEGORY_IDS, description: 'The report’s category' }) @ValidateIf(optional) @IsIn(CATEGORY_IDS) category?: CategoryId;
  @ApiPropertyOptional({ description: 'The report’s district' }) @ValidateIf(optional) @IsString() district?: string;
  @ApiPropertyOptional({ enum: ['resident', 'staff'], description: 'Added by a resident, or by someone handling the report' })
  @ValidateIf(optional)
  @IsIn(['resident', 'staff'])
  by?: 'resident' | 'staff';
  @ApiPropertyOptional({ description: 'Part of the report’s title or its code (TR-3042)' })
  @ValidateIf(optional)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  q?: string;
  @ApiPropertyOptional({ description: 'Added on or after (ISO date)' }) @ValidateIf(optional) @IsDateString() since?: string;
  @ApiPropertyOptional({ description: 'Added before (ISO date)' }) @ValidateIf(optional) @IsDateString() until?: string;
  @ApiPropertyOptional({ enum: ['newest', 'oldest'], default: 'newest' }) @ValidateIf(optional) @IsIn(['newest', 'oldest']) sort?: 'newest' | 'oldest';
}

export class PhotoReportDto {
  @ApiProperty() id: string;
  @ApiProperty({ example: 'TR-3042' }) code: string;
  @ApiProperty() title: string;
  @ApiProperty({ enum: CATEGORY_IDS }) category: CategoryId;
  @ApiProperty() district: string;
  @ApiProperty() sector: string;
  @ApiProperty() cell: string;
}

/** A photo on a report, as the administrators' media library lists it. */
export class LibraryPhotoDto {
  @ApiProperty() id: string;
  @ApiProperty({ description: 'A library path (/photos/…) or an uploaded file (/media/<id>)' }) src: string;
  @ApiProperty({ enum: PHOTO_STAGES }) stage: PhotoStage;
  @ApiProperty() at: string;
  @ApiPropertyOptional({ type: PersonDto, description: 'Missing when the account was removed' }) by?: PersonDto;
  @ApiProperty({ type: PhotoReportDto }) report: PhotoReportDto;
}

export class PhotoFiguresDto {
  @ApiProperty() photos: number;
  @ApiProperty({ description: 'Reports with at least one photo' }) reports: number;
  @ApiProperty({ description: 'Added in the last 7 days' }) week: number;
  @ApiProperty({ description: 'Photos of finished fixes' }) after: number;
  @ApiProperty({ description: 'Open reports with no photo' }) openWithout: number;
}
