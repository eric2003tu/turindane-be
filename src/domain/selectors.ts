// Ported from the frontend (neighborhood-fe/src/lib/selectors.ts). Keep the two in step.
import { PRIORITY_RANK } from "./catalog.js"
import { msg, type Text } from "./text.js"
import { areaMatcher, reportsInArea } from "./hierarchy.js"
import type { Alert, CategoryId, DemoState, Message, Place, Priority, Report, ReportPhoto, Role, Settings, User } from "./types.js"

/** The settings that hold the first-response target of each priority. */
export const RESPONSE_TARGET = { critical: "responseCritical", high: "responseHigh", medium: "responseMedium", low: "responseLow" } as const satisfies Record<Priority, keyof Settings>

export type ResponseTargets = Pick<Settings, (typeof RESPONSE_TARGET)[Priority] | "resolveDays">

/** Minutes a report of this priority may wait for its first response. */
export const responseMinutes = (targets: ResponseTargets, priority: Priority) => targets[RESPONSE_TARGET[priority]]

export function reportHref(role: Role, id: string) {
  switch (role) {
    case "leader":
      return `/community-leader/reports/${id}`
    case "institution":
      return `/institution/reports/${id}`
    case "admin":
      return `/admin/reports/${id}`
    default:
      return `/reports/${id}`
  }
}

/** People by id, kept per list of users: tables look up thousands of them. */
const userIndex = new WeakMap<User[], Map<string, User>>()

export function userById(state: DemoState, id?: string | null): User | undefined {
  if (!id) return undefined
  let index = userIndex.get(state.users)
  if (!index) {
    index = new Map(state.users.map((u) => [u.id, u]))
    userIndex.set(state.users, index)
  }
  return index.get(id)
}

export const institutionById = (state: DemoState, id?: string) => state.institutions.find((i) => i.id === id)

/** The reporter's name, or a translatable label when it is hidden or the account is gone. Render with tx(). */
export function authorName(state: DemoState, report: Report, viewer?: User | null): Text {
  if (report.anonymous && viewer?.id !== report.authorId && viewer?.role !== "admin") return msg("Anonymous resident")
  return userById(state, report.authorId)?.name ?? msg("Former member")
}

/** The message key behind stored text, or the text itself. */
export const textKey = (text: Text) => (typeof text === "string" ? text : text.key)

export const isOpen = (r: Report) => r.status === "received" || r.status === "in_progress"

export const isAlertLive = (a: Alert) => a.active && new Date(a.expiresAt).getTime() > Date.now()

/** Pinned alerts first, then the newest. */
export const byAlertOrder = (a: Alert, b: Alert) => Number(!!b.pinned) - Number(!!a.pinned) || b.createdAt.localeCompare(a.createdAt)

/** Alerts in force for a place: its sector, its district, its province or the whole country. */
export const alertsFor = (state: DemoState, place: Place) => state.alerts.filter((a) => isAlertLive(a) && areaMatcher(a.area)(place)).sort(byAlertOrder)

/** Every report in a leader's area, at any level. */
export const reportsForLeader = (state: DemoState, leader: User) => reportsInArea(state, leader)

/** The institution in charge of a category, if one has taken it on. */
export const institutionInCharge = (state: DemoState, category: CategoryId) => state.institutions.find((i) => i.categories.includes(category))

/**
 * Reports an institution follows: every report of a category it is in charge of, wherever it is in the
 * chain of offices, plus any report a leader handed to it.
 */
export function reportsForInstitution(state: DemoState, institutionId?: string) {
  const inst = institutionById(state, institutionId)
  if (!inst) return []
  return state.reports.filter((r) => r.institutionId === inst.id || institutionInCharge(state, r.category)?.id === inst.id)
}

/** Reports a leader handed to the institution to act on. */
export const assignedTo = (institutionId?: string) => (r: Report) => !!institutionId && r.institutionId === institutionId

export function inboxFor(state: DemoState, user: User): Message[] {
  return state.messages
    .filter((m) => m.to === user.id || (user.institutionId && m.to === `institution:${user.institutionId}`))
    .sort((a, b) => lastActivity(b).localeCompare(lastActivity(a)))
}

export const lastActivity = (m: Message) => m.replies[m.replies.length - 1]?.createdAt ?? m.createdAt

export const notificationsFor = (state: DemoState, userId: string) =>
  state.notifications.filter((n) => n.userId === userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt))

/** Most urgent first, then newest. */
export const byUrgency = (a: Report, b: Report) =>
  PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || b.createdAt.localeCompare(a.createdAt)

export const byNewest = (a: Report, b: Report) => b.createdAt.localeCompare(a.createdAt)

/** When a resolved report was marked as resolved, in milliseconds. */
export function resolvedAt(r: Report): number | null {
  if (r.status !== "resolved") return null
  const done = [...r.timeline].reverse().find((e) => e.kind === "status" && textKey(e.label) === "Marked as resolved")
  return done ? new Date(done.at).getTime() : null
}

/** Hours between submission and the "Marked as resolved" event. */
export function resolutionHours(r: Report): number | null {
  const done = resolvedAt(r)
  return done === null ? null : (done - new Date(r.createdAt).getTime()) / 3_600_000
}

/**
 * Whether a time falls between `from` and `to` days before now: inDays(now, at, 30, 0) is the last 30 days.
 * Those are today and the 29 days before it, the same days the charts draw. An earlier period stops at this
 * time of day too, so (60, 30) is exactly as long and the two can be compared.
 */
export const inDays = (now: number, at: number | string | null | undefined, from: number, to: number) => {
  if (at == null) return false
  const time = typeof at === "number" ? at : new Date(at).getTime()
  return time >= new Date(now).setHours(0, 0, 0, 0) - (from - 1) * 86_400_000 && time <= now - to * 86_400_000
}

/** The first thing anyone other than the reporter did with a report. */
const firstResponse = (r: Report) => r.timeline.find((e) => e.byId !== r.authorId)

/** Nobody has acted on the report yet, so its reporter can still change or withdraw it. */
export const isUntouched = (r: Report) => r.status === "received" && !firstResponse(r)

/** Hours until the first action after submission. */
export function firstResponseHours(r: Report): number | null {
  const next = firstResponse(r)
  if (!next) return null
  return (new Date(next.at).getTime() - new Date(r.createdAt).getTime()) / 3_600_000
}

/**
 * An open report past the platform's response targets: open longer than the days allowed to resolve, or
 * still waiting for its first response after the time allowed for its priority.
 */
export function isOverdue(r: Report, targets: ResponseTargets, now: number) {
  if (!isOpen(r)) return false
  const age = now - new Date(r.createdAt).getTime()
  if (age > targets.resolveDays * 86_400_000) return true
  return isUntouched(r) && age > responseMinutes(targets, r.priority) * 60_000
}

export function average(values: (number | null)[]) {
  const list = values.filter((v): v is number => v !== null)
  return list.length ? list.reduce((s, v) => s + v, 0) / list.length : null
}

/**
 * The reports sent in a period of `days` days that ended `back` days ago, and how they stood when it ended.
 * Looking back at them from today would flatter an older period, whose reports have had longer to be solved.
 */
export function periodSummary(reports: Report[], now: number, days: number, back = 0) {
  const end = now - back * 86_400_000
  const sent = reports.filter((r) => inDays(now, r.createdAt, back + days, back))
  const byTheEnd = (hours: (r: Report) => number | null) =>
    sent.map(hours).filter((h, i) => h !== null && new Date(sent[i].createdAt).getTime() + h * 3_600_000 <= end)
  const solved = byTheEnd(resolutionHours)
  return {
    sent,
    count: sent.length,
    resolved: solved.length,
    rate: sent.length ? solved.length / sent.length : null,
    response: average(byTheEnd(firstResponseHours)),
    resolution: average(solved),
  }
}

export function countBy<T, K extends string>(items: T[], key: (item: T) => K): Record<K, number> {
  return items.reduce(
    (acc, item) => {
      const k = key(item)
      acc[k] = (acc[k] ?? 0) + 1
      return acc
    },
    {} as Record<K, number>,
  )
}

/** Daily counts of submitted and resolved reports for the last `days` days. */
export function dailyTrend(reports: Report[], days: number) {
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  start.setDate(start.getDate() - (days - 1))
  const buckets = Array.from({ length: days }, (_, i) => {
    const d = new Date(start)
    d.setDate(start.getDate() + i)
    return { date: d, submitted: 0, resolved: 0 }
  })
  const index = (at: string | number) => Math.floor((new Date(at).getTime() - start.getTime()) / 86_400_000)
  for (const r of reports) {
    const i = index(r.createdAt)
    if (i >= 0 && i < days) buckets[i].submitted++
    const done = resolvedAt(r)
    if (done !== null) {
      const j = index(done)
      if (j >= 0 && j < days) buckets[j].resolved++
    }
  }
  return buckets
}

/* ── Following ── */

/** Reports someone follows, most recently changed first. */
export const followedBy = (state: DemoState, userId: string) =>
  state.reports.filter((r) => r.followers.includes(userId)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))

/** True when a followed report changed after the person last opened it (or they never have). */
export function hasNews(r: Report, userId: string) {
  const seen = r.seenBy?.[userId]
  return !seen || r.updatedAt > seen
}

/** Timeline steps a follower has not seen yet, newest first. */
export function newSince(r: Report, userId: string) {
  const seen = r.seenBy?.[userId] ?? ""
  return r.timeline.filter((e) => e.at > seen && e.byId !== userId).reverse()
}

/* ── Feedback ── */

/** The reporter's verdict on a report, if they gave one. */
export const feedbackFor = (state: DemoState, report: Report) => state.feedback.find((f) => f.reportId === report.id && f.userId === report.authorId)

/** Average rating out of 5, or null with no ratings. */
export function averageRating(list: { rating: number }[]) {
  return list.length ? list.reduce((s, f) => s + f.rating, 0) / list.length : null
}

/** Resolved reports by this person still waiting for their verdict. */
export const awaitingFeedback = (state: DemoState, userId: string) =>
  state.reports.filter((r) => r.authorId === userId && r.status === "resolved" && !state.feedback.some((f) => f.reportId === r.id && f.userId === userId))

/* ── Media ── */

export interface MediaItem {
  id: string
  src: string
  stage: ReportPhoto["stage"]
  at: string
  byId: string
  report: Report
}

/** Every photo on every report, newest first. */
export const mediaItems = (state: DemoState): MediaItem[] =>
  state.reports
    .flatMap((report) => report.photos.map((p) => ({ id: p.id, src: p.src, stage: p.stage, at: p.at, byId: p.byId, report })))
    .sort((a, b) => b.at.localeCompare(a.at))
