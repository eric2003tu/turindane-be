import { groupBy, unique } from '../common/batch.js';
import { average, DAY, hoursBetween, inDays, round, windowStart } from '../common/periods.js';
import { PRIORITIES, PRIORITY_RANK, STATUSES } from '../domain/catalog.js';
import { isoDay } from '../domain/rwanda.js';
import type { ResponseTargets } from '../domain/selectors.js';
import { isOpenStatus, isOverdue, type ReportRow } from '../reports/reports.types.js';
import type { BreakdownItemDto, PeriodDto, TotalsDto, TrendPointDto } from './analytics.dto.js';

/**
 * The few columns of a report the figures need. Loading these instead of
 * whole reports keeps a country-wide dashboard to one light query.
 */
export const FACT_COLUMNS = [
  'id',
  'category',
  'priority',
  'status',
  'province',
  'district',
  'sector',
  'cell',
  'village',
  'level',
  'leaderId',
  'institutionId',
  'authorId',
  'hidden',
  'createdAt',
  'firstResponseAt',
  'resolvedAt',
  'umugandaDate',
  'umugandaDoneAt',
] as const satisfies readonly (keyof ReportRow)[];

export type Fact = Pick<ReportRow, (typeof FACT_COLUMNS)[number]>;

/** The three times a report's figures are counted from. */
export type Timed = Pick<Fact, 'createdAt' | 'firstResponseAt' | 'resolvedAt'>;

export const isOpen = (f: Pick<Fact, 'status'>) => isOpenStatus(f.status);

/** Most urgent first, then newest. */
export const byUrgency = (a: Fact, b: Fact) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || b.createdAt.getTime() - a.createdAt.getTime();

/**
 * The reports sent in a period of `days` days that ended `back` days ago, and how
 * they stood when it ended. Judging an older period from today would flatter it:
 * its reports have had longer to be solved.
 */
export function periodSummary<T extends Timed>(facts: T[], now: number, days: number, back = 0): PeriodDto & { sent: T[] } {
  const end = now - back * DAY;
  const sent = facts.filter((f) => inDays(now, f.createdAt, back + days, back));
  const byTheEnd = (at: (f: T) => Date | null) => sent.filter((f) => (at(f)?.getTime() ?? Infinity) <= end);
  const solved = byTheEnd((f) => f.resolvedAt);
  const answered = byTheEnd((f) => f.firstResponseAt);
  return {
    sent,
    count: sent.length,
    resolved: solved.length,
    rate: sent.length ? round(solved.length / sent.length, 3) : undefined,
    responseHours: round(average(answered.map((f) => hoursBetween(f.createdAt, f.firstResponseAt)!))),
    resolutionHours: round(average(solved.map((f) => hoursBetween(f.createdAt, f.resolvedAt)!))),
  };
}

export function totals(facts: Fact[], targets: ResponseTargets, now: number): TotalsDto {
  const t: TotalsDto = { all: facts.length, open: 0, overdue: 0, awaiting: 0, critical: 0, resolved: 0, closed: 0, umuganda: 0 };
  for (const f of facts) {
    if (isOpen(f)) t.open++;
    if (isOverdue(f, targets, now)) t.overdue++;
    if (f.status === 'received' && !f.institutionId) t.awaiting++;
    if (isOpen(f) && f.priority === 'critical') t.critical++;
    if (f.status === 'resolved') t.resolved++;
    if (f.status === 'closed') t.closed++;
    if (f.umugandaDate && !f.umugandaDoneAt) t.umuganda++;
  }
  return t;
}

/**
 * Reports grouped by a key: how many were sent in the period and how many of those are resolved,
 * next to how many are open now, whenever they were sent. With `order` every key in it is listed,
 * in that order, zeros included; without, only keys that occur, the busiest first.
 */
export function breakdown(sent: Fact[], open: Fact[], key: (f: Fact) => string | null | undefined, order?: readonly string[]): BreakdownItemDto[] {
  const sentBy = groupBy(sent, key);
  const openBy = groupBy(open, key);
  const keys = order ?? unique([...sentBy.keys(), ...openBy.keys()]);
  const items = keys.map((k) => {
    const solved = (sentBy.get(k) ?? []).filter((f) => f.resolvedAt);
    return {
      key: k,
      period: sentBy.get(k)?.length ?? 0,
      resolved: solved.length,
      open: openBy.get(k)?.length ?? 0,
      resolutionHours: round(average(solved.map((f) => hoursBetween(f.createdAt, f.resolvedAt)!))),
    };
  });
  return order ? items : items.sort((a, b) => b.period - a.period || b.open - a.open || a.key.localeCompare(b.key));
}

export const STATUS_ORDER = STATUSES.map((s) => s.id);
export const PRIORITY_ORDER = PRIORITIES.map((p) => p.id);

/** Reports sent and resolved on each of the last `days` days, oldest first. */
export function dailyTrend(facts: Fact[], now: number, days: number): TrendPointDto[] {
  const start = windowStart(now, days);
  const points = Array.from({ length: days }, (_, i) => {
    const date = new Date(start);
    date.setDate(date.getDate() + i);
    return { date: isoDay(date), submitted: 0, resolved: 0 };
  });
  // Days are counted by calendar date, so a day with a clock change still lands in its own bucket.
  const index = new Map(points.map((p, i) => [p.date, i]));
  const bucket = (at: Date | null) => (at && at.getTime() >= start ? index.get(isoDay(at)) : undefined);
  for (const f of facts) {
    const i = bucket(f.createdAt);
    if (i !== undefined) points[i].submitted++;
    const j = f.status === 'resolved' ? bucket(f.resolvedAt) : undefined;
    if (j !== undefined) points[j].resolved++;
  }
  return points;
}
