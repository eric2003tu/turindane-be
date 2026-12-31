import type { AuthUser } from '../auth/auth.types.js';
import { placeOf } from '../common/place.dto.js';
import { asText } from '../common/text.js';
import type { PersonDto } from '../users/users.dto.js';
import { seesLocation } from './report.policy.js';
import type { CommentDto, LocationDto, ReportPhotoDto, ReportSummaryDto, TimelineEventDto, UmugandaTaskDto } from './reports.dto.js';
import { codeOf, type ReportCommentRow, type ReportContext, type ReportEventRow, type ReportPhotoRow } from './reports.types.js';

/** Stands in for an anonymous reporter's id wherever the viewer may not know who it is. */
export const ANONYMOUS = 'anonymous';

/** Counts and the viewer's own marks, loaded alongside a page of reports. */
export interface ReportExtras {
  cover?: string;
  photoCount: number;
  commentCount: number;
  upvoteCount: number;
  followerCount: number;
  upvoted: boolean;
  following: boolean;
  seenAt?: Date | null;
  /** The people lists show by name: the reporter (when the viewer may know them), the leader handling it and the staff member on it. */
  author?: PersonDto;
  leader?: PersonDto;
  assignee?: PersonDto;
}

/** An anonymous reporter is known only to themselves and the administrators. */
export const showsAuthor = (r: Pick<ReportContext, 'anonymous' | 'authorId'>, viewer: AuthUser) => !r.anonymous || viewer.id === r.authorId || viewer.role === 'admin';

/** Hides the reporter's id behind ANONYMOUS when the viewer may not know it. */
export const maskFor = (r: ReportContext, viewer: AuthUser) => {
  const hide = !showsAuthor(r, viewer) && r.authorId;
  return (id: string | null | undefined): string => (hide && id === r.authorId ? ANONYMOUS : (id ?? ''));
};

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : undefined);

/** The position the reporter shared, for the viewers who may see it. */
function locationFor(r: ReportContext, viewer: AuthUser): LocationDto | undefined {
  if (r.latitude === null || r.longitude === null || !seesLocation(viewer, r)) return undefined;
  return { latitude: r.latitude, longitude: r.longitude, accuracy: r.accuracy ?? undefined };
}
const day = (d: unknown) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d));

function umugandaOf(r: ReportContext, mask: (id: string | null) => string): UmugandaTaskDto | undefined {
  if (!r.umugandaDate) return undefined;
  return {
    date: day(r.umugandaDate),
    byId: mask(r.umugandaById),
    at: iso(r.umugandaAt) ?? iso(r.updatedAt)!,
    note: r.umugandaNote ?? undefined,
    done: r.umugandaDoneAt ? { at: r.umugandaDoneAt.toISOString(), byId: mask(r.umugandaDoneById), note: r.umugandaDoneNote ?? undefined } : undefined,
  };
}

export function toReportSummary(r: ReportContext, viewer: AuthUser, extras: ReportExtras): ReportSummaryDto {
  const mask = maskFor(r, viewer);
  const flagged = !!r.flaggedAt;
  return {
    id: r.id,
    code: codeOf(r),
    title: r.title,
    description: r.description,
    category: r.category,
    priority: r.priority,
    status: r.status,
    place: { province: r.province, ...placeOf(r) },
    address: r.address,
    pin: { x: r.pinX, y: r.pinY },
    location: locationFor(r, viewer),
    anonymous: r.anonymous,
    authorId: showsAuthor(r, viewer) ? (r.authorId ?? undefined) : undefined,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    occurredAt: r.occurredAt.toISOString(),
    views: r.views,
    level: r.level,
    leaderId: r.leaderId ?? undefined,
    institutionId: r.institutionId ?? undefined,
    inChargeId: r.inChargeId ?? undefined,
    assigneeId: r.assigneeId ?? undefined,
    closedReason: r.closedReason ?? undefined,
    hidden: r.hidden,
    flagged,
    flag: flagged && viewer.role === 'admin' ? { reason: r.flagReason ?? '', byId: r.flaggedById ?? '', at: r.flaggedAt!.toISOString() } : undefined,
    umuganda: umugandaOf(r, mask),
    firstResponseAt: iso(r.firstResponseAt),
    resolvedAt: iso(r.resolvedAt),
    cover: extras.cover,
    photoCount: extras.photoCount,
    commentCount: extras.commentCount,
    upvoteCount: extras.upvoteCount,
    followerCount: extras.followerCount,
    upvoted: extras.upvoted,
    following: extras.following,
    hasNews: extras.following && (!extras.seenAt || r.updatedAt > extras.seenAt),
    author: showsAuthor(r, viewer) ? extras.author : undefined,
    leader: extras.leader,
    assignee: extras.assignee,
  };
}

export const toPhotoDto = (p: ReportPhotoRow, mask: (id: string) => string): ReportPhotoDto => ({ id: p.id, src: p.src, byId: mask(p.byId ?? ''), at: p.at.toISOString(), stage: p.stage });

export const toEventDto = (e: ReportEventRow, mask: (id: string) => string): TimelineEventDto => ({
  id: e.id,
  kind: e.kind,
  label: asText(e.label),
  byId: mask(e.byId ?? ''),
  at: e.at.toISOString(),
  note: e.note ?? undefined,
});

export const toCommentDto = (c: ReportCommentRow, mask: (id: string) => string): CommentDto => ({
  id: c.id,
  authorId: mask(c.authorId ?? ''),
  body: c.body,
  createdAt: c.createdAt.toISOString(),
  official: c.official,
});
