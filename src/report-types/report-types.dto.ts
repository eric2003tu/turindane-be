import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsString, Length, Matches, ValidateIf } from 'class-validator';
import { CATEGORY_GROUPS } from '../domain/catalog.js';
import { optional } from '../common/query.js';

const GROUPS = CATEGORY_GROUPS.map((g) => g.id);

/** The pictures a type added by an administrator may show: names the frontend knows (lib/report-types.ts). */
export const TYPE_ICONS = [
  'alert',
  'bug',
  'building',
  'bus',
  'dog',
  'factory',
  'file',
  'flame',
  'graduation',
  'heart',
  'house',
  'landmark',
  'leaf',
  'lock',
  'megaphone',
  'package',
  'pill',
  'recycle',
  'scale',
  'shield',
  'signal',
  'store',
  'trash',
  'tree',
  'users',
  'wallet',
  'waves',
  'wifi',
  'wrench',
  'zap',
] as const;

export class ReportTypeDto {
  @ApiProperty({ example: 'electricity' }) id: string;
  @ApiProperty({ description: 'In English. For the app’s own types, a dictionary key the frontend translates' }) label: string;
  @ApiProperty() description: string;
  @ApiProperty({ enum: GROUPS, description: 'Where the report form lists it' }) group: string;
  @ApiProperty({ description: 'An emergency: people are told to call 112 first, and a photo is never required' }) urgent: boolean;
  @ApiProperty({ description: 'Its public page names only the sector and district, and shows no photos and no steps' }) sensitive: boolean;
  @ApiProperty({ description: 'It skips the local leaders and has no public page' }) private: boolean;
  @ApiProperty({ description: 'Added by an administrator: it can be edited or removed, and carries its own French and Kinyarwanda' }) custom: boolean;
  @ApiPropertyOptional() labelFr?: string;
  @ApiPropertyOptional() labelRw?: string;
  @ApiPropertyOptional() descriptionFr?: string;
  @ApiPropertyOptional() descriptionRw?: string;
  @ApiPropertyOptional({ enum: TYPE_ICONS }) icon?: string;
  @ApiPropertyOptional({ description: 'The institution in charge; none: local leaders handle it' }) institutionId?: string;
}

export class ReportTypeInputDto {
  @ApiProperty({ example: 'Illegal dumping' }) @IsString() @Length(2, 60) label: string;
  @ApiProperty({ example: 'Dépôt sauvage' }) @IsString() @Length(2, 60) labelFr: string;
  @ApiProperty({ example: 'Kumena imyanda ahatabigenewe' }) @IsString() @Length(2, 60) labelRw: string;
  @ApiProperty() @IsString() @Length(3, 160) description: string;
  @ApiProperty() @IsString() @Length(3, 160) descriptionFr: string;
  @ApiProperty() @IsString() @Length(3, 160) descriptionRw: string;
  @ApiProperty({ enum: TYPE_ICONS }) @IsIn(TYPE_ICONS) icon: string;
  @ApiProperty({ enum: GROUPS }) @IsIn(GROUPS) group: string;
  @ApiProperty() @IsBoolean() urgent: boolean;
  @ApiProperty() @IsBoolean() sensitive: boolean;
  @ApiPropertyOptional({ nullable: true, description: 'The institution in charge; null: local leaders handle it' })
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  institutionId?: string | null;
}

export class NewReportTypeDto extends ReportTypeInputDto {
  @ApiPropertyOptional({ example: 'illegal-dumping', description: 'Lowercase letters, digits and dashes. Left out: made from the English name. It never changes.' })
  @ValidateIf(optional)
  @Matches(/^[a-z0-9]+(-[a-z0-9]+)*$/, { message: 'id must be lowercase letters, digits and dashes' })
  @Length(2, 40)
  id?: string;
}

/** Only the institution in charge can change for one of the app’s own types. */
export class ReportTypeInstitutionDto {
  @ApiProperty({ nullable: true, type: String, description: 'null: local leaders handle it' })
  @ValidateIf((_, v) => v !== null)
  @IsString()
  institutionId: string | null;
}
