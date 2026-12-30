/** Time spans and averages counted the way the app's figures count them, in Kigali time. */

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

/**
 * Whether a time falls between `from` and `to` days before now: inDays(now, at, 30, 0)
 * is the last 30 days, which are today and the 29 days before it. An earlier period
 * stops at this time of day too, so (60, 30) is exactly as long and the two compare.
 */
export function inDays(now: number, at: Date | number | null | undefined, from: number, to: number): boolean {
  if (at == null) return false;
  const time = typeof at === 'number' ? at : at.getTime();
  return time >= startOfDay(now) - (from - 1) * DAY && time <= now - to * DAY;
}

/** Midnight before `now`. */
export const startOfDay = (now: number) => new Date(now).setHours(0, 0, 0, 0);

/** The first moment of the `days`-day window that ends now. */
export const windowStart = (now: number, days: number) => startOfDay(now) - (days - 1) * DAY;

export const average = (values: number[]) => (values.length ? values.reduce((s, v) => s + v, 0) / values.length : undefined);

export const round = (n: number | undefined, digits = 2) => (n === undefined ? undefined : Math.round(n * 10 ** digits) / 10 ** digits);

/** Hours from one time to a later one, or undefined when the later one is missing. */
export const hoursBetween = (from: Date, to: Date | null | undefined) => (to ? (to.getTime() - from.getTime()) / HOUR : undefined);
