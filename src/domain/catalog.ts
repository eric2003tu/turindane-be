// Ported from the frontend (neighborhood-fe/src/lib/catalog.ts). Keep the two in step.
import { m } from "./text.js"
import type { AdminLevel, AlertSeverity, CategoryId, LeaderLevel, Priority, ReportStatus, Role } from "./types.js"

/* ── Categories ─────────────────────────────────────────────── */

/** Where a type is listed in the report form. */
export type CategoryGroup = "safety" | "emergency" | "roads" | "services" | "health" | "government" | "other"

export const CATEGORY_GROUPS: { id: CategoryGroup; label: string }[] = [
  { id: "emergency", label: m("Emergencies") },
  { id: "safety", label: m("Safety and crime") },
  { id: "roads", label: m("Roads and transport") },
  { id: "services", label: m("Water, power and networks") },
  { id: "health", label: m("Health and environment") },
  { id: "government", label: m("Public services") },
  { id: "other", label: m("Something else") },
]

export interface CategoryInfo {
  id: CategoryId
  label: string
  description: string
  group: CategoryGroup
  /** An emergency: people are told to call 112 first, and a photo is never required. */
  urgent?: boolean
  /** Its exact place or photos could expose someone: the public page names only the sector and district. */
  sensitive?: boolean
  /** It skips the local leaders (see PRIVATE_CATEGORIES). Only the app's own types can be private. */
  private?: boolean
  /** Added by an administrator (a ReportType row), with its words in the three languages. */
  custom?: { labelFr: string; labelRw: string; descriptionFr: string; descriptionRw: string; icon: string }
}

/** The app's own types. Administrators add more (ReportType rows): see setCustomTypes. */
export const BUILT_IN_CATEGORIES: readonly CategoryInfo[] = [
  { id: "fire", label: m("Fire"), description: m("Active fire or fire risk"), group: "emergency", urgent: true },
  { id: "medical", label: m("Medical emergency"), description: m("Someone needs urgent medical help"), group: "emergency", urgent: true, sensitive: true },
  { id: "security", label: m("Security threat"), description: m("Explosives, weapons or armed people"), group: "emergency", urgent: true, sensitive: true },
  { id: "disaster", label: m("Disaster"), description: m("Floods, landslides, storms or collapsed buildings"), group: "emergency", urgent: true },
  { id: "theft", label: m("Theft"), description: m("Stolen property, pickpocketing, snatching"), group: "safety", sensitive: true },
  { id: "burglary", label: m("Burglary"), description: m("Break-ins at homes, shops or offices"), group: "safety", sensitive: true },
  { id: "assault", label: m("Assault"), description: m("Physical violence or threats"), group: "safety", urgent: true, sensitive: true },
  { id: "abuse", label: m("Abuse or violence"), description: m("Domestic or sexual violence, child abuse, exploitation"), group: "safety", urgent: true, sensitive: true, private: true },
  { id: "child", label: m("Child protection"), description: m("Child labour, neglect, children living on the street, early marriage"), group: "safety", sensitive: true },
  { id: "suspicious", label: m("Suspicious activity"), description: m("Unusual people, vehicles or behavior"), group: "safety", sensitive: true },
  { id: "vandalism", label: m("Vandalism"), description: m("Damage to public or private property"), group: "safety" },
  { id: "drugs", label: m("Drugs"), description: m("Drug dealing, drug use or illegal alcohol"), group: "safety", sensitive: true },
  { id: "fraud", label: m("Fraud or scam"), description: m("Mobile money scams, fake deals, people pretending to be officials"), group: "safety", sensitive: true },
  { id: "corruption", label: m("Corruption"), description: m("A bribe asked for or paid, a service sold, public money taken"), group: "safety", sensitive: true, private: true },
  { id: "traffic", label: m("Traffic hazard"), description: m("Dangerous driving, blocked junctions"), group: "roads" },
  { id: "road", label: m("Road damage"), description: m("Potholes, broken drains, collapsed sidewalks"), group: "roads" },
  { id: "lighting", label: m("Street lighting"), description: m("Broken or missing street lights"), group: "roads" },
  { id: "transport", label: m("Public transport"), description: m("Buses or motos overcharging, overloading or refusing passengers"), group: "roads" },
  { id: "water", label: m("Water & sanitation"), description: m("Leaks, burst pipes, blocked sewage"), group: "services" },
  { id: "electricity", label: m("Electricity"), description: m("Power cuts, fallen cables, meter and token problems"), group: "services" },
  { id: "telecom", label: m("Phone and internet"), description: m("No network, mobile money or internet problems a provider won't fix"), group: "services" },
  { id: "waste", label: m("Rubbish"), description: m("Rubbish not collected, illegal dumping"), group: "services" },
  { id: "outbreak", label: m("Disease outbreak"), description: m("Several people sick with the same signs: cholera, measles, unusual fevers"), group: "health" },
  { id: "food", label: m("Unsafe food or medicines"), description: m("Spoiled or expired food, fake medicines, unlicensed pharmacies"), group: "health" },
  { id: "noise", label: m("Noise complaint"), description: m("Persistent disturbance at night"), group: "health" },
  { id: "pollution", label: m("Pollution"), description: m("Smoke, waste poured into rivers, burning rubbish, plastic bags"), group: "health" },
  { id: "wetland", label: m("Rivers and wetlands"), description: m("Building or farming in a wetland or on a river bank, blocked channels"), group: "health" },
  { id: "forest", label: m("Trees and forests"), description: m("Illegal tree cutting, charcoal making, damage to forests"), group: "health" },
  { id: "wildlife", label: m("Wild animals"), description: m("Wild animals in homes or fields, poaching"), group: "health" },
  { id: "farming", label: m("Crops and livestock"), description: m("Crop pests and diseases, sick animals, fake seeds or fertiliser"), group: "health" },
  { id: "mining", label: m("Illegal mining"), description: m("Unlicensed mines or quarries, open pits left unsafe"), group: "health" },
  { id: "public-service", label: m("Poor public service"), description: m("An office closed in working hours, a service refused or held back"), group: "government", private: true },
  { id: "school", label: m("Schools"), description: m("Unsafe classrooms, fees that are not allowed, children kept out of school"), group: "government" },
  { id: "identity", label: m("National ID"), description: m("Lost, wrong or late identity cards"), group: "government" },
  { id: "immigration", label: m("Passports and immigration"), description: m("Passport delays, people crossing the border illegally"), group: "government" },
  { id: "insurance", label: m("Health insurance and pensions"), description: m("Mutuelle de santé refused, pension or RAMA problems"), group: "government" },
  { id: "tax", label: m("Tax and receipts"), description: m("A shop that gives no EBM receipt, smuggled goods"), group: "government" },
  { id: "consumer", label: m("Unfair trade"), description: m("Overcharging, false scales, misleading sales"), group: "government" },
  { id: "standards", label: m("Fake or substandard goods"), description: m("Counterfeit products, goods without the S-Mark, poor building materials"), group: "government" },
  { id: "housing", label: m("Unsafe building"), description: m("Cracked or leaning buildings, building without a permit"), group: "government" },
  { id: "land", label: m("Land"), description: m("Land disputes, land taken, title problems"), group: "government" },
  { id: "other", label: m("Other"), description: m("Anything else affecting your neighborhood"), group: "other" },
]

const BUILT_IN_IDS = new Set(BUILT_IN_CATEGORIES.map((c) => c.id))

/** True for one of the app's own types: its words come from the dictionaries, and it cannot be removed. */
export const isBuiltInCategory = (id: string) => BUILT_IN_IDS.has(id)

/*
 * Administrators add types (ReportType rows). The app loads them at startup, and again after each change, and
 * calls setCustomTypes(), which fills the lists below in place: every module that imported them, validators
 * and queries included, sees the new types without asking for them again.
 */

/** Every type, the app's own first. */
export const CATEGORIES: CategoryInfo[] = [...BUILT_IN_CATEGORIES]

export const CATEGORY_MAP: Record<CategoryId, CategoryInfo> = {}

/** Every type's id, for validators. */
export const CATEGORY_IDS: CategoryId[] = []

/** Emergencies: people are told to call 112 first, and a photo is never required. */
export const URGENT_CATEGORIES: CategoryId[] = []

/**
 * Reports whose exact place or photos could expose someone: a victim's home, a patient. Their public page
 * names only the sector and district, and shows no photos and no steps.
 */
export const SENSITIVE_CATEGORIES: CategoryId[] = []

/**
 * Reports that skip the local leaders, who may know the people involved: they go to the institution trained for
 * them when it has someone on Umusanzu Wanjye, else to the nearest leader from the sector up. Only the reporter, the one
 * leader holding one, that institution and administrators see them; they have no public page.
 */
export const PRIVATE_CATEGORIES: CategoryId[] = []

/**
 * Reports a photo is never required for, whatever the settings say: emergencies, and situations where taking
 * one could put the reporter in danger (a burglar, a thief, someone acting suspiciously).
 */
export const PHOTO_OPTIONAL: CategoryId[] = []

/** The lowest office a private report may go to: village and cell leaders are the likeliest to know the people. */
export const PRIVATE_FROM_LEVEL: AdminLevel = "sector"

function fillLists() {
  const ids = (keep: (c: CategoryInfo) => boolean | undefined) => CATEGORIES.filter(keep).map((c) => c.id)
  CATEGORY_IDS.splice(0, CATEGORY_IDS.length, ...ids(() => true))
  URGENT_CATEGORIES.splice(0, URGENT_CATEGORIES.length, ...ids((c) => c.urgent))
  SENSITIVE_CATEGORIES.splice(0, SENSITIVE_CATEGORIES.length, ...ids((c) => c.sensitive))
  PRIVATE_CATEGORIES.splice(0, PRIVATE_CATEGORIES.length, ...ids((c) => c.private))
  PHOTO_OPTIONAL.splice(0, PHOTO_OPTIONAL.length, ...ids((c) => c.urgent || c.sensitive))
  for (const id of Object.keys(CATEGORY_MAP)) delete CATEGORY_MAP[id]
  for (const c of CATEGORIES) CATEGORY_MAP[c.id] = c
}
fillLists()

/** A type an administrator added, as stored. */
export interface CustomTypeRow {
  id: string
  label: string
  labelFr: string
  labelRw: string
  description: string
  descriptionFr: string
  descriptionRw: string
  icon: string
  urgent: boolean
  sensitive: boolean
  group: string
}

const GROUP_IDS = new Set<string>(CATEGORY_GROUPS.map((g) => g.id))

/** Puts the types administrators added after the app's own, in the order given. */
export function setCustomTypes(rows: CustomTypeRow[]): void {
  const custom = rows
    .filter((r) => !BUILT_IN_IDS.has(r.id))
    .map<CategoryInfo>((r) => ({
      id: r.id,
      label: r.label,
      description: r.description,
      group: GROUP_IDS.has(r.group) ? (r.group as CategoryGroup) : "other",
      urgent: r.urgent,
      sensitive: r.sensitive,
      custom: { labelFr: r.labelFr, labelRw: r.labelRw, descriptionFr: r.descriptionFr, descriptionRw: r.descriptionRw, icon: r.icon },
    }))
  CATEGORIES.splice(0, CATEGORIES.length, ...BUILT_IN_CATEGORIES, ...custom)
  fillLists()
}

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
