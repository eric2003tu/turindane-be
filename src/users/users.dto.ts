import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsDateString, IsEmail, IsIn, IsString, Length, MaxLength, MinLength, ValidateIf, ValidateNested } from 'class-validator';
import { PageQueryDto } from '../common/pagination.js';
import { PlaceDto, PlaceResponseDto } from '../common/place.dto.js';
import { ApiText } from '../common/text.js';
import { LEVELS, PROVINCE_IDS } from '../domain/catalog.js';
import type { Text } from '../domain/text.js';
import type { AdminLevel, Role } from '../domain/types.js';
import { LANGUAGES, type Language } from '../translation/mymemory.client.js';

export const ROLE_IDS: Role[] = ['resident', 'leader', 'institution', 'admin'];
export const USER_SORTS = ['name', 'name_desc', 'newest', 'oldest'] as const;
export type UserSort = (typeof USER_SORTS)[number];
const optional = (_: unknown, value: unknown) => value !== undefined;

export class PreferencesDto {
  @ApiProperty({ description: 'Alerts for my area' }) @IsBoolean() areaAlerts: boolean;
  @ApiProperty({ description: 'Changes to reports I follow' }) @IsBoolean() reportUpdates: boolean;
  @ApiProperty({ description: 'Comments on reports I follow' }) @IsBoolean() comments: boolean;
  @ApiProperty({ description: 'Critical alerts by SMS too' }) @IsBoolean() sms: boolean;
  @ApiProperty({ description: 'The weekly digest' }) @IsBoolean() weeklyDigest: boolean;
}

export class UserDto {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
  @ApiPropertyOptional({ description: 'Missing for a resident who joined with a phone number only' }) email?: string;
  @ApiProperty() phone: string;
  @ApiProperty({ enum: ROLE_IDS }) role: Role;
  @ApiProperty({ type: PlaceResponseDto }) place: PlaceResponseDto;
  @ApiProperty({ format: 'date-time' }) joinedAt: string;
  @ApiProperty({ enum: ['active', 'suspended'] }) status: 'active' | 'suspended';
  @ApiText({ required: false, description: 'Job title' }) title?: Text;
  @ApiPropertyOptional({ enum: LEVELS, description: 'For leaders: the level of the unit they lead' }) leaderLevel?: AdminLevel;
  @ApiPropertyOptional({ description: 'For institution staff' }) institutionId?: string;
  @ApiPropertyOptional() bio?: string;
  @ApiProperty({ type: PreferencesDto }) prefs: PreferencesDto;
}

/** Someone shown beside a report or a message: no contact details. */
export class PersonDto {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
  @ApiProperty({ enum: ROLE_IDS }) role: Role;
  @ApiText({ required: false }) title?: Text;
  @ApiPropertyOptional({ enum: LEVELS }) leaderLevel?: AdminLevel;
  @ApiPropertyOptional() institutionId?: string;
}

export class UsersQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: ROLE_IDS }) @ValidateIf(optional) @IsIn(ROLE_IDS) role?: Role;
  @ApiPropertyOptional({ enum: ['active', 'suspended'] }) @ValidateIf(optional) @IsIn(['active', 'suspended']) status?: 'active' | 'suspended';
  @ApiPropertyOptional({ enum: LEVELS }) @ValidateIf(optional) @IsIn(LEVELS) leaderLevel?: AdminLevel;
  @ApiPropertyOptional() @ValidateIf(optional) @IsString() institutionId?: string;
  @ApiPropertyOptional({ enum: PROVINCE_IDS }) @ValidateIf(optional) @IsIn(PROVINCE_IDS) province?: string;
  @ApiPropertyOptional() @ValidateIf(optional) @IsString() district?: string;
  @ApiPropertyOptional() @ValidateIf(optional) @IsString() sector?: string;
  @ApiPropertyOptional() @ValidateIf(optional) @IsString() cell?: string;
  @ApiPropertyOptional({ description: 'Part of a name, email or phone number' }) @ValidateIf(optional) @IsString() @MaxLength(100) search?: string;
  @ApiPropertyOptional({ description: 'Joined on or after (ISO date)' }) @ValidateIf(optional) @IsDateString() since?: string;
  @ApiPropertyOptional({ description: 'Joined before (ISO date)' }) @ValidateIf(optional) @IsDateString() until?: string;
  @ApiPropertyOptional({ enum: USER_SORTS, default: 'name' }) @ValidateIf(optional) @IsIn(USER_SORTS) sort?: UserSort;
}

/** An account in the administrators' list, with how much they have reported. */
export class UserListItemDto extends UserDto {
  @ApiProperty({ description: 'Reports they sent' }) reports: number;
}

/** Accounts matching the list's filters, by standing. */
export class UserStatusCountsDto {
  @ApiProperty() all: number;
  @ApiProperty() active: number;
  @ApiProperty() suspended: number;
}

/** Headline figures for the accounts page. */
export class UserFiguresDto {
  @ApiProperty() accounts: number;
  @ApiProperty({ description: 'Joined in the last 30 days' }) joined: number;
  @ApiProperty() residents: number;
  @ApiProperty() suspended: number;
  @ApiProperty({ description: 'Warnings sent in the last 30 days' }) warnings: number;
  @ApiProperty({ description: 'Active accounts with the weekly digest on' }) digest: number;
}

export class CreateUserDto {
  @ApiProperty() @IsString() @Length(2, 100) name: string;
  @ApiProperty() @IsEmail() @MaxLength(200) email: string;
  @ApiProperty({ example: '+250 788 123 456' }) @IsString() @Length(6, 30) phone: string;
  @ApiProperty({ enum: ROLE_IDS }) @IsIn(ROLE_IDS) role: Role;
  @ApiProperty({ type: PlaceDto }) @ValidateNested() @Type(() => PlaceDto) place: PlaceDto;
  @ApiPropertyOptional({ description: 'Job title' }) @ValidateIf(optional) @IsString() @MaxLength(120) title?: string;
  @ApiPropertyOptional({ enum: LEVELS, description: 'Required for leaders' }) @ValidateIf(optional) @IsIn(LEVELS) leaderLevel?: AdminLevel;
  @ApiPropertyOptional({ description: 'Required for institution staff' }) @ValidateIf(optional) @IsString() institutionId?: string;
  @ApiPropertyOptional({ description: 'Left out: a temporary password is generated and returned once', minLength: 8 })
  @ValidateIf(optional)
  @IsString()
  @Length(8, 200)
  password?: string;
}

export class CreatedUserDto {
  @ApiProperty({ type: UserDto }) user: UserDto;
  @ApiPropertyOptional({ description: 'Shown once, when the administrator did not choose a password' }) temporaryPassword?: string;
}

export class UpdateUserDto {
  @ApiPropertyOptional() @ValidateIf(optional) @IsString() @Length(2, 100) name?: string;
  @ApiPropertyOptional() @ValidateIf(optional) @IsString() @Length(6, 30) phone?: string;
  @ApiPropertyOptional({ enum: ROLE_IDS }) @ValidateIf(optional) @IsIn(ROLE_IDS) role?: Role;
  @ApiPropertyOptional({ type: PlaceDto }) @ValidateIf(optional) @ValidateNested() @Type(() => PlaceDto) place?: PlaceDto;
  @ApiPropertyOptional({ nullable: true }) @ValidateIf((_, v) => v !== undefined && v !== null) @IsString() @MaxLength(120) title?: string | null;
  @ApiPropertyOptional({ enum: LEVELS, nullable: true }) @ValidateIf((_, v) => v !== undefined && v !== null) @IsIn(LEVELS) leaderLevel?: AdminLevel | null;
  @ApiPropertyOptional({ nullable: true }) @ValidateIf((_, v) => v !== undefined && v !== null) @IsString() institutionId?: string | null;
}

export class ReasonDto {
  @ApiProperty({ description: 'Shown to the person and kept in the moderation log' }) @IsString() @Length(3, 500) reason: string;
}

export class OptionalReasonDto {
  @ApiPropertyOptional() @ValidateIf(optional) @IsString() @MaxLength(500) reason?: string;
}

export class UpdateProfileDto {
  @ApiPropertyOptional() @ValidateIf(optional) @IsString() @Length(2, 100) name?: string;
  @ApiPropertyOptional() @ValidateIf(optional) @IsString() @Length(6, 30) phone?: string;
  @ApiPropertyOptional({ nullable: true }) @ValidateIf((_, v) => v !== undefined && v !== null) @IsString() @MaxLength(500) bio?: string | null;
  @ApiPropertyOptional({ type: PlaceDto, description: 'Residents only: where they live' }) @ValidateIf(optional) @ValidateNested() @Type(() => PlaceDto) place?: PlaceDto;
}

export class UpdatePreferencesDto {
  @ApiPropertyOptional() @ValidateIf(optional) @IsBoolean() areaAlerts?: boolean;
  @ApiPropertyOptional() @ValidateIf(optional) @IsBoolean() reportUpdates?: boolean;
  @ApiPropertyOptional() @ValidateIf(optional) @IsBoolean() comments?: boolean;
  @ApiPropertyOptional() @ValidateIf(optional) @IsBoolean() sms?: boolean;
  @ApiPropertyOptional() @ValidateIf(optional) @IsBoolean() weeklyDigest?: boolean;
}

export class ChangePasswordDto {
  @ApiProperty() @IsString() @MaxLength(200) currentPassword: string;
  @ApiProperty({ minLength: 8 }) @IsString() @MinLength(8) @MaxLength(200) newPassword: string;
  @ApiPropertyOptional({ enum: LANGUAGES, description: 'The language of the page, for the email that tells the owner. English when left out.' })
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(LANGUAGES)
  language?: Language;
}
