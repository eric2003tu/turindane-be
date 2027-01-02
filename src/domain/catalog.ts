// Ported from the frontend (neighborhood-fe/src/lib/catalog.ts). Keep the two in step.
import { m } from "./text.js"
import type { AdminLevel, AlertSeverity, CategoryId, LeaderLevel, Priority, ReportStatus, Role } from "./types.js"

/* ── Categories ─────────────────────────────────────────────── */

export interface CategoryInfo {
  id: CategoryId
  label: string
  description: string
}

export const CATEGORIES: CategoryInfo[] = [
  { id: "theft", label: m("Theft"), description: m("Stolen property, pickpocketing, snatching") },
  { id: "burglary", label: m("Burglary"), description: m("Break-ins at homes, shops or offices") },
  { id: "assault", label: m("Assault"), description: m("Physical violence or threats") },
  { id: "abuse", label: m("Abuse or violence"), description: m("Domestic or sexual violence, child abuse, exploitation") },
  { id: "suspicious", label: m("Suspicious activity"), description: m("Unusual people, vehicles or behavior") },
  { id: "vandalism", label: m("Vandalism"), description: m("Damage to public or private property") },
  { id: "traffic", label: m("Traffic hazard"), description: m("Dangerous driving, blocked junctions") },
  { id: "road", label: m("Road damage"), description: m("Potholes, broken drains, collapsed sidewalks") },
  { id: "lighting", label: m("Street lighting"), description: m("Broken or missing street lights") },
  { id: "water", label: m("Water & sanitation"), description: m("Leaks, burst pipes, blocked sewage") },
  { id: "fire", label: m("Fire"), description: m("Active fire or fire risk") },
  { id: "medical", label: m("Medical emergency"), description: m("Someone needs urgent medical help") },
  { id: "security", label: m("Security threat"), description: m("Explosives, weapons or armed people") },
  { id: "disaster", label: m("Disaster"), description: m("Floods, landslides, storms or collapsed buildings") },
  { id: "noise", label: m("Noise complaint"), description: m("Persistent disturbance at night") },
  { id: "other", label: m("Other"), description: m("Anything else affecting your neighborhood") },
]

export const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.id, c])) as Record<CategoryId, CategoryInfo>

/** Emergencies: people are told to call 112 first, and a photo is never required. */
export const URGENT_CATEGORIES: CategoryId[] = ["fire", "medical", "assault", "abuse", "security", "disaster"]

/**
 * Reports whose exact place or photos could expose someone: a victim's home, a patient. Their public page
 * names only the sector and district, and shows no photos and no steps.
 */
export const SENSITIVE_CATEGORIES: CategoryId[] = ["theft", "burglary", "assault", "abuse", "suspicious", "medical", "security"]

/**
 * Reports that skip the local leaders, who may know the people involved: they go to the institution trained for
 * them when it has someone on Turindane, else to the nearest leader from the sector up. Only the reporter, the one
 * leader holding one, that institution and administrators see them; they have no public page.
 */
export const PRIVATE_CATEGORIES: CategoryId[] = ["abuse"]

/**
 * Reports a photo is never required for, whatever the settings say: emergencies, and situations where taking
 * one could put the reporter in danger (a burglar, a thief, someone acting suspiciously).
 */
export const PHOTO_OPTIONAL: CategoryId[] = [...new Set([...URGENT_CATEGORIES, ...SENSITIVE_CATEGORIES])]

/** The lowest office a private report may go to: village and cell leaders are the likeliest to know the people. */
export const PRIVATE_FROM_LEVEL: AdminLevel = "sector"

/** Most photos one report can hold. */
export const MAX_REPORT_PHOTOS = 6

/* ── Status & priority ──────────────────────────────────────── */

export const STATUSES: { id: ReportStatus; label: string; description: string }[] = [
  { id: "received", label: m("Received"), description: m("With the local office and the institution in charge") },
  { id: "in_progress", label: m("In progress"), description: m("Someone is working on it") },
  { id: "resolved", label: m("Resolved"), description: m("The issue has been fixed") },
  { id: "closed", label: m("Closed"), description: m("A duplicate, or nothing to act on") },
]

export const STATUS_LABEL = Object.fromEntries(STATUSES.map((s) => [s.id, s.label])) as Record<ReportStatus, string>

export const PRIORITIES: { id: Priority; label: string; description: string }[] = [
  { id: "low", label: m("Low"), description: m("Can wait a few days") },
  { id: "medium", label: m("Medium"), description: m("Should be handled this week") },
  { id: "high", label: m("High"), description: m("Needs attention today") },
  { id: "critical", label: m("Critical"), description: m("Danger to life or property now") },
]

export const PRIORITY_LABEL = Object.fromEntries(PRIORITIES.map((p) => [p.id, p.label])) as Record<Priority, string>

export const PRIORITY_RANK: Record<Priority, number> = { critical: 0, high: 1, medium: 2, low: 3 }

/* ── Roles ──────────────────────────────────────────────────── */

export const ROLES: { id: Role; label: string; home: string; blurb: string }[] = [
  { id: "resident", label: m("Resident"), home: "/dashboard", blurb: m("Report incidents and follow your neighborhood") },
  { id: "leader", label: m("Community leader"), home: "/community-leader", blurb: m("Triage, respond to and escalate local reports") },
  { id: "institution", label: m("Institution"), home: "/institution", blurb: m("Receive routed reports and resolve them") },
  { id: "admin", label: m("Administrator"), home: "/admin", blurb: m("Run the platform, users and analytics") },
]

export const SEVERITY_LABEL: Record<AlertSeverity, string> = {
  critical: m("Critical"),
  warning: m("Warning"),
  info: m("Notice"),
}

export const ROLE_MAP = Object.fromEntries(ROLES.map((r) => [r.id, r])) as Record<Role, (typeof ROLES)[number]>

export const LEADER_LEVEL_LABEL: Record<LeaderLevel, string> = {
  village: m("Village leader"),
  cell: m("Cell leader"),
  sector: m("Sector leader"),
  district: m("District leader"),
  province: m("Province leader"),
  country: m("National leader"),
}

/* ── Levels of local government ─────────────────────────────── */

/** From the office closest to residents up to the national level. */
export const LEVELS: AdminLevel[] = ["village", "cell", "sector", "district", "province", "country"]

export const LEVEL_LABEL: Record<AdminLevel, string> = {
  village: m("Village"),
  cell: m("Cell"),
  sector: m("Sector"),
  district: m("District"),
  province: m("Province"),
  country: m("level|National"),
}

/** The next office up, or undefined at the national level. */
export const levelAbove = (level: AdminLevel): AdminLevel | undefined => LEVELS[LEVELS.indexOf(level) + 1]

export const levelRank = (level: AdminLevel) => LEVELS.indexOf(level)

/* ── Geography (Rwanda) ─────────────────────────────────────── */

export type ProvinceId = "kigali" | "north" | "south" | "east" | "west"

/** The five ids are fixed; everything else about the provinces comes from the database. */
export const PROVINCE_IDS: ProvinceId[] = ["kigali", "north", "south", "east", "west"]

export interface ProvinceInfo {
  id: ProvinceId
  label: string
  districts: string[]
}

export interface SectorGeo {
  name: string
  /** The sector's middle on the map of Rwanda, in the units of lib/geo/map-shapes.ts. */
  at: { x: number; y: number }
  /** A circle of this radius around the middle stays inside the sector. */
  r: number
  cells: Record<string, string[]>
}

/** Rwanda's administrative hierarchy as the app holds it in memory: provinces, districts, sectors, cells, villages. */
export interface Geography {
  provinces: ProvinceInfo[]
  /** Every district's sectors, with their cells and villages. */
  sectors: Record<string, SectorGeo[]>
}

/*
 * The hierarchy lives in the database (Province … Village). The app loads it at startup and calls
 * setGeography(), which fills the lists below in place: every module that imported them, validators
 * included, sees the data without asking for it again.
 */

/** The City of Kigali and the four provinces, with their districts. */
export const PROVINCES: ProvinceInfo[] = []

export const PROVINCE_MAP = {} as Record<ProvinceId, ProvinceInfo>

/** Every sector of every district, with its cells and villages. Sector and cell names repeat across Rwanda, so always look them up by district. */
export const GEOGRAPHY: Record<string, SectorGeo[]> = {}

/** The 30 districts, in province order. */
export const DISTRICTS: string[] = []

export function setGeography(next: Geography): void {
  PROVINCES.splice(0, PROVINCES.length, ...next.provinces)
  for (const id of Object.keys(PROVINCE_MAP)) delete PROVINCE_MAP[id as ProvinceId]
  for (const p of next.provinces) PROVINCE_MAP[p.id] = p
  for (const district of Object.keys(GEOGRAPHY)) delete GEOGRAPHY[district]
  Object.assign(GEOGRAPHY, next.sectors)
  DISTRICTS.splice(0, DISTRICTS.length, ...next.provinces.flatMap((p) => p.districts))
}

/** True once the hierarchy is in memory. */
export const geographyLoaded = () => DISTRICTS.length > 0

export function provinceOf(district: string): ProvinceId {
  return PROVINCES.find((p) => p.districts.includes(district))?.id ?? "kigali"
}

export const sectorOf = (district: string, sector: string): SectorGeo | undefined => GEOGRAPHY[district]?.find((s) => s.name === sector)

export function sectorsOf(district: string): string[] {
  return (GEOGRAPHY[district] ?? []).map((s) => s.name)
}

export function cellsOf(district: string, sector: string): string[] {
  return Object.keys(sectorOf(district, sector)?.cells ?? {})
}

export function villagesOf(district: string, sector: string, cell: string): string[] {
  return sectorOf(district, sector)?.cells[cell] ?? []
}
