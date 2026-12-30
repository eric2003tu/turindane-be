import { Injectable } from '@nestjs/common';
import { or } from '@prisma/orm-postgres/orm-client';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { CacheService } from '../cache/cache.service.js';
import { pageWindow, toPage, type Page } from '../common/pagination.js';
import { average, DAY, inDays, round } from '../common/periods.js';
import { msg } from '../domain/text.js';
import type { AdminLevel } from '../domain/types.js';
import { Database } from '../database/database.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { codeOf } from '../reports/reports.types.js';
import { toPersonDto } from '../users/users.mapper.js';
import { UsersRepository } from '../users/users.repository.js';
import type { FeedbackDto, FeedbackQueryDto, FeedbackStatsDto, HandlerRatingDto, PlatformFeedbackDto } from './feedback.dto.js';

/**
 * What people say: a reporter's verdict on how their report was handled
 * (sent through POST /reports/:id/feedback), and notes about the platform.
 */
@Injectable()
export class FeedbackService {
  constructor(
    private readonly db: Database,
    private readonly users: UsersRepository,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly cache: CacheService,
  ) {}

  /** A note about the platform, from anyone signed in. The administrators are told. */
  async sendPlatformFeedback(actor: AuthUser, input: PlatformFeedbackDto): Promise<FeedbackDto> {
    const id = await this.db.transaction(async (tx) => {
      const orm = tx.orm.public;
      const row = await orm.Feedback.create({ userId: actor.id, reportId: null, rating: input.rating, topic: input.topic ?? null, comment: input.comment || null, fixed: null, reopened: false });
      await this.audit.record({ actorId: actor.id, area: 'feedback', action: msg('Sent feedback about the platform'), href: '/admin/feedbacks', detail: input.comment }, orm);
      await this.notifications.send(
        (await this.users.admins(orm)).map((admin) => ({
          userId: admin.id,
          kind: 'system' as const,
          title: msg('New feedback about the platform'),
          body: input.comment || msg('{rating} out of 5', { rating: String(input.rating) }),
          href: '/admin/feedbacks',
        })),
        actor.id,
        tx,
      );
      return row.id;
    });
    await this.cache.invalidate('feedback');
    return (await this.toDtos([(await this.db.orm.Feedback.first({ id }))!]))[0];
  }

  async list(query: FeedbackQueryDto): Promise<Page<FeedbackDto>> {
    const { institutionId, level, district } = query;
    const since = query.since ? new Date(query.since) : undefined;
    const until = query.until ? new Date(query.until) : undefined;
    const pattern = query.q ? `%${query.q}%` : undefined;
    const filtered = () =>
      this.db.orm.Feedback.with((q) => query.kind === 'report' && q.where((f) => f.reportId.isNotNull()))
        .with((q) => query.kind === 'platform' && q.where((f) => f.reportId.isNull()))
        .with((q) => query.rating !== undefined && q.where({ rating: query.rating! }))
        .with((q) => !!query.topic && q.where({ topic: query.topic! }))
        .with((q) => query.reopened === true && q.where({ reopened: true }))
        .with((q) => !!since && q.where((f) => f.at.gte(since!)))
        .with((q) => !!until && q.where((f) => f.at.lt(until!)))
        .with((q) => institutionId !== undefined && q.where((f) => f.report.some((r) => r.institutionId.eq(institutionId!))))
        .with((q) => level !== undefined && q.where((f) => f.report.some((r) => r.level.eq(level!))))
        .with((q) => district !== undefined && q.where((f) => f.report.some((r) => r.district.eq(district!))))
        .with((q) => !!pattern && q.where((f) => or(f.comment.ilike(pattern!), f.report.some((r) => r.title.ilike(pattern!)))));
    const { offset, limit } = pageWindow(query);
    const sort = query.sort ?? 'newest';
    const [rows, totals] = await Promise.all([
      filtered()
        .orderBy(
          sort === 'best' || sort === 'worst'
            ? [(f) => (sort === 'best' ? f.rating.desc() : f.rating.asc()), (f) => f.at.desc(), (f) => f.id.desc()]
            : [(f) => (sort === 'oldest' ? f.at.asc() : f.at.desc()), (f) => (sort === 'oldest' ? f.id.asc() : f.id.desc())],
        )
        .offset(offset)
        .limit(limit)
        .all(),
      filtered().aggregate((a) => ({ count: a.count() })),
    ]);
    return toPage(await this.toDtos(rows), Number(totals.count), query);
  }

  /** The figures on the administrators' feedback page. Cached until feedback or reports change. */
  stats(): Promise<FeedbackStatsDto> {
    return this.cache.remember('feedback', ['stats', 'v2', new Date().toDateString()], async () => {
      const now = Date.now();
      const [verdicts, platform, resolved] = await Promise.all([
        this.db.orm.Feedback.select('reportId', 'rating', 'fixed', 'reopened', 'at').where((f) => f.reportId.isNotNull()).all(),
        this.db.orm.Feedback.select('topic').where((f) => f.reportId.isNull()).all(),
        this.db.orm.Report.select('id').where((r) => r.resolvedAt.gte(new Date(now - 90 * DAY))).all(),
      ]);
      const reportIds = [...new Set(verdicts.map((v) => v.reportId!))];
      const handlers = new Map<string, { institutionId: string | null; level: AdminLevel }>();
      for (let i = 0; i < reportIds.length; i += 5000) {
        const part = reportIds.slice(i, i + 5000);
        for (const r of await this.db.orm.Report.select('id', 'institutionId', 'level').where((x) => x.id.in(part)).all()) handlers.set(r.id, r);
      }
      // Average rating for whoever handled the report: the institution if one took it, else the office level.
      const groups = new Map<string, { institutionId?: string; level?: AdminLevel; ratings: number[] }>();
      for (const v of verdicts) {
        const h = handlers.get(v.reportId!);
        if (!h) continue;
        const key = h.institutionId ?? `level:${h.level}`;
        const group = groups.get(key) ?? (h.institutionId ? { institutionId: h.institutionId, ratings: [] } : { level: h.level, ratings: [] });
        group.ratings.push(v.rating);
        groups.set(key, group);
      }
      const byHandler: HandlerRatingDto[] = [...groups.entries()]
        .map(([key, g]) => ({ key, institutionId: g.institutionId, level: g.level, average: round(average(g.ratings))!, count: g.ratings.length }))
        .sort((a, b) => b.average - a.average);
      const rated = new Set(reportIds);
      const topics: Record<string, number> = { idea: 0, problem: 0, praise: 0 };
      for (const p of platform) if (p.topic) topics[p.topic] = (topics[p.topic] ?? 0) + 1;
      return {
        verdicts: verdicts.length,
        average: round(average(verdicts.filter((v) => inDays(now, v.at, 30, 0)).map((v) => v.rating))),
        previousAverage: round(average(verdicts.filter((v) => inDays(now, v.at, 60, 30)).map((v) => v.rating))),
        fixedShare: verdicts.length ? round(verdicts.filter((v) => v.fixed !== false).length / verdicts.length, 3) : undefined,
        reopened: verdicts.filter((v) => v.reopened).length,
        ratedShare: resolved.length ? round(resolved.filter((r) => rated.has(r.id)).length / resolved.length, 3) : undefined,
        resolved90: resolved.length,
        rated90: resolved.filter((r) => rated.has(r.id)).length,
        spread: [5, 4, 3, 2, 1].map((rating) => ({ rating, count: verdicts.filter((v) => v.rating === rating).length })),
        byHandler,
        platform: platform.length,
        topics,
      };
    });
  }

  private async toDtos(rows: Awaited<ReturnType<typeof this.db.orm.Feedback.first>>[]): Promise<FeedbackDto[]> {
    const list = rows.filter((r): r is NonNullable<typeof r> => !!r);
    const [people, reports] = await Promise.all([
      this.users.findMany([...new Set(list.flatMap((f) => (f.userId ? [f.userId] : [])))]),
      (async () => {
        const ids = [...new Set(list.flatMap((f) => (f.reportId ? [f.reportId] : [])))];
        return ids.length ? await this.db.orm.Report.select('id', 'number', 'title', 'level', 'institutionId', 'district', 'sector', 'cell').where((r) => r.id.in(ids)).all() : [];
      })(),
    ]);
    const byUser = new Map(people.map((u) => [u.id, u]));
    const byReport = new Map(reports.map((r) => [r.id, r]));
    return list.map((f) => {
      const user = f.userId ? byUser.get(f.userId) : undefined;
      const report = f.reportId ? byReport.get(f.reportId) : undefined;
      return {
        id: f.id,
        userId: f.userId ?? undefined,
        user: user ? toPersonDto(user) : undefined,
        report: report
          ? { id: report.id, code: codeOf(report), title: report.title, level: report.level, institutionId: report.institutionId ?? undefined, district: report.district, sector: report.sector, cell: report.cell }
          : undefined,
        rating: f.rating,
        fixed: f.fixed ?? undefined,
        comment: f.comment ?? undefined,
        topic: f.topic ?? undefined,
        at: f.at.toISOString(),
        reopened: f.reopened,
      };
    });
  }
}
