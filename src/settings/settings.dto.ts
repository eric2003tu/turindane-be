import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayUnique, IsArray, IsBoolean, IsInt, Max, Min, ValidateIf } from 'class-validator';
import { IsReportType } from '../common/report-type.validator.js';
import { CATEGORY_IDS } from '../domain/catalog.js';
import type { CategoryId } from '../domain/types.js';

// Every type, the ones administrators added included: the list is filled in place (see setCustomTypes).
export { CATEGORY_IDS };
const optional = (_: unknown, value: unknown) => value !== undefined;

export class SettingsDto {
  @ApiProperty() allowAnonymous: boolean;
  @ApiProperty({ description: 'Residents attach at least one photo, except for urgent categories' }) requirePhoto: boolean;
  @ApiProperty({ description: 'Hand new reports to the institution in charge at once' }) autoRouteToInstitutions: boolean;
  @ApiProperty() smsAlerts: boolean;
  @ApiProperty() emailDigest: boolean;
  @ApiProperty({ type: String, isArray: true, description: 'Categories residents cannot report under' }) disabledCategories: CategoryId[];
  @ApiProperty({ description: 'Minutes a critical report may wait for its first response. Still waiting after that, it moves up to the next leader.' }) responseCritical: number;
  @ApiProperty({ description: 'Minutes a high-priority report may wait for its first response before it counts as overdue' }) responseHigh: number;
  @ApiProperty({ description: 'Minutes a medium-priority report may wait for its first response before it counts as overdue' }) responseMedium: number;
  @ApiProperty({ description: 'Minutes a low-priority report may wait for its first response before it counts as overdue' }) responseLow: number;
  @ApiProperty({ description: 'Days an open report may stay open before it counts as overdue' }) resolveDays: number;
  @ApiProperty({ description: 'Umusanzu Wanjye can send text messages (an SMS provider is set up). Without it, smsAlerts and phone codes do nothing.' }) smsAvailable: boolean;
}

/** What the report form needs to know, open to visitors who report before having an account. */
export class ReportFormSettingsDto {
  @ApiProperty() allowAnonymous: boolean;
  @ApiProperty({ description: 'At least one photo, except for urgent categories' }) requirePhoto: boolean;
  @ApiProperty({ type: String, isArray: true, description: 'Categories nobody can report under' }) disabledCategories: CategoryId[];
  @ApiProperty({ description: 'New reports go straight to the institution in charge of their type when it has staff on Umusanzu Wanjye; otherwise to the local leader' })
  autoRouteToInstitutions: boolean;
}

export class UpdateSettingsDto {
  @ApiPropertyOptional() @ValidateIf(optional) @IsBoolean() allowAnonymous?: boolean;
  @ApiPropertyOptional() @ValidateIf(optional) @IsBoolean() requirePhoto?: boolean;
  @ApiPropertyOptional() @ValidateIf(optional) @IsBoolean() autoRouteToInstitutions?: boolean;
  @ApiPropertyOptional() @ValidateIf(optional) @IsBoolean() smsAlerts?: boolean;
  @ApiPropertyOptional() @ValidateIf(optional) @IsBoolean() emailDigest?: boolean;
  @ApiPropertyOptional({ type: String, isArray: true })
  @ValidateIf(optional)
  @IsArray()
  @ArrayUnique()
  @IsReportType({ each: true })
  disabledCategories?: CategoryId[];
  @ApiPropertyOptional({ minimum: 5, maximum: 43200 }) @ValidateIf(optional) @IsInt() @Min(5) @Max(43200) responseCritical?: number;
  @ApiPropertyOptional({ minimum: 5, maximum: 43200 }) @ValidateIf(optional) @IsInt() @Min(5) @Max(43200) responseHigh?: number;
  @ApiPropertyOptional({ minimum: 5, maximum: 43200 }) @ValidateIf(optional) @IsInt() @Min(5) @Max(43200) responseMedium?: number;
  @ApiPropertyOptional({ minimum: 5, maximum: 43200 }) @ValidateIf(optional) @IsInt() @Min(5) @Max(43200) responseLow?: number;
  @ApiPropertyOptional({ minimum: 1, maximum: 365 }) @ValidateIf(optional) @IsInt() @Min(1) @Max(365) resolveDays?: number;
}
