// Ported from the frontend (neighborhood-fe/src/lib/rwanda.ts). Keep the two in step.
import { m } from "./text.js"
import type { AdminLevel, CategoryId } from "./types.js"

/**
 * Things that make this a Rwandan service rather than a generic one: Umuganda, the names of the
 * administrative levels in Kinyarwanda, the greeting, and the public emergency short codes.
 */

/* ── Umuganda ──────────────────────────────────────────────────
   Community work is held on the last Saturday of every month, from 8:00 to 11:00. */

export const UMUGANDA_START = 8
export const UMUGANDA_END = 11

const pad = (n: number) => String(n).padStart(2, "0")

/** The last Saturday of a month (month may overflow: 12 is January next year). */
export function lastSaturday(year: number, month: number) {
  const d = new Date(year, month + 1, 0)
  d.setDate(d.getDate() - ((d.getDay() + 1) % 7))
  d.setHours(UMUGANDA_START, 0, 0, 0)
  return d
}

/** The next Umuganda that has not finished yet, starting at 8:00. */
export function nextUmuganda(now: number = Date.now()) {
  const today = new Date(now)
  const thisMonth = lastSaturday(today.getFullYear(), today.getMonth())
  const end = new Date(thisMonth)
  end.setHours(UMUGANDA_END)
  return now < end.getTime() ? thisMonth : lastSaturday(today.getFullYear(), today.getMonth() + 1)
}

/** The next few Umuganda mornings, for a date picker. */
export function upcomingUmuganda(now: number = Date.now(), count = 3) {
  const first = nextUmuganda(now)
  return Array.from({ length: count }, (_, i) => lastSaturday(first.getFullYear(), first.getMonth() + i))
}

/** YYYY-MM-DD in local time, the form Umuganda dates are stored in. */
export const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** A stored YYYY-MM-DD as the morning it starts. */
export function umugandaStart(day: string) {
  const [y, mo, d] = day.split("-").map(Number)
  return new Date(y, mo - 1, d, UMUGANDA_START)
}

/** True while the morning is under way. */
export function umugandaLive(now: number = Date.now()) {
  const start = nextUmuganda(now)
  return now >= start.getTime() && now < start.getTime() + (UMUGANDA_END - UMUGANDA_START) * 3_600_000
}

/** Report types neighbours can deal with themselves on an Umuganda morning. */
export const UMUGANDA_CATEGORIES: CategoryId[] = ["road", "water", "vandalism", "disaster", "lighting", "other"]

/* ── Language ──────────────────────────────────────────────── */

/** The Kinyarwanda name of each level of local government, shown beside the translated one. */
export const LEVEL_RW: Record<AdminLevel | "village", string> = {
  village: "Umudugudu",
  cell: "Akagari",
  sector: "Umurenge",
  district: "Akarere",
  province: "Intara",
  country: "Igihugu",
}

/** Mwaramutse until noon, Mwiriwe after. Shown in Kinyarwanda whatever the interface language. */
export const muraho = (date = new Date()) => (date.getHours() < 12 ? "Mwaramutse" : "Mwiriwe")

/* ── Emergency numbers ─────────────────────────────────────────
   Public short codes. Check each one before real use. */

export interface EmergencyLine {
  number: string
  label: string
  who: string
}

export const EMERGENCY_LINES: EmergencyLine[] = [
  { number: "112", label: m("Police emergency"), who: "RNP" },
  { number: "912", label: m("Ambulance"), who: "SAMU" },
  { number: "111", label: m("Fire and rescue"), who: "RNP" },
  { number: "166", label: m("Report a crime"), who: "RIB" },
]
