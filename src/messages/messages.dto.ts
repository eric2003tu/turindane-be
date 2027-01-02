import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsString, Length, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { PageQueryDto } from '../common/pagination.js';
import { optional, QueryBoolean } from '../common/query.js';
import { ApiText } from '../common/text.js';
import { LEVELS } from '../domain/catalog.js';
import type { Text } from '../domain/text.js';
import type { AdminLevel } from '../domain/types.js';
import { PersonDto } from '../users/users.dto.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class FollowUpRefDto {
  @ApiProperty({ description: 'Requests sent together share a batch' }) batch: string;
  @ApiProperty() institutionId: string;
  @ApiProperty({ enum: LEVELS }) level: AdminLevel;
}

export class ReplyDto {
  @ApiProperty() id: string;
  @ApiProperty({ description: 'Empty when the account was removed' }) fromId: string;
  @ApiProperty() body: string;
  @ApiProperty() createdAt: string;
}

export class ReportRefDto {
  @ApiProperty() id: string;
  @ApiProperty({ example: 'UW-3042' }) code: string;
  @ApiProperty() title: string;
}

export const CONTACT_TOPICS = ['question', 'problem', 'privacy', 'partnership', 'other'] as const;
export type ContactTopic = (typeof CONTACT_TOPICS)[number];

/** Who wrote through the public contact form: they have no account, so they are answered by email or phone. */
export class GuestSenderDto {
  @ApiProperty() name: string;
  @ApiProperty({ description: 'The email address or phone number to answer' }) contact: string;
  @ApiProperty({ enum: CONTACT_TOPICS }) topic: ContactTopic;
}

/** A message from the public contact form. It reaches every administrator's inbox. */
export class ContactDto {
  @ApiProperty({ example: 'Aline Uwase' }) @Transform(trim) @IsString() @Length(2, 100) name: string;
  @ApiProperty({ example: 'aline@example.rw', description: 'An email address or a phone number, to answer' }) @Transform(trim) @IsString() @Length(5, 200) contact: string;
  @ApiProperty({ enum: CONTACT_TOPICS }) @IsIn(CONTACT_TOPICS) topic: ContactTopic;
  @ApiProperty({ minLength: 10, maxLength: 3000 }) @Transform(trim) @IsString() @Length(10, 3000) message: string;
  @ApiPropertyOptional({ description: 'Leave empty. Only automated senders fill it in, and their messages are dropped.' })
  @ValidateIf(optional)
  @IsString()
  @MaxLength(500)
  website?: string;
}

export class MessageDto {
  @ApiProperty() id: string;
  @ApiProperty({ description: 'A person id, or institution:<id> for an institution’s shared inbox' }) to: string;
  @ApiProperty() fromId: string;
  @ApiText() subject: Text;
  @ApiText() body: Text;
  @ApiPropertyOptional() reportId?: string;
  @ApiPropertyOptional({ type: FollowUpRefDto, description: 'Set when an institution asked a leader how far a report has got' }) followUp?: FollowUpRefDto;
  @ApiProperty() createdAt: string;
  @ApiProperty() lastActivityAt: string;
  @ApiProperty({ description: 'Read by the recipient' }) read: boolean;
  @ApiProperty() replyCount: number;
  @ApiPropertyOptional({ type: ReplyDto }) lastReply?: ReplyDto;
  @ApiPropertyOptional({ type: PersonDto, description: 'Who wrote it; missing when the account was removed' }) from?: PersonDto;
  @ApiPropertyOptional({ type: PersonDto, description: 'The person it was sent to; missing for an institution’s shared inbox' }) recipient?: PersonDto;
  @ApiPropertyOptional({ type: ReportRefDto }) report?: ReportRefDto;
  @ApiPropertyOptional({ type: GuestSenderDto, description: 'Set for a message from the public contact form; it cannot be answered in Umusanzu Wanjye' }) guest?: GuestSenderDto;
}

export class ThreadDto extends MessageDto {
  @ApiProperty({ type: ReplyDto, isArray: true, description: 'Oldest first' }) replies: ReplyDto[];
  @ApiProperty({ type: 'object', additionalProperties: { $ref: '#/components/schemas/PersonDto' } }) people: Record<string, PersonDto>;
  @ApiProperty({ description: 'You are the recipient (or work at the institution it was sent to)' }) incoming: boolean;
}

export class MessagesQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: ['inbox', 'sent'], default: 'inbox' }) @ValidateIf(optional) @IsIn(['inbox', 'sent']) box: 'inbox' | 'sent' = 'inbox';
  @ApiPropertyOptional() @QueryBoolean() unread?: boolean;
  @ApiPropertyOptional({ description: 'true: only requests for news on a report; false: everything else' }) @QueryBoolean() followUps?: boolean;
  @ApiPropertyOptional({ description: 'Only requests you have not answered yet (inbox)' }) @QueryBoolean() unanswered?: boolean;
  @ApiPropertyOptional() @ValidateIf(optional) @IsString() reportId?: string;
  @ApiPropertyOptional({ description: 'Words in the subject or the message' }) @ValidateIf(optional) @Transform(trim) @IsString() @MaxLength(100) q?: string;
}

/** The inbox's figures, for its tabs and headline. */
export class MessageFiguresDto {
  @ApiProperty({ description: 'Conversations in your inbox' }) inbox: number;
  @ApiProperty() unread: number;
  @ApiProperty({ description: 'Conversations you started' }) sent: number;
  @ApiProperty({ description: 'Inbox conversations whose last word is not yours (or your institution’s)' }) waiting: number;
  @ApiPropertyOptional({ description: 'Average hours from a message arriving to the first reply' }) replyHours?: number;
}

/** An office's answer to one of an institution's requests for news. */
export class OfficeAnswerDto {
  @ApiProperty({ description: 'The reply' }) id: string;
  @ApiProperty({ description: 'The request it answers' }) messageId: string;
  @ApiProperty({ type: ReportRefDto }) report: ReportRefDto;
  @ApiProperty({ example: 'sector:Kimironko', description: 'The office that was asked' }) office: string;
  @ApiPropertyOptional({ type: PersonDto, description: 'Its leader, who answered' }) leader?: PersonDto;
  @ApiProperty() body: string;
  @ApiProperty() createdAt: string;
}

export class AnswersQueryDto {
  @ApiPropertyOptional({ minimum: 1, maximum: 20, default: 4 }) @ValidateIf(optional) @Type(() => Number) @IsInt() @Min(1) @Max(20) limit: number = 4;
}

export class RecipientsQueryDto {
  @ApiPropertyOptional({ description: 'Part of a name, or of the area a leader leads' }) @ValidateIf(optional) @Transform(trim) @IsString() @MaxLength(100) q?: string;
}

/** Someone a message can go to: an active leader, or an institution's shared inbox. */
export class RecipientDto {
  @ApiProperty({ description: 'What to send as `to`' }) to: string;
  @ApiProperty() name: string;
  @ApiProperty({ enum: ['office', 'institution'] }) kind: 'office' | 'institution';
  @ApiPropertyOptional({ description: 'For an institution: its short name' }) shortName?: string;
  @ApiPropertyOptional({ description: 'For a leader: the code of the office they hold' }) office?: string;
}

export class NewMessageDto {
  @ApiProperty({ example: 'institution:0193f5c2-7a4e-7c1e-9f00-2b6f7a1c9e10', description: 'An active leader’s id, or institution:<id> for an institution’s shared inbox' })
  @IsString()
  @Matches(/^(institution:)?[\w-]{1,64}$/)
  to: string;

  @ApiProperty() @Transform(trim) @IsString() @Length(2, 200) subject: string;
  @ApiProperty() @Transform(trim) @IsString() @Length(1, 5000) body: string;
  @ApiPropertyOptional({ description: 'A report the message is about' }) @ValidateIf(optional) @IsString() reportId?: string;
}

export class NewReplyDto {
  @ApiProperty() @Transform(trim) @IsString() @Length(1, 5000) body: string;
}

export class ReadFlagDto {
  @ApiProperty() @IsBoolean() read: boolean;
}

export class UnreadCountDto {
  @ApiProperty() unread: number;
  @ApiProperty({ description: 'Requests for news you have not answered (leaders)' }) openRequests: number;
}
