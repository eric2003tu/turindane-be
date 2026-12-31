import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayUnique, IsArray, IsBoolean, IsIn, IsInt, Max, Min, ValidateIf } from 'class-validator';
import { CATEGORIES } from '../domain/catalog.js';
import type { CategoryId } from '../domain/types.js';

export const CATEGORY_IDS = CATEGORIES.map((c) => c.id);
const optional = (_: unknown, value: unknown) => value !== undefined;

export class SettingsDto {
  @ApiProperty() allowAnonymous: boolean;
  @ApiProperty({ description: 'Residents attach at least one photo, except for urgent categories' }) requirePhoto: boolean;
  @ApiProperty({ description: 'Hand new reports to the institution in charge at once' }) autoRouteToInstitutions: boolean;
  @ApiProperty() smsAlerts: boolean;
  @ApiProperty() emailDigest: boolean;
  @ApiProperty({ enum: CATEGORY_IDS, isArray: true, description: 'Categories residents cannot report under' }) disabledCategories: CategoryId[];
  @ApiProperty({ description: 'Hours an open report may wait for its first response before it counts as overdue' }) responseHours: number;
  @ApiProperty({ description: 'Days an open report may stay open before it counts as overdue' }) resolveDays: number;
}

/** What the report form needs to know, open to visitors who report before having an account. */
export class ReportFormSettingsDto {
  @ApiProperty() allowAnonymous: boolean;
  @ApiProperty({ description: 'At least one photo, except for urgent categories' }) requirePhoto: boolean;
  @ApiProperty({ enum: CATEGORY_IDS, isArray: true, description: 'Categories nobody can report under' }) disabledCategories: CategoryId[];
}

export class UpdateSettingsDto {
  @ApiPropertyOptional() @ValidateIf(optional) @IsBoolean() allowAnonymous?: boolean;
  @ApiPropertyOptional() @ValidateIf(optional) @IsBoolean() requirePhoto?: boolean;
  @ApiPropertyOptional() @ValidateIf(optional) @IsBoolean() autoRouteToInstitutions?: boolean;
  @ApiPropertyOptional() @ValidateIf(optional) @IsBoolean() smsAlerts?: boolean;
  @ApiPropertyOptional() @ValidateIf(optional) @IsBoolean() emailDigest?: boolean;
  @ApiPropertyOptional({ enum: CATEGORY_IDS, isArray: true })
  @ValidateIf(optional)
  @IsArray()
  @ArrayUnique()
  @IsIn(CATEGORY_IDS, { each: true })
  disabledCategories?: CategoryId[];
  @ApiPropertyOptional({ minimum: 1, maximum: 720 }) @ValidateIf(optional) @IsInt() @Min(1) @Max(720) responseHours?: number;
  @ApiPropertyOptional({ minimum: 1, maximum: 365 }) @ValidateIf(optional) @IsInt() @Min(1) @Max(365) resolveDays?: number;
}
