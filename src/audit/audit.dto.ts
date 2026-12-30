import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsDate, IsIn, IsString, MaxLength, ValidateIf } from 'class-validator';
import { PageQueryDto } from '../common/pagination.js';
import { ApiText } from '../common/text.js';
import type { Text } from '../domain/text.js';
import type { AuditValueKind } from './audit-changes.js';
import type { AuditArea, Role } from '../domain/types.js';
import { PersonDto, ROLE_IDS } from '../users/users.dto.js';

export const AUDIT_AREAS: AuditArea[] = ['auth', 'reports', 'people', 'alerts', 'settings', 'moderation', 'messages', 'feedback', 'system'];

export class AuditQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: AUDIT_AREAS })
  @ValidateIf((_, v) => v !== undefined)
  @IsIn(AUDIT_AREAS)
  area?: AuditArea;

  @ApiPropertyOptional({ description: 'Changes made by this person' })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  actorId?: string;

  @ApiPropertyOptional({ type: String, format: 'date-time' })
  @ValidateIf((_, v) => v !== undefined)
  @Type(() => Date)
  @IsDate()
  since?: Date;

  @ApiPropertyOptional({ type: String, format: 'date-time', description: 'Exclusive' })
  @ValidateIf((_, v) => v !== undefined)
  @Type(() => Date)
  @IsDate()
  until?: Date;

  @ApiPropertyOptional({ enum: ROLE_IDS, description: 'Changes made by people with this role' })
  @ValidateIf((_, v) => v !== undefined)
  @IsIn(ROLE_IDS)
  role?: Role;

  @ApiPropertyOptional({ description: 'Part of a name or email, or words in the action, what it touched or the details' })
  @ValidateIf((_, v) => v !== undefined)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ enum: ['succeeded', 'failed'], description: 'failed: the API refused it or failed (status 400 or above)' })
  @ValidateIf((_, v) => v !== undefined)
  @IsIn(['succeeded', 'failed'])
  outcome?: 'succeeded' | 'failed';

  @ApiPropertyOptional({ enum: ['newest', 'oldest'], default: 'newest' })
  @ValidateIf((_, v) => v !== undefined)
  @IsIn(['newest', 'oldest'])
  sort?: 'newest' | 'oldest';
}

/** The audit log in numbers. */
export class AuditFiguresDto {
  @ApiProperty() today: number;
  @ApiProperty({ description: 'Events in the last 7 days' }) week: number;
  @ApiProperty({ description: 'People who did something in the last 7 days' }) actors: number;
  @ApiProperty({ description: 'Sign-ins in the last 7 days' }) signIns: number;
  @ApiProperty({ description: 'Changes to settings and accounts in the last 30 days' }) sensitive: number;
}

/** One field before and after a change. */
export class AuditChangeDto {
  @ApiText({ description: 'The field, such as "Title" or "Status"' }) field: Text;
  @ApiText({ required: false, description: 'Its value before. Missing when it had none, or the record is new.' }) before?: Text;
  @ApiText({ required: false, description: 'Its value after. Missing when it has none now, or the record was removed.' }) after?: Text;
  @ApiPropertyOptional({ enum: ['words', 'image'], description: "words: people's own words, which the page may translate. image: the path of a photo. Otherwise shown as written." })
  kind?: AuditValueKind;
}

export class AuditEntryDto {
  @ApiProperty() id: string;
  @ApiProperty({ description: 'Empty when the account was removed' }) actorId: string;
  @ApiPropertyOptional({ type: PersonDto, description: 'Who did it, while the account exists' }) actor?: PersonDto;
  @ApiProperty({ enum: AUDIT_AREAS }) area: AuditArea;
  @ApiText() action: Text;
  @ApiText({ required: false }) target?: Text;
  @ApiPropertyOptional() href?: string;
  @ApiText({ required: false }) detail?: Text;
  @ApiPropertyOptional({ description: 'Who did it, kept when their account was removed. Missing with no actor: nobody was signed in.' }) actorName?: string;
  @ApiPropertyOptional({ example: 'reports.setStatus', description: 'What the API was asked to do: the resource and the handler' }) operation?: string;
  @ApiPropertyOptional({ example: 'POST' }) method?: string;
  @ApiPropertyOptional({ example: '/api/reports/r_12/status' }) path?: string;
  @ApiPropertyOptional({ description: 'The address the request came from' }) ip?: string;
  @ApiPropertyOptional({ description: 'The browser or app that sent it' }) userAgent?: string;
  @ApiPropertyOptional({ example: 200, description: 'The HTTP status the API answered with' }) statusCode?: number;
  @ApiPropertyOptional({
    description:
      'Recorded before requests were logged: operation, method, path and status come from the action (it was only recorded when it succeeded), and the address and device are unknown.',
  })
  reconstructed?: boolean;
  @ApiPropertyOptional({ type: [AuditChangeDto], description: 'Each field it changed, before and after. Missing for an action that changed no saved details, and on older entries.' })
  changes?: AuditChangeDto[];
  @ApiProperty({ format: 'date-time' }) at: string;
}
