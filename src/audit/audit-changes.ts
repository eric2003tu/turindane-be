import { msg, type Text } from '../domain/text.js';

/** How the page shows a value: people's own words, which it may translate, or the path of a photo. Otherwise as written. */
export type AuditValueKind = 'words' | 'image';

/** One field of a record, before and after a change. */
export interface AuditChange {
  /** The field, as a message the page translates: "Title", "Status". */
  field: Text;
  /** Its value before: null when it had none, or the record is new. */
  before: Text | null;
  /** Its value after: null when it has none now, or the record was removed. */
  after: Text | null;
  kind?: AuditValueKind;
}

/** How one field of a record reads in the system logs. */
export interface AuditField<R> {
  /** The message key that names the field, such as 'Title'. */
  field: string;
  value: (record: R) => Text | null | undefined;
  kind?: AuditValueKind;
}

const clean = (value: Text | null | undefined): Text | null => (value === undefined || value === null || (typeof value === 'string' && value.trim() === '') ? null : value);

/** Two values are the same when they read the same: the same words, or the same message with the same params. */
const sameText = (a: Text | null, b: Text | null) => {
  if (a === null || b === null) return a === b;
  if (typeof a === 'string' || typeof b === 'string') return a === b;
  return a.key === b.key && JSON.stringify(a.params ?? {}) === JSON.stringify(b.params ?? {});
};

/**
 * The fields that read differently in two versions of a record. With no `before` the record is new, and
 * every field it has is listed; with no `after` it was removed, and every field it had is listed.
 */
export function changesBetween<R>(fields: readonly AuditField<R>[], before: R | null | undefined, after: R | null | undefined): AuditChange[] {
  const changes: AuditChange[] = [];
  for (const f of fields) {
    const was = before ? clean(f.value(before)) : null;
    const now = after ? clean(f.value(after)) : null;
    if (sameText(was, now)) continue;
    changes.push({ field: msg(f.field), before: was, after: now, ...(f.kind ? { kind: f.kind } : {}) });
  }
  return changes;
}

/** One field that changed from one value to another, for changes that are not fields of a stored record. */
export const changed = (field: string, before: Text | null | undefined, after: Text | null | undefined, kind?: AuditValueKind): AuditChange => ({
  field: msg(field),
  before: clean(before),
  after: clean(after),
  ...(kind ? { kind } : {}),
});

/** Leaves out the changes whose value did not change. */
export const onlyChanged = (changes: AuditChange[]): AuditChange[] => changes.filter((c) => !sameText(c.before, c.after));

export const yesNo = (on: boolean): Text => msg(on ? 'Yes' : 'No');

/** A setting's state. */
export const switched = (on: boolean): Text => msg(on ? 'Switched on' : 'Switched off');

/** A date and time, shown in the reader's time zone and language. */
export const moment = (at: Date | string | null | undefined): Text | null => (at ? msg('{at}', { at: new Date(at).toISOString() }) : null);

/** A calendar day, YYYY-MM-DD. */
export const calendarDay = (day: string | null | undefined): Text | null => (day ? msg('{day}', { day }) : null);

/** "Gasasa, Rugando, Kimihurura, Gasabo": a village and the units above it, as people write them. */
export const placeText = (p: { village: string; cell: string; sector: string; district: string }): string | null =>
  [p.village, p.cell, p.sector, p.district].filter((part) => part && part.trim()).join(', ') || null;

/** An alert's area, shown in the reader's language ("Musanze district" → "Akarere ka Musanze"). */
export const areaText = (area: string | null | undefined): Text | null => (area ? msg('{area}', { area }) : null);
