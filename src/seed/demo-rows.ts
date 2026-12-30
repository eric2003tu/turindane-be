import { requestOfAction } from '../audit/action-requests.js';
import { newId } from '../common/batch.js';
import { storeOptionalText, storeText } from '../common/text.js';
import { provinceOf } from '../domain/catalog.js';
import { areaMatcher } from '../domain/hierarchy.js';
import type { Text } from '../domain/text.js';
import type { CategoryId, DemoState, Place, Report, User } from '../domain/types.js';

/**
 * The demo world (createSeed()) as rows for each table.
 *
 * The generator stands in for crowds with made-up ids ("n_12" upvoting, "ack_3" acknowledging an alert).
 * The database needs real people there, so each becomes a resident living nearby: the same sector first,
 * then the district, the province, the country. The choice is fixed by the report or alert, so the same
 * seed gives the same rows.
 */

const at = (iso: string) => new Date(iso);
const optionalAt = (iso: string | undefined | null) => (iso ? new Date(iso) : null);
const keyOf = (text: Text) => (typeof text === 'string' ? text : text.key);
const located = (p: Place) => ({ province: provinceOf(p.district), district: p.district, sector: p.sector, cell: p.cell, village: p.village });

/** A small, stable hash: where in a list of neighbours a report starts picking. */
function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** "TR-3042" → 3042. */
const numberOf = (code: string) => {
  const n = Number(code.replace(/^TR-/, ''));
  if (!Number.isInteger(n) || n <= 0) throw new Error(`Report code ${code} has no number`);
  return n;
};

/** Residents near a place, closest first: its sector, then the district, the province, the rest of Rwanda. */
class Neighbourhood {
  private readonly bySector = new Map<string, User[]>();
  private readonly byDistrict = new Map<string, User[]>();
  private readonly byProvince = new Map<string, User[]>();

  constructor(private readonly residents: User[]) {
    for (const u of residents) {
      push(this.bySector, `${u.place.district}/${u.place.sector}`, u);
      push(this.byDistrict, u.place.district, u);
      push(this.byProvince, provinceOf(u.place.district), u);
    }
  }

  /** `count` residents near the place, none of them in `taken`, which they join. */
  near(place: Place, seed: string, count: number, taken: Set<string>): string[] {
    const tiers = [
      this.bySector.get(`${place.district}/${place.sector}`) ?? [],
      this.byDistrict.get(place.district) ?? [],
      this.byProvince.get(provinceOf(place.district)) ?? [],
      this.residents,
    ];
    return pick(tiers, seed, count, taken);
  }

  /** `count` residents a test accepts (an alert's area), then anyone if there are too few. */
  where(test: (p: Place) => boolean, seed: string, count: number, taken: Set<string>): string[] {
    return pick([this.residents.filter((u) => test(u.place)), this.residents], seed, count, taken);
  }
}

function push<T>(map: Map<string, T[]>, key: string, item: T) {
  const list = map.get(key);
  if (list) list.push(item);
  else map.set(key, [item]);
}

function pick(tiers: User[][], seed: string, count: number, taken: Set<string>): string[] {
  const out: string[] = [];
  for (const tier of tiers) {
    const start = tier.length ? hash(seed) % tier.length : 0;
    for (let i = 0; i < tier.length && out.length < count; i++) {
      const u = tier[(start + i) % tier.length];
      if (taken.has(u.id)) continue;
      taken.add(u.id);
      out.push(u.id);
    }
    if (out.length >= count) break;
  }
  return out;
}

/** When a resolved report was last marked as resolved. */
function resolvedAtOf(r: Report): Date | null {
  if (r.status !== 'resolved') return null;
  const done = [...r.timeline].reverse().find((e) => e.kind === 'status' && keyOf(e.label) === 'Marked as resolved');
  return at(done?.at ?? r.updatedAt);
}

export function demoRows(state: DemoState, passwordHash: string) {
  const seededAt = new Date(state.seededAt);
  const userIds = new Set(state.users.map((u) => u.id));
  const reportIds = new Set(state.reports.map((r) => r.id));
  const institutionIds = new Set(state.institutions.map((i) => i.id));
  /** A reference to a person, or null when the generator's id names nobody. */
  const person = (id: string | undefined | null) => (id && userIds.has(id) ? id : null);
  const neighbours = new Neighbourhood(state.users.filter((u) => u.role === 'resident' && u.status === 'active'));

  const institutions = state.institutions.map((i) => ({
    id: i.id,
    name: i.name,
    shortName: i.shortName,
    description: i.description,
    phone: i.phone,
    email: i.email,
    address: i.address,
    coverage: i.coverage,
    cover: i.cover ?? null,
    logo: i.logo ?? null,
    // Set once the people exist: leader and institution point at each other.
    leaderId: null,
    createdAt: seededAt,
    updatedAt: seededAt,
  }));
  const leaders = state.institutions.flatMap((i) => (person(i.leaderId) ? [{ id: i.id, leaderId: i.leaderId! }] : []));

  // A type has one institution in charge of it.
  const inCharge = new Map<CategoryId, string>();
  for (const i of state.institutions) for (const c of i.categories) if (!inCharge.has(c)) inCharge.set(c, i.id);
  const institutionCategories = [...inCharge].map(([category, institutionId]) => ({ category, institutionId }));

  const users = state.users.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email.trim().toLowerCase(),
    phone: u.phone,
    passwordHash,
    role: u.role,
    status: u.status,
    ...located(u.place),
    title: storeOptionalText(u.title),
    leaderLevel: u.leaderLevel ?? null,
    institutionId: u.institutionId && institutionIds.has(u.institutionId) ? u.institutionId : null,
    bio: u.bio ?? null,
    prefAreaAlerts: u.prefs?.areaAlerts ?? true,
    prefReportUpdates: u.prefs?.reportUpdates ?? true,
    prefComments: u.prefs?.comments ?? true,
    prefSms: u.prefs?.sms ?? false,
    prefWeeklyDigest: u.prefs?.weeklyDigest ?? true,
    joinedAt: at(u.joinedAt),
    updatedAt: at(u.joinedAt),
  }));

  const reports = state.reports.map((r) => {
    const first = r.timeline.find((e) => e.byId !== r.authorId);
    const flaggedBy = r.flagged ? (person(r.flagged.byId) ?? neighbours.near(r.place, `${r.id}:flag`, 1, new Set([r.authorId]))[0] ?? null) : null;
    return {
      id: r.id,
      number: numberOf(r.code),
      title: r.title,
      description: r.description,
      category: r.category,
      priority: r.priority,
      status: r.status,
      ...located(r.place),
      address: r.address,
      pinX: r.pin.x,
      pinY: r.pin.y,
      authorId: person(r.authorId),
      anonymous: r.anonymous,
      occurredAt: at(r.occurredAt),
      views: r.views,
      level: r.level,
      leaderId: person(r.leaderId),
      institutionId: r.institutionId && institutionIds.has(r.institutionId) ? r.institutionId : null,
      assigneeId: person(r.assigneeId),
      flagReason: r.flagged?.reason ?? null,
      flaggedById: flaggedBy,
      flaggedAt: optionalAt(r.flagged?.at),
      closedReason: r.closedReason ?? null,
      hidden: false,
      umugandaDate: r.umuganda?.date ?? null,
      umugandaById: person(r.umuganda?.byId),
      umugandaAt: optionalAt(r.umuganda?.at),
      umugandaNote: r.umuganda?.note ?? null,
      umugandaDoneAt: optionalAt(r.umuganda?.done?.at),
      umugandaDoneById: person(r.umuganda?.done?.byId),
      umugandaDoneNote: r.umuganda?.done?.note ?? null,
      firstResponseAt: optionalAt(first?.at),
      resolvedAt: resolvedAtOf(r),
      createdAt: at(r.createdAt),
      updatedAt: at(r.updatedAt),
    };
  });

  const photos = state.reports.flatMap((r) => r.photos.map((p) => ({ id: newId(), reportId: r.id, src: p.src, stage: p.stage, byId: person(p.byId), at: at(p.at) })));
  const events = state.reports.flatMap((r) =>
    r.timeline.map((e) => ({ id: newId(), reportId: r.id, kind: e.kind, label: storeText(e.label), byId: person(e.byId), note: e.note ?? null, at: at(e.at) })),
  );
  const comments = state.reports.flatMap((r) =>
    r.comments.map((c) => ({ id: newId(), reportId: r.id, authorId: person(c.authorId), body: c.body, official: !!c.official, createdAt: at(c.createdAt) })),
  );
  const upvotes = state.reports.flatMap((r) => {
    // Reporters don't confirm their own reports.
    const taken = new Set([r.authorId]);
    const real = r.upvotes.filter((id) => person(id) && !taken.has(id) && taken.add(id));
    const crowd = neighbours.near(r.place, `${r.id}:upvotes`, r.upvotes.length - real.length, taken);
    return [...real, ...crowd].map((userId) => ({ reportId: r.id, userId, createdAt: at(r.createdAt) }));
  });
  const followers = state.reports.flatMap((r) =>
    [...new Set(r.followers)].filter((id) => person(id)).map((userId) => ({ reportId: r.id, userId, seenAt: optionalAt(r.seenBy?.[userId]), createdAt: at(r.createdAt) })),
  );

  const alerts = state.alerts.map((a) => ({
    id: a.id,
    title: a.title,
    message: a.message,
    severity: a.severity,
    area: a.area,
    createdById: person(a.createdById),
    expiresAt: at(a.expiresAt),
    active: a.active,
    pinned: !!a.pinned,
    guidance: a.guidance ?? [],
    cover: a.cover ?? null,
    createdAt: at(a.createdAt),
    updatedAt: at(a.createdAt),
  }));
  const acknowledgments = state.alerts.flatMap((a) => {
    const taken = new Set<string>();
    const real = a.acknowledgedBy.filter((id) => person(id) && !taken.has(id) && taken.add(id));
    const crowd = neighbours.where(areaMatcher(a.area), `${a.id}:acks`, a.acknowledgedBy.length - real.length, taken);
    const sent = at(a.createdAt).getTime();
    return [...real, ...crowd].map((userId, i) => ({ alertId: a.id, userId, at: new Date(sent + (i + 1) * 60_000) }));
  });

  const messages = state.messages.flatMap((m) => {
    const toInstitution = m.to.startsWith('institution:') ? m.to.slice('institution:'.length) : null;
    const toUser = toInstitution ? null : person(m.to);
    if (toInstitution ? !institutionIds.has(toInstitution) : !toUser) return [];
    const last = m.replies.reduce((latest, r) => (r.createdAt > latest ? r.createdAt : latest), m.createdAt);
    return [
      {
        id: m.id,
        toUserId: toUser,
        toInstitutionId: toInstitution,
        fromId: person(m.fromId),
        subject: storeText(m.subject),
        body: storeText(m.body),
        reportId: m.reportId && reportIds.has(m.reportId) ? m.reportId : null,
        followUpBatch: m.followUp?.batch ?? null,
        followUpInstitutionId: m.followUp && institutionIds.has(m.followUp.institutionId) ? m.followUp.institutionId : null,
        followUpLevel: m.followUp?.level ?? null,
        read: m.read,
        createdAt: at(m.createdAt),
        lastActivityAt: at(last),
      },
    ];
  });
  const sentMessages = new Set(messages.map((m) => m.id));
  const replies = state.messages.flatMap((m) =>
    sentMessages.has(m.id) ? m.replies.map((r) => ({ id: newId(), messageId: m.id, fromId: person(r.fromId), body: r.body, createdAt: at(r.createdAt) })) : [],
  );

  const notifications = state.notifications.flatMap((n) =>
    person(n.userId)
      ? [{ id: newId(), userId: n.userId, kind: n.kind ?? 'report', title: storeText(n.title), body: storeText(n.body), href: n.href, read: n.read, createdAt: at(n.createdAt) }]
      : [],
  );
  const modActions = state.modActions.map((a) => ({
    id: newId(),
    byId: person(a.byId),
    action: a.action,
    targetLabel: storeText(a.targetLabel),
    targetHref: a.targetHref ?? null,
    reason: a.reason ?? null,
    at: at(a.at),
  }));

  // One verdict per person and report.
  const rated = new Set<string>();
  const feedback = state.feedback.flatMap((f) => {
    const reportId = f.reportId && reportIds.has(f.reportId) ? f.reportId : null;
    if (f.reportId && !reportId) return [];
    if (reportId) {
      const key = `${reportId}/${f.userId}`;
      if (rated.has(key)) return [];
      rated.add(key);
    }
    return [
      {
        id: newId(),
        userId: person(f.userId),
        reportId,
        rating: f.rating,
        fixed: f.fixed ?? null,
        comment: f.comment ?? null,
        topic: f.topic ?? null,
        reopened: !!f.reopened,
        at: at(f.at),
      },
    ];
  });
  const audit = state.audit.map((e) => {
    const request = requestOfAction(e.action, e.href);
    return {
      id: newId(),
      actorId: person(e.actorId),
      area: e.area,
      action: storeText(e.action),
      target: storeOptionalText(e.target),
      href: e.href ?? null,
      detail: storeOptionalText(e.detail),
      // The request each sample action was made with, from the address and device its person uses.
      operation: request?.operation ?? null,
      method: request?.method ?? null,
      path: request?.path ?? null,
      statusCode: request?.statusCode ?? null,
      ip: sampleAddress(e.actorId),
      userAgent: sampleDevice(e.actorId),
      at: at(e.at),
    };
  });

  const settings = { id: 'platform', ...state.settings, updatedAt: seededAt };

  return {
    institutions,
    leaders,
    institutionCategories,
    users,
    reports,
    photos,
    events,
    comments,
    upvotes,
    followers,
    alerts,
    acknowledgments,
    messages,
    replies,
    notifications,
    modActions,
    feedback,
    audit,
    settings,
  };
}

export type DemoRows = ReturnType<typeof demoRows>;

/** Networks in Rwanda (mobile and fixed), for sample addresses. */
const SAMPLE_NETWORKS = ['197.243', '105.178', '41.186', '102.22'];

/** The same for a person every time: each sample person keeps one address and one device. */
const sampleAddress = (id: string) => {
  const h = hash(`address:${id}`);
  return `${SAMPLE_NETWORKS[h % SAMPLE_NETWORKS.length]}.${(h >>> 4) % 250}.${((h >>> 12) % 250) + 2}`;
};

const SAMPLE_DEVICES = [
  'Mozilla/5.0 (Linux; Android 14; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  'Mozilla/5.0 (Linux; Android 13; TECNO KJ5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
];

const sampleDevice = (id: string) => SAMPLE_DEVICES[hash(`device:${id}`) % SAMPLE_DEVICES.length];
