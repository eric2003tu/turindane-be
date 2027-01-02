// Ported from the frontend (neighborhood-fe/src/lib/types.ts). Keep the two in step.
import type { Text } from "./text.js"

export type Role = "resident" | "leader" | "institution" | "admin"

export type ReportStatus = "received" | "in_progress" | "resolved" | "closed"
export type Priority = "low" | "medium" | "high" | "critical"
export type CategoryId =
  | "theft"
  | "burglary"
  | "assault"
  | "vandalism"
  | "suspicious"
  | "traffic"
  | "road"
  | "lighting"
  | "water"
  | "fire"
  | "medical"
  | "security"
  | "disaster"
  | "noise"
  | "other"
  | "abuse"

/** Levels of local government a report climbs, from the village up to the national level. */
export type AdminLevel = "village" | "cell" | "sector" | "district" | "province" | "country"

/** A community leader leads one administrative unit at one of these levels. */
export type LeaderLevel = AdminLevel

export interface Place {
  district: string
  sector: string
  cell: string
  village: string
}

export interface User {
  id: string
  name: string
  email: string
  phone: string
  role: Role
  place: Place
  joinedAt: string
  status: "active" | "suspended"
  /** Job title: written by hand, demo sample text, or a stored message for generated office holders. */
  title?: Text
  leaderLevel?: LeaderLevel
  institutionId?: string
  bio?: string
  prefs?: NotificationPrefs
  /** Set once the person changes their password; until then the demo password works. */
  password?: string
}

export interface NotificationPrefs {
  areaAlerts: boolean
  reportUpdates: boolean
  comments: boolean
  sms: boolean
  weeklyDigest: boolean
}

export interface Institution {
  id: string
  name: string
  shortName: string
  description: string
  categories: CategoryId[]
  phone: string
  email: string
  address: string
  coverage: string[]
  /** Public path of a cover photo from the photo library. */
  cover?: string
  /** A logo an administrator uploaded (a photo-store reference). Without one the app draws the institution's mark. */
  logo?: string
  /** The staff member who leads the institution on the platform: leaders and administrators reach it through them. */
  leaderId?: string
}

export interface TimelineEvent {
  id: string
  kind: "created" | "status" | "assigned" | "escalated" | "note" | "priority" | "photos" | "followup" | "umuganda" | "feedback"
  label: Text
  byId: string
  at: string
  note?: string
}

export interface Comment {
  id: string
  authorId: string
  body: string
  createdAt: string
  official?: boolean
}

export interface Report {
  id: string
  code: string
  title: string
  description: string
  category: CategoryId
  priority: Priority
  status: ReportStatus
  place: Place
  address: string
  /** Position on the map of Rwanda, in the units of lib/geo/map-shapes.ts. */
  pin: { x: number; y: number }
  authorId: string
  anonymous: boolean
  createdAt: string
  updatedAt: string
  occurredAt: string
  upvotes: string[]
  followers: string[]
  views: number
  /** The level of local government handling the report now. Reports start at the village, or the cell where the village has no leader. */
  level: AdminLevel
  /** The leader of that level for the report's area. */
  leaderId?: string
  institutionId?: string
  /** The institution staff member working on it, once the institution has given it to one person. */
  assigneeId?: string
  flagged?: { reason: string; byId: string; at: string }
  closedReason?: string
  photos: ReportPhoto[]
  timeline: TimelineEvent[]
  comments: Comment[]
  /** Planned as a task for Umuganda, the monthly community work morning. */
  umuganda?: UmugandaTask
  /** When each follower last opened the report, to show what changed since. */
  seenBy?: Record<string, string>
}

/**
 * Umuganda is held on the last Saturday of every month, from 8:00 to 11:00. A leader can put a report
 * on the list for the next one, so neighbours fix it together.
 */
export interface UmugandaTask {
  /** The Saturday, as YYYY-MM-DD. */
  date: string
  byId: string
  at: string
  note?: string
  done?: { at: string; byId: string; note?: string }
}

/**
 * report: sent with the report. update: added later, by the reporter or a responder.
 * after: taken by a responder to show the finished fix.
 */
export type PhotoStage = "report" | "update" | "after"

export interface ReportPhoto {
  id: string
  /** A library path (/photos/…), a "local:<id>" reference to a photo kept in this browser, or a data URL. */
  src: string
  byId: string
  at: string
  stage: PhotoStage
}

export type AlertSeverity = "info" | "warning" | "critical"

export interface Alert {
  id: string
  title: string
  message: string
  severity: AlertSeverity
  area: string
  createdById: string
  createdAt: string
  expiresAt: string
  active: boolean
  pinned?: boolean
  acknowledgedBy: string[]
  guidance?: string[]
  /** Public path of a photo from the photo library. */
  cover?: string
}

export interface Message {
  id: string
  /** User id, or `institution:<id>` for a shared institution inbox. */
  to: string
  fromId: string
  subject: Text
  body: Text
  reportId?: string
  /** Set when an institution asked a leader how far a report has got. */
  followUp?: FollowUp
  createdAt: string
  read: boolean
  replies: { id: string; fromId: string; body: string; createdAt: string }[]
}

/** One office asked for progress on a report. Requests sent together share a batch id. */
export interface FollowUp {
  batch: string
  institutionId: string
  level: AdminLevel
}

export type NotificationKind = "report" | "comment" | "alert" | "message" | "moderation" | "system"

export interface Notification {
  id: string
  userId: string
  /** What the notification is about, for filtering. Older entries have none and count as "report". */
  kind?: NotificationKind
  title: Text
  body: Text
  href: string
  createdAt: string
  read: boolean
}

export interface ModAction {
  id: string
  byId: string
  action:
    | "flag_cleared"
    | "unpublished"
    | "suspended"
    | "reinstated"
    | "warned"
    | "comment_removed"
    | "report_deleted"
    | "photo_removed"
  targetLabel: Text
  targetHref?: string
  reason?: string
  at: string
}

/** A resident's verdict on how a report was handled, or a note about the platform itself. */
export interface Feedback {
  id: string
  userId: string
  /** Missing for feedback about the platform. */
  reportId?: string
  rating: 1 | 2 | 3 | 4 | 5
  /** For a report: whether the problem is really gone. No sends the report back to the office. */
  fixed?: boolean
  comment?: string
  /** For platform feedback. */
  topic?: "idea" | "problem" | "praise"
  at: string
  /** Set when a "not fixed" answer sent the report back. */
  reopened?: boolean
}

export type AuditArea = "auth" | "reports" | "people" | "alerts" | "settings" | "moderation" | "messages" | "feedback" | "system"

/** One change made on the platform, for the administrators' audit log. */
export interface AuditEntry {
  id: string
  actorId: string
  area: AuditArea
  /** What happened, e.g. "Changed the status". Render with tx(). */
  action: Text
  /** What it happened to: a report, a person, a setting. */
  target?: Text
  /** Path on the admin workspace, when the target has a page. */
  href?: string
  detail?: Text
  at: string
}

export interface Settings {
  allowAnonymous: boolean
  /** Residents must attach at least one photo, except for urgent categories. */
  requirePhoto: boolean
  autoRouteToInstitutions: boolean
  smsAlerts: boolean
  emailDigest: boolean
  disabledCategories: CategoryId[]
  /** Minutes a report may wait for its first response before it counts as overdue, by priority. A critical one still waiting then moves up to the next leader. */
  responseCritical: number
  responseHigh: number
  responseMedium: number
  responseLow: number
  /** Days an open report may stay open before it counts as overdue. */
  resolveDays: number
}

export interface DemoState {
  version: number
  /** When the sample data was made, in milliseconds: createSeed() gives the same data again for the same moment. */
  seededAt: number
  currentUserId: string | null
  users: User[]
  institutions: Institution[]
  reports: Report[]
  alerts: Alert[]
  messages: Message[]
  notifications: Notification[]
  modActions: ModAction[]
  feedback: Feedback[]
  audit: AuditEntry[]
  settings: Settings
}
