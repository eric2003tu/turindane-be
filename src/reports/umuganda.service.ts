import { BadRequestException, Injectable } from '@nestjs/common';
import { and, or } from '@prisma/orm-postgres/orm-client';
import type { AuthUser } from '../auth/auth.types.js';
import { CacheService } from '../cache/cache.service.js';
import { unique } from '../common/batch.js';
import { placeOf } from '../common/place.dto.js';
import { isoDay, nextUmuganda, UMUGANDA_END, upcomingUmuganda } from '../domain/rwanda.js';
import { msg } from '../domain/text.js';
import { Database } from '../database/database.service.js';
import { toPersonDto } from '../users/users.mapper.js';
import { UsersRepository } from '../users/users.repository.js';
import { ReportWorkflow, STATUS_LABEL } from './report-workflow.service.js';
import { ReportLifecycleService } from './report-lifecycle.service.js';
import type { NoteDto, PlanUmugandaDto, ReportDetailDto } from './reports.dto.js';
import type { UmugandaAreaDto, UmugandaDayDto, UmugandaOverviewDto, UmugandaQueryDto } from './umuganda.dto.js';
import { ReportsService, unitOf } from './reports.service.js';

const DAY = 86_400_000;

const dayOf = (start: Date, now: number): UmugandaDayDto => {
  const end = new Date(start);
  end.setHours(UMUGANDA_END, 0, 0, 0);
  return { date: isoDay(start), start: start.toISOString(), end: end.toISOString(), live: now >= start.getTime() && now < end.getTime() };
};

/**
 * Umuganda: community work on the last Saturday of every month, 8:00 to
 * 11:00. Leaders put reports neighbours can fix themselves on the list.
 */
@Injectable()
export class UmugandaService {
  constructor(
    private readonly db: Database,
    private readonly workflow: ReportWorkflow,
    private readonly reports: ReportsService,
    private readonly lifecycle: ReportLifecycleService,
    private readonly cache: CacheService,
    private readonly users: UsersRepository,
  ) {}

  async overview(actor: AuthUser, query: UmugandaQueryDto): Promise<UmugandaOverviewDto> {
    const now = Date.now();
    const area = this.areaFor(actor, query);
    const today = isoDay(new Date(now));
    const since = new Date(now - 365 * DAY);
    const newYear = new Date(new Date(now).getFullYear(), 0, 1);
    const { planned, done, doneThisYear, organisers } = await this.cache.remember('reports', ['umuganda', 'v2', actor.id, JSON.stringify(area), today], async () => {
      const inArea = () =>
        this.db.orm.Report.where(area)
          .with((q) => actor.role !== 'admin' && q.where((r) => or(r.hidden.eq(false), r.authorId.eq(actor.id))));
      const [planned, done, thisYear] = await Promise.all([
        inArea()
          .where((r) => and(r.umugandaDate.gte(today), r.umugandaDoneAt.isNull()))
          .orderBy([(r) => r.umugandaDate.asc(), (r) => r.createdAt.desc()])
          .limit(100)
          .all(),
        inArea()
          .where((r) => r.umugandaDoneAt.gte(since))
          .orderBy((r) => r.umugandaDoneAt.desc())
          .limit(100)
          .all(),
        inArea()
          .where((r) => r.umugandaDoneAt.gte(newYear))
          .aggregate((a) => ({ count: a.count() })),
      ]);
      const named = unique(planned.map((r) => r.umugandaById));
      const people = named.length ? await this.users.findMany(named) : [];
      return {
        planned: await this.reports.summarize(actor, planned),
        done: await this.reports.summarize(actor, done),
        doneThisYear: Number(thisYear.count),
        organisers: people.map(toPersonDto),
      };
    });
    return { next: dayOf(nextUmuganda(now), now), upcoming: upcomingUmuganda(now, 3).map((d) => dayOf(d, now)), area, planned, done, doneThisYear, organisers };
  }

  /** Puts a report on the list for an Umuganda morning. */
  async plan(actor: AuthUser, id: string, { date, note }: PlanUmugandaDto): Promise<ReportDetailDto> {
    const allowed = upcomingUmuganda(Date.now(), 12).map(isoDay);
    if (!allowed.includes(date)) throw new BadRequestException(`Choose an upcoming Umuganda Saturday (the last Saturday of a month), such as ${allowed[0]}`);
    await this.workflow.run(actor, id, 'planUmuganda', async (w) => {
      w.set({ umugandaDate: date, umugandaById: actor.id, umugandaAt: w.at, umugandaNote: note || null, umugandaDoneAt: null, umugandaDoneById: null, umugandaDoneNote: null });
      if (w.report.status === 'received') w.set({ status: 'in_progress' });
      const planned = msg('Planned for Umuganda on {day}', { day: date });
      w.event('umuganda', planned, note);
      w.audit(msg('Planned a report for Umuganda'), planned);
      const title = msg('{code} is on the Umuganda list', { code: w.code });
      const body = msg('Neighbours will work on it on {day}, from 8:00 to 11:00.', { day: date });
      w.notify(w.report.authorId, title, body);
      await w.notifyFollowers(title, body);
    });
    return this.reports.detail(actor, id);
  }

  async cancel(actor: AuthUser, id: string): Promise<ReportDetailDto> {
    await this.workflow.run(actor, id, 'manageUmuganda', (w) => {
      w.set({ umugandaDate: null, umugandaById: null, umugandaAt: null, umugandaNote: null });
      w.event('umuganda', msg('Taken off the Umuganda list'));
      w.audit(msg('Took a report off the Umuganda list'));
    });
    return this.reports.detail(actor, id);
  }

  /** The work was done on the morning: the report is resolved. */
  async complete(actor: AuthUser, id: string, { note }: NoteDto): Promise<ReportDetailDto> {
    await this.workflow.run(actor, id, 'manageUmuganda', async (w) => {
      w.set({ umugandaDoneAt: w.at, umugandaDoneById: actor.id, umugandaDoneNote: note || null, status: 'resolved' });
      w.event('umuganda', msg('Fixed by neighbours during Umuganda'), note);
      w.event('status', STATUS_LABEL.resolved);
      w.audit(msg('Marked an Umuganda task as done'), note);
      const title = msg('{code} was fixed during Umuganda', { code: w.code });
      w.notify(w.report.authorId, title, msg('Thank you to everyone who came.'));
      await w.notifyFollowers(title, msg('Thank you to everyone who came.'));
      this.lifecycle.askIfFixed(w);
    });
    return this.reports.detail(actor, id);
  }

  /** The area asked for, or the person's own: a leader's unit, a resident's sector, everywhere for others. */
  private areaFor(actor: AuthUser, query: UmugandaQueryDto): UmugandaAreaDto {
    if (query.district) return { district: query.district, ...(query.sector ? { sector: query.sector } : {}), ...(query.sector && query.cell ? { cell: query.cell } : {}) };
    if (actor.role === 'leader' && actor.leaderLevel) return unitOf(placeOf(actor), actor.leaderLevel);
    if (actor.role === 'resident') return { district: actor.district, sector: actor.sector };
    return {};
  }
}
