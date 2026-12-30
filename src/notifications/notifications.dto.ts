import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsDateString, IsIn, IsString, MaxLength, ValidateIf } from 'class-validator';
import { PageQueryDto } from '../common/pagination.js';
import { QueryBoolean } from '../common/query.js';
import { ApiText } from '../common/text.js';
import type { Text } from '../domain/text.js';
import type { NotificationKind } from '../domain/types.js';

export const NOTIFICATION_KINDS: NotificationKind[] = ['report', 'comment', 'alert', 'message', 'moderation', 'system'];

export class NotificationsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: NOTIFICATION_KINDS })
  @ValidateIf((_, v) => v !== undefined)
  @IsIn(NOTIFICATION_KINDS)
  kind?: NotificationKind;

  @ApiPropertyOptional({ description: 'Only the unread ones' })
  @QueryBoolean()
  unread?: boolean;

  @ApiPropertyOptional({ description: 'Words in the title or the text' })
  @ValidateIf((_, v) => v !== undefined)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ description: 'On or after (ISO date)' }) @ValidateIf((_, v) => v !== undefined) @IsDateString() since?: string;
  @ApiPropertyOptional({ description: 'Before (ISO date)' }) @ValidateIf((_, v) => v !== undefined) @IsDateString() until?: string;
  @ApiPropertyOptional({ enum: ['newest', 'oldest'], default: 'newest' }) @ValidateIf((_, v) => v !== undefined) @IsIn(['newest', 'oldest']) sort?: 'newest' | 'oldest';
}

/** My notifications in numbers. */
export class NotificationFiguresDto {
  @ApiProperty() all: number;
  @ApiProperty() unread: number;
  @ApiProperty({ description: 'Received in the last 7 days' }) week: number;
  @ApiProperty({ description: 'Of those, about reports (updates and comments)' }) weekReports: number;
  @ApiProperty({ description: 'Of those, alerts' }) weekAlerts: number;
}

export const BULK_ACTIONS = ['read', 'unread', 'delete'] as const;

export class BulkNotificationsDto {
  @ApiProperty({ type: [String], maxItems: 100 }) @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @IsString({ each: true }) ids: string[];
  @ApiProperty({ enum: BULK_ACTIONS }) @IsIn(BULK_ACTIONS) action: (typeof BULK_ACTIONS)[number];
}

export class NotificationDto {
  @ApiProperty() id: string;
  @ApiProperty() userId: string;
  @ApiProperty({ enum: NOTIFICATION_KINDS }) kind: NotificationKind;
  @ApiText() title: Text;
  @ApiText() body: Text;
  @ApiProperty({ description: 'The page it opens in the frontend' }) href: string;
  @ApiProperty({ format: 'date-time' }) createdAt: string;
  @ApiProperty() read: boolean;
}

export class SetReadDto {
  @ApiProperty() @IsBoolean() read: boolean;
}

export class CountDto {
  @ApiProperty() count: number;
}
