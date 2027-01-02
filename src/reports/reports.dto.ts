import { ApiProperty, ApiPropertyOptional, getSchemaPath } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { PageQueryDto } from '../common/pagination.js';
import { PlaceDto, PlaceResponseDto } from '../common/place.dto.js';
import { optional, QueryBoolean, QueryList } from '../common/query.js';
import { ApiText, MsgDto } from '../common/text.js';
import { LEVELS, MAX_REPORT_PHOTOS, PRIORITIES, STATUSES } from '../domain/catalog.js';
import type { Text } from '../domain/text.js';
import type { AdminLevel, CategoryId, Priority, ReportStatus } from '../domain/types.js';
import { IMAGE_PATH, IMAGE_PATH_MESSAGE } from '../institutions/institutions.dto.js';
import { CATEGORY_IDS } from '../settings/settings.dto.js';
import { PersonDto } from '../users/users.dto.js';

export const STATUS_IDS = STATUSES.map((s) => s.id);
export const PRIORITY_IDS = PRIORITIES.map((p) => p.id);
export const REPORT_SCOPES = ['all', 'mine', 'following', 'area', 'handling', 'institution', 'assigned', 'flagged'] as const;
export type ReportScope = (typeof REPORT_SCOPES)[number];
export const REPORT_SORTS = ['newest', 'oldest', 'updated', 'stale', 'views', 'flagged', 'urgent'] as const;
export const EVENT_KINDS = ['created', 'status', 'assigned', 'escalated', 'note', 'priority', 'photos', 'followup', 'umuganda', 'feedback'] as const;
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/* ── Answers ─────────────────────────────────────────────────── */

export class PinDto {
  @ApiProperty({ description: "Position on the frontend's map of Rwanda" }) x: number;
  @ApiProperty() y: number;
}

export class LocationDto {
  @ApiProperty({ example: -1.9536, description: 'Degrees' }) latitude: number;
  @ApiProperty({ example: 30.0928, description: 'Degrees' }) longitude: number;
  @ApiPropertyOptional({ example: 12, description: 'How close the position is, in metres, as the phone reported it' }) accuracy?: number;
}

export class FlagDto {
  @ApiProperty() reason: string;
  @ApiProperty() byId: string;
  @ApiProperty() at: string;
}

export class UmugandaDoneDto {
  @ApiProperty() at: string;
  @ApiProperty() byId: string;
  @ApiPropertyOptional() note?: string;
}

export class UmugandaTaskDto {
  @ApiProperty({ example: '2027-01-30', description: 'The Saturday, YYYY-MM-DD' }) date: string;
  @ApiProperty() byId: string;
  @ApiProperty() at: string;
  @ApiPropertyOptional() note?: string;
  @ApiPropertyOptional({ type: UmugandaDoneDto }) done?: UmugandaDoneDto;
}

/** The institution handling a report, as its public page names it. */
export class PublicInstitutionDto {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
  @ApiProperty() shortName: string;
  @ApiPropertyOptional() logo?: string;
}

export class PublicPlaceDto {
  @ApiProperty() province: string;
  @ApiProperty() district: string;
  @ApiProperty() sector: string;
  @ApiPropertyOptional({ description: 'Left out for sensitive reports' }) cell?: string;
  @ApiPropertyOptional({ description: 'Left out for sensitive reports' }) village?: string;
}

export class PublicPhotoDto {
  @ApiProperty() src: string;
  @ApiProperty({ enum: ['report', 'update', 'after'] }) stage: string;
}

export class PublicStepDto {
  @ApiProperty({ enum: EVENT_KINDS }) kind: string;
  @ApiText() label: Text;
  @ApiProperty() at: string;
}

/**
 * What anyone with the link may see of a report, signed in or not: never who sent it. Sensitive reports
 * (theft, assault, a medical emergency…) name only the sector and district, and show no photos, no
 * address and no steps.
 */
export class PublicReportDto {
  @ApiProperty() id: string;
  @ApiProperty({ example: 'TR-3042' }) code: string;
  @ApiProperty() title: string;
  @ApiProperty() description: string;
  @ApiProperty({ enum: CATEGORY_IDS }) category: CategoryId;
  @ApiProperty({ enum: STATUS_IDS }) status: ReportStatus;
  @ApiProperty({ description: 'Theft, assault, a medical emergency and the like: the exact place and the photos stay off the page' }) sensitive: boolean;
  @ApiProperty({ type: PublicPlaceDto }) place: PublicPlaceDto;
  @ApiPropertyOptional({ description: 'Left out for sensitive reports' }) address?: string;
  @ApiPropertyOptional({ description: 'The office handling it (village:Akintwari), left out for a sensitive report handled below the sector' }) office?: string;
  @ApiPropertyOptional({ type: PublicInstitutionDto }) institution?: PublicInstitutionDto;
  @ApiProperty({ type: PublicPhotoDto, isArray: true }) photos: PublicPhotoDto[];
  @ApiProperty({ type: PublicStepDto, isArray: true, description: 'Oldest first; never who took them or their notes' }) steps: PublicStepDto[];
  @ApiProperty() upvoteCount: number;
  @ApiProperty() followerCount: number;
  @ApiProperty() createdAt: string;
  @ApiProperty() occurredAt: string;
  @ApiProperty() updatedAt: string;
  @ApiPropertyOptional() resolvedAt?: string;
}

/** A report in a list: enough for a table row or a card, with the viewer's own flags. */
export class ReportSummaryDto {
  @ApiProperty() id: string;
  @ApiProperty({ example: 'TR-3042' }) code: string;
  @ApiProperty() title: string;
  @ApiProperty() description: string;
  @ApiProperty({ enum: CATEGORY_IDS }) category: CategoryId;
  @ApiProperty({ enum: PRIORITY_IDS }) priority: Priority;
  @ApiProperty({ enum: STATUS_IDS }) status: ReportStatus;
  @ApiProperty({ type: PlaceResponseDto }) place: PlaceResponseDto;
  @ApiProperty() address: string;
  @ApiProperty({ type: PinDto }) pin: PinDto;
  @ApiPropertyOptional({
    type: LocationDto,
    description: "Where the reporter's phone placed them when they shared their location. Only the reporter, administrators, and the leaders and institutions handling the report see it.",
  })
  location?: LocationDto;
  @ApiProperty() anonymous: boolean;
  @ApiPropertyOptional({ description: 'Left out when the reporter is anonymous, unless the viewer is the reporter or an administrator' }) authorId?: string;
  @ApiProperty() createdAt: string;
  @ApiProperty({ description: 'Last change that is news to followers' }) updatedAt: string;
  @ApiProperty() occurredAt: string;
  @ApiProperty() views: number;
  @ApiProperty({ enum: LEVELS, description: 'The level of local government handling it now' }) level: AdminLevel;
  @ApiPropertyOptional({ description: 'The leader of that level for its area' }) leaderId?: string;
  @ApiPropertyOptional({ description: 'The institution a leader handed it to' }) institutionId?: string;
  @ApiPropertyOptional({ description: 'The institution in charge of its type, which follows it from the start' }) inChargeId?: string;
  @ApiPropertyOptional() assigneeId?: string;
  @ApiPropertyOptional() closedReason?: string;
  @ApiProperty({ description: 'Taken off the public list by an administrator' }) hidden: boolean;
  @ApiProperty() flagged: boolean;
  @ApiPropertyOptional({ type: FlagDto, description: 'For administrators' }) flag?: FlagDto;
  @ApiPropertyOptional({ type: UmugandaTaskDto }) umuganda?: UmugandaTaskDto;
  @ApiPropertyOptional() firstResponseAt?: string;
  @ApiPropertyOptional() resolvedAt?: string;
  @ApiPropertyOptional({ description: 'The first photo' }) cover?: string;
  @ApiProperty() photoCount: number;
  @ApiProperty() commentCount: number;
  @ApiProperty({ description: 'Neighbours who confirmed it' }) upvoteCount: number;
  @ApiProperty() followerCount: number;
  @ApiProperty({ description: 'The viewer confirmed it' }) upvoted: boolean;
  @ApiProperty({ description: 'The viewer follows it' }) following: boolean;
  @ApiProperty({ description: 'The viewer follows it and it changed since they last opened it' }) hasNews: boolean;
  @ApiPropertyOptional({ type: PersonDto, description: 'The reporter; left out when they reported anonymously and the viewer may not know who it is' }) author?: PersonDto;
  @ApiPropertyOptional({ type: PersonDto, description: 'The leader of the office handling it' }) leader?: PersonDto;
  @ApiPropertyOptional({ type: PersonDto, description: 'The institution staff member working on it' }) assignee?: PersonDto;
}

export class ReportPhotoDto {
  @ApiProperty() id: string;
  @ApiProperty({ example: '/photos/pothole.jpg' }) src: string;
  @ApiProperty() byId: string;
  @ApiProperty() at: string;
  @ApiProperty({ enum: ['report', 'update', 'after'] }) stage: string;
}

export class TimelineEventDto {
  @ApiProperty() id: string;
  @ApiProperty({ enum: EVENT_KINDS }) kind: string;
  @ApiText() label: Text;
  @ApiProperty() byId: string;
  @ApiProperty() at: string;
  @ApiPropertyOptional() note?: string;
}

/** A step on a report's timeline, in short. */
export class StepDto {
  @ApiProperty({ enum: EVENT_KINDS }) kind: string;
  @ApiText() label: Text;
  @ApiProperty() at: string;
}

/** A report the viewer follows, with what changed since they last opened it. */
export class FollowedReportDto extends ReportSummaryDto {
  @ApiProperty({ description: 'Steps by others since the viewer last opened it' }) newSteps: number;
  @ApiPropertyOptional({ type: StepDto, description: 'The newest of those, or the newest step at all' }) lastStep?: StepDto;
}

/** A report as the landing page's live card names it. */
export class ActivityReportDto {
  @ApiProperty() id: string;
  @ApiProperty({ example: 'TR-3042' }) code: string;
  @ApiProperty() title: string;
  @ApiProperty({ enum: CATEGORY_IDS }) category: CategoryId;
  @ApiProperty({ enum: STATUSES.map((s) => s.id) }) status: ReportStatus;
}

/** Something a leader or an institution did on a report, for visitors to see the platform at work. */
export class ReportActivityDto {
  @ApiProperty({ type: ActivityReportDto }) report: ActivityReportDto;
  @ApiProperty({ enum: EVENT_KINDS }) kind: string;
  @ApiText() label: Text;
  @ApiPropertyOptional() note?: string;
  @ApiProperty() at: string;
  @ApiPropertyOptional({ type: PersonDto }) by?: PersonDto;
}

export class CommentDto {
  @ApiProperty() id: string;
  @ApiProperty() authorId: string;
  @ApiProperty() body: string;
  @ApiProperty() createdAt: string;
  @ApiProperty({ description: 'Posted by a leader, institution staff or an administrator' }) official: boolean;
}

export class ReportFeedbackDto {
  @ApiProperty({ minimum: 1, maximum: 5 }) rating: number;
  @ApiPropertyOptional() fixed?: boolean;
  @ApiPropertyOptional() comment?: string;
  @ApiProperty() at: string;
  @ApiProperty() reopened: boolean;
}

/** What the viewer may do with the report: the frontend shows a button for each true. */
export class ReportAbilitiesDto {
  @ApiProperty() edit: boolean;
  @ApiProperty() delete: boolean;
  @ApiProperty() setStatus: boolean;
  @ApiProperty() classify: boolean;
  @ApiProperty() escalate: boolean;
  @ApiProperty() escalateUp: boolean;
  @ApiProperty() takeOver: boolean;
  @ApiProperty() takeCharge: boolean;
  @ApiProperty() assign: boolean;
  @ApiProperty() returnToLeader: boolean;
  @ApiProperty() requestUpdate: boolean;
  @ApiProperty() comment: boolean;
  @ApiProperty() upvote: boolean;
  @ApiProperty() flag: boolean;
  @ApiProperty() moderate: boolean;
  @ApiProperty() addPhotos: boolean;
  @ApiProperty() addFixPhotos: boolean;
  @ApiProperty() planUmuganda: boolean;
  @ApiProperty() manageUmuganda: boolean;
  @ApiProperty() giveFeedback: boolean;
}

/** Reports in each status, for the tabs above a list. */
export class StatusCountsDto {
  @ApiProperty() all: number;
  @ApiProperty({ description: 'Received or in progress' }) open: number;
  @ApiProperty() received: number;
  @ApiProperty() in_progress: number;
  @ApiProperty() resolved: number;
  @ApiProperty() closed: number;
}

export class ResolvedFiguresDto {
  @ApiProperty({ description: 'Resolved in the last 30 days' }) current: number;
  @ApiProperty({ description: 'Resolved in the 30 days before' }) previous: number;
  @ApiPropertyOptional({ description: 'Average hours from report to fix, for the last 30 days' }) hours?: number;
  @ApiPropertyOptional({ description: 'The same for the 30 days before' }) previousHours?: number;
  @ApiProperty({ type: Number, isArray: true, description: 'Resolved each day of the last 30, oldest first' }) daily: number[];
}

export class OldestOpenDto {
  @ApiProperty() id: string;
  @ApiProperty() code: string;
  @ApiProperty() sector: string;
  @ApiProperty() createdAt: string;
}

/** The figures above a list of reports. */
export class ListSummaryDto {
  @ApiProperty({ description: 'Received or in progress' }) open: number;
  @ApiProperty({ description: 'Open and high or critical' }) urgent: number;
  @ApiProperty({ type: ResolvedFiguresDto }) resolved: ResolvedFiguresDto;
  @ApiPropertyOptional({ type: OldestOpenDto }) oldestOpen?: OldestOpenDto;
}

export class SimilarReportDto {
  @ApiProperty() id: string;
  @ApiProperty({ example: 'TR-3042' }) code: string;
  @ApiProperty() title: string;
  @ApiProperty({ enum: STATUS_IDS }) status: ReportStatus;
  @ApiProperty() createdAt: string;
}

/** Signs a report may be a duplicate or spam, for the people handling it to check. Nothing is decided for them. */
export class ReportWarningsDto {
  @ApiProperty({ type: SimilarReportDto, isArray: true, description: 'Open reports of the same kind from the same cell, sent within a week of it' }) duplicates: SimilarReportDto[];
  @ApiProperty({ type: 'array', items: { oneOf: [{ type: 'string' }, { $ref: getSchemaPath(MsgDto) }] }, description: 'Why it may be spam, one reason each' }) spam: Text[];
}

export class ReportDetailDto extends ReportSummaryDto {
  @ApiProperty({ type: ReportPhotoDto, isArray: true }) photos: ReportPhotoDto[];
  @ApiProperty({ type: TimelineEventDto, isArray: true, description: 'Oldest first' }) timeline: TimelineEventDto[];
  @ApiProperty({ type: CommentDto, isArray: true, description: 'Oldest first' }) comments: CommentDto[];
  @ApiProperty({ type: 'object', additionalProperties: { $ref: '#/components/schemas/PersonDto' }, description: 'Everyone the report mentions, by id' })
  people: Record<string, PersonDto>;
  @ApiPropertyOptional({ type: ReportFeedbackDto, description: "The reporter's verdict, for the reporter and the people handling it" }) feedback?: ReportFeedbackDto;
  @ApiPropertyOptional({ description: 'When the viewer last opened it, if they follow it' }) seenAt?: string;
  @ApiProperty({ type: ReportAbilitiesDto }) can: ReportAbilitiesDto;
  @ApiPropertyOptional({ type: ReportWarningsDto, description: 'For leaders, institution staff and administrators, when there is something to check' }) warnings?: ReportWarningsDto;
}

export class MapPinDto {
  @ApiProperty() id: string;
  @ApiProperty() code: string;
  @ApiProperty() title: string;
  @ApiProperty({ enum: CATEGORY_IDS }) category: CategoryId;
  @ApiProperty({ enum: PRIORITY_IDS }) priority: Priority;
  @ApiProperty({ enum: STATUS_IDS }) status: ReportStatus;
  @ApiProperty() district: string;
  @ApiProperty() sector: string;
  @ApiPropertyOptional({ description: 'Left out for sensitive reports, whose pin is only somewhere in the sector' }) cell?: string;
  @ApiProperty() x: number;
  @ApiProperty() y: number;
  @ApiProperty() createdAt: string;
}

export class FollowUpAnswerDto {
  @ApiProperty() id: string;
  @ApiProperty() body: string;
  @ApiProperty() at: string;
}

export class FollowUpLatestDto {
  @ApiProperty({ enum: LEVELS }) level: AdminLevel;
  @ApiProperty() body: string;
  @ApiProperty() at: string;
}

/** Where an institution's requests for news on one report stand. */
export class FollowUpStatusDto {
  @ApiProperty() reportId: string;
  @ApiProperty({ enum: LEVELS, isArray: true, description: 'Offices asked that have not answered yet' }) waiting: AdminLevel[];
  @ApiPropertyOptional({ type: FollowUpLatestDto, description: 'The newest answer from an office asked' }) latest?: FollowUpLatestDto;
}

export class FollowUpStatusQueryDto {
  @ApiProperty({ type: String, isArray: true, description: 'Report ids, at most 100' })
  @Transform(({ value }) => (value === undefined ? undefined : (Array.isArray(value) ? value : String(value).split(',')).map((v) => String(v).trim()).filter(Boolean)))
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsString({ each: true })
  ids: string[];
}

export class FollowUpRequestDto {
  @ApiProperty() messageId: string;
  @ApiProperty({ enum: LEVELS }) level: AdminLevel;
  @ApiProperty({ example: 'sector:Kimironko' }) office: string;
  @ApiProperty() leaderId: string;
  @ApiProperty({ description: 'The leader asked has written back' }) answered: boolean;
  @ApiProperty() replies: number;
  @ApiPropertyOptional() lastReplyAt?: string;
  @ApiProperty({ type: FollowUpAnswerDto, isArray: true, description: 'What the leader wrote back, oldest first' }) answers: FollowUpAnswerDto[];
}

export class FollowUpBatchDto {
  @ApiProperty() batch: string;
  @ApiProperty() institutionId: string;
  @ApiProperty() fromId: string;
  @ApiText() body: Text;
  @ApiProperty() at: string;
  @ApiProperty({ type: FollowUpRequestDto, isArray: true, description: 'From the cell up' }) requests: FollowUpRequestDto[];
  @ApiProperty({ type: 'object', additionalProperties: { $ref: '#/components/schemas/PersonDto' }, description: 'Who asked and the leaders asked, by id' })
  people: Record<string, PersonDto>;
}

/* ── Queries ─────────────────────────────────────────────────── */

export class ReportsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    enum: REPORT_SCOPES,
    default: 'all',
    description:
      'all: every public report. mine: sent by you. following: ones you follow. area: in your area (leaders). handling: handled by your office (leaders). institution: handed to your institution or of a type it is in charge of. assigned: handed to your institution. flagged: flagged to the administrators.',
  })
  @ValidateIf(optional)
  @IsIn(REPORT_SCOPES)
  scope: ReportScope = 'all';

  @ApiPropertyOptional({ enum: STATUS_IDS, isArray: true }) @QueryList(STATUS_IDS) status?: ReportStatus[];
  @ApiPropertyOptional({ enum: CATEGORY_IDS, isArray: true }) @QueryList(CATEGORY_IDS) category?: CategoryId[];
  @ApiPropertyOptional({ enum: PRIORITY_IDS, isArray: true }) @QueryList(PRIORITY_IDS) priority?: Priority[];
  @ApiPropertyOptional({ enum: LEVELS, isArray: true, description: 'The level handling it' }) @QueryList(LEVELS) level?: AdminLevel[];
  @ApiPropertyOptional() @ValidateIf(optional) @IsString() @MaxLength(60) province?: string;
  @ApiPropertyOptional() @ValidateIf(optional) @IsString() @MaxLength(60) district?: string;
  @ApiPropertyOptional() @ValidateIf(optional) @IsString() @MaxLength(60) sector?: string;
  @ApiPropertyOptional() @ValidateIf(optional) @IsString() @MaxLength(60) cell?: string;
  @ApiPropertyOptional() @ValidateIf(optional) @IsString() @MaxLength(60) village?: string;
  @ApiPropertyOptional({ description: 'An institution id, or "none" for reports still with local leaders' }) @ValidateIf(optional) @IsString() institutionId?: string;
  @ApiPropertyOptional({ description: 'Reports an institution follows: of a type it is in charge of, or handed to it' }) @ValidateIf(optional) @IsString() @MaxLength(60) institution?: string;
  @ApiPropertyOptional({ description: 'A person id, "me", or "none" for reports nobody is assigned to' }) @ValidateIf(optional) @IsString() assigneeId?: string;
  @ApiPropertyOptional({ description: 'Words in the title, description or address, or a code such as TR-3042' })
  @Transform(trim)
  @ValidateIf(optional)
  @IsString()
  @Length(1, 100)
  q?: string;
  @ApiPropertyOptional({ description: 'true: planned for Umuganda and not done yet. false: never put on the list' }) @QueryBoolean() umuganda?: boolean;
  @ApiPropertyOptional({ description: 'Open past the platform’s response targets' }) @QueryBoolean() overdue?: boolean;
  @ApiPropertyOptional({ description: 'Waiting on a leader: received, and not with an institution' }) @QueryBoolean() awaiting?: boolean;
  @ApiPropertyOptional({ description: 'Your own resolved reports you have not said are fixed or not yet' }) @QueryBoolean() awaitingFeedback?: boolean;
  @ApiPropertyOptional({ description: 'Institution staff: reports your institution asked an office about, with no answer yet' }) @QueryBoolean() awaitingAnswer?: boolean;
  @ApiPropertyOptional({ description: 'Sent on or after (ISO date)' }) @ValidateIf(optional) @IsDateString() since?: string;
  @ApiPropertyOptional({ description: 'Sent before (ISO date)' }) @ValidateIf(optional) @IsDateString() until?: string;
  @ApiPropertyOptional({ enum: REPORT_SORTS, default: 'newest' }) @ValidateIf(optional) @IsIn(REPORT_SORTS) sort: (typeof REPORT_SORTS)[number] = 'newest';
}

/** What reports can be counted by. */
export const REPORT_GROUPS = ['status', 'category', 'priority', 'level', 'province', 'district', 'sector', 'cell', 'village', 'institutionId'] as const;
export type ReportGroup = (typeof REPORT_GROUPS)[number];

export class ReportBreakdownQueryDto extends ReportsQueryDto {
  @ApiProperty({ enum: REPORT_GROUPS, isArray: true, description: 'One or two columns to count by, e.g. by=level,institutionId' })
  @Transform(({ value }) => (value === undefined ? undefined : (Array.isArray(value) ? value : String(value).split(',')).map((v) => String(v).trim()).filter(Boolean)))
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(2)
  @IsIn(REPORT_GROUPS, { each: true })
  by: ReportGroup[];
}

export class ReportGroupDto {
  @ApiProperty({ type: 'array', items: { type: 'string', nullable: true }, description: 'The value of each `by` column, in order; null for an empty one (no institution)' })
  key: (string | null)[];
  @ApiProperty() count: number;
}

export class MapQueryDto {
  @ApiPropertyOptional({ enum: STATUS_IDS, isArray: true, description: 'Default: every status but closed' }) @QueryList(STATUS_IDS) status?: ReportStatus[];
  @ApiPropertyOptional({ enum: CATEGORY_IDS, isArray: true }) @QueryList(CATEGORY_IDS) category?: CategoryId[];
  @ApiPropertyOptional() @ValidateIf(optional) @IsString() @MaxLength(60) district?: string;
  @ApiPropertyOptional() @ValidateIf(optional) @IsString() @MaxLength(60) sector?: string;
}

/* ── Changes ─────────────────────────────────────────────────── */

export class PinInputDto {
  @ApiProperty() @IsNumber() @Min(0) @Max(100_000) x: number;
  @ApiProperty() @IsNumber() @Min(0) @Max(100_000) y: number;
}

/** Rwanda's extremes, with a little room for a phone's error at the border. */
const RWANDA = { south: -2.95, north: -0.95, west: 28.75, east: 31 };
const OUTSIDE = { message: '$property must be inside Rwanda' };

export class LocationInputDto {
  @ApiProperty({ example: -1.9536 }) @IsNumber() @Min(RWANDA.south, OUTSIDE) @Max(RWANDA.north, OUTSIDE) latitude: number;
  @ApiProperty({ example: 30.0928 }) @IsNumber() @Min(RWANDA.west, OUTSIDE) @Max(RWANDA.east, OUTSIDE) longitude: number;
  @ApiProperty({ example: 12, description: 'How close the position is, in metres, as the phone reported it' }) @IsNumber() @Min(0) @Max(100_000) accuracy: number;
}

export class CreateReportDto {
  @ApiProperty() @Transform(trim) @IsString() @Length(5, 140) title: string;
  @ApiProperty() @Transform(trim) @IsString() @Length(10, 4000) description: string;
  @ApiProperty({ enum: CATEGORY_IDS }) @IsIn(CATEGORY_IDS) category: CategoryId;
  @ApiProperty({ enum: PRIORITY_IDS }) @IsIn(PRIORITY_IDS) priority: Priority;
  @ApiProperty({ type: PlaceDto }) @ValidateNested() @Type(() => PlaceDto) place: PlaceDto;
  @ApiProperty({ example: 'Near the Kibagabaga market gate' }) @Transform(trim) @IsString() @Length(2, 200) address: string;
  @ApiProperty() @IsBoolean() anonymous: boolean;
  @ApiProperty({ description: 'When it happened (ISO date-time), not in the future' }) @IsDateString() occurredAt: string;

  @ApiProperty({ type: String, isArray: true, maxItems: MAX_REPORT_PHOTOS, description: 'Cover first: library photos or ones uploaded through POST /media' })
  @IsArray()
  @ArrayMaxSize(MAX_REPORT_PHOTOS)
  @ArrayUnique()
  @Matches(IMAGE_PATH, { each: true, message: `each photo ${IMAGE_PATH_MESSAGE}` })
  photos: string[];

  @ApiPropertyOptional({ type: PinInputDto, description: 'Point chosen on the map; defaults to a spot in the sector' })
  @ValidateIf(optional)
  @ValidateNested()
  @Type(() => PinInputDto)
  pin?: PinInputDto;

  @ApiPropertyOptional({ type: LocationInputDto, description: "The reporter's position from their phone, when they share it" })
  @ValidateIf(optional)
  @ValidateNested()
  @Type(() => LocationInputDto)
  location?: LocationInputDto;
}

export class EditReportDto {
  @ApiProperty() @Transform(trim) @IsString() @Length(5, 140) title: string;
  @ApiProperty() @Transform(trim) @IsString() @Length(10, 4000) description: string;
  @ApiProperty() @Transform(trim) @IsString() @Length(2, 200) address: string;
}

export class StatusChangeDto {
  @ApiProperty({ enum: STATUS_IDS }) @IsIn(STATUS_IDS) status: ReportStatus;
  @ApiPropertyOptional({ description: 'Required to close a report without action: the reason the reporter is shown' })
  @Transform(trim)
  @ValidateIf(optional)
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class CategoryChangeDto {
  @ApiProperty({ enum: CATEGORY_IDS }) @IsIn(CATEGORY_IDS) category: CategoryId;
}

export class PriorityChangeDto {
  @ApiProperty({ enum: PRIORITY_IDS }) @IsIn(PRIORITY_IDS) priority: Priority;
}

export class NoteDto {
  @ApiPropertyOptional({ description: 'Kept on the timeline' }) @Transform(trim) @ValidateIf(optional) @IsString() @MaxLength(1000) note?: string;
}

export class RequiredNoteDto {
  @ApiProperty({ description: 'Kept on the timeline' }) @Transform(trim) @IsString() @Length(3, 1000) note: string;
}

export class EscalateDto extends NoteDto {
  @ApiProperty() @IsString() institutionId: string;
}

export class AssignDto {
  @ApiProperty({ nullable: true, description: 'A member of the institution handling it, or null for nobody in particular' })
  @ValidateIf((_, v) => v !== null)
  @IsString()
  userId: string | null;
}

export class UpdateRequestDto {
  @ApiProperty({ enum: LEVELS.filter((l) => l !== 'country'), isArray: true, description: 'The offices to ask, from the village up to the province' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsIn(LEVELS.filter((l) => l !== 'country'), { each: true })
  levels: AdminLevel[];

  @ApiProperty() @Transform(trim) @IsString() @Length(3, 2000) body: string;
}

export class NewCommentDto {
  @ApiProperty() @Transform(trim) @IsString() @Length(1, 2000) body: string;
}

export class FlagReportDto {
  @ApiProperty({ description: 'What is wrong with the post' }) @Transform(trim) @IsString() @Length(3, 500) reason: string;
}

export class ModerationReasonDto {
  @ApiProperty({ description: 'Kept in the moderation log and shown to the person concerned' }) @Transform(trim) @IsString() @Length(3, 500) reason: string;
}

export class OptionalReasonDto {
  @ApiPropertyOptional() @Transform(trim) @ValidateIf(optional) @IsString() @MaxLength(500) reason?: string;
}

export class AddPhotosDto {
  @ApiProperty({ type: String, isArray: true, maxItems: MAX_REPORT_PHOTOS })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_REPORT_PHOTOS)
  @ArrayUnique()
  @Matches(IMAGE_PATH, { each: true, message: `each photo ${IMAGE_PATH_MESSAGE}` })
  photos: string[];

  @ApiProperty({ enum: ['update', 'after'], description: 'after: photos of the finished fix, from the people handling it' })
  @IsIn(['update', 'after'])
  stage: 'update' | 'after';
}

export class PlanUmugandaDto extends NoteDto {
  @ApiProperty({ example: '2027-01-30', description: 'An upcoming Umuganda Saturday (the last Saturday of a month), YYYY-MM-DD' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date: string;
}

export class ReportVerdictDto {
  @ApiProperty({ minimum: 1, maximum: 5 }) @Type(() => Number) @IsInt() @Min(1) @Max(5) rating: number;
  @ApiPropertyOptional({ description: 'Is the problem really gone? false on a resolved report sends it back to the office' }) @ValidateIf(optional) @IsBoolean() fixed?: boolean;
  @ApiPropertyOptional() @Transform(trim) @ValidateIf(optional) @IsString() @MaxLength(1000) comment?: string;
}

export class ViewResultDto {
  @ApiProperty() views: number;
}
