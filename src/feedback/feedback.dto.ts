import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsString, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { PageQueryDto } from '../common/pagination.js';
import { optional, QueryBoolean } from '../common/query.js';
import { LEVELS } from '../domain/catalog.js';
import type { AdminLevel } from '../domain/types.js';
import { PersonDto } from '../users/users.dto.js';

export const TOPICS = ['idea', 'problem', 'praise'] as const;
export type Topic = (typeof TOPICS)[number];
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class PlatformFeedbackDto {
  @ApiProperty({ minimum: 1, maximum: 5 }) @Type(() => Number) @IsInt() @Min(1) @Max(5) rating: number;
  @ApiPropertyOptional({ enum: TOPICS }) @ValidateIf(optional) @IsIn(TOPICS) topic?: Topic;
  @ApiPropertyOptional() @Transform(trim) @ValidateIf(optional) @IsString() @MaxLength(2000) comment?: string;
}

export class FeedbackReportDto {
  @ApiProperty() id: string;
  @ApiProperty({ example: 'TR-3042' }) code: string;
  @ApiProperty() title: string;
  @ApiProperty({ enum: LEVELS }) level: AdminLevel;
  @ApiPropertyOptional() institutionId?: string;
  @ApiProperty() district: string;
  @ApiProperty() sector: string;
  @ApiProperty() cell: string;
}

export class FeedbackDto {
  @ApiProperty() id: string;
  @ApiPropertyOptional() userId?: string;
  @ApiPropertyOptional({ type: PersonDto }) user?: PersonDto;
  @ApiPropertyOptional({ type: FeedbackReportDto, description: 'Missing for feedback about the platform' }) report?: FeedbackReportDto;
  @ApiProperty({ minimum: 1, maximum: 5 }) rating: number;
  @ApiPropertyOptional({ description: 'For a report: is the problem really gone?' }) fixed?: boolean;
  @ApiPropertyOptional() comment?: string;
  @ApiPropertyOptional({ enum: TOPICS }) topic?: Topic;
  @ApiProperty() at: string;
  @ApiProperty({ description: 'A "not fixed" answer sent the report back' }) reopened: boolean;
}

export class FeedbackQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: ['report', 'platform'] }) @ValidateIf(optional) @IsIn(['report', 'platform']) kind?: 'report' | 'platform';
  @ApiPropertyOptional({ minimum: 1, maximum: 5 }) @Type(() => Number) @ValidateIf(optional) @IsInt() @Min(1) @Max(5) rating?: number;
  @ApiPropertyOptional({ enum: TOPICS }) @ValidateIf(optional) @IsIn(TOPICS) topic?: Topic;
  @ApiPropertyOptional({ description: 'Only verdicts that sent the report back' }) @QueryBoolean() reopened?: boolean;
  @ApiPropertyOptional({ description: 'The institution that handled the report' }) @ValidateIf(optional) @IsString() institutionId?: string;
  @ApiPropertyOptional({ enum: LEVELS, description: 'The office level handling the report' }) @ValidateIf(optional) @IsIn(LEVELS) level?: AdminLevel;
  @ApiPropertyOptional({ description: 'The report’s district' }) @ValidateIf(optional) @IsString() district?: string;
  @ApiPropertyOptional({ description: 'Words in the comment or the report’s title' }) @Transform(trim) @ValidateIf(optional) @IsString() @MaxLength(100) q?: string;
  @ApiPropertyOptional({ description: 'On or after (ISO date)' }) @ValidateIf(optional) @IsDateString() since?: string;
  @ApiPropertyOptional({ description: 'Before (ISO date)' }) @ValidateIf(optional) @IsDateString() until?: string;
  @ApiPropertyOptional({ enum: ['newest', 'oldest', 'best', 'worst'], default: 'newest' }) @ValidateIf(optional) @IsIn(['newest', 'oldest', 'best', 'worst']) sort?: 'newest' | 'oldest' | 'best' | 'worst';
}

export class HandlerRatingDto {
  @ApiProperty({ example: 'level:cell', description: 'An institution id, or level:<level> for reports an office handled' }) key: string;
  @ApiPropertyOptional() institutionId?: string;
  @ApiPropertyOptional({ enum: LEVELS }) level?: AdminLevel;
  @ApiProperty() average: number;
  @ApiProperty() count: number;
}

export class RatingSpreadDto {
  @ApiProperty({ minimum: 1, maximum: 5 }) rating: number;
  @ApiProperty() count: number;
}

export class FeedbackStatsDto {
  @ApiProperty({ description: 'Verdicts on reports, all time' }) verdicts: number;
  @ApiPropertyOptional({ description: 'Average rating over the last 30 days' }) average?: number;
  @ApiPropertyOptional({ description: 'Average rating over the 30 days before that' }) previousAverage?: number;
  @ApiPropertyOptional({ description: 'Share of verdicts saying the problem is gone' }) fixedShare?: number;
  @ApiProperty({ description: 'Reports sent back because they were not fixed' }) reopened: number;
  @ApiPropertyOptional({ description: 'Share of reports resolved in the last 90 days that their reporter rated' }) ratedShare?: number;
  @ApiProperty({ description: 'Reports resolved in the last 90 days' }) resolved90: number;
  @ApiProperty({ description: 'Of those, rated by their reporter' }) rated90: number;
  @ApiProperty({ type: RatingSpreadDto, isArray: true, description: '5 down to 1' }) spread: RatingSpreadDto[];
  @ApiProperty({ type: HandlerRatingDto, isArray: true, description: 'Best first' }) byHandler: HandlerRatingDto[];
  @ApiProperty({ description: 'Notes about the platform' }) platform: number;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'number' }, example: { idea: 4, problem: 2, praise: 7 } }) topics: Record<string, number>;
}
