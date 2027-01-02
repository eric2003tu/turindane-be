import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsString, Length, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { PageQueryDto } from '../common/pagination.js';
import { optional } from '../common/query.js';
import { IMAGE_PATH, IMAGE_PATH_MESSAGE } from '../institutions/institutions.dto.js';
import { PersonDto } from '../users/users.dto.js';

export const SEVERITIES = ['info', 'warning', 'critical'] as const;
export type Severity = (typeof SEVERITIES)[number];
export const ALERT_SCOPES = ['live', 'past', 'all', 'mine', 'area'] as const;
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const lines = ({ value }: { value: unknown }) => (Array.isArray(value) ? value.map((v) => (typeof v === 'string' ? v.trim() : v)).filter((v) => v !== '') : value);

export class AlertDto {
  @ApiProperty() id: string;
  @ApiProperty() title: string;
  @ApiProperty() message: string;
  @ApiProperty({ enum: SEVERITIES }) severity: Severity;
  @ApiProperty({ example: 'Kimironko, Gasabo', description: 'As people write it: a sector and its district, "Gasabo district", a province or "Rwanda"' }) area: string;
  @ApiPropertyOptional() createdById?: string;
  @ApiPropertyOptional({ type: PersonDto }) createdBy?: PersonDto;
  @ApiProperty() createdAt: string;
  @ApiProperty() expiresAt: string;
  @ApiProperty({ description: 'Not ended by its sender' }) active: boolean;
  @ApiProperty({ description: 'Active and not expired' }) live: boolean;
  @ApiProperty() pinned: boolean;
  @ApiProperty({ type: String, isArray: true, description: 'What to do, one step per line' }) guidance: string[];
  @ApiPropertyOptional() cover?: string;
  @ApiProperty() acknowledgedCount: number;
  @ApiProperty({ description: 'You marked it as seen (false when signed out)' }) acknowledged: boolean;
}

export class AlertsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    enum: ALERT_SCOPES,
    default: 'live',
    description: 'live: active and not expired. past: ended or expired. all. mine: ones you sent. area: live ones covering where you live.',
  })
  @ValidateIf(optional)
  @IsIn(ALERT_SCOPES)
  scope: (typeof ALERT_SCOPES)[number] = 'live';

  @ApiPropertyOptional({ enum: SEVERITIES }) @ValidateIf(optional) @IsIn(SEVERITIES) severity?: Severity;
  @ApiPropertyOptional({ description: 'Words in the title, message or area' }) @Transform(trim) @ValidateIf(optional) @IsString() @Length(1, 100) q?: string;
}

export class NewAlertDto {
  @ApiProperty() @Transform(trim) @IsString() @Length(3, 140) title: string;
  @ApiProperty() @Transform(trim) @IsString() @Length(5, 2000) message: string;
  @ApiProperty({ enum: SEVERITIES }) @IsIn(SEVERITIES) severity: Severity;
  @ApiProperty({ example: 'Kimironko, Gasabo', description: 'Leaders alert their own area or part of it' }) @Transform(trim) @IsString() @Length(3, 120) area: string;
  @ApiProperty({ minimum: 1, maximum: 720, example: 24, description: 'How long it stays live' }) @Type(() => Number) @IsInt() @Min(1) @Max(720) expiresInHours: number;
  @ApiPropertyOptional({ description: 'Kept at the top of the list; administrators only' }) @ValidateIf(optional) @IsBoolean() pinned?: boolean;
  @ApiPropertyOptional({ type: String, isArray: true }) @Transform(lines) @ValidateIf(optional) @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) @MaxLength(200, { each: true }) guidance?: string[];
  @ApiPropertyOptional() @ValidateIf(optional) @Matches(IMAGE_PATH, { message: `cover ${IMAGE_PATH_MESSAGE}` }) cover?: string;
}

export class UpdateAlertDto {
  @ApiPropertyOptional() @Transform(trim) @ValidateIf(optional) @IsString() @Length(3, 140) title?: string;
  @ApiPropertyOptional() @Transform(trim) @ValidateIf(optional) @IsString() @Length(5, 2000) message?: string;
  @ApiPropertyOptional({ enum: SEVERITIES }) @ValidateIf(optional) @IsIn(SEVERITIES) severity?: Severity;
  @ApiPropertyOptional() @Transform(trim) @ValidateIf(optional) @IsString() @Length(3, 120) area?: string;
  @ApiPropertyOptional({ type: String, isArray: true }) @Transform(lines) @ValidateIf(optional) @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) @MaxLength(200, { each: true }) guidance?: string[];
  @ApiPropertyOptional({ nullable: true }) @ValidateIf((_, v) => v !== undefined && v !== null) @Matches(IMAGE_PATH, { message: `cover ${IMAGE_PATH_MESSAGE}` }) cover?: string | null;
  @ApiPropertyOptional({ description: 'Administrators only' }) @ValidateIf(optional) @IsBoolean() pinned?: boolean;
  @ApiPropertyOptional({ description: 'false ends it now; true restarts it for expiresInHours (default 72)' }) @ValidateIf(optional) @IsBoolean() active?: boolean;
  @ApiPropertyOptional({ minimum: 1, maximum: 720 }) @Type(() => Number) @ValidateIf(optional) @IsInt() @Min(1) @Max(720) expiresInHours?: number;
}

export class AlertReachQueryDto {
  @ApiProperty({ description: 'The area as people write it', example: 'Kimironko, Gasabo' })
  @IsString()
  @MaxLength(120)
  area: string;
}

export class AlertReachDto {
  @ApiProperty({ description: 'Whether the area names a sector, a district, a province or Rwanda' }) known: boolean;
  @ApiProperty({ description: 'Whether the signed-in person may alert it: leaders alert their own area or part of it' }) allowed: boolean;
  @ApiProperty({ description: 'Active residents who live there' }) residents: number;
}

export class SentAlertDto {
  @ApiProperty({ type: AlertDto }) alert: AlertDto;
  @ApiProperty({ description: 'Residents notified in the app (those who turned area alerts off are not)' }) notified: number;
  @ApiProperty({ description: 'Residents being texted about this critical alert: those who asked for SMS, when the settings allow it and Pindo is set up' }) texted: number;
}
