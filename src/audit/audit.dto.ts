import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsDate, IsIn, IsString, MaxLength, ValidateIf } from 'class-validator';
import { PageQueryDto } from '../common/pagination.js';
import { ApiText } from '../common/text.js';
import type { Text } from '../domain/text.js';
import type { AuditArea, Role } from '../domain/types.js';
import { PersonDto, ROLE_IDS } from '../users/users.dto.js';

export const AUDIT_AREAS: AuditArea[] = ['auth', 'reports', 'people', 'alerts', 'settings', 'moderation', 'messages', 'feedback'];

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

export class AuditEntryDto {
  @ApiProperty() id: string;
  @ApiProperty({ description: 'Empty when the account was removed' }) actorId: string;
  @ApiPropertyOptional({ type: PersonDto, description: 'Who did it, while the account exists' }) actor?: PersonDto;
  @ApiProperty({ enum: AUDIT_AREAS }) area: AuditArea;
  @ApiText() action: Text;
  @ApiText({ required: false }) target?: Text;
  @ApiPropertyOptional() href?: string;
  @ApiText({ required: false }) detail?: Text;
  @ApiProperty({ format: 'date-time' }) at: string;
}
