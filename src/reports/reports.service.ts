import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthorizationService } from '@nestjs/authorization';
import { AuditService } from '../audit/audit.service.js';
import { and, or } from '@prisma/orm-postgres/orm-client';
import type { AuthUser } from '../auth/auth.types.js';
import { CacheService } from '../cache/cache.service.js';
import { unique } from '../common/batch.js';
import { pageWindow, toPage, type Page } from '../common/pagination.js';
import { asText } from '../common/text.js';
import { levelRank, PRIORITIES, PRIORITY_RANK, PRIVATE_CATEGORIES, provinceOf, SENSITIVE_CATEGORIES } from '../domain/catalog.js';
import { responseMinutes } from '../domain/selectors.js';
import { officeCode } from '../domain/hierarchy.js';
import { msg, type Text } from '../domain/text.js';
import type { AdminLevel, CategoryId as Category, Place, Priority } from '../domain/types.js';
import { Database } from '../database/database.service.js';
import { InstitutionsRepository } from '../institutions/institutions.repository.js';
import type { Orm } from '../prisma/db.js';
import { SettingsService } from '../settings/settings.service.js';
import { toPersonDto } from '../users/users.mapper.js';
import { UsersRepository } from '../users/users.repository.js';
import { placeOf } from '../common/place.dto.js';
import { average, DAY, hoursBetween, HOUR, inDays, round, windowStart } from '../common/periods.js';
import type { PersonDto } from '../users/users.dto.js';
import { ReportPolicy } from './report.policy.js';
import { ReportWorkflow } from './report-workflow.service.js';
import type {
  FollowUpBatchDto,
  MapPinDto,
  MapQueryDto,
  ReportAbilitiesDto,
  ReportDetailDto,
  FollowUpStatusDto,
  ReportBreakdownQueryDto,
  ReportGroupDto,
  ReportsQueryDto,
  ReportSummaryDto,
  StatusCountsDto,
  FollowedReportDto,
  ListSummaryDto,
  PublicReportDto,
  ReportActivityDto,
  ReportWarningsDto,
  ViewResultDto,
} from './reports.dto.js';
import { ANONYMOUS, maskFor, showsAuthor, toCommentDto, toEventDto, toPhotoDto, toReportSummary, type ReportExtras } from './reports.mapper.js';
import { codeOf, type ReportContext, type ReportRow } from './reports.types.js';

/** Most reports a map draws at once. */
const MAP_LIMIT = 5000;
/** The statuses of a report still waiting for its fix. */
const OPEN = ['received', 'in_progress'] as const;
/** Someone looking at public pages without signing in: sees what everyone sees. */
const VISITOR = { id: '', role: 'resident' } as AuthUser;
/** A report's code (UW-3042, or TR-3042 from before the rename) or id. */
const byRef = (ref: string) => {
  const number = /^(?:UW|TR)-(\d{1,9})$/i.exec(ref.trim())?.[1];
  return number ? { number: Number(number) } : { id: ref };
};

/** Steps worth showing a visitor: someone responsible doing something about a report. */
const SHOWN_STEPS = ['status', 'escalated', 'assigned', 'note', 'umuganda', 'followup'] as const;

/** The parts of a place that name its unit at a level. Cell and sector names repeat, so parents count too. */
export function unitOf(place: Place, level: AdminLevel) {
  switch (level) {
    case 'village':
      return { district: place.district, sector: place.sector, cell: place.cell, village: place.village };
    case 'cell':
      return { district: place.district, sector: place.sector, cell: place.cell };
    case 'sector':
      return { district: place.district, sector: place.sector };
    case 'district':
      return { district: place.district };
    case 'province':
      return { province: provinceOf(place.district) };
    case 'country':
      return {};
  }
}

/** Reading reports: lists, the map, one report with everything about it. */
@Injectable()
export class ReportsService {
  constructor(
    private readonly db: Database,
    private readonly workflow: ReportWorkflow,
    private readonly institutions: InstitutionsRepository,
    private readonly users: UsersRepository,
    private readonly settings: SettingsService,
    private readonly authorization: AuthorizationService,
    private readonly cache: CacheService,
    private readonly audit: AuditService,
  ) {}

  /**
   * A page of reports in a scope, filtered and sorted. Cached briefly per
   * person and query; any change to a report drops every cached page.
   */
  list(actor: AuthUser, query: ReportsQueryDto): Promise<Page<ReportSummaryDto>> {
    this.checkScope(actor, query.scope);
    return this.cache.remember('reports', ['list', actor.id, JSON.stringify(query)], () => this.loadList(actor, query), 30_000);
  }

  /** Pins for the map: every public report matching the filters, lightest fields only. Public. */
  map(query: MapQueryDto): Promise<MapPinDto[]> {
    return this.cache.remember('reports', ['map', JSON.stringify(query)], async () => {
      const statuses = query.status ?? ['received', 'in_progress', 'resolved'];
      // A sensitive report (a theft, an assault, a medical emergency…) is neither pinned nor counted here.
      const rows = await this.db.orm.Report.select('id', 'number', 'title', 'category', 'priority', 'status', 'district', 'sector', 'cell', 'pinX', 'pinY', 'createdAt')
        .where((r) => and(r.hidden.eq(false), r.status.in(statuses), r.category.notIn(SENSITIVE_CATEGORIES)))
        .with((q) => !!query.category?.length && q.where((r) => r.category.in(query.category!)))
        .with((q) => !!query.district && q.where({ district: query.district! }))
        .with((q) => !!query.sector && q.where({ sector: query.sector! }))
        .orderBy([(r) => r.createdAt.desc(), (r) => r.id.desc()])
        .limit(MAP_LIMIT)
        .all();
      return rows.map((r) => ({
        id: r.id,
        code: codeOf(r),
        title: r.title,
        category: r.category,
        priority: r.priority,
        status: r.status,
        district: r.district,
        sector: r.sector,
        cell: r.cell,
        x: r.pinX,
        y: r.pinY,
        createdAt: r.createdAt.toISOString(),
      }));
    });
  }

  /** One report with its photos, timeline, comments, the people it mentions, and what the viewer may do. */
  async detail(actor: AuthUser, id: string): Promise<ReportDetailDto> {
    const report = await this.workflow.load(actor, id);
    const orm = this.db.orm;
    const [photos, events, comments, [extras], feedback] = await Promise.all([
      orm.ReportPhoto.where({ reportId: id }).orderBy([(p) => p.at.asc(), (p) => p.id.asc()]).all(),
      orm.ReportEvent.where({ reportId: id }).orderBy([(e) => e.at.asc(), (e) => e.id.asc()]).all(),
      orm.ReportComment.where({ reportId: id }).orderBy([(c) => c.createdAt.asc(), (c) => c.id.asc()]).all(),
      this.extras(actor, [report.id]).then((map) => [map.get(report.id)!]),
      report.authorId ? orm.Feedback.where({ reportId: id, userId: report.authorId }).first() : Promise.resolve(null),
    ]);
    const mask = maskFor(report, actor);
    const mentioned = unique([
      showsAuthor(report, actor) ? report.authorId : null,
      report.leaderId,
      report.assigneeId,
      actor.role === 'admin' ? report.flaggedById : null,
      report.umugandaById,
      report.umugandaDoneById,
      ...events.map((e) => e.byId),
      ...comments.map((c) => c.authorId),
      ...photos.map((p) => p.byId),
    ]).filter((pid) => mask(pid) !== ANONYMOUS);
    const people: Record<string, PersonDto> = {};
    for (const u of await this.users.findMany(mentioned)) people[u.id] = toPersonDto(u);
    // The reporter's verdict is for the reporter and the people handling the report.
    const seesFeedback = actor.role !== 'resident' || actor.id === report.authorId;
    return {
      ...toReportSummary(report, actor, {
        ...extras,
        author: report.authorId ? people[report.authorId] : undefined,
        leader: report.leaderId ? people[report.leaderId] : undefined,
        assignee: report.assigneeId ? people[report.assigneeId] : undefined,
      }),
      photos: photos.map((p) => toPhotoDto(p, mask)),
      timeline: events.map((e) => toEventDto(e, mask)),
      comments: comments.map((c) => toCommentDto(c, mask)),
      people,
      feedback:
        feedback && seesFeedback
          ? { rating: feedback.rating, fixed: feedback.fixed ?? undefined, comment: feedback.comment ?? undefined, at: feedback.at.toISOString(), reopened: feedback.reopened }
          : undefined,
      seenAt: extras.seenAt?.toISOString(),
      can: await this.abilities(actor, report),
      warnings: actor.role === 'resident' ? undefined : await this.warnings(report),
    };
  }

  /**
   * Signs a report may be a duplicate or spam, for the people handling it: the three open reports of the
   * same kind from the same cell within a week of it that are closest in time, those with the same title
   * first; a reporter who sent many reports in a day, or the same title again; a description made of one
   * repeated character. None names the reporter.
   */
  private async warnings(report: ReportContext): Promise<ReportWarningsDto | undefined> {
    const orm = this.db.orm;
    const week = 7 * DAY;
    const from = new Date(report.createdAt.getTime() - week);
    const to = new Date(report.createdAt.getTime() + week);
    const [similar, sent] = await Promise.all([
      orm.Report.where((r) =>
        and(
          r.id.neq(report.id),
          r.category.eq(report.category),
          r.district.eq(report.district),
          r.sector.eq(report.sector),
          r.cell.eq(report.cell),
          r.status.in([...OPEN]),
          r.hidden.eq(false),
          r.createdAt.gte(from),
          r.createdAt.lte(to),
        ),
      )
        .orderBy((r) => r.createdAt.desc())
        .limit(20)
        .all(),
      report.authorId
        ? orm.Report.select('id', 'number', 'title', 'createdAt')
            .where((r) => and(r.authorId.eq(report.authorId!), r.id.neq(report.id), r.createdAt.gte(from), r.createdAt.lte(to)))
            .all()
        : Promise.resolve([]),
    ]);
    const title = report.title.trim().toLowerCase();
    const distance = (r: { title: string; createdAt: Date }) =>
      (r.title.trim().toLowerCase() === title ? 0 : week * 2) + Math.abs(r.createdAt.getTime() - report.createdAt.getTime());
    const closest = similar.sort((a, b) => distance(a) - distance(b)).slice(0, 3);
    const spam: Text[] = [];
    const sameDay = sent.filter((r) => Math.abs(r.createdAt.getTime() - report.createdAt.getTime()) < DAY / 2).length + 1;
    if (sameDay >= 5) spam.push(msg('The reporter sent {count} reports within a day', { count: String(sameDay) }));
    const repeated = sent.find((r) => r.title.trim().toLowerCase() === title);
    if (repeated) spam.push(msg('The reporter sent a report with the same title: {code}', { code: codeOf(repeated) }));
    const letters = report.description.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    const counts = new Map<string, number>();
    for (const c of letters) counts.set(c, (counts.get(c) ?? 0) + 1);
    let most = 0;
    for (const n of counts.values()) most = Math.max(most, n);
    if (letters.length < 10 || most / letters.length > 0.5) spam.push(msg('The description is mostly one repeated character'));
    if (closest.length === 0 && spam.length === 0) return undefined;
    return {
      duplicates: closest.map((r) => ({ id: r.id, code: codeOf(r), title: r.title, status: r.status, createdAt: r.createdAt.toISOString() })),
      spam,
    };
  }

  /** Counts a view, and remembers when a follower last looked, so their list shows what is new. */
  async view(actor: AuthUser, id: string): Promise<ViewResultDto> {
    const report = await this.workflow.load(actor, id);
    await this.logPrivateView(actor, report);
    const client = this.db.client;
    await client.execute(client.raw.sql`UPDATE "Report" SET "views" = "views" + 1 WHERE "id" = ${id}`.affectedCount().build());
    await this.db.orm.ReportFollower.where({ reportId: id, userId: actor.id }).updateAll({ seenAt: new Date() });
    return { views: report.views + 1 };
  }

  /**
   * Opening a sensitive report, or an anonymous one with its reporter's name (administrators), is written in
   * the audit log, so who looked is on record. Once per person and report every half hour, so coming back
   * to the page or refreshing it does not fill the log.
   */
  private async logPrivateView(actor: AuthUser, report: ReportContext): Promise<void> {
    if (actor.id === report.authorId) return;
    const sensitive = SENSITIVE_CATEGORIES.includes(report.category);
    const named = report.anonymous && !!report.authorId && showsAuthor(report, actor);
    if (!sensitive && !named) return;
    const key = `private-view:${actor.id}:${report.id}`;
    if (await this.cache.get<boolean>(key)) return;
    await this.cache.set(key, true, 30 * 60_000);
    const target = msg('{code} · {title}', { code: codeOf(report), title: report.title });
    const href = `/admin/reports/${report.id}`;
    if (sensitive) await this.audit.record({ actorId: actor.id, area: 'reports', action: msg('Opened a sensitive report'), target, href, detail: msg('{category}', { category: report.category }) });
    if (named) await this.audit.record({ actorId: actor.id, area: 'reports', action: msg('Saw who sent an anonymous report'), target, href });
  }

  /** Institutions' requests to the offices for news on a report, newest first, each with the offices asked. */
  async followUps(actor: AuthUser, id: string): Promise<FollowUpBatchDto[]> {
    if (actor.role === 'resident') throw new ForbiddenException();
    const report = await this.workflow.load(actor, id);
    const messages = await this.db.orm.Message.where((m) => and(m.reportId.eq(id), m.followUpBatch.isNotNull())).orderBy((m) => m.createdAt.asc()).all();
    if (messages.length === 0) return [];
    const replies = await this.db.orm.MessageReply.select('id', 'messageId', 'fromId', 'body', 'createdAt')
      .where((r) => r.messageId.in(messages.map((m) => m.id)))
      .orderBy((r) => r.createdAt.asc())
      .all();
    const batches = new Map<string, FollowUpBatchDto>();
    for (const m of messages) {
      const batch = batches.get(m.followUpBatch!) ?? {
        batch: m.followUpBatch!,
        institutionId: m.followUpInstitutionId ?? '',
        fromId: m.fromId ?? '',
        body: asText(m.body),
        at: m.createdAt.toISOString(),
        requests: [],
        people: {},
      };
      const own = replies.filter((r) => r.messageId === m.id);
      batch.requests.push({
        messageId: m.id,
        level: m.followUpLevel!,
        office: officeCode(placeOf(report), m.followUpLevel!),
        leaderId: m.toUserId ?? '',
        answered: own.some((r) => r.fromId === m.toUserId),
        replies: own.length,
        lastReplyAt: own.at(-1)?.createdAt.toISOString(),
        answers: own.filter((r) => r.fromId === m.toUserId).map((r) => ({ id: r.id, body: r.body, at: r.createdAt.toISOString() })),
      });
      batches.set(batch.batch, batch);
    }
    const named = unique(messages.flatMap((m) => [m.fromId, m.toUserId]).filter((id): id is string => !!id));
    const people = Object.fromEntries((await this.users.findMany(named)).map((u) => [u.id, toPersonDto(u)]));
    for (const b of batches.values()) b.people = Object.fromEntries([b.fromId, ...b.requests.map((r) => r.leaderId)].filter((id) => people[id]).map((id) => [id, people[id]]));
    return [...batches.values()]
      .map((b) => ({ ...b, requests: b.requests.sort((x, y) => levelRank(x.level) - levelRank(y.level)) }))
      .sort((a, b) => b.at.localeCompare(a.at));
  }

  /**
   * An institution's requests for news, each with the answers from the office asked. Only the reports in
   * `reportIds` when given.
   */
  private async requestsOf(institutionId: string, reportIds?: string[]) {
    const messages = await this.db.orm.Message.select('id', 'reportId', 'toUserId', 'followUpLevel')
      .where((m) => and(m.followUpInstitutionId.eq(institutionId), m.followUpBatch.isNotNull(), m.reportId.isNotNull()))
      .with((q) => !!reportIds && q.where((m) => m.reportId.in(reportIds!)))
      .all();
    if (messages.length === 0) return [];
    const replies = await this.db.orm.MessageReply.select('messageId', 'fromId', 'body', 'createdAt')
      .where((r) => r.messageId.in(messages.map((m) => m.id)))
      .all();
    return messages.map((m) => ({
      reportId: m.reportId!,
      level: m.followUpLevel!,
      answers: replies.filter((r) => r.messageId === m.id && r.fromId === m.toUserId),
    }));
  }

  /** Where the viewer's institution's requests for news stand on each report: who still owes an answer, and the newest one. */
  async followUpStatus(actor: AuthUser, ids: string[]): Promise<FollowUpStatusDto[]> {
    if (!actor.institutionId) throw new ForbiddenException('For institution staff');
    const requests = await this.requestsOf(actor.institutionId, unique(ids));
    return unique(requests.map((r) => r.reportId)).map((reportId) => {
      const mine = requests.filter((r) => r.reportId === reportId);
      const latest = mine
        .flatMap((r) => r.answers.map((a) => ({ level: r.level, body: a.body, at: a.createdAt })))
        .sort((a, b) => b.at.getTime() - a.at.getTime())[0];
      return {
        reportId,
        waiting: unique(mine.filter((r) => r.answers.length === 0).map((r) => r.level)).sort((a, b) => levelRank(a) - levelRank(b)),
        latest: latest ? { level: latest.level, body: latest.body, at: latest.at.toISOString() } : undefined,
      };
    });
  }

  /** Most reports the Following page lists. */
  private static readonly FOLLOWING_LIMIT = 500;

  /** Every report the viewer follows, most recently changed first, with what is new to them. */
  async following(actor: AuthUser): Promise<FollowedReportDto[]> {
    const orm = this.db.orm;
    const follows = await orm.ReportFollower.select('reportId', 'seenAt').where({ userId: actor.id }).limit(ReportsService.FOLLOWING_LIMIT).all();
    if (follows.length === 0) return [];
    const ids = follows.map((f) => f.reportId);
    const seesPrivate = await this.privateAccess(actor);
    const [rows, events] = await Promise.all([
      orm.Report.where((r) => r.id.in(ids))
        // A report taken off the public list stays visible to its author and administrators only.
        .with((q) => actor.role !== 'admin' && q.where((r) => or(r.hidden.eq(false), r.authorId.eq(actor.id))))
        .with((q) => actor.role !== 'admin' && q.where((r) => or(r.category.notIn(PRIVATE_CATEGORIES), r.authorId.eq(actor.id), r.leaderId.eq(actor.id), ...seesPrivate(r))))
        .orderBy([(r) => r.updatedAt.desc(), (r) => r.id.desc()])
        .all(),
      orm.ReportEvent.select('reportId', 'kind', 'label', 'byId', 'at')
        .where((e) => e.reportId.in(ids))
        .orderBy([(e) => e.at.desc(), (e) => e.id.desc()])
        .all(),
    ]);
    const seen = new Map(follows.map((f) => [f.reportId, f.seenAt]));
    const steps = new Map<string, typeof events>();
    for (const e of events) steps.set(e.reportId, [...(steps.get(e.reportId) ?? []), e]);
    return (await this.summarize(actor, rows)).map((summary) => {
      const list = steps.get(summary.id) ?? [];
      const seenAt = seen.get(summary.id);
      const fresh = list.filter((e) => (!seenAt || e.at > seenAt) && e.byId !== actor.id);
      const last = fresh[0] ?? list[0];
      return { ...summary, newSteps: fresh.length, lastStep: last ? { kind: last.kind, label: asText(last.label), at: last.at.toISOString() } : undefined };
    });
  }

  /**
   * A report's public page, for anyone with the link: never who sent it, and for sensitive reports only
   * the sector and district, with no photos, address or steps. Hidden reports have none. Kept a minute.
   */
  publicReport(ref: string): Promise<PublicReportDto> {
    return this.cache.remember('reports', ['public', ref.trim().toUpperCase()], async () => {
      const orm = this.db.orm;
      const r = await orm.Report.where(byRef(ref)).first();
      // A private report (abuse) has no public page at all.
      if (!r || r.hidden || PRIVATE_CATEGORIES.includes(r.category)) throw new NotFoundException('Report not found');
      const sensitive = SENSITIVE_CATEGORIES.includes(r.category);
      const [photos, events, institution, [counts]] = await Promise.all([
        sensitive ? Promise.resolve([]) : orm.ReportPhoto.where({ reportId: r.id }).orderBy([(p) => p.at.asc(), (p) => p.id.asc()]).all(),
        sensitive ? Promise.resolve([]) : orm.ReportEvent.where((e) => and(e.reportId.eq(r.id), e.kind.in(['created', ...SHOWN_STEPS]))).orderBy([(e) => e.at.asc(), (e) => e.id.asc()]).all(),
        r.institutionId ? orm.Institution.first({ id: r.institutionId }) : Promise.resolve(null),
        this.extras(VISITOR, [r.id]).then((map) => [map.get(r.id)!]),
      ]);
      const place = placeOf(r);
      return {
        id: r.id,
        code: codeOf(r),
        title: r.title,
        description: r.description,
        category: r.category,
        status: r.status,
        sensitive,
        place: { province: r.province, district: place.district, sector: place.sector, ...(sensitive ? {} : { cell: place.cell, village: place.village }) },
        address: sensitive ? undefined : r.address,
        office: sensitive && levelRank(r.level) < levelRank('sector') ? undefined : officeCode(place, r.level),
        institution: institution ? { id: institution.id, name: institution.name, shortName: institution.shortName, logo: institution.logo ?? undefined } : undefined,
        photos: photos.map((p) => ({ src: p.src, stage: p.stage })),
        steps: events.map((e) => ({ kind: e.kind, label: asText(e.label), at: e.at.toISOString() })),
        upvoteCount: counts?.upvoteCount ?? 0,
        followerCount: counts?.followerCount ?? 0,
        createdAt: r.createdAt.toISOString(),
        occurredAt: r.occurredAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
        resolvedAt: r.resolvedAt?.toISOString(),
      };
    }, 60_000);
  }

  /** For the landing page: three recent public reports not closed, those with a photo first. */
  showcase(): Promise<ReportSummaryDto[]> {
    return this.cache.remember('reports', ['showcase'], async () => {
      // Never a sensitive report: the summary would show its address, cell and photo to anyone.
      const rows = await this.db.orm.Report.where((r) => and(r.hidden.eq(false), r.status.neq('closed'), r.category.notIn(SENSITIVE_CATEGORIES)))
        .orderBy([(r) => r.createdAt.desc(), (r) => r.id.desc()])
        .limit(30)
        .all();
      const summaries = await this.summarize(VISITOR, rows);
      return [...summaries.filter((s) => s.cover), ...summaries.filter((s) => !s.cover)].slice(0, 3);
    }, 120_000);
  }

  /** For the landing page: the latest steps leaders and institutions took, one per report, at most five. */
  activity(): Promise<ReportActivityDto[]> {
    return this.cache.remember('reports', ['activity'], async () => {
      const orm = this.db.orm;
      const events = await orm.ReportEvent.where((e) => and(e.kind.in([...SHOWN_STEPS]), e.byId.isNotNull()))
        .orderBy([(e) => e.at.desc(), (e) => e.id.desc()])
        .limit(80)
        .all();
      const reportIds = unique(events.map((e) => e.reportId));
      const reports = reportIds.length ? await orm.Report.where((r) => r.id.in(reportIds)).all() : [];
      const byId = new Map(reports.map((r) => [r.id, r]));
      const seen = new Set<string>();
      const picked: { event: (typeof events)[number]; report: ReportRow }[] = [];
      for (const event of events) {
        const report = byId.get(event.reportId);
        // The reporter's own steps (a photo, a feedback) are not the platform at work.
        if (!report || report.hidden || report.status === 'closed' || event.byId === report.authorId || seen.has(report.id)) continue;
        // A sensitive report's steps stay off public pages, as on its own page.
        if (SENSITIVE_CATEGORIES.includes(report.category)) continue;
        seen.add(report.id);
        picked.push({ event, report });
        if (picked.length === 5) break;
      }
      const people = await this.users.findMany(unique(picked.map((p) => p.event.byId)));
      const person = new Map(people.map((u) => [u.id, toPersonDto(u)]));
      return picked.map(({ event, report }) => ({
        report: { id: report.id, code: codeOf(report), title: report.title, category: report.category, status: report.status },
        kind: event.kind,
        label: asText(event.label),
        note: event.note ?? undefined,
        at: event.at.toISOString(),
        by: event.byId ? person.get(event.byId) : undefined,
      }));
    }, 60_000);
  }

  /** Every action the viewer may take, for the frontend's buttons. */
  async abilities(actor: AuthUser, report: ReportContext): Promise<ReportAbilitiesDto> {
    const can = (ability: Exclude<keyof ReportPolicy, 'before' | 'addPhotos' | 'view'>) => this.authorization.can(ReportPolicy, ability, actor, report);
    const [edit, del, setStatus, classify, escalate, escalateUp, takeOver, takeCharge, assign, returnToLeader, requestUpdate, comment, upvote, flag, moderate, planUmuganda, manageUmuganda, giveFeedback] =
      await Promise.all([
        can('edit'),
        can('delete'),
        can('setStatus'),
        can('classify'),
        can('escalate'),
        can('escalateUp'),
        can('takeOver'),
        can('takeCharge'),
        can('assign'),
        can('returnToLeader'),
        can('requestUpdate'),
        can('comment'),
        can('upvote'),
        can('flag'),
        can('moderate'),
        can('planUmuganda'),
        can('manageUmuganda'),
        can('giveFeedback'),
      ]);
    const [addPhotos, addFixPhotos] = await Promise.all([
      this.authorization.can(ReportPolicy, 'addPhotos', actor, report, 'update'),
      this.authorization.can(ReportPolicy, 'addPhotos', actor, report, 'after'),
    ]);
    return { edit, delete: del, setStatus, classify, escalate, escalateUp, takeOver, takeCharge, assign, returnToLeader, requestUpdate, comment, upvote, flag, moderate, addPhotos, addFixPhotos, planUmuganda, manageUmuganda, giveFeedback };
  }

  /** Counts and the viewer's own marks for some reports. */
  async extras(actor: AuthUser, ids: string[], orm: Orm = this.db.orm): Promise<Map<string, ReportExtras>> {
    const out = new Map<string, ReportExtras>(ids.map((id) => [id, { photoCount: 0, commentCount: 0, upvoteCount: 0, followerCount: 0, upvoted: false, following: false }]));
    if (ids.length === 0) return out;
    const [photos, comments, upvotes, followers, myUpvotes, myFollows] = await Promise.all([
      orm.ReportPhoto.select('reportId', 'src').where((p) => p.reportId.in(ids)).orderBy([(p) => p.at.asc(), (p) => p.id.asc()]).all(),
      orm.ReportComment.where((c) => c.reportId.in(ids)).groupBy('reportId').aggregate((a) => ({ count: a.count() })),
      orm.ReportUpvote.where((u) => u.reportId.in(ids)).groupBy('reportId').aggregate((a) => ({ count: a.count() })),
      orm.ReportFollower.where((f) => f.reportId.in(ids)).groupBy('reportId').aggregate((a) => ({ count: a.count() })),
      orm.ReportUpvote.select('reportId').where((u) => and(u.userId.eq(actor.id), u.reportId.in(ids))).all(),
      orm.ReportFollower.select('reportId', 'seenAt').where((f) => and(f.userId.eq(actor.id), f.reportId.in(ids))).all(),
    ]);
    for (const p of photos) {
      const e = out.get(p.reportId)!;
      e.cover ??= p.src;
      e.photoCount++;
    }
    for (const c of comments) out.get(c.reportId)!.commentCount = Number(c.count);
    for (const u of upvotes) out.get(u.reportId)!.upvoteCount = Number(u.count);
    for (const f of followers) out.get(f.reportId)!.followerCount = Number(f.count);
    for (const u of myUpvotes) out.get(u.reportId)!.upvoted = true;
    for (const f of myFollows) Object.assign(out.get(f.reportId)!, { following: true, seenAt: f.seenAt });
    return out;
  }

  /** Summaries for rows already loaded: other features list reports too (Umuganda, analytics). */
  async summarize(actor: AuthUser, rows: ReportRow[]): Promise<ReportSummaryDto[]> {
    const named = unique(rows.flatMap((r) => [showsAuthor(r, actor) ? r.authorId : null, r.leaderId, r.assigneeId]));
    const [extras, reports, people] = await Promise.all([
      this.extras(actor, rows.map((r) => r.id)),
      Promise.all(rows.map((r) => this.workflow.withContext(r))),
      named.length ? this.users.findMany(named) : Promise.resolve([]),
    ]);
    const person = new Map(people.map((u) => [u.id, toPersonDto(u)]));
    const find = (id: string | null) => (id ? person.get(id) : undefined);
    return reports.map((r) => toReportSummary(r, actor, { ...extras.get(r.id)!, author: find(r.authorId), leader: find(r.leaderId), assignee: find(r.assigneeId) }));
  }

  private checkScope(actor: AuthUser, scope: ReportsQueryDto['scope']) {
    const ok =
      actor.role === 'admin' ||
      ((scope === 'area' || scope === 'handling') && actor.role === 'leader') ||
      ((scope === 'institution' || scope === 'assigned') && actor.role === 'institution' && !!actor.institutionId) ||
      scope === 'all' ||
      scope === 'mine' ||
      scope === 'following';
    if (!ok) throw new ForbiddenException(`The "${scope}" scope is not for your role`);
  }

  /**
   * Most urgent first: critical, high, medium, then low, newest first within each. Priority is stored as
   * text, which sorts alphabetically, so the page is read from each priority in turn: one count per
   * priority, then only the slices the page needs.
   */
  private async urgentPage(
    actor: AuthUser,
    query: ReportsQueryDto,
    filtered: NonNullable<Awaited<ReturnType<ReportsService['matching']>>>,
    offset: number,
    limit: number,
  ): Promise<Page<ReportSummaryDto>> {
    const counts = new Map((await filtered().groupBy('priority').aggregate((a) => ({ count: a.count() }))).map((g) => [g.priority, Number(g.count)]));
    const rows = [];
    let skip = offset;
    for (const priority of (Object.keys(PRIORITY_RANK) as Priority[]).sort((a, b) => PRIORITY_RANK[a] - PRIORITY_RANK[b])) {
      const here = counts.get(priority) ?? 0;
      if (rows.length >= limit) break;
      if (skip >= here) {
        skip -= here;
        continue;
      }
      rows.push(
        ...(await filtered()
          .where({ priority })
          .orderBy([(r) => r.createdAt.desc(), (r) => r.id.desc()])
          .offset(skip)
          .limit(limit - rows.length)
          .all()),
      );
      skip = 0;
    }
    const total = [...counts.values()].reduce((n, c) => n + c, 0);
    return toPage(await this.summarize(actor, rows), total, query);
  }

  private async loadList(actor: AuthUser, query: ReportsQueryDto): Promise<Page<ReportSummaryDto>> {
    const filtered = await this.matching(actor, query);
    if (!filtered) return toPage([], 0, query);
    const { offset, limit } = pageWindow(query);
    if (query.sort === 'urgent') return this.urgentPage(actor, query, filtered, offset, limit);
    const sorted = (() => {
      const q = filtered();
      switch (query.sort) {
        case 'oldest':
          return q.orderBy([(r) => r.createdAt.asc(), (r) => r.id.asc()]);
        case 'updated':
          return q.orderBy([(r) => r.updatedAt.desc(), (r) => r.id.desc()]);
        case 'stale':
          return q.orderBy([(r) => r.updatedAt.asc(), (r) => r.id.asc()]);
        case 'views':
          return q.orderBy([(r) => r.views.desc(), (r) => r.id.desc()]);
        case 'flagged':
          return q.orderBy([(r) => r.flaggedAt.desc(), (r) => r.id.desc()]);
        default:
          return q.orderBy([(r) => r.createdAt.desc(), (r) => r.id.desc()]);
      }
    })();
    const [rows, totals] = await Promise.all([sorted.offset(offset).limit(limit).all(), filtered().aggregate((a) => ({ count: a.count() }))]);
    return toPage(await this.summarize(actor, rows), Number(totals.count), query);
  }

  /**
   * How many reports match a scope and filters in each status, for the tabs above a list. The status filter
   * itself is left out, so every tab has its number.
   */
  statusCounts(actor: AuthUser, query: ReportsQueryDto): Promise<StatusCountsDto> {
    this.checkScope(actor, query.scope);
    const { status: _status, page: _page, pageSize: _size, sort: _sort, ...rest } = query;
    return this.cache.remember('reports', ['status-counts', actor.id, JSON.stringify(rest)], async () => {
      const counts: StatusCountsDto = { all: 0, open: 0, received: 0, in_progress: 0, resolved: 0, closed: 0 };
      const filtered = await this.matching(actor, rest as ReportsQueryDto);
      if (!filtered) return counts;
      for (const g of await filtered().groupBy('status').aggregate((a) => ({ count: a.count() }))) counts[g.status] = Number(g.count);
      counts.open = counts.received + counts.in_progress;
      counts.all = counts.open + counts.resolved + counts.closed;
      return counts;
    }, 30_000);
  }

  /**
   * How many reports match, counted by one or two columns (by=level,institutionId), for charts and
   * breakdowns. Takes the same filters as the list; most first.
   */
  breakdown(actor: AuthUser, query: ReportBreakdownQueryDto): Promise<ReportGroupDto[]> {
    this.checkScope(actor, query.scope);
    const { page: _page, pageSize: _size, sort: _sort, by, ...rest } = query;
    const columns = [...new Set(by)];
    return this.cache.remember('reports', ['breakdown', actor.id, columns.join(','), JSON.stringify(rest)], async () => {
      const filtered = await this.matching(actor, rest as ReportsQueryDto);
      if (!filtered) return [];
      const [first, second] = columns;
      const groups = (await (second ? filtered().groupBy(first, second) : filtered().groupBy(first)).aggregate((a) => ({ count: a.count() }))) as Record<string, string | number | bigint | null>[];
      return groups
        .map((g) => ({ key: columns.map((c) => (g[c] == null ? null : String(g[c]))), count: Number(g.count) }))
        .sort((a, b) => b.count - a.count);
    }, 30_000);
  }

  /**
   * The figures above a list: open reports and how many are urgent, reports resolved in the last 30 days
   * against the 30 before (when they were resolved, wherever they came from), how long those took, a daily
   * count for a sparkline, and the oldest report still open. Takes the list's filters.
   */
  listSummary(actor: AuthUser, query: ReportsQueryDto): Promise<ListSummaryDto> {
    this.checkScope(actor, query.scope);
    const { page: _page, pageSize: _size, sort: _sort, ...rest } = query;
    return this.cache.remember('reports', ['summary', actor.id, JSON.stringify(rest)], async () => {
      const now = Date.now();
      const empty: ListSummaryDto = { open: 0, urgent: 0, resolved: { current: 0, previous: 0, daily: Array(30).fill(0) } };
      const filtered = await this.matching(actor, rest as ReportsQueryDto);
      if (!filtered) return empty;
      const from = new Date(windowStart(now, 60));
      const [openCount, urgentCount, resolved, oldest] = await Promise.all([
        filtered().where((r) => r.status.in([...OPEN])).aggregate((a) => ({ count: a.count() })),
        filtered()
          .where((r) => r.status.in([...OPEN]))
          .where((r) => r.priority.in(['high', 'critical']))
          .aggregate((a) => ({ count: a.count() })),
        filtered()
          .where({ status: 'resolved' })
          .where((r) => r.resolvedAt.gte(from))
          .select('createdAt', 'resolvedAt')
          .all(),
        filtered()
          .where((r) => r.status.in([...OPEN]))
          .orderBy([(r) => r.createdAt.asc(), (r) => r.id.asc()])
          .select('id', 'number', 'sector', 'createdAt')
          .first(),
      ]);
      const current = resolved.filter((r) => inDays(now, r.resolvedAt, 30, 0));
      const previous = resolved.filter((r) => inDays(now, r.resolvedAt, 60, 30));
      const hours = (list: typeof resolved) => round(average(list.flatMap((r) => (r.resolvedAt ? [hoursBetween(r.createdAt, r.resolvedAt)!] : []))), 1);
      const daily = Array<number>(30).fill(0);
      const first = windowStart(now, 30);
      for (const r of current) daily[Math.max(0, Math.min(29, Math.floor((r.resolvedAt!.getTime() - first) / DAY)))]++;
      return {
        open: Number(openCount.count),
        urgent: Number(urgentCount.count),
        resolved: { current: current.length, previous: previous.length, hours: hours(current), previousHours: hours(previous), daily },
        oldestOpen: oldest ? { id: oldest.id, code: codeOf(oldest), sector: oldest.sector, createdAt: oldest.createdAt.toISOString() } : undefined,
      };
    }, 30_000);
  }

  /**
   * What else lets someone see a private report (abuse) besides sending it or holding it as a leader: working
   * for the institution it was handed to, or for the one in charge of its type. For report queries' or().
   */
  private async privateAccess(actor: AuthUser) {
    const institutionId = actor.role === 'institution' ? actor.institutionId : null;
    const types = institutionId ? (await this.institutions.categoriesOf(institutionId)).filter((c) => PRIVATE_CATEGORIES.includes(c)) : [];
    type Row = { institutionId: { eq(value: string): unknown }; category: { in(values: Category[]): unknown } };
    return <R extends Row>(r: R) => [...(institutionId ? [r.institutionId.eq(institutionId)] : []), ...(types.length ? [r.category.in(types)] : [])] as ReturnType<R['institutionId']['eq']>[];
  }

  /** The reports a scope and filters pick out, as a query to page, count or group. Null when none can match. */
  private async matching(actor: AuthUser, query: ReportsQueryDto) {
    const orm = this.db.orm;
    const { scope } = query;
    const followed = scope === 'following' ? (await orm.ReportFollower.select('reportId').where({ userId: actor.id }).all()).map((f) => f.reportId) : [];
    if (scope === 'following' && followed.length === 0) return null;
    const categories = scope === 'institution' && actor.institutionId ? await this.institutions.categoriesOf(actor.institutionId) : [];
    const followedTypes = query.institution ? await this.institutions.categoriesOf(query.institution) : [];
    // Reports the viewer's institution asked an office about and is still waiting on.
    const unanswered = query.awaitingAnswer
      ? actor.institutionId
        ? unique((await this.requestsOf(actor.institutionId)).filter((r) => r.answers.length === 0).map((r) => r.reportId))
        : []
      : undefined;
    if (unanswered && unanswered.length === 0) return null;
    const targets = query.overdue ? await this.settings.get() : undefined;
    const seesPrivate = await this.privateAccess(actor);
    const now = Date.now();
    const code = query.q?.match(/^(?:UW|TR)-?(\d+)$/i);
    const leaderUnit = actor.leaderLevel ? unitOf(placeOf(actor), actor.leaderLevel) : {};
    const assignee = query.assigneeId === 'me' ? actor.id : query.assigneeId;
    // The reports this person already gave a verdict on.
    const rated = query.awaitingFeedback
      ? (await orm.Feedback.select('reportId').where((f) => and(f.userId.eq(actor.id), f.reportId.isNotNull())).all()).flatMap((f) => (f.reportId ? [f.reportId] : []))
      : [];

    const filtered = () =>
      orm.Report
        // Scope: whose reports these are.
        .with((q) => scope === 'all' && actor.role !== 'admin' && q.where((r) => or(r.hidden.eq(false), r.authorId.eq(actor.id))))
        // Private reports (abuse), in every scope: their reporter, the leader holding one, the institution on it.
        .with((q) => actor.role !== 'admin' && q.where((r) => or(r.category.notIn(PRIVATE_CATEGORIES), r.authorId.eq(actor.id), r.leaderId.eq(actor.id), ...seesPrivate(r))))
        .with((q) => scope === 'mine' && q.where({ authorId: actor.id }))
        .with((q) => scope === 'following' && q.where((r) => r.id.in(followed)))
        .with((q) => (scope === 'area' || scope === 'handling') && q.where(leaderUnit))
        .with((q) => scope === 'handling' && !!actor.leaderLevel && q.where({ level: actor.leaderLevel! }))
        .with(
          (q) =>
            scope === 'institution' &&
            q.where((r) => (categories.length ? or(r.institutionId.eq(actor.institutionId!), r.category.in(categories)) : r.institutionId.eq(actor.institutionId!))),
        )
        .with((q) => scope === 'assigned' && q.where({ institutionId: actor.institutionId! }))
        .with((q) => scope === 'flagged' && q.where((r) => r.flaggedAt.isNotNull()))
        // Filters.
        .with((q) => !!query.status?.length && q.where((r) => r.status.in(query.status!)))
        .with((q) => !!query.category?.length && q.where((r) => r.category.in(query.category!)))
        .with((q) => !!query.priority?.length && q.where((r) => r.priority.in(query.priority!)))
        .with((q) => !!query.level?.length && q.where((r) => r.level.in(query.level!)))
        .with((q) => !!query.province && q.where({ province: query.province! }))
        .with((q) => !!query.district && q.where({ district: query.district! }))
        .with((q) => !!query.sector && q.where({ sector: query.sector! }))
        .with((q) => !!query.cell && q.where({ cell: query.cell! }))
        .with((q) => !!query.village && q.where({ village: query.village! }))
        .with((q) => !!query.institutionId && query.institutionId !== 'none' && q.where({ institutionId: query.institutionId! }))
        .with((q) => query.institutionId === 'none' && q.where((r) => r.institutionId.isNull()))
        .with(
          (q) =>
            !!query.institution &&
            q.where((r) => (followedTypes.length ? or(r.institutionId.eq(query.institution!), r.category.in(followedTypes)) : r.institutionId.eq(query.institution!))),
        )
        .with((q) => !!unanswered && q.where((r) => r.id.in(unanswered!)))
        .with((q) => !!assignee && assignee !== 'none' && q.where({ assigneeId: assignee! }))
        .with((q) => assignee === 'none' && q.where((r) => r.assigneeId.isNull()))
        .with((q) => !!code && q.where({ number: Number(code![1]) }))
        .with((q) => !!query.q && !code && q.where((r) => or(r.title.ilike(`%${query.q}%`), r.description.ilike(`%${query.q}%`), r.address.ilike(`%${query.q}%`))))
        .with((q) => query.umuganda === true && q.where((r) => and(r.umugandaDate.isNotNull(), r.umugandaDoneAt.isNull())))
        .with((q) => query.umuganda === false && q.where((r) => r.umugandaDate.isNull()))
        .with((q) => query.awaiting === true && q.where((r) => and(r.status.eq('received'), r.institutionId.isNull())))
        .with((q) => query.awaitingFeedback === true && q.where((r) => and(r.authorId.eq(actor.id), r.status.eq('resolved'))))
        .with((q) => query.awaitingFeedback === true && rated.length > 0 && q.where((r) => r.id.notIn(rated)))
        .with((q) => !!query.since && q.where((r) => r.createdAt.gte(new Date(query.since!))))
        .with((q) => !!query.until && q.where((r) => r.createdAt.lt(new Date(query.until!))))
        .with(
          (q) =>
            !!targets &&
            q.where((r) =>
              and(
                or(r.status.eq('received'), r.status.eq('in_progress')),
                or(
                  r.createdAt.lt(new Date(now - targets!.resolveDays * DAY)),
                  and(
                    r.status.eq('received'),
                    r.firstResponseAt.isNull(),
                    or(...PRIORITIES.map(({ id }) => and(r.priority.eq(id), r.createdAt.lt(new Date(now - responseMinutes(targets!, id) * 60_000))))),
                  ),
                ),
              ),
            ),
        );

    return filtered;
  }
}
