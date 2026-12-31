import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { and, or } from '@prisma/orm-postgres/orm-client';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { CacheService } from '../cache/cache.service.js';
import { chunks, groupBy, unique } from '../common/batch.js';
import { average, hoursBetween, inDays, round, windowStart } from '../common/periods.js';
import { placeOf } from '../common/place.dto.js';
import { provinceOf } from '../domain/catalog.js';
import { areaMatcher, childLevel, childUnit, officeCode } from '../domain/hierarchy.js';
import { isoDay, nextUmuganda } from '../domain/rwanda.js';
import { msg } from '../domain/text.js';
import type { AdminLevel, CategoryId, Place, Role } from '../domain/types.js';
import { Database } from '../database/database.service.js';
import { InstitutionsRepository } from '../institutions/institutions.repository.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { ReportsService, unitOf } from '../reports/reports.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { toPersonDto } from '../users/users.mapper.js';
import type {
  AnalyticsOverviewDto,
  AnalyticsQueryDto,
  AnalyticsScopeDto,
  AreaBreakdownDto,
  BreakdownItemDto,
  DigestDto,
  DigestSentDto,
  LeaderPerformanceDto,
  PublicStatsDto,
  RatingDto,
} from './analytics.dto.js';
import { breakdown, byUrgency, dailyTrend, FACT_COLUMNS, isOpen, periodSummary, PRIORITY_ORDER, STATUS_ORDER, totals, type Fact, type Timed } from './facts.js';

/** Whose reports a figure counts. */
type Scope =
  | { kind: 'country'; district?: string; sector?: string }
  | { kind: 'unit'; level: AdminLevel; place: Place }
  | { kind: 'institution'; institutionId: string; categories: CategoryId[] };

/** The person a digest is for: enough to know their area. */
type Reader = Pick<AuthUser, 'id' | 'role' | 'district' | 'sector' | 'cell' | 'village' | 'leaderLevel' | 'institutionId'>;

/** An area alert of the week, with a test for the places it covers. */
interface WeekAlert {
  createdAt: Date;
  covers: (p: Place) => boolean;
}

/** How long figures are kept before they are counted again. Any change to a report drops them sooner. */
const OVERVIEW_TTL = 60_000;
const PUBLIC_TTL = 5 * 60_000;

/** Where each role's profile is: a digest notification opens it with the digest on top. */
const PROFILE_PATH: Record<Role, string> = {
  resident: '/profile',
  leader: '/community-leader/profile',
  institution: '/institution/profile',
  admin: '/admin/profile',
};
export const digestHref = (role: Role) => `${PROFILE_PATH[role]}?digest=1`;
const DIGEST_HREFS = (Object.keys(PROFILE_PATH) as Role[]).map(digestHref);

const defined = <T>(v: T | undefined): v is T => v !== undefined;
const hours = (r: Timed, at: Date | null) => hoursBetween(r.createdAt, at);

/** A key that names one unit at a level. Cell and sector names repeat across Rwanda, so parents are part of it. */
function areaKey(p: Pick<Place, 'district' | 'sector' | 'cell' | 'village'>, level: AdminLevel): string {
  switch (level) {
    case 'country':
      return 'country';
    case 'province':
      return `province:${provinceOf(p.district)}`;
    case 'district':
      return `district:${p.district}`;
    case 'sector':
      return `sector:${p.district}/${p.sector}`;
    case 'cell':
      return `cell:${p.district}/${p.sector}/${p.cell}`;
    case 'village':
      return `village:${p.district}/${p.sector}/${p.cell}/${p.village}`;
  }
}

/**
 * Figures for dashboards and the weekly digest. Each person sees their own part of the country:
 * administrators all of it, leaders their office's area, institution staff the reports of their
 * types, residents their district (their sector, in the digest).
 */
@Injectable()
export class AnalyticsService {
  constructor(
    private readonly db: Database,
    private readonly reports: ReportsService,
    private readonly institutions: InstitutionsRepository,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly cache: CacheService,
  ) {}

  /* ── Dashboards ── */

  async overview(actor: AuthUser, query: AnalyticsQueryDto): Promise<AnalyticsOverviewDto> {
    const scope = await this.scopeOf(actor, query);
    return this.cache.remember('reports', ['overview', JSON.stringify(scope), query.days], () => this.countOverview(scope, query.days), OVERVIEW_TTL);
  }

  /** The figures on the landing page, for anyone. Hidden reports don't count. */
  publicStats(): Promise<PublicStatsDto> {
    return this.cache.remember(
      'reports',
      ['public'],
      async () => {
        const now = Date.now();
        const orm = this.db.orm;
        const [recent, open, alerts, institutions, people] = await Promise.all([
          orm.Report.where((r) => and(r.hidden.eq(false), r.createdAt.gte(new Date(windowStart(now, 30)))))
            .select('district', 'createdAt', 'firstResponseAt', 'resolvedAt')
            .all(),
          orm.Report.where((r) => and(r.hidden.eq(false), r.status.in(['received', 'in_progress']))).aggregate((a) => ({ count: a.count() })),
          orm.Alert.where((a) => and(a.active.eq(true), a.expiresAt.gt(new Date(now)))).aggregate((a) => ({ count: a.count() })),
          orm.Institution.aggregate((a) => ({ count: a.count() })),
          orm.User.where({ status: 'active' }).aggregate((a) => ({ count: a.count() })),
        ]);
        const month = periodSummary(recent, now, 30);
        return {
          reports30: month.count,
          resolved30: month.resolved,
          resolutionRate: month.rate,
          responseHours: month.responseHours,
          openNow: Number(open.count),
          liveAlerts: Number(alerts.count),
          districts: unique(month.sent.map((r) => r.district)).length,
          institutions: Number(institutions.count),
          people: Number(people.count),
        };
      },
      PUBLIC_TTL,
    );
  }

  /* ── The weekly digest ── */

  /** This week in the signed-in person's area. */
  digest(actor: AuthUser): Promise<DigestDto> {
    return this.cache.remember(
      'reports',
      ['digest', actor.id],
      async () => {
        const now = Date.now();
        const scope = await this.digestScopeOf(actor);
        const [facts, alerts] = await Promise.all([this.facts(scope), this.weekAlerts(now)]);
        const week = this.week(actor, facts, alerts, now);
        const ids = [...week.attention, ...week.fixed].map((r) => r.id);
        const rows = ids.length ? await this.db.orm.Report.where((r) => r.id.in(ids)).all() : [];
        const summaries = new Map((await this.reports.summarize(actor, rows)).map((s) => [s.id, s]));
        const pick = (list: Fact[]) => list.map((r) => summaries.get(r.id)).filter(defined);
        return {
          from: new Date(windowStart(now, 7)).toISOString(),
          to: new Date(now).toISOString(),
          received: week.received,
          resolved: week.resolved,
          open: week.open,
          alerts: week.alerts,
          responseHours: week.responseHours,
          attention: pick(week.attention),
          fixed: pick(week.fixed),
          umuganda: week.umuganda,
        };
      },
      OVERVIEW_TTL,
    );
  }

  /**
   * Sends this week's digest to every active account that has it on, the sender included, unless nothing
   * happened in their area. Each gets a notification that opens the digest, in place of last week's.
   */
  async sendDigest(actor: AuthUser): Promise<DigestSentDto> {
    const platform = await this.settings.get();
    if (!platform.emailDigest) throw new ConflictException('The weekly digest is turned off in the platform settings');
    const now = Date.now();
    const orm = this.db.orm;
    const [facts, alerts, people, institutions] = await Promise.all([
      this.facts({ kind: 'country' }),
      this.weekAlerts(now),
      orm.User.select('id', 'role', 'district', 'sector', 'cell', 'village', 'leaderLevel', 'institutionId').where({ status: 'active', prefWeeklyDigest: true }).all(),
      this.institutions.all(),
    ]);

    // Index the reports once by every unit, so each person's area is a lookup.
    const byArea = new Map<string, Fact[]>();
    for (const r of facts)
      for (const level of ['village', 'cell', 'sector', 'district', 'province'] as const) {
        const key = areaKey(r, level);
        const list = byArea.get(key);
        if (list) list.push(r);
        else byArea.set(key, [r]);
      }
    const byInstitution = new Map(institutions.map((inst) => [inst.id, facts.filter((r) => r.institutionId === inst.id || inst.categories.includes(r.category))]));
    const areaOf = (u: Reader): Fact[] => {
      switch (u.role) {
        case 'resident':
          return byArea.get(areaKey(u, 'sector')) ?? [];
        case 'leader':
          return u.leaderLevel === 'country' ? facts : (byArea.get(areaKey(u, u.leaderLevel ?? 'cell')) ?? []);
        case 'institution':
          return byInstitution.get(u.institutionId ?? '') ?? [];
        case 'admin':
          return facts;
      }
    };

    const items = people.flatMap((u) => {
      const week = this.week(u, areaOf(u), alerts, now);
      if (week.received + week.resolved + week.open === 0) return [];
      return [
        {
          userId: u.id,
          kind: 'system' as const,
          title: msg('Your weekly digest is ready'),
          body: msg('This week: {received} new, {resolved} resolved, {open} still open.', {
            received: String(week.received),
            resolved: String(week.resolved),
            open: String(week.open),
          }),
          href: digestHref(u.role),
        },
      ];
    });

    const recipients = await this.db.transaction(async (tx) => {
      for (const part of chunks(
        items.map((i) => i.userId),
        5000,
      ))
        await tx.orm.public.Notification.where((n) => and(n.userId.in(part), n.href.in(DIGEST_HREFS))).deleteAll();
      // No one is left out as the sender: whoever sends the digest gets theirs too.
      const sent = await this.notifications.send(items, null, tx);
      await this.audit.record(
        { actorId: actor.id, area: 'settings', action: msg('Sent the weekly digest'), href: '/admin/settings', detail: msg('Recipients: {count}', { count: String(sent) }) },
        tx.orm.public,
      );
      return sent;
    });
    return { recipients };
  }

  /* ── Counting ── */

  private async countOverview(scope: Scope, days: number): Promise<AnalyticsOverviewDto> {
    const now = Date.now();
    const [facts, targets] = await Promise.all([this.facts(scope), this.settings.get()]);
    const { sent, ...current } = periodSummary(facts, now, days);
    const { sent: _before, ...previous } = periodSummary(facts, now, days, days);
    const open = facts.filter(isOpen);
    const by = (key: (r: Fact) => string | null | undefined, order?: readonly string[]) => breakdown(sent, open, key, order);
    const [rating, byLeader] = await Promise.all([this.rating(facts, now, days), scope.kind === 'country' ? this.leaders(sent) : []]);
    return {
      scope: this.describe(scope),
      days,
      current,
      previous,
      totals: totals(facts, targets, now),
      byStatus: by((r) => r.status, STATUS_ORDER),
      byCategory: by((r) => r.category),
      byPriority: by((r) => r.priority, PRIORITY_ORDER),
      byArea: this.byArea(scope, by),
      byInstitution: by((r) => r.institutionId),
      byLeader,
      trend: dailyTrend(facts, now, days),
      rating,
    };
  }

  /** The area one level down from the scope: provinces of the country, sectors of a district, villages of a cell. */
  private byArea(scope: Scope, by: (key: (r: Fact) => string) => BreakdownItemDto[]): AreaBreakdownDto {
    switch (scope.kind) {
      case 'country':
        if (scope.sector) return { level: 'cell', items: by((r) => r.cell) };
        if (scope.district) return { level: 'sector', items: by((r) => r.sector) };
        return { level: 'province', items: by((r) => provinceOf(r.district)) };
      case 'unit':
        return { level: childLevel(scope.level), items: by((r) => childUnit(scope.level, r)) };
      case 'institution':
        return { level: 'district', items: by((r) => r.district) };
    }
  }

  /** Reporters' ratings of the reports in scope, given during the period. */
  private async rating(facts: Fact[], now: number, days: number): Promise<RatingDto> {
    const ids = new Set(facts.map((r) => r.id));
    const given = await this.db.orm.Feedback.select('reportId', 'rating')
      .where((f) => and(f.reportId.isNotNull(), f.at.gte(new Date(windowStart(now, days)))))
      .all();
    const ratings = given.filter((f) => ids.has(f.reportId!)).map((f) => f.rating);
    return { average: round(average(ratings)), count: ratings.length };
  }

  /** Each leader with reports in the period: how many, how many are resolved, how fast they answered. */
  private async leaders(sent: Fact[]): Promise<LeaderPerformanceDto[]> {
    const groups = groupBy(sent, (r) => r.leaderId);
    // Only what the table shows: there can be a leader for every cell in the country.
    const people = new Map<string, Awaited<ReturnType<typeof this.leaderCards>>[number]>();
    for (const part of chunks([...groups.keys()], 5000)) for (const u of await this.leaderCards(part)) people.set(u.id, u);
    return [...groups].flatMap(([id, reports]) => {
      const leader = people.get(id);
      if (!leader) return [];
      const resolved = reports.filter((r) => r.status === 'resolved').length;
      return [
        {
          leader: toPersonDto(leader),
          office: officeCode(placeOf(leader), leader.leaderLevel ?? 'cell'),
          assigned: reports.length,
          resolved,
          rate: round(resolved / reports.length, 3),
          responseHours: round(average(reports.map((r) => hours(r, r.firstResponseAt)).filter(defined)), 1),
        },
      ];
    });
  }

  private leaderCards(ids: string[]) {
    return this.db.orm.User.select('id', 'name', 'role', 'title', 'leaderLevel', 'institutionId', 'district', 'sector', 'cell', 'village')
      .where((u) => u.id.in(ids))
      .all();
  }

  /** The week a digest is about. `area` is the person's area; closed reports drop out, unless they wrote them. */
  private week(reader: Reader, area: Fact[], alerts: WeekAlert[], now: number) {
    const within = (at: Date | null) => inDays(now, at, 7, 0);
    const reports = area.filter((r) => r.status !== 'closed' || (reader.role === 'resident' && r.authorId === reader.id));
    const received = reports.filter((r) => within(r.createdAt));
    const fixed = reports.filter((r) => r.status === 'resolved' && within(r.resolvedAt)).sort((a, b) => b.resolvedAt!.getTime() - a.resolvedAt!.getTime());
    const open = reports.filter(isOpen);
    const local = reader.role === 'resident' || reader.role === 'leader';
    const home = placeOf(reader);
    const day = isoDay(nextUmuganda(now));
    return {
      received: received.length,
      resolved: fixed.length,
      open: open.length,
      alerts: alerts.filter((a) => within(a.createdAt) && (!local || a.covers(home))).length,
      responseHours: round(average(received.map((r) => hours(r, r.firstResponseAt)).filter(defined)), 1),
      attention: [...open].sort(byUrgency).slice(0, 3),
      fixed: fixed.slice(0, 3),
      umuganda: { day, jobs: reports.filter((r) => r.umugandaDate === day && !r.umugandaDoneAt).length },
    };
  }

  /* ── Loading ── */

  /** The facts of every report in a scope. Kept for a minute, so each period of a dashboard reuses one load. */
  private facts(scope: Scope): Promise<Fact[]> {
    return this.cache.remember('reports', ['facts', JSON.stringify(scope)], () => this.loadFacts(scope), OVERVIEW_TTL);
  }

  private async loadFacts(scope: Scope): Promise<Fact[]> {
    return await this.db.orm.Report.with((q) => scope.kind === 'unit' && q.where(unitOf(scope.place, scope.level)))
      .with((q) => scope.kind === 'country' && !!scope.district && q.where({ district: scope.district }))
      .with((q) => scope.kind === 'country' && !!scope.sector && q.where({ sector: scope.sector }))
      .with(
        (q) =>
          scope.kind === 'institution' &&
          q.where((r) => (scope.categories.length ? or(r.institutionId.eq(scope.institutionId), r.category.in(scope.categories)) : r.institutionId.eq(scope.institutionId))),
      )
      .select(...FACT_COLUMNS)
      .all();
  }

  /** Area alerts sent in the last week. */
  private async weekAlerts(now: number): Promise<WeekAlert[]> {
    const rows = await this.db.orm.Alert.select('area', 'createdAt')
      .where((a) => a.createdAt.gte(new Date(windowStart(now, 7))))
      .all();
    return rows.map((a) => ({ createdAt: a.createdAt, covers: areaMatcher(a.area) }));
  }

  /** What a person's dashboard counts. */
  private async scopeOf(actor: AuthUser, query: AnalyticsQueryDto): Promise<Scope> {
    if (actor.role !== 'admin' && (query.district || query.sector)) throw new ForbiddenException('Only administrators choose the area; your figures follow your own');
    switch (actor.role) {
      case 'admin':
        return { kind: 'country', district: query.district, sector: query.district ? query.sector : undefined };
      case 'leader':
        return { kind: 'unit', level: actor.leaderLevel ?? 'cell', place: placeOf(actor) };
      case 'institution':
        return this.institutionScope(actor);
      case 'resident':
        return { kind: 'unit', level: 'district', place: placeOf(actor) };
    }
  }

  /** What a person's digest is about: residents get their sector rather than their district. */
  private async digestScopeOf(actor: AuthUser): Promise<Scope> {
    switch (actor.role) {
      case 'admin':
        return { kind: 'country' };
      case 'leader':
        return { kind: 'unit', level: actor.leaderLevel ?? 'cell', place: placeOf(actor) };
      case 'institution':
        return this.institutionScope(actor);
      case 'resident':
        return { kind: 'unit', level: 'sector', place: placeOf(actor) };
    }
  }

  private async institutionScope(actor: AuthUser): Promise<Scope> {
    if (!actor.institutionId) throw new ForbiddenException('Your account is not linked to an institution');
    return { kind: 'institution', institutionId: actor.institutionId, categories: await this.institutions.categoriesOf(actor.institutionId) };
  }

  private describe(scope: Scope): AnalyticsScopeDto {
    switch (scope.kind) {
      case 'country': {
        const level: AdminLevel = scope.sector ? 'sector' : scope.district ? 'district' : 'country';
        const place = { district: scope.district ?? '', sector: scope.sector ?? '', cell: '', village: '' };
        return { kind: 'area', level, office: officeCode(place, level), district: scope.district, sector: scope.sector };
      }
      case 'unit':
        return { kind: 'area', level: scope.level, office: officeCode(scope.place, scope.level), ...unitOf(scope.place, scope.level) };
      case 'institution':
        return { kind: 'institution', institutionId: scope.institutionId };
    }
  }
}
