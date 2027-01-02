import type { Scalars } from '@prisma/orm-postgres/components/runtime';
import type { Models } from '../prisma/contract.d.js';
import { responseMinutes, type ResponseTargets } from '../domain/selectors.js';

export type ReportRow = Scalars<Models.public_Report>;
export type ReportPhotoRow = Scalars<Models.public_ReportPhoto>;
export type ReportEventRow = Scalars<Models.public_ReportEvent>;
export type ReportCommentRow = Scalars<Models.public_ReportComment>;

/** A report with the one fact about it that lives elsewhere: which institution is in charge of its type. */
export interface ReportContext extends ReportRow {
  inChargeId: string | null;
}

/** Shown as UW-3042. Links and searches with the earlier TR-3042 still find it (see byRef in reports.service). */
export const codeOf = (r: { number: number }) => `UW-${r.number}`;

export const isOpenStatus = (status: ReportRow['status']) => status === 'received' || status === 'in_progress';

/** Nobody but the reporter has acted on it, so they can still change or withdraw it. */
export const isUntouched = (r: Pick<ReportRow, 'status' | 'firstResponseAt'>) => r.status === 'received' && !r.firstResponseAt;

/**
 * Open past the platform's response targets: open longer than the days allowed to resolve it, or still
 * waiting for a first response after the time allowed for its priority. GET /reports?overdue=true asks the same in SQL.
 */
export function isOverdue(r: Pick<ReportRow, 'status' | 'priority' | 'createdAt' | 'firstResponseAt'>, targets: ResponseTargets, now: number): boolean {
  if (!isOpenStatus(r.status)) return false;
  const age = now - r.createdAt.getTime();
  return age > targets.resolveDays * 86_400_000 || (isUntouched(r) && age > responseMinutes(targets, r.priority) * 60_000);
}
