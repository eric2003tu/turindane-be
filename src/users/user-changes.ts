import { changesBetween, placeText, switched, type AuditChange, type AuditField } from '../audit/audit-changes.js';
import { asOptionalText } from '../common/text.js';
import { msg } from '../domain/text.js';
import type { Orm } from '../prisma/db.js';
import type { UserRow } from './users.repository.js';

/** An account's details, as the system logs show them. The institution is named by accountChanges(). */
const ACCOUNT_FIELDS: AuditField<UserRow>[] = [
  { field: 'Name', value: (u) => u.name },
  { field: 'Email', value: (u) => u.email },
  { field: 'Phone number', value: (u) => u.phone },
  { field: 'Role', value: (u) => msg('{role}', { role: u.role }) },
  { field: 'Office level', value: (u) => (u.leaderLevel ? msg('{level}', { level: u.leaderLevel }) : null) },
  { field: 'Job title', value: (u) => asOptionalText(u.title), kind: 'words' },
  { field: 'Account', value: (u) => msg(u.status === 'suspended' ? 'Suspended' : 'Active') },
  { field: 'Place', value: placeText },
  { field: 'About', value: (u) => u.bio, kind: 'words' },
];

/** Which notifications the person gets, by the names the profile page gives them. */
const PREFERENCE_FIELDS: AuditField<UserRow>[] = [
  { field: 'Alerts in my area', value: (u) => switched(u.prefAreaAlerts) },
  { field: 'Updates on reports I follow', value: (u) => switched(u.prefReportUpdates) },
  { field: 'Comments', value: (u) => switched(u.prefComments) },
  { field: 'SMS for critical alerts', value: (u) => switched(u.prefSms) },
  { field: 'Weekly email digest', value: (u) => switched(u.prefWeeklyDigest) },
];

/**
 * An account's details before and after a change, with its institution named. With no `before` the
 * account is new; with no `after` it was removed.
 */
export async function accountChanges(orm: Orm, before: UserRow | null, after: UserRow | null): Promise<AuditChange[]> {
  const ids = before?.institutionId === after?.institutionId ? [] : [before?.institutionId, after?.institutionId].filter((id): id is string => !!id);
  const names = new Map(ids.length ? (await orm.Institution.select('id', 'name').where((i) => i.id.in(ids)).all()).map((i) => [i.id, i.name]) : []);
  const institution: AuditField<UserRow> = { field: 'Institution', value: (u) => (u.institutionId ? (names.get(u.institutionId) ?? null) : null) };
  const fields = [...ACCOUNT_FIELDS];
  fields.splice(5, 0, institution);
  return changesBetween(fields, before, after);
}

/** The notification settings that a change switched on or off. */
export const preferenceChanges = (before: UserRow, after: UserRow): AuditChange[] => changesBetween(PREFERENCE_FIELDS, before, after);
