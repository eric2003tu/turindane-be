import { Injectable } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ValidateIf, IsIn, IsString, MaxLength } from 'class-validator';
import { and } from '@prisma/orm-postgres/orm-client';
import { pageWindow, PageQueryDto, toPage, type Page } from '../common/pagination.js';
import { ApiText, asText, storeText } from '../common/text.js';
import type { Text } from '../domain/text.js';
import type { ModAction, Role } from '../domain/types.js';
import { Database } from '../database/database.service.js';
import { codeOf } from '../reports/reports.types.js';
import type { Orm } from '../prisma/db.js';
import { PersonDto } from '../users/users.dto.js';
import { toPersonDto } from '../users/users.mapper.js';

type ModActionKind = ModAction['action'];
export const MOD_ACTIONS: ModActionKind[] = ['flag_cleared', 'unpublished', 'suspended', 'reinstated', 'warned', 'comment_removed', 'report_deleted', 'photo_removed'];

export class ModActionsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: MOD_ACTIONS })
  @ValidateIf((_, v) => v !== undefined)
  @IsIn(MOD_ACTIONS)
  action?: ModActionKind;
}

export class ModCommentsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ description: 'Words in the comment' })
  @ValidateIf((_, v) => v !== undefined)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  q?: string;
}

export class CommentReportDto {
  @ApiProperty() id: string;
  @ApiProperty({ example: 'UW-3042' }) code: string;
  @ApiProperty() title: string;
}

/** A resident's comment, for administrators checking content. */
export class ModCommentDto {
  @ApiProperty() id: string;
  @ApiProperty() body: string;
  @ApiProperty({ format: 'date-time' }) createdAt: string;
  @ApiPropertyOptional({ type: PersonDto, description: 'Missing when the account was removed' }) author?: PersonDto;
  @ApiProperty({ type: CommentReportDto }) report: CommentReportDto;
}

/** The content checks in numbers. */
export class ModerationFiguresDto {
  @ApiProperty({ description: 'Reports flagged and not yet checked' }) openFlags: number;
  @ApiPropertyOptional({ description: 'When the oldest of them was flagged' }) oldestFlagAt?: string;
  @ApiProperty({ description: 'Flags cleared in the last 30 days: the report stayed' }) kept: number;
  @ApiProperty({ description: 'Reports unpublished or deleted in the last 30 days' }) takenDown: number;
  @ApiProperty({ description: 'Moderation actions in the last 7 days' }) actions: number;
  @ApiProperty({ description: 'In the 7 days before' }) previousActions: number;
  @ApiProperty() suspended: number;
}

export class ModActionDto {
  @ApiProperty() id: string;
  @ApiProperty({ description: 'Empty when the account was removed' }) byId: string;
  @ApiPropertyOptional({ type: PersonDto, description: 'The administrator, while the account exists' }) by?: PersonDto;
  @ApiProperty({ enum: MOD_ACTIONS }) action: ModActionKind;
  @ApiText() targetLabel: Text;
  @ApiPropertyOptional() targetHref?: string;
  @ApiPropertyOptional() reason?: string;
  @ApiProperty({ format: 'date-time' }) at: string;
}

export interface ModerationInput {
  actor: { id: string; role: Role };
  action: ModActionKind;
  targetLabel: Text;
  reason?: string;
  targetHref?: string;
}

/** What administrators did about content and accounts, apart from the full audit log. */
@Injectable()
export class ModerationService {
  constructor(private readonly db: Database) {}

  /** Logs an administrator's action; actions by anyone else are not moderation. */
  async log(input: ModerationInput, orm: Orm = this.db.orm): Promise<void> {
    if (input.actor.role !== 'admin') return;
    await orm.ModAction.create({
      byId: input.actor.id,
      action: input.action,
      targetLabel: storeText(input.targetLabel),
      targetHref: input.targetHref ?? null,
      reason: input.reason?.trim() || null,
    });
  }

  async figures(): Promise<ModerationFiguresDto> {
    const orm = this.db.orm;
    const day = 86_400_000;
    const now = Date.now();
    const between = (from: number, to: number) => orm.ModAction.where((m) => and(m.at.gte(new Date(now - from * day)), m.at.lt(new Date(now - to * day))));
    const [openFlags, oldest, kept, takenDown, actions, previousActions, suspended] = await Promise.all([
      orm.Report.where((r) => r.flaggedAt.isNotNull()).aggregate((a) => ({ count: a.count() })),
      orm.Report.select('flaggedAt').where((r) => r.flaggedAt.isNotNull()).orderBy((r) => r.flaggedAt.asc()).first(),
      between(30, 0).where({ action: 'flag_cleared' }).aggregate((a) => ({ count: a.count() })),
      between(30, 0).where((m) => m.action.in(['unpublished', 'report_deleted'])).aggregate((a) => ({ count: a.count() })),
      between(7, 0).aggregate((a) => ({ count: a.count() })),
      between(14, 7).aggregate((a) => ({ count: a.count() })),
      orm.User.where({ status: 'suspended' }).aggregate((a) => ({ count: a.count() })),
    ]);
    return {
      openFlags: Number(openFlags.count),
      oldestFlagAt: oldest?.flaggedAt?.toISOString(),
      kept: Number(kept.count),
      takenDown: Number(takenDown.count),
      actions: Number(actions.count),
      previousActions: Number(previousActions.count),
      suspended: Number(suspended.count),
    };
  }

  /** Residents' comments, newest first, for administrators checking content. */
  async comments(query: ModCommentsQueryDto): Promise<Page<ModCommentDto>> {
    const pattern = query.q ? `%${query.q}%` : undefined;
    const matching = () => this.db.orm.ReportComment.where({ official: false }).with((q) => !!pattern && q.where((c) => c.body.ilike(pattern!)));
    const { offset, limit } = pageWindow(query);
    const [rows, totals] = await Promise.all([
      matching()
        .orderBy([(c) => c.createdAt.desc(), (c) => c.id.desc()])
        .offset(offset)
        .limit(limit)
        .all(),
      matching().aggregate((a) => ({ count: a.count() })),
    ]);
    const authorIds = [...new Set(rows.flatMap((c) => (c.authorId ? [c.authorId] : [])))];
    const reportIds = [...new Set(rows.map((c) => c.reportId))];
    const [authors, reports] = await Promise.all([
      authorIds.length ? this.db.orm.User.where((u) => u.id.in(authorIds)).all() : Promise.resolve([]),
      reportIds.length ? this.db.orm.Report.select('id', 'number', 'title').where((r) => r.id.in(reportIds)).all() : Promise.resolve([]),
    ]);
    const author = new Map(authors.map((u) => [u.id, toPersonDto(u)]));
    const report = new Map(reports.map((r) => [r.id, { id: r.id, code: codeOf(r), title: r.title }]));
    return toPage(
      rows.flatMap((c) => {
        const r = report.get(c.reportId);
        return r ? [{ id: c.id, body: c.body, createdAt: c.createdAt.toISOString(), author: c.authorId ? author.get(c.authorId) : undefined, report: r }] : [];
      }),
      totals.count,
      query,
    );
  }

  async list(query: ModActionsQueryDto): Promise<Page<ModActionDto>> {
    const { action } = query;
    const filtered = () => this.db.orm.ModAction.with((q) => action !== undefined && q.where({ action }));
    const { offset, limit } = pageWindow(query);
    const [rows, totals] = await Promise.all([
      filtered()
        .orderBy([(m) => m.at.desc(), (m) => m.id.desc()])
        .offset(offset)
        .limit(limit)
        .all(),
      filtered().aggregate((a) => ({ count: a.count() })),
    ]);
    // The administrators named on the page, in one query.
    const ids = [...new Set(rows.flatMap((m) => (m.byId ? [m.byId] : [])))];
    const admins = ids.length ? await this.db.orm.User.where((u) => u.id.in(ids)).all() : [];
    const by = new Map(admins.map((u) => [u.id, toPersonDto(u)]));
    return toPage(
      rows.map((m) => ({
        id: m.id,
        byId: m.byId ?? '',
        by: m.byId ? by.get(m.byId) : undefined,
        action: m.action,
        targetLabel: asText(m.targetLabel),
        targetHref: m.targetHref ?? undefined,
        reason: m.reason ?? undefined,
        at: m.at.toISOString(),
      })),
      totals.count,
      query,
    );
  }
}
