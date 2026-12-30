import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsString, MaxLength, Validate, ValidateIf, ValidatorConstraint, type ValidationArguments, type ValidatorConstraintInterface } from 'class-validator';
import { optional } from '../common/query.js';
import { DISTRICTS, LEVELS, sectorOf } from '../domain/catalog.js';
import type { AdminLevel } from '../domain/types.js';
import { ReportSummaryDto } from '../reports/reports.dto.js';
import { PersonDto } from '../users/users.dto.js';

export const PERIODS = [7, 30, 90, 365] as const;

@ValidatorConstraint({ name: 'sectorOfDistrict' })
class SectorOfDistrict implements ValidatorConstraintInterface {
  validate(sector: string, args: ValidationArguments) {
    const { district } = args.object as AnalyticsQueryDto;
    return !!district && !!sectorOf(district, sector);
  }
  defaultMessage() {
    return 'sector must be a sector of the district given';
  }
}

export class AnalyticsQueryDto {
  @ApiPropertyOptional({ enum: PERIODS, default: 30, description: 'Length of the period, in days' })
  @Type(() => Number)
  @ValidateIf(optional)
  @IsIn(PERIODS)
  days: (typeof PERIODS)[number] = 30;

  @ApiPropertyOptional({ description: 'Administrators: narrow to a district' }) @ValidateIf(optional) @IsIn(DISTRICTS) district?: string;
  @ApiPropertyOptional({ description: 'Administrators: narrow to a sector of that district' })
  @ValidateIf(optional)
  @IsString()
  @MaxLength(60)
  @Validate(SectorOfDistrict)
  sector?: string;
}

export class AnalyticsScopeDto {
  @ApiProperty({ enum: ['area', 'institution'], description: 'An area of the country, or the reports an institution follows' }) kind: 'area' | 'institution';
  @ApiPropertyOptional({ enum: LEVELS, description: 'For an area: the level of its unit' }) level?: AdminLevel;
  @ApiPropertyOptional({ example: 'sector:Kimironko', description: 'For an area: its office code, as messages store it' }) office?: string;
  @ApiPropertyOptional() province?: string;
  @ApiPropertyOptional() district?: string;
  @ApiPropertyOptional() sector?: string;
  @ApiPropertyOptional() cell?: string;
  @ApiPropertyOptional() institutionId?: string;
}

export class PeriodDto {
  @ApiProperty({ description: 'Reports sent in the period' }) count: number;
  @ApiProperty({ description: 'Of those, resolved by the end of the period' }) resolved: number;
  @ApiPropertyOptional({ description: 'resolved / count' }) rate?: number;
  @ApiPropertyOptional({ description: 'Average hours to a first response' }) responseHours?: number;
  @ApiPropertyOptional({ description: 'Average hours to resolution' }) resolutionHours?: number;
}

export class TotalsDto {
  @ApiProperty() all: number;
  @ApiProperty({ description: 'Received or in progress' }) open: number;
  @ApiProperty({ description: 'Open past the platform’s response targets' }) overdue: number;
  @ApiProperty({ description: 'Received and not with an institution: waiting on a leader' }) awaiting: number;
  @ApiProperty({ description: 'Open and critical' }) critical: number;
  @ApiProperty() resolved: number;
  @ApiProperty() closed: number;
  @ApiProperty({ description: 'On the Umuganda list and not done yet' }) umuganda: number;
}

export class BreakdownItemDto {
  @ApiProperty({ example: 'water', description: 'A category, priority, status, area name or institution id' }) key: string;
  @ApiProperty({ description: 'Reports sent in the period' }) period: number;
  @ApiProperty({ description: 'Of those, resolved now' }) resolved: number;
  @ApiProperty({ description: 'Open now, whenever they were sent' }) open: number;
  @ApiPropertyOptional({ description: 'Average hours to resolve the period’s resolved reports' }) resolutionHours?: number;
}

export class LeaderPerformanceDto {
  @ApiProperty({ type: PersonDto }) leader: PersonDto;
  @ApiProperty({ example: 'sector:Kimironko' }) office: string;
  @ApiProperty({ description: 'Reports of the period with this leader' }) assigned: number;
  @ApiProperty() resolved: number;
  @ApiPropertyOptional() rate?: number;
  @ApiPropertyOptional({ description: 'Average hours to a first response' }) responseHours?: number;
}

export class AreaBreakdownDto {
  @ApiProperty({ enum: ['province', ...LEVELS, 'village'], description: 'The level the area is broken down by' }) level: string;
  @ApiProperty({ type: BreakdownItemDto, isArray: true, description: 'Most reports first' }) items: BreakdownItemDto[];
}

export class TrendPointDto {
  @ApiProperty({ example: '2026-12-28' }) date: string;
  @ApiProperty() submitted: number;
  @ApiProperty() resolved: number;
}

export class RatingDto {
  @ApiPropertyOptional() average?: number;
  @ApiProperty() count: number;
}

export class AnalyticsOverviewDto {
  @ApiProperty({ type: AnalyticsScopeDto }) scope: AnalyticsScopeDto;
  @ApiProperty() days: number;
  @ApiProperty({ type: PeriodDto, description: 'The last `days` days' }) current: PeriodDto;
  @ApiProperty({ type: PeriodDto, description: 'The `days` days before, judged as they stood at their end' }) previous: PeriodDto;
  @ApiProperty({ type: TotalsDto, description: 'Now, all time' }) totals: TotalsDto;
  @ApiProperty({ type: BreakdownItemDto, isArray: true, description: 'The breakdowns count reports sent in the period' }) byStatus: BreakdownItemDto[];
  @ApiProperty({ type: BreakdownItemDto, isArray: true }) byCategory: BreakdownItemDto[];
  @ApiProperty({ type: BreakdownItemDto, isArray: true }) byPriority: BreakdownItemDto[];
  @ApiProperty({ type: AreaBreakdownDto }) byArea: AreaBreakdownDto;
  @ApiProperty({ type: BreakdownItemDto, isArray: true, description: 'Reports handed to each institution; key is its id' }) byInstitution: BreakdownItemDto[];
  @ApiProperty({ type: LeaderPerformanceDto, isArray: true, description: 'Administrators: each leader with reports in the period, most first' }) byLeader: LeaderPerformanceDto[];
  @ApiProperty({ type: TrendPointDto, isArray: true, description: 'One point per day, oldest first' }) trend: TrendPointDto[];
  @ApiProperty({ type: RatingDto, description: 'Reporters’ ratings given in the period' }) rating: RatingDto;
}

export class PublicStatsDto {
  @ApiProperty({ description: 'Reports sent in the last 30 days' }) reports30: number;
  @ApiProperty({ description: 'Of those, resolved' }) resolved30: number;
  @ApiPropertyOptional() resolutionRate?: number;
  @ApiPropertyOptional({ description: 'Average hours to a first response, last 30 days' }) responseHours?: number;
  @ApiProperty() openNow: number;
  @ApiProperty({ description: 'Area alerts live right now' }) liveAlerts: number;
  @ApiProperty({ description: 'Districts with a report in the last 30 days' }) districts: number;
  @ApiProperty() institutions: number;
  @ApiProperty({ description: 'Active accounts' }) people: number;
}

export class DigestUmugandaDto {
  @ApiProperty({ example: '2027-01-30' }) day: string;
  @ApiProperty({ description: 'Reports on the list for that morning' }) jobs: number;
}

export class DigestDto {
  @ApiProperty() from: string;
  @ApiProperty() to: string;
  @ApiProperty({ description: 'Reports sent in during the week' }) received: number;
  @ApiProperty({ description: 'Reports resolved during the week' }) resolved: number;
  @ApiProperty({ description: 'Open now, whenever they came in' }) open: number;
  @ApiProperty({ description: 'Area alerts sent during the week' }) alerts: number;
  @ApiPropertyOptional({ description: 'Average hours to a first answer, for reports sent this week that got one' }) responseHours?: number;
  @ApiProperty({ type: ReportSummaryDto, isArray: true, description: 'Up to three open reports, most urgent first' }) attention: ReportSummaryDto[];
  @ApiProperty({ type: ReportSummaryDto, isArray: true, description: 'Up to three reports resolved this week, latest first' }) fixed: ReportSummaryDto[];
  @ApiProperty({ type: DigestUmugandaDto }) umuganda: DigestUmugandaDto;
}

export class DigestSentDto {
  @ApiProperty({ description: 'People who got this week’s digest' }) recipients: number;
}
