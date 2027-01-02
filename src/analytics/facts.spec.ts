import { DAY, HOUR } from '../common/periods.js';
import { breakdown, dailyTrend, periodSummary, STATUS_ORDER, totals, type Fact } from './facts.js';

// Noon in Kigali, so day boundaries are clear.
const now = new Date('2026-12-29T12:00:00+02:00').getTime();
const ago = (ms: number) => new Date(now - ms);

let next = 0;
const fact = (extra: Partial<Fact>): Fact =>
  ({
    id: `r${++next}`,
    category: 'road',
    priority: 'medium',
    status: 'received',
    province: 'kigali',
    district: 'Gasabo',
    sector: 'Kimironko',
    cell: 'Kibagabaga',
    village: 'Akintwari',
    level: 'cell',
    leaderId: null,
    institutionId: null,
    authorId: 'u_a',
    hidden: false,
    createdAt: ago(HOUR),
    firstResponseAt: null,
    resolvedAt: null,
    umugandaDate: null,
    umugandaDoneAt: null,
    ...extra,
  }) as Fact;

describe('analytics facts', () => {
  it('judges an earlier period as it stood at its end', () => {
    const facts = [
      // Sent 40 days ago, resolved 35 days ago: resolved within the previous period.
      fact({ createdAt: ago(40 * DAY), status: 'resolved', resolvedAt: ago(35 * DAY), firstResponseAt: ago(40 * DAY - 2 * HOUR) }),
      // Sent 40 days ago, resolved only 10 days ago: still open when the previous period ended.
      fact({ createdAt: ago(40 * DAY), status: 'resolved', resolvedAt: ago(10 * DAY) }),
      fact({ createdAt: ago(2 * DAY) }),
    ];
    const previous = periodSummary(facts, now, 30, 30);
    expect(previous).toMatchObject({ count: 2, resolved: 1, rate: 0.5, responseHours: 2 });
    expect(periodSummary(facts, now, 30)).toMatchObject({ count: 1, resolved: 0, rate: 0 });
  });

  it('lists every status in order with zeros, and other keys busiest first', () => {
    const sent = [fact({ category: 'water' }), fact({ category: 'water' }), fact({ category: 'theft', status: 'resolved', resolvedAt: ago(HOUR / 2) })];
    const byStatus = breakdown(sent, sent.filter((f) => f.status === 'received'), (f) => f.status, STATUS_ORDER);
    expect(byStatus.map((i) => i.key)).toEqual(STATUS_ORDER);
    expect(byStatus.find((i) => i.key === 'closed')).toMatchObject({ period: 0, open: 0 });
    const byCategory = breakdown(sent, sent.filter((f) => f.status === 'received'), (f) => f.category);
    expect(byCategory.map((i) => [i.key, i.period, i.resolved, i.open])).toEqual([
      ['water', 2, 0, 2],
      ['theft', 1, 1, 0],
    ]);
  });

  it('counts overdue reports by the platform targets', () => {
    const facts = [
      fact({ createdAt: ago(30 * HOUR) }), // unanswered past 24 hours
      fact({ createdAt: ago(30 * HOUR), firstResponseAt: ago(29 * HOUR), status: 'in_progress' }), // answered in time
      fact({ createdAt: ago(20 * DAY), firstResponseAt: ago(19 * DAY), status: 'in_progress' }), // open past 14 days
      fact({ createdAt: ago(20 * DAY), status: 'closed' }),
    ];
    const targets = { responseCritical: 30, responseHigh: 240, responseMedium: 24 * 60, responseLow: 72 * 60, resolveDays: 14 };
    expect(totals(facts, targets, now)).toMatchObject({ all: 4, open: 3, overdue: 2, closed: 1 });
    // A critical report is overdue after half an hour, a low one only after three days.
    expect(totals([fact({ createdAt: ago(HOUR), priority: 'critical' }), fact({ createdAt: ago(30 * HOUR), priority: 'low' })], targets, now).overdue).toBe(1);
  });

  it('puts each report on the Kigali day it was sent and resolved', () => {
    const facts = [fact({ createdAt: ago(0) }), fact({ createdAt: ago(DAY), status: 'resolved', resolvedAt: ago(0) }), fact({ createdAt: ago(9 * DAY) })];
    const trend = dailyTrend(facts, now, 7);
    expect(trend).toHaveLength(7);
    expect(trend.at(-1)).toEqual({ date: '2026-12-29', submitted: 1, resolved: 1 });
    expect(trend.at(-2)).toMatchObject({ date: '2026-12-28', submitted: 1 });
    expect(trend.reduce((n, p) => n + p.submitted, 0)).toBe(2);
  });
});
