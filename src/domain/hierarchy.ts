// Ported from the frontend (neighborhood-fe/src/lib/hierarchy.ts). Keep the two in step.
import { cellsOf, DISTRICTS, levelRank, LEVELS, PROVINCE_MAP, provinceOf, sectorsOf, villagesOf, type ProvinceId } from "./catalog.js"
import type { AdminLevel, DemoState, Place, Report, User } from "./types.js"

/**
 * Local government in Rwanda, as the demo uses it: every place sits in a cell, a sector, a district
 * and a province, and each of those units, plus the country, has one leader on the platform.
 */

/** The unit a place belongs to at a level: a cell, sector or district name, a province id, or "rwanda". */
export function unitAt(place: Place, level: AdminLevel): string {
  switch (level) {
    case "village":
      return place.village
    case "cell":
      return place.cell
    case "sector":
      return place.sector
    case "district":
      return place.district
    case "province":
      return provinceOf(place.district)
    case "country":
      return "rwanda"
  }
}

/** True when both places are in the same unit at that level. Cell and sector names repeat across Rwanda, so parents are compared too. */
export function sameUnit(a: Place, b: Place, level: AdminLevel): boolean {
  switch (level) {
    case "village":
      return a.district === b.district && a.sector === b.sector && a.cell === b.cell && a.village === b.village
    case "cell":
      return a.district === b.district && a.sector === b.sector && a.cell === b.cell
    case "sector":
      return a.district === b.district && a.sector === b.sector
    case "district":
      return a.district === b.district
    case "province":
      return provinceOf(a.district) === provinceOf(b.district)
    case "country":
      return true
  }
}

/**
 * An office in stored form, "cell:Kibagabaga", "province:north" or "country:". Messages keep it in a
 * parameter named "office", and tx() shows it as the office's name in the reader's language.
 */
export const officeCode = (place: Place, level: AdminLevel) => `${level}:${level === "country" ? "" : unitAt(place, level)}`

type Translate = (key: string, params?: Record<string, string | number>) => string

/** "Kibagabaga Cell", "Kimironko Sector", "Gasabo District", "City of Kigali" or "National office". */
export function officeName(t: Translate, code: string): string {
  const at = code.indexOf(":")
  const level = code.slice(0, at) as AdminLevel
  const unit = code.slice(at + 1)
  switch (level) {
    case "village":
      return t("{name} Village", { name: unit })
    case "cell":
      return t("{name} Cell", { name: unit })
    case "sector":
      return t("{sector} Sector", { sector: unit })
    case "district":
      return t("{name} District", { name: unit })
    case "province":
      return t(PROVINCE_MAP[unit as ProvinceId]?.label ?? unit)
    default:
      return t("National office")
  }
}

/** The office a leader runs, in stored form. */
export const officeOf = (leader: User) => officeCode(leader.place, leader.leaderLevel ?? "cell")

const unitKey = (place: Place, level: AdminLevel) =>
  level === "village"
    ? `${place.district}/${place.sector}/${place.cell}/${place.village}`
    : level === "cell"
      ? `${place.district}/${place.sector}/${place.cell}`
      : level === "sector"
        ? `${place.district}/${place.sector}`
        : unitAt(place, level)

/** Leaders by the unit they lead, kept per list of users: there are thousands, and tables look one up for every row. */
const leaderIndex = new WeakMap<User[], Map<string, User>>()

/** The active leader of the unit a place is in, at one level. */
export function leaderOf(users: User[], place: Place, level: AdminLevel): User | undefined {
  const leads = (u: User) => u.role === "leader" && u.status === "active" && u.leaderLevel === level && sameUnit(u.place, place, level)
  let index = leaderIndex.get(users)
  if (!index) {
    index = new Map()
    for (const u of users) {
      if (u.role !== "leader" || u.status !== "active" || !u.leaderLevel) continue
      const key = `${u.leaderLevel}:${unitKey(u.place, u.leaderLevel)}`
      if (!index.has(key)) index.set(key, u)
    }
    leaderIndex.set(users, index)
  }
  const found = index.get(`${level}:${unitKey(place, level)}`)
  // An account changed since the list was indexed, in the middle of an action: look through it again.
  return found && leads(found) ? found : users.find(leads)
}

/** The offices responsible for a place, from its cell up to the national level. */
export function chainFor(users: User[], place: Place) {
  return LEVELS.map((level) => ({ level, code: officeCode(place, level), leader: leaderOf(users, place, level) }))
}

/** True when the place is inside the area a leader is responsible for. */
export const covers = (leader: User, place: Place) => !!leader.leaderLevel && sameUnit(leader.place, place, leader.leaderLevel)

/** A unit as an alert names its area: "Kimironko, Gasabo", "Gasabo district", "Northern Province" or "Rwanda". */
export function alertArea(place: Place, level: AdminLevel): string {
  switch (level) {
    case "village":
      return `${place.village} village, ${place.cell} cell, ${place.sector}, ${place.district}`
    case "cell":
      return `${place.cell}, ${place.sector}, ${place.district}`
    case "sector":
      return `${place.sector}, ${place.district}`
    case "district":
      return `${place.district} district`
    case "province":
      return PROVINCE_MAP[provinceOf(place.district)].label
    case "country":
      return "Rwanda"
  }
}

/** "Kibagabaga cell" or "Akagari ka Kibagabaga": the part of an area that names a cell. */
const CELL_PART = /^(?:akagari\s+ka\s+(.+)|(.+?)\s+cell)$/i

/** "Akintwari village" or "Umudugudu wa Akintwari": the part of an area that names a village. */
const VILLAGE_PART = /^(?:umudugudu\s+wa\s+(.+)|(.+?)\s+village)$/i

/**
 * Reads an alert's area as people write it ("Kibagabaga cell, Kimironko", "Kimironko, Gasabo", "Musanze
 * district", "City of Kigali", "Rwanda") and answers whether a place is in it. Sector names repeat, so a
 * district in the text counts; a cell is named with the word "cell", since cell names repeat sector names.
 */
export function areaMatcher(area: string): (p: Place) => boolean {
  const plain = (s: string) => ` ${s.toLowerCase().replace(/[^\p{L}]+/gu, " ").trim()} `
  const parts = area.split(",").map((s) => s.trim())
  const named = (pattern: RegExp) => {
    const part = parts.find((s) => pattern.test(s))
    const found = part ? pattern.exec(part) : null
    return { part, name: found ? plain(found[1] ?? found[2]) : undefined }
  }
  const cell = named(CELL_PART)
  const village = named(VILLAGE_PART)
  const text = plain(parts.filter((s) => s !== cell.part && s !== village.part).join(" "))
  const names = (name: string) => text.includes(plain(name))
  if (names("Rwanda")) return () => true
  const districts = DISTRICTS.filter(names)
  if (names("district") || names("akarere")) return (p) => districts.includes(p.district)
  const provinces = Object.values(PROVINCE_MAP).filter((p) => names(p.label) || (p.id === "kigali" && names("Kigali") && districts.length === 0))
  if (provinces.length) return (p) => provinces.some((x) => x.districts.includes(p.district))
  const only = districts.length === 1 && plain(districts[0]) === text ? districts[0] : undefined
  const inSector = (p: Place) => p.district === only || (names(p.sector) && (districts.length === 0 || districts.includes(p.district)))
  const inCell = cell.name ? (p: Place) => plain(p.cell) === cell.name && inSector(p) : inSector
  return village.name ? (p) => plain(p.village) === village.name && inCell(p) : inCell
}

/** Every report in a leader's area, whatever level is handling it. */
export const reportsInArea = (state: DemoState, leader: User) => state.reports.filter((r) => covers(leader, r.place))

/** Reports a leader's own office is handling. */
export const handledBy = (leader: User) => (r: Report) => r.level === leader.leaderLevel && covers(leader, r.place)

/** Open reports waiting on a leader: nobody has started work, and no institution has them. */
export const awaitingLeader = (r: Report) => r.status === "received" && !r.institutionId

/** The level one step below a leader, which their dashboard breaks the area down by. A village has nothing below it: its own. */
export function childLevel(level: AdminLevel): AdminLevel {
  return LEVELS[Math.max(levelRank(level) - 1, 0)]
}

/** The unit a report falls in one level below the leader: a village, cell, sector, district or province. */
export function childUnit(level: AdminLevel, place: Place): string {
  return unitAt(place, childLevel(level))
}

/** Follow-up requests on a report, newest batch first, each with the offices asked. */
export function followUpsFor(state: DemoState, reportId: string) {
  const asked = state.messages.filter((m) => m.reportId === reportId && m.followUp)
  const batches = new Map<string, typeof asked>()
  for (const m of asked) batches.set(m.followUp!.batch, [...(batches.get(m.followUp!.batch) ?? []), m])
  return [...batches.values()]
    .map((messages) => ({
      batch: messages[0].followUp!.batch,
      institutionId: messages[0].followUp!.institutionId,
      fromId: messages[0].fromId,
      body: messages[0].body,
      at: messages[0].createdAt,
      messages: [...messages].sort((a, b) => levelRank(a.followUp!.level) - levelRank(b.followUp!.level)),
    }))
    .sort((a, b) => b.at.localeCompare(a.at))
}

/** True once the leader asked has written back at least once. */
export const answered = (m: { to: string; replies: { fromId: string }[] }) => m.replies.some((r) => r.fromId === m.to)

/** Requests for progress sent to a leader that they have not answered yet. */
export const openRequestsFor = (state: DemoState, leaderId: string) =>
  state.messages.filter((m) => m.to === leaderId && m.followUp && !answered(m)).sort((a, b) => b.createdAt.localeCompare(a.createdAt))

/* ── Areas: a province, a district, a sector or a cell ──────── */

/** A place to look at, from the whole country down to one cell. Each part is set only with the ones above it. */
export interface AreaPath {
  province?: ProvinceId
  district?: string
  sector?: string
  cell?: string
}

/** The level of the unit an area path points at. */
export const areaLevel = (a: AreaPath): AdminLevel =>
  a.cell ? "cell" : a.sector ? "sector" : a.district ? "district" : a.province ? "province" : "country"

/** True when the place is inside the area. */
export const inArea = (a: AreaPath) => (p: Place) =>
  (!a.province || provinceOf(p.district) === a.province) &&
  (!a.district || p.district === a.district) &&
  (!a.sector || p.sector === a.sector) &&
  (!a.cell || p.cell === a.cell)

/** The area in link form: "kigali/Gasabo/Kimironko/Kibagabaga". */
export const areaParam = (a: AreaPath) => [a.province, a.district, a.sector, a.cell].filter(Boolean).join("/")

/** Reads an area from its link form, keeping only the parts that exist. */
export function parseArea(value: string | null | undefined): AreaPath {
  const [province, district, sector, cell] = (value ?? "").split("/")
  if (!province || !(province in PROVINCE_MAP)) return {}
  const id = province as ProvinceId
  if (!district || !PROVINCE_MAP[id].districts.includes(district)) return { province: id }
  if (!sector || !sectorsOf(district).includes(sector)) return { province: id, district }
  if (!cell || !cellsOf(district, sector).includes(cell)) return { province: id, district, sector }
  return { province: id, district, sector, cell }
}

/** A place inside the area, so the leaders of the offices over it can be looked up. */
export function areaPlace(a: AreaPath): Place {
  const district = a.district ?? (a.province && PROVINCE_MAP[a.province].districts[0]) ?? DISTRICTS[0]
  const sector = a.sector ?? sectorsOf(district)[0]
  const cell = a.cell ?? cellsOf(district, sector)[0]
  return { district, sector, cell, village: villagesOf(district, sector, cell)[0] ?? "" }
}

/** The office code of the unit an area points at, for officeName(). */
export const areaOffice = (a: AreaPath) => officeCode(areaPlace(a), areaLevel(a))

/** The units one level inside an area: provinces, districts, sectors, cells or villages. `next` goes one level deeper; villages are the end. */
export function areaChildren(a: AreaPath): { key: string; name: string; level: AdminLevel | "village"; next?: AreaPath }[] {
  if (!a.province) return Object.values(PROVINCE_MAP).map((p) => ({ key: p.id, name: p.label, level: "province", next: { province: p.id } }))
  if (!a.district)
    return PROVINCE_MAP[a.province].districts.map((d) => ({ key: d, name: d, level: "district", next: { province: a.province, district: d } }))
  if (!a.sector) return sectorsOf(a.district).map((s) => ({ key: s, name: s, level: "sector", next: { ...a, sector: s } }))
  if (!a.cell) return cellsOf(a.district, a.sector).map((c) => ({ key: c, name: c, level: "cell", next: { ...a, cell: c } }))
  return villagesOf(a.district, a.sector, a.cell).map((v) => ({ key: v, name: v, level: "village" }))
}

/** The unit a place falls in one level inside an area, matching areaChildren() keys. */
export function childOfArea(a: AreaPath, p: Place): string {
  if (!a.province) return provinceOf(p.district)
  if (!a.district) return p.district
  if (!a.sector) return p.sector
  if (!a.cell) return p.cell
  return p.village
}

/** The areas from the whole country down to this one, for breadcrumbs. */
export function areaTrail(a: AreaPath): AreaPath[] {
  const trail: AreaPath[] = [{}]
  if (a.province) trail.push({ province: a.province })
  if (a.district) trail.push({ province: a.province, district: a.district })
  if (a.sector) trail.push({ province: a.province, district: a.district, sector: a.sector })
  if (a.cell) trail.push({ ...a })
  return trail
}

