import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayUnique, IsArray, IsEmail, IsIn, IsString, IsUrl, Length, Matches, MaxLength, ValidateIf, ValidateNested } from 'class-validator';
import { PlaceDto } from '../common/place.dto.js';
import { optional } from '../common/query.js';
import { IsReportType } from '../common/report-type.validator.js';
import type { CategoryId } from '../domain/types.js';
import { PersonDto, UserDto } from '../users/users.dto.js';

/** A photo from the frontend's library (`/photos/…`) or one uploaded through POST /media (`/api/media/<id>`). */
export const IMAGE_PATH = /^\/(photos\/[\w./-]+|api\/media\/[0-9a-f-]{36})$/;
export const IMAGE_PATH_MESSAGE = 'must be a library photo (/photos/…) or an uploaded one (/api/media/<id>)';

/** A website address: https:// or http://, with a real domain. */
const WEBSITE = { protocols: ['https', 'http'], require_protocol: true };
const hasWebsite = (_: unknown, v: unknown) => v !== undefined && v !== null && v !== '';

export class InstitutionDto {
  @ApiProperty() id: string;
  @ApiProperty({ example: 'Rwanda National Police' }) name: string;
  @ApiProperty({ example: 'RNP' }) shortName: string;
  @ApiProperty() description: string;
  @ApiProperty({ type: String, isArray: true, description: 'Report types it is in charge of, in catalog order' }) categories: CategoryId[];
  @ApiProperty({ description: 'Its public line; empty when it has none on Umusanzu Wanjye' }) phone: string;
  @ApiProperty() email: string;
  @ApiProperty() address: string;
  @ApiPropertyOptional({ example: 'https://www.police.gov.rw' }) website?: string;
  @ApiProperty({ type: String, isArray: true, description: 'Districts it serves' }) coverage: string[];
  @ApiPropertyOptional() cover?: string;
  @ApiPropertyOptional({ description: 'An uploaded logo; without one the frontend draws the institution’s mark' }) logo?: string;
  @ApiPropertyOptional({ description: 'The staff member leaders and administrators reach it through' }) leaderId?: string;
  @ApiProperty({ description: 'Active staff accounts. With none, it is not on Umusanzu Wanjye yet: nobody there sees its reports.' }) staff: number;
}

export class NewLeaderDto {
  @ApiProperty() @IsString() @Length(2, 100) name: string;
  @ApiProperty() @IsEmail() @MaxLength(200) email: string;
  @ApiProperty({ example: '+250 788 123 456' }) @IsString() @Length(6, 30) phone: string;
  @ApiProperty({ type: PlaceDto }) @ValidateNested() @Type(() => PlaceDto) place: PlaceDto;
  @ApiPropertyOptional({ description: 'Job title' }) @ValidateIf(optional) @IsString() @MaxLength(120) title?: string;
}

/** Exactly one of the two: someone who already has an institution account, or a new account. */
export class LeaderChoiceDto {
  @ApiPropertyOptional({ description: 'An institution account; moved here if it works for another institution' })
  @ValidateIf((o: LeaderChoiceDto) => o.newUser === undefined)
  @IsString()
  userId?: string;

  @ApiPropertyOptional({ type: NewLeaderDto, description: 'A new institution account, created with a temporary password' })
  @ValidateIf((o: LeaderChoiceDto) => o.userId === undefined)
  @ValidateNested()
  @Type(() => NewLeaderDto)
  newUser?: NewLeaderDto;
}

export class InstitutionInputDto {
  @ApiProperty() @IsString() @Length(2, 120) name: string;
  @ApiProperty({ example: 'RNP' }) @IsString() @Length(2, 20) shortName: string;
  @ApiProperty() @IsString() @Length(10, 1000) description: string;
  @ApiProperty({ description: 'Empty: no public line' }) @ValidateIf((_, v) => v !== '') @IsString() @Length(3, 40) phone: string;
  @ApiProperty() @IsEmail() @MaxLength(200) email: string;
  @ApiProperty() @IsString() @Length(3, 200) address: string;
  @ApiPropertyOptional({ nullable: true, example: 'https://www.police.gov.rw' }) @ValidateIf(hasWebsite) @IsUrl(WEBSITE) @MaxLength(200) website?: string | null;
  @ApiPropertyOptional({ example: '/photos/kigali-skyline.jpg' }) @ValidateIf(optional) @Matches(IMAGE_PATH, { message: `cover ${IMAGE_PATH_MESSAGE}` }) cover?: string;
  @ApiPropertyOptional({ example: '/api/media/0193f5c2-7a4e-7c1e-9f00-2b6f7a1c9e10' }) @ValidateIf(optional) @Matches(IMAGE_PATH, { message: `logo ${IMAGE_PATH_MESSAGE}` }) logo?: string;

  @ApiProperty({ type: String, isArray: true, description: 'A type another institution is in charge of moves here' })
  @IsArray()
  @ArrayUnique()
  @IsReportType({ each: true })
  categories: CategoryId[];

  @ApiPropertyOptional({ type: LeaderChoiceDto, nullable: true, description: 'null: no leader. Left out when editing: keep the current one' })
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @ValidateNested()
  @Type(() => LeaderChoiceDto)
  leader?: LeaderChoiceDto | null;
}

/** What an institution's own staff may change. Its report types and leader are the administrators' call. */
export class InstitutionDetailsDto {
  @ApiPropertyOptional() @ValidateIf(optional) @IsString() @Length(10, 1000) description?: string;
  @ApiPropertyOptional({ description: 'Empty: no public line' }) @ValidateIf((_, v) => v !== undefined && v !== '') @IsString() @Length(3, 40) phone?: string;
  @ApiPropertyOptional() @ValidateIf(optional) @IsEmail() @MaxLength(200) email?: string;
  @ApiPropertyOptional() @ValidateIf(optional) @IsString() @Length(3, 200) address?: string;
  @ApiPropertyOptional({ nullable: true, description: 'null or empty: none' }) @ValidateIf(hasWebsite) @IsUrl(WEBSITE) @MaxLength(200) website?: string | null;
}

export class SavedInstitutionDto {
  @ApiProperty({ type: InstitutionDto }) institution: InstitutionDto;
  @ApiPropertyOptional({ type: UserDto, description: 'The leader account created with it, if any' }) createdLeader?: UserDto;
  @ApiPropertyOptional({ description: 'The new leader’s temporary password, shown once' }) temporaryPassword?: string;
}

export class StaffMemberDto {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
  @ApiPropertyOptional() title?: unknown;
  @ApiProperty() phone: string;
  @ApiProperty() email: string;
  @ApiProperty({ enum: ['active', 'suspended'] }) status: string;
  @ApiProperty({ description: 'Leads the institution on the platform' }) isLeader: boolean;
  @ApiProperty() joinedAt: string;
  @ApiProperty({ description: 'Steps they took on reports, other than sending one' }) actions: number;
  @ApiProperty({ description: 'Of those, in the last 30 days' }) recentActions: number;
  @ApiProperty({ description: 'Of those, in the 30 days before' }) earlierActions: number;
  @ApiProperty({ description: 'Reports assigned to them' }) assigned: number;
}

/** A new member of an institution's team; their account is made with a one-time password. */
export class NewStaffDto {
  @ApiProperty() @IsString() @Length(2, 100) name: string;
  @ApiProperty() @IsEmail() @MaxLength(200) email: string;
  @ApiProperty({ example: '+250 788 123 456' }) @IsString() @Length(6, 30) phone: string;
  @ApiPropertyOptional({ description: 'Job title. Administrators only: it makes replies look official.' }) @ValidateIf(optional) @IsString() @MaxLength(120) title?: string;
  @ApiProperty({ type: PlaceDto }) @ValidateNested() @Type(() => PlaceDto) place: PlaceDto;
}

export class StaffPatchDto {
  @ApiPropertyOptional() @ValidateIf(optional) @IsString() @Length(2, 100) name?: string;
  @ApiPropertyOptional() @ValidateIf(optional) @IsString() @Length(6, 30) phone?: string;
  @ApiPropertyOptional({ nullable: true, description: 'Administrators only: it makes replies look official.' })
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(120)
  title?: string | null;
  @ApiPropertyOptional({ enum: ['active', 'suspended'], description: 'Suspend or reinstate them. Not the leader.' }) @ValidateIf(optional) @IsIn(['active', 'suspended']) status?: 'active' | 'suspended';
}

/** One institution's work in numbers, for the directory. */
export class InstitutionWorkDto {
  @ApiProperty() id: string;
  @ApiProperty({ description: 'Open reports of its types, or handed to it' }) open: number;
  @ApiProperty({ description: 'Of those, how many leaders handed to it' }) handed: number;
  @ApiProperty({ description: 'Its reports resolved in the last 30 days' }) resolved: number;
  @ApiProperty({ description: 'People who work for it on the platform' }) team: number;
  @ApiProperty({ description: 'Requests for news it sent to local offices' }) asked: number;
  @ApiProperty({ description: 'Of those, how many the office has not answered' }) waiting: number;
  @ApiPropertyOptional({ type: PersonDto }) leader?: PersonDto;
}

export class InstitutionFiguresDto {
  @ApiProperty({ description: 'People working for an institution on the platform' }) staff: number;
  @ApiProperty({ description: 'Open reports of a type some institution is in charge of' }) open: number;
  @ApiProperty({ description: 'Open reports handed to an institution' }) handed: number;
  @ApiProperty({ description: 'Of those, how many nobody has started on' }) notStarted: number;
  @ApiProperty({ type: [InstitutionWorkDto] }) institutions: InstitutionWorkDto[];
}
