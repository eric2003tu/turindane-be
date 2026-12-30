import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PersonDto } from '../users/users.dto.js';
import { IsString, MaxLength, ValidateIf } from 'class-validator';
import { optional } from '../common/query.js';
import { ReportSummaryDto } from './reports.dto.js';

export class UmugandaDayDto {
  @ApiProperty({ example: '2027-01-30' }) date: string;
  @ApiProperty({ description: '8:00, Kigali time' }) start: string;
  @ApiProperty({ description: '11:00, Kigali time' }) end: string;
  @ApiProperty({ description: 'The morning is under way' }) live: boolean;
}

export class UmugandaAreaDto {
  @ApiPropertyOptional() province?: string;
  @ApiPropertyOptional() district?: string;
  @ApiPropertyOptional() sector?: string;
  @ApiPropertyOptional() cell?: string;
}

export class UmugandaOverviewDto {
  @ApiProperty({ type: UmugandaDayDto }) next: UmugandaDayDto;
  @ApiProperty({ type: UmugandaDayDto, isArray: true, description: 'The next three mornings, for a date picker' }) upcoming: UmugandaDayDto[];
  @ApiProperty({ type: UmugandaAreaDto, description: 'The area the lists cover' }) area: UmugandaAreaDto;
  @ApiProperty({ type: ReportSummaryDto, isArray: true, description: 'Reports on the list and not done yet, soonest first' }) planned: ReportSummaryDto[];
  @ApiProperty({ type: ReportSummaryDto, isArray: true, description: 'Fixed during Umuganda in the last year, newest first (at most 100)' }) done: ReportSummaryDto[];
  @ApiProperty({ description: 'Fixed during Umuganda since 1 January' }) doneThisYear: number;
  @ApiProperty({ type: PersonDto, isArray: true, description: 'The people who put the planned jobs on the list' }) organisers: PersonDto[];
}

export class UmugandaQueryDto {
  @ApiPropertyOptional({ description: 'Default: your own area' }) @ValidateIf(optional) @IsString() @MaxLength(60) district?: string;
  @ApiPropertyOptional() @ValidateIf(optional) @IsString() @MaxLength(60) sector?: string;
  @ApiPropertyOptional() @ValidateIf(optional) @IsString() @MaxLength(60) cell?: string;
}
