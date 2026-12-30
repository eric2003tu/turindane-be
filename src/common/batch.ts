import { randomUUID } from 'node:crypto';

/** An id for a row written in bulk, where the ORM's generator does not run. */
export const newId = () => randomUUID();

/** Splits rows into chunks small enough for one INSERT (Postgres allows 65,535 parameters). */
export function chunks<T>(rows: T[], size = 1000): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
}

/** Unique values, in first-seen order, without the empty ones. */
export const unique = <T>(values: (T | null | undefined)[]): T[] => [...new Set(values.filter((v): v is T => v !== null && v !== undefined))];

/** Items grouped by a key, the biggest group first. Items without a key are left out. */
export function groupBy<T>(items: readonly T[], key: (item: T) => string | null | undefined): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    if (k == null) continue;
    const list = groups.get(k);
    if (list) list.push(item);
    else groups.set(k, [item]);
  }
  return new Map([...groups].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0])));
}
