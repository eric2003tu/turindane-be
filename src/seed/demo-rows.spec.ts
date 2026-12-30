import { setGeography } from '../domain/catalog.js';
import { createSeed } from './demo-data.js';
import { demoRows } from './demo-rows.js';
import { bundledGeography } from './places.js';

// No database here: the hierarchy comes from the file the seed writes to it.
setGeography(bundledGeography());
// The same moment gives the same demo world.
const rows = demoRows(createSeed(Date.UTC(2026, 11, 29, 10)), 'hash');
const userIds = new Set(rows.users.map((u) => u.id));
const reportIds = new Set(rows.reports.map((r) => r.id));
const pairs = (list: { reportId?: string; alertId?: string; userId: string }[]) => list.map((x) => `${x.reportId ?? x.alertId}/${x.userId}`);

describe('demo rows', () => {
  it('points every crowd upvote and acknowledgment at a real person, once', () => {
    for (const list of [rows.upvotes, rows.acknowledgments]) {
      expect(list.every((x) => userIds.has(x.userId))).toBe(true);
      expect(new Set(pairs(list)).size).toBe(list.length);
    }
  });

  it('never has reporters confirm their own reports', () => {
    const authors = new Map(rows.reports.map((r) => [r.id, r.authorId]));
    expect(rows.upvotes.some((u) => authors.get(u.reportId) === u.userId)).toBe(false);
  });

  it('keeps report numbers unique and gives every report its province', () => {
    expect(new Set(rows.reports.map((r) => r.number)).size).toBe(rows.reports.length);
    expect(rows.reports.every((r) => r.province && r.number > 0)).toBe(true);
  });

  it('sets the response and resolution times the app maintains', () => {
    for (const r of rows.reports) {
      expect(r.resolvedAt !== null).toBe(r.status === 'resolved');
      if (r.firstResponseAt) expect(r.firstResponseAt.getTime()).toBeGreaterThanOrEqual(r.createdAt.getTime());
    }
  });

  it('gives each message exactly one recipient and each type one institution', () => {
    expect(rows.messages.every((m) => (m.toUserId === null) !== (m.toInstitutionId === null))).toBe(true);
    expect(new Set(rows.institutionCategories.map((c) => c.category)).size).toBe(rows.institutionCategories.length);
  });

  it('only refers to people and reports that exist', () => {
    const people = [...rows.reports.flatMap((r) => [r.authorId, r.leaderId, r.assigneeId, r.flaggedById]), ...rows.events.map((e) => e.byId), ...rows.followers.map((f) => f.userId)];
    expect(people.every((id) => id === null || userIds.has(id))).toBe(true);
    expect([...rows.events, ...rows.photos, ...rows.followers].every((x) => reportIds.has(x.reportId))).toBe(true);
    expect(new Set(rows.users.map((u) => u.email)).size).toBe(rows.users.length);
  });
});
