// Ported from the frontend (neighborhood-fe/src/lib/demo-data.ts). Keep the two in step.
import { m, msg, sample, type Text } from "../domain/text.js"
import { CATEGORIES, cellsOf, DISTRICTS, GEOGRAPHY, LEVELS, PROVINCE_MAP, PROVINCES, ROLE_MAP, sectorOf, villagesOf } from "../domain/catalog.js"
import { chainFor, leaderOf, officeCode, sameUnit } from "../domain/hierarchy.js"
import type {
  AdminLevel,
  Alert,
  AuditEntry,
  CategoryId,
  Comment,
  DemoState,
  Feedback,
  Institution,
  Message,
  ModAction,
  Notification,
  Place,
  PhotoStage,
  Priority,
  Report,
  ReportPhoto,
  ReportStatus,
  TimelineEvent,
  User,
} from "../domain/types.js"
import { PHOTOS, type PhotoKey } from "./photos.js"
import { isoDay, lastSaturday, nextUmuganda } from "../domain/rwanda.js"
import { periodSummary, reportHref, resolvedAt } from "../domain/selectors.js"

/**
 * Everything the app shows comes from here: an office with a leader in every cell, sector, district and
 * province of Rwanda, and reports from all of them. There is no backend. The same moment always gives the
 * same data, so the store (src/lib/store.tsx) rebuilds it on each visit and only keeps what changed since.
 */

export const DEMO_VERSION = 18
export const DEMO_PASSWORD = "demo1234"

/** The audit log keeps this many entries; the oldest drop off. */
export const AUDIT_LIMIT = 2500

/* ── Time helpers: seed dates are relative to the moment of seeding ── */

const HOUR = 3_600_000
let anchor = Date.now()
const ago = (hours: number) => new Date(anchor - hours * HOUR).toISOString()
const later = (hours: number) => new Date(anchor + hours * HOUR).toISOString()

/** Small deterministic PRNG so the generated history is identical on every reset. */
function prng(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function hash(text: string) {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}

/** Kigali's districts, read when the seed runs: the hierarchy is loaded by then. */
const kigali = () => PROVINCE_MAP.kigali.districts

/** A place in the sample data. Sectors in Kigali are found by name; elsewhere the district is given, because names repeat. */
function place(sector: string, cell: string, village: string, district = kigali().find((d) => sectorOf(d, sector)) ?? kigali()[0]): Place {
  return { district, sector, cell, village }
}

/** A spot on the map inside the place's sector, always the same one for the same seed. */
export function pinFor(p: Place, seed: string) {
  const geo = sectorOf(p.district, p.sector)
  if (!geo) return { x: 0, y: 0 }
  const h = hash(seed)
  const angle = ((h % 3600) / 3600) * 2 * Math.PI
  const distance = Math.sqrt(((h >>> 12) % 1000) / 1000) * geo.r * 0.95
  return { x: Math.round(geo.at.x + Math.cos(angle) * distance), y: Math.round(geo.at.y + Math.sin(angle) * distance) }
}

/** A made-up phone number: no network in Rwanda uses 0700. */
const phoneOf = (id: string) => `+250 700 ${(hash(id) % 1_000_000).toString().padStart(6, "0").replace(/(...)(...)/, "$1 $2")}`

const crowd = (n: number, prefix = "n") => Array.from({ length: n }, (_, i) => `${prefix}_${i}`)

/* ── People ─────────────────────────────────────────────────── */

function slug(text: string) {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "")
}

function buildUsers(): User[] {
  const u = (
    id: string,
    name: string,
    role: User["role"],
    p: Place,
    joinedDaysAgo: number,
    extra: Partial<User> = {},
  ): User => ({
    id,
    name,
    email: `${slug(name.split(" ")[0])}@demo.rw`,
    phone: phoneOf(id),
    role,
    place: p,
    joinedAt: ago(joinedDaysAgo * 24),
    status: "active",
    ...extra,
  })

  const named = [
    u("u_aline", "Aline Uwase", "resident", place("Kimironko", "Kibagabaga", "Akintwari"), 210, {
      bio: sample("Teacher at the local primary school. Mother of two."),
    }),
    u("u_bosco", "Jean Bosco Habimana", "leader", place("Kimironko", "Kibagabaga", "Akintwari"), 640, {
      email: "bosco@demo.rw",
      leaderLevel: "sector",
      title: sample("Executive Secretary, Kimironko Sector"),
    }),
    u("u_grace", "Grace Mukamana", "admin", place("Kacyiru", "Kamatamu", "Amajyambere"), 400, {
      title: sample("Trust & Safety Administrator"),
    }),
    u("u_patrick", "Patrick Nshimiyimana", "institution", place("Remera", "Rukiri II", "Amahoro"), 300, {
      institutionId: "inst_rib",
      title: sample("Duty Officer"),
    }),
    u("u_diane", "Diane Ingabire", "admin", place("Kimihurura", "Rugando", "Gasasa"), 720, {
      title: sample("Platform Administrator"),
    }),
    // Leaders above and below Jean Bosco, so each level has a demo account whose area holds his.
    u("u_felicien", "Félicien Bizimana", "leader", place("Kimironko", "Kibagabaga", "Akintwari"), 300, {
      email: "felicien@demo.rw",
      leaderLevel: "village",
      title: msg("Leader in {office}", { office: "village:Akintwari" }),
    }),
    u("u_pacifique", "Pacifique Nsengimana", "leader", place("Kimironko", "Kibagabaga", "Karisimbi"), 350, {
      leaderLevel: "cell",
      title: msg("Executive Secretary, {office}", { office: "cell:Kibagabaga" }),
    }),
    u("u_christine", "Christine Kayitesi", "leader", place("Kacyiru", "Kamutwa", "Urwibutso"), 820, {
      leaderLevel: "district",
      title: msg("Mayor, {office}", { office: "district:Gasabo" }),
    }),
    u("u_gilbert", "Gilbert Rukundo", "leader", place("Nyarugenge", "Kiyovu", "Ishema"), 900, {
      leaderLevel: "province",
      title: msg("Mayor, {office}", { office: "province:kigali" }),
    }),
    u("u_angelique", "Angélique Mukabalisa", "leader", place("Kimihurura", "Rugando", "Marembo"), 1100, {
      email: "angelique@demo.rw",
      leaderLevel: "country",
      title: sample("National Coordinator for Community Safety"),
    }),
    u("u_chantal", "Chantal Uwamahoro", "leader", place("Remera", "Rukiri II", "Amahoro"), 520, {
      leaderLevel: "sector",
      title: sample("Executive Secretary, Remera Sector"),
    }),
    u("u_emmanuel", "Emmanuel Twagirimana", "leader", place("Nyamirambo", "Rugarama", "Munanira"), 380, {
      leaderLevel: "sector",
      title: sample("Executive Secretary, Nyamirambo Sector"),
    }),
    u("u_jeanne", "Jeanne Mukamurenzi", "leader", place("Kacyiru", "Kamutwa", "Urwibutso"), 450, {
      leaderLevel: "sector",
      title: sample("Executive Secretary, Kacyiru Sector"),
    }),
    u("u_vestine", "Vestine Mukarugwiza", "leader", place("Niboye", "Niboye", "Kiruhura"), 410, {
      leaderLevel: "sector",
      title: sample("Executive Secretary, Niboye Sector"),
    }),
    u("u_alice", "Alice Mukandayisenga", "institution", place("Nyarugenge", "Kiyovu", "Ishema"), 260, {
      institutionId: "inst_rtda",
      title: sample("Roads Engineer"),
    }),
    u("u_fabrice", "Fabrice Niyonzima", "institution", place("Gikondo", "Kinunga", "Kigugu I"), 190, {
      institutionId: "inst_reg",
      title: sample("Field Supervisor"),
    }),
    u("u_innocent", "Innocent Hakizimana", "institution", place("Remera", "Nyabisindu", "Kagara"), 150, {
      institutionId: "inst_rnp",
      title: sample("Community Liaison Officer"),
    }),
    u("u_clarisse", "Clarisse Uwera", "institution", place("Muhima", "Tetero", "Intiganda"), 230, {
      institutionId: "inst_wasac",
      title: sample("Network Supervisor"),
    }),
    u("u_daniel", "Daniel Ntwari", "institution", place("Kacyiru", "Kamatamu", "Urugwiro"), 310, {
      institutionId: "inst_fire",
      title: sample("Station Commander"),
    }),
    u("u_solange", "Solange Ishimwe", "institution", place("Nyarugenge", "Biryogo", "Gabiro"), 170, {
      institutionId: "inst_minisante",
      title: sample("Dispatch Coordinator"),
    }),
    u("u_didier", "Didier Kwizera", "institution", place("Kimihurura", "Rugando", "Marembo"), 280, {
      institutionId: "inst_minadef",
      title: sample("Liaison Officer"),
    }),
    u("u_esperance", "Espérance Mukandoli", "institution", place("Kacyiru", "Kamatamu", "Amajyambere"), 210, {
      institutionId: "inst_minema",
      title: sample("Disaster Response Officer"),
    }),
    u("u_theoneste", "Théoneste Byiringiro", "institution", place("Kacyiru", "Kamutwa", "Urwibutso"), 160, {
      institutionId: "inst_rema",
      title: sample("Environmental Inspector"),
    }),
    // A second team member at five institutions, so reports can be shared out.
    u("u_jado", "Jean de Dieu Ndayishimiye", "institution", place("Remera", "Rukiri II", "Amahoro"), 120, { institutionId: "inst_rib", title: sample("Investigator") }),
    u("u_fiston", "Fiston Mugabo", "institution", place("Remera", "Nyabisindu", "Kagara"), 95, { institutionId: "inst_rnp", title: sample("Patrol Officer") }),
    u("u_liliane", "Liliane Umutoni", "institution", place("Gikondo", "Kinunga", "Kigugu I"), 140, { institutionId: "inst_reg", title: sample("Line Technician") }),
    u("u_honore", "Honoré Nshuti", "institution", place("Muhima", "Tetero", "Intiganda"), 110, { institutionId: "inst_wasac", title: sample("Field Technician") }),
    u("u_vedaste", "Védaste Habimana", "institution", place("Nyarugenge", "Kiyovu", "Ishema"), 80, { institutionId: "inst_rtda", title: sample("Site Engineer") }),
    u("u_olivier", "Olivier Mugisha", "resident", place("Kimironko", "Bibare", "Inyange"), 95),
    u("u_kevin", "Kevin Iradukunda", "resident", place("Kimironko", "Kibagabaga", "Karisimbi"), 60),
    u("u_claudine", "Claudine Mukeshimana", "resident", place("Remera", "Rukiri I", "Ubumwe"), 330),
    u("u_yvonne", "Yvonne Umutoni", "resident", place("Kacyiru", "Kamatamu", "Urugwiro"), 140),
    u("u_samuel", "Samuel Nkurunziza", "resident", place("Nyamirambo", "Rugarama", "Munanira"), 280),
    u("u_esther", "Esther Nyirahabimana", "resident", place("Gikondo", "Kinunga", "Kigugu I"), 75),
    u("u_sandrine", "Sandrine Uwimana", "resident", place("Niboye", "Gatare", "Rurembo"), 45),
    u("u_josiane", "Josiane Mutoni", "resident", place("Kimihurura", "Kamukina", "Isano"), 120),
    u("u_thierry", "Thierry Habineza", "resident", place("Kimisagara", "Kimisagara", "Kove"), 30, { status: "suspended" }),
    u("u_aimable", "Aimable Habumuremyi", "resident", place("Muhoza", "Ruhengeri", "Susa", "Musanze"), 160),
    u("u_nadine", "Nadine Umubyeyi", "resident", place("Ngoma", "Matyazo", "Kabeza", "Huye"), 90),
    u("u_joel", "Joel Manzi", "resident", place("Gisenyi", "Nengo", "Kivu", "Rubavu"), 130),
    u("u_ange", "Ange Uwineza", "resident", place("Nyamata", "Maranyundo", "Rugarama", "Bugesera"), 55),
  ]
  const taken = new Set(named.map((n) => n.name))
  return [...named, ...officeHolders(named, taken), ...residentsOfEverySector(taken)]
}

const FIRST_NAMES = [
  "Alphonse", "Annonciata", "Béatha", "Célestin", "Clémentine", "Consolée", "Damascène", "Delphine", "Donatha", "Émile",
  "Épiphanie", "Faustin", "Félicien", "Gaspard", "Germaine", "Immaculée", "Janvier", "Joseph", "Laurent", "Libérata",
  "Marcel", "Modeste", "Narcisse", "Odile", "Pascal", "Placide", "Prudence", "Régine", "Séraphine", "Silas",
  "Théogène", "Valens", "Vénantie", "Viateur", "Xavier", "Benoît", "Honorine", "Jacqueline", "Evode", "Florence",
  "Adeline", "Agnès", "Alexis", "Antoinette", "Assumpta", "Augustin", "Aurore", "Bernadette", "Callixte", "Cécile",
  "Christophe", "Claver", "Dative", "Denise", "Dieudonné", "Domitille", "Édouard", "Élie", "Emerance", "Étienne",
  "Eugénie", "Félicité", "Ferdinand", "François", "Geneviève", "Gérard", "Godelieve", "Hilarie", "Ignace", "Irène",
  "Jean Paul", "Judith", "Léonard", "Léontine", "Ladislas", "Marie Claire", "Mathias", "Philomène", "Pierre", "Vincent",
]
const SURNAMES = [
  "Bizimana", "Gasana", "Habiyaremye", "Hategekimana", "Kamanzi", "Kayiranga", "Mbonigaba", "Mugabo", "Munyaneza", "Murekatete",
  "Mutabazi", "Ndagijimana", "Niyibizi", "Niyonsaba", "Nkundabagenzi", "Nsabimana", "Nsengiyumva", "Nyiraneza", "Rugamba", "Sibomana",
  "Twizeyimana", "Umuhoza", "Uwamariya", "Uwizeye", "Nzeyimana", "Bimenyimana", "Musabyimana", "Niyigena", "Kabera", "Mukankusi", "Ntirenganya",
  "Habarurema", "Hagenimana", "Harerimana", "Iradukunda", "Ishimwe", "Kagabo", "Karangwa", "Kayumba", "Manirakiza", "Mukamana",
  "Mukarwego", "Munyakazi", "Musoni", "Mutesi", "Ndayambaje", "Ngabonziza", "Ngendahimana", "Niyomugabo", "Nizeyimana", "Nkurikiyimana",
  "Nshimiyimana", "Ntakirutimana", "Nyirabagenzi", "Rutayisire", "Rwigema", "Semana", "Tuyisenge", "Uwimbabazi", "Uwitonze", "Zirimwabagabo",
]

/** A place inside a district, sector or cell: its first sector, cell and village. */
function placeIn(district: string, sector?: string, cell?: string): Place {
  const s = GEOGRAPHY[district].find((x) => x.name === sector) ?? GEOGRAPHY[district][0]
  const c = cell ?? Object.keys(s.cells)[0]
  return { district, sector: s.name, cell: c, village: s.cells[c][0] }
}

/** Every office in the country, from the provinces down to the cells. */
function units(): { level: AdminLevel; place: Place }[] {
  const list: { level: AdminLevel; place: Place }[] = []
  for (const province of PROVINCES) {
    list.push({ level: "province", place: placeIn(province.districts[0]) })
  }
  for (const district of DISTRICTS) {
    list.push({ level: "district", place: placeIn(district) })
    for (const sector of GEOGRAPHY[district]) {
      list.push({ level: "sector", place: placeIn(district, sector.name) })
      for (const cell of Object.keys(sector.cells)) list.push({ level: "cell", place: placeIn(district, sector.name, cell) })
    }
  }
  return list
}

/** A name nobody in the sample data has yet. 80 first names and 61 surnames never line up twice before 4,880 people. */
function newName(taken: Set<string>): string {
  for (let i = taken.size; ; i++) {
    const name = `${FIRST_NAMES[i % FIRST_NAMES.length]} ${SURNAMES[(i * 7 + 3) % SURNAMES.length]}`
    if (taken.has(name)) continue
    taken.add(name)
    return name
  }
}

/** A resident in each of the 416 sectors, so every part of the country has people reporting from it. */
function residentsOfEverySector(taken: Set<string>): User[] {
  return DISTRICTS.flatMap((district) =>
    GEOGRAPHY[district].map((sector): User => {
      const id = `u_res_${slug(district)}_${slug(sector.name)}`
      const h = hash(id)
      const cells = Object.keys(sector.cells)
      const cell = cells[h % cells.length]
      const villages = sector.cells[cell]
      const name = newName(taken)
      return {
        id,
        name,
        email: `${name.split(" ").map(slug).join(".")}@demo.rw`,
        phone: phoneOf(id),
        role: "resident",
        place: { district, sector: sector.name, cell, village: villages[(h >>> 8) % villages.length] },
        joinedAt: ago((12 + (h % 600)) * 24),
        status: "active",
      }
    }),
  )
}

/** A leader for every unit that has no named demo leader, so every report has someone at each level. */
function officeHolders(named: User[], taken: Set<string>): User[] {
  return units()
    .filter(({ level, place }) => !leaderOf(named, place, level))
    .map(({ level, place }) => {
      const code = officeCode(place, level)
      const unit = code.slice(code.indexOf(":") + 1)
      // Sector and cell names repeat across the country, so ids and addresses carry the district too.
      const path = level === "cell" ? [place.district, place.sector, unit] : level === "sector" ? [place.district, unit] : [unit]
      const id = `u_${[level, ...path.map(slug)].join("_")}`
      const title =
        level === "province"
          ? unit === "kigali"
            ? msg("Mayor, {office}", { office: code })
            : msg("Governor, {office}", { office: code })
          : level === "district"
            ? msg("Mayor, {office}", { office: code })
            : msg("Executive Secretary, {office}", { office: code })
      return {
        id,
        name: newName(taken),
        email: `${[level, ...path.map(slug)].join(".")}@demo.rw`,
        phone: phoneOf(id),
        role: "leader",
        place,
        joinedAt: ago((200 + (hash(id) % 900)) * 24),
        status: "active",
        leaderLevel: level,
        title,
      } satisfies User
    })
}

/** The account each role signs in with from the demo picker. */
export const DEMO_ACCOUNTS: Record<User["role"], string> = {
  resident: "u_aline",
  leader: "u_bosco",
  institution: "u_patrick",
  admin: "u_diane",
}

/** A second administrator, who deals with flagged reports. */
export const DEMO_SAFETY_ADMIN = "u_grace"

/** A demo leader at every level. Their areas nest: Kibagabaga cell is in Kimironko sector, in Gasabo, in Kigali. */
export const DEMO_LEADERS: Record<AdminLevel, string> = {
  village: "u_felicien",
  cell: "u_pacifique",
  sector: "u_bosco",
  district: "u_christine",
  province: "u_gilbert",
  country: "u_angelique",
}

/** The demo account that leads each institution, in the order the institutions are listed. */
export const DEMO_INSTITUTION_ACCOUNTS: Record<string, string> = {
  inst_rnp: "u_innocent",
  inst_rib: "u_patrick",
  inst_minadef: "u_didier",
  inst_minema: "u_esperance",
  inst_minisante: "u_solange",
  inst_reg: "u_fabrice",
  inst_wasac: "u_clarisse",
  inst_rtda: "u_alice",
  inst_fire: "u_daniel",
  inst_rema: "u_theoneste",
}

/** The account to sign in with for an institution: its leader, else its demo account, else anyone active on its team. */
export function institutionAccount(users: User[], inst: Institution): string | undefined {
  const team = users.filter((u) => u.institutionId === inst.id && u.status === "active")
  return (team.find((u) => u.id === inst.leaderId) ?? team.find((u) => u.id === DEMO_INSTITUTION_ACCOUNTS[inst.id]) ?? team[0])?.id
}

/**
 * Rwandan public institutions, each in charge of some report categories everywhere in the country.
 * The phone numbers are public short codes; an empty one means the demo lists no number. E-mail addresses are demo addresses.
 */
export const INSTITUTIONS: Institution[] = [
  {
    id: "inst_rnp",
    name: "Rwanda National Police",
    shortName: "RNP",
    description: m("Patrols, public order, traffic safety and damage to property."),
    categories: ["suspicious", "traffic", "vandalism", "drugs"],
    phone: "112",
    cover: "/photos/police-car.jpg",
    email: "rnp@demo.rw",
    address: "Kigali",
    website: "https://www.police.gov.rw",
    coverage: DISTRICTS,
  },
  {
    id: "inst_rib",
    name: "Rwanda Investigation Bureau",
    shortName: "RIB",
    description: m("Investigates theft, burglary, assault and other crimes."),
    categories: ["theft", "burglary", "assault", "fraud"],
    phone: "166",
    cover: "/photos/night-city.jpg",
    email: "rib@demo.rw",
    address: "Kigali",
    website: "https://www.rib.gov.rw",
    coverage: DISTRICTS,
  },
  {
    id: "inst_minadef",
    name: "Ministry of Defence",
    shortName: "MINADEF",
    description: m("Explosives, weapons and armed threats, with the Rwanda Defence Force."),
    categories: ["security"],
    phone: "",
    cover: "/photos/kigali-hills.jpg",
    email: "minadef@demo.rw",
    address: "Kigali",
    website: "https://www.mod.gov.rw",
    coverage: DISTRICTS,
  },
  {
    id: "inst_minema",
    name: "Ministry in charge of Emergency Management",
    shortName: "MINEMA",
    description: m("Disaster response: floods, landslides, storms and collapsed buildings."),
    categories: ["disaster"],
    phone: "",
    cover: "/photos/flooded-road.jpg",
    email: "minema@demo.rw",
    address: "Kigali",
    website: "https://www.minema.gov.rw",
    coverage: DISTRICTS,
  },
  {
    id: "inst_minisante",
    name: "Ministry of Health",
    shortName: "MINISANTE",
    description: m("Ambulance dispatch and urgent medical response."),
    categories: ["medical"],
    phone: "912",
    cover: "/photos/reports/city-ambulance.jpg",
    email: "minisante@demo.rw",
    address: "Kigali",
    website: "https://www.moh.gov.rw",
    coverage: DISTRICTS,
  },
  {
    id: "inst_reg",
    name: "Rwanda Energy Group",
    shortName: "REG",
    description: m("Street lighting, fallen cables and electrical hazards."),
    categories: ["lighting", "electricity"],
    phone: "2727",
    cover: "/photos/utility-crew.jpg",
    email: "reg@demo.rw",
    address: "Kigali",
    website: "https://www.reg.rw",
    coverage: DISTRICTS,
  },
  {
    id: "inst_wasac",
    name: "Water and Sanitation Corporation",
    shortName: "WASAC",
    description: m("Water leaks, burst pipes, sewage and sanitation."),
    categories: ["water"],
    phone: "",
    cover: "/photos/clean-water.jpg",
    email: "wasac@demo.rw",
    address: "Kigali",
    website: "https://www.wasac.rw",
    coverage: DISTRICTS,
  },
  {
    id: "inst_rtda",
    name: "Rwanda Transport Development Agency",
    shortName: "RTDA",
    description: m("Roads, bridges and road drainage."),
    categories: ["road"],
    phone: "",
    cover: "/photos/road-crew.jpg",
    email: "rtda@demo.rw",
    address: "Kigali",
    website: "https://www.rtda.gov.rw",
    coverage: DISTRICTS,
  },
  {
    id: "inst_fire",
    name: "Fire and Rescue Brigade (RNP)",
    shortName: "Fire Brigade",
    description: m("Fires, rescues and hazardous materials."),
    categories: ["fire"],
    phone: "111",
    cover: "/photos/reports/bush-fire.jpg",
    email: "fire.rescue@demo.rw",
    address: "Kigali",
    website: "https://www.police.gov.rw",
    coverage: DISTRICTS,
  },
  {
    id: "inst_rema",
    name: "Rwanda Environment Management Authority",
    shortName: "REMA",
    description: m("Noise and other pollution, and harm to the environment."),
    categories: ["noise", "pollution"],
    phone: "",
    cover: "/photos/umuganda-wetland.jpg",
    email: "rema@demo.rw",
    address: "Kigali",
    website: "https://www.rema.gov.rw",
    coverage: DISTRICTS,
  },
  {
    id: "inst_isange",
    name: "Isange One Stop Centre",
    shortName: "Isange",
    description: m("Free medical care, counselling and legal help for survivors of gender-based violence and child abuse, in hospitals across the country."),
    categories: ["abuse"],
    phone: "3029",
    email: "isange@example.com",
    address: "Kigali",
    coverage: DISTRICTS,
  },
  {
    id: "inst_ombudsman",
    name: "Office of the Ombudsman",
    shortName: "Ombudsman",
    description: m("Fights corruption and injustice in public and private offices."),
    categories: ["corruption"],
    phone: "199",
    email: "ombudsman@example.com",
    address: "Kigali",
    website: "https://www.ombudsman.gov.rw",
    coverage: DISTRICTS,
  },
  {
    id: "inst_ncda",
    name: "National Child Development Agency",
    shortName: "NCDA",
    description: m("Child protection and early childhood development: children at risk, child labour and neglect."),
    categories: ["child"],
    phone: "116",
    email: "ncda@example.com",
    address: "Kigali",
    website: "https://www.ncda.gov.rw",
    coverage: DISTRICTS,
  },
  {
    id: "inst_rura",
    name: "Rwanda Utilities Regulatory Authority",
    shortName: "RURA",
    description: m("Regulates public transport and phone and internet services, and handles complaints about them."),
    categories: ["transport", "telecom"],
    phone: "3988",
    email: "rura@example.com",
    address: "Kigali",
    website: "https://www.rura.rw",
    coverage: DISTRICTS,
  },
  {
    id: "inst_rfda",
    name: "Rwanda Food and Drugs Authority",
    shortName: "Rwanda FDA",
    description: m("Safety of food, medicines and cosmetics, and the pharmacies that sell them."),
    categories: ["food"],
    phone: "9707",
    email: "info@rwandafda.gov.rw",
    address: "Kigali",
    website: "https://rwandafda.gov.rw",
    coverage: DISTRICTS,
  },
  {
    id: "inst_rsb",
    name: "Rwanda Standards Board",
    shortName: "RSB",
    description: m("Quality standards and the S-Mark: fake and substandard goods."),
    categories: ["standards"],
    phone: "3250",
    email: "rsb@example.com",
    address: "Kigali",
    website: "https://www.rsb.gov.rw",
    coverage: DISTRICTS,
  },
  {
    id: "inst_rra",
    name: "Rwanda Revenue Authority",
    shortName: "RRA",
    description: m("Taxes, customs and EBM receipts: shops that give no receipt, and smuggled goods."),
    categories: ["tax"],
    phone: "3004",
    email: "rra@example.com",
    address: "Kigali",
    website: "https://www.rra.gov.rw",
    coverage: DISTRICTS,
  },
  {
    id: "inst_rica",
    name: "Rwanda Inspectorate, Competition and Consumer Protection Authority",
    shortName: "RICA",
    description: m("Protects consumers and fair trade: overcharging, false scales and misleading sales."),
    categories: ["consumer"],
    phone: "",
    email: "rica@example.com",
    address: "Kigali",
    website: "https://www.rica.gov.rw",
    coverage: DISTRICTS,
  },
  {
    id: "inst_rbc",
    name: "Rwanda Biomedical Centre",
    shortName: "RBC",
    description: m("Disease prevention and control: outbreaks, epidemics and public health alerts."),
    categories: ["outbreak"],
    phone: "114",
    email: "rbc@example.com",
    address: "Kigali",
    website: "https://www.rbc.gov.rw",
    coverage: DISTRICTS,
  },
  {
    id: "inst_rab",
    name: "Rwanda Agriculture and Animal Resources Development Board",
    shortName: "RAB",
    description: m("Crops and livestock: pests, animal diseases, seeds and fertiliser."),
    categories: ["farming"],
    phone: "",
    email: "rab@example.com",
    address: "Kigali",
    website: "https://www.rab.gov.rw",
    coverage: DISTRICTS,
  },
  {
    id: "inst_rdb",
    name: "Rwanda Development Board",
    shortName: "RDB",
    description: m("National parks and wildlife, with tourism and investment."),
    categories: ["wildlife"],
    phone: "",
    email: "rdb@example.com",
    address: "Kigali",
    website: "https://www.rdb.rw",
    coverage: DISTRICTS,
  },
  {
    id: "inst_rfa",
    name: "Rwanda Forestry Authority",
    shortName: "RFA",
    description: m("Forests and trees: illegal cutting, charcoal making and replanting."),
    categories: ["forest"],
    phone: "",
    email: "rfa@example.com",
    address: "Kigali",
    website: "https://www.rfa.gov.rw",
    coverage: DISTRICTS,
  },
  {
    id: "inst_rwb",
    name: "Rwanda Water Resources Board",
    shortName: "RWB",
    description: m("Rivers, lakes and wetlands: protecting their banks and managing floods."),
    categories: ["wetland"],
    phone: "",
    email: "rwb@example.com",
    address: "Kigali",
    website: "https://www.rwb.rw",
    coverage: DISTRICTS,
  },
  {
    id: "inst_rmb",
    name: "Rwanda Mines, Petroleum and Gas Board",
    shortName: "RMB",
    description: m("Mining and quarrying licences, and unsafe or illegal mines."),
    categories: ["mining"],
    phone: "",
    email: "rmb@example.com",
    address: "Kigali",
    website: "https://www.rmb.gov.rw",
    coverage: DISTRICTS,
  },
  {
    id: "inst_rha",
    name: "Rwanda Housing Authority",
    shortName: "RHA",
    description: m("Building standards and permits: unsafe and unauthorised construction."),
    categories: ["housing"],
    phone: "",
    email: "rha@example.com",
    address: "Kigali",
    website: "https://www.rha.gov.rw",
    coverage: DISTRICTS,
  },
  {
    id: "inst_nla",
    name: "National Land Authority",
    shortName: "NLA",
    description: m("Land registration and titles, land use and land disputes."),
    categories: ["land"],
    phone: "",
    email: "nla@example.com",
    address: "Kigali",
    coverage: DISTRICTS,
  },
  {
    id: "inst_mineduc",
    name: "Ministry of Education",
    shortName: "MINEDUC",
    description: m("Schools and education: school safety, school fees and children out of school."),
    categories: ["school"],
    phone: "",
    email: "mineduc@example.com",
    address: "Kigali",
    website: "https://www.mineduc.gov.rw",
    coverage: DISTRICTS,
  },
  {
    id: "inst_nida",
    name: "National Identification Agency",
    shortName: "NIDA",
    description: m("National ID cards and the population register."),
    categories: ["identity"],
    phone: "",
    email: "nida@example.com",
    address: "Kigali",
    website: "https://www.nida.gov.rw",
    coverage: DISTRICTS,
  },
  {
    id: "inst_dgie",
    name: "Directorate General of Immigration and Emigration",
    shortName: "DGIE",
    description: m("Passports, visas and border control."),
    categories: ["immigration"],
    phone: "",
    email: "dgie@example.com",
    address: "Kigali",
    website: "https://www.migration.gov.rw",
    coverage: DISTRICTS,
  },
  {
    id: "inst_rssb",
    name: "Rwanda Social Security Board",
    shortName: "RSSB",
    description: m("Health insurance (Mutuelle de santé and RAMA), pensions and social security."),
    categories: ["insurance"],
    phone: "",
    email: "rssb@example.com",
    address: "Kigali",
    website: "https://www.rssb.rw",
    coverage: DISTRICTS,
  },
  {
    id: "inst_minaloc",
    name: "Ministry of Local Government",
    shortName: "MINALOC",
    description: m("Local government, and the services of district, sector and cell offices."),
    categories: ["public-service"],
    phone: "",
    email: "minaloc@example.com",
    address: "Kigali",
    website: "https://www.minaloc.gov.rw",
    coverage: DISTRICTS,
  },
  {
    id: "inst_minaffet",
    name: "Ministry of Foreign Affairs and International Cooperation",
    shortName: "MINAFFET",
    description: m("Foreign affairs, embassies, and help for Rwandans abroad."),
    categories: [],
    phone: "",
    email: "minaffet@example.com",
    address: "Kigali",
    website: "https://www.minaffet.gov.rw",
    coverage: DISTRICTS,
  },
]

/* ── Reports ────────────────────────────────────────────────── */

/** The office a new report starts at: the lowest one with a leader on the platform, the village where it has one. */
export function firstOffice(users: User[], p: Place): { level: AdminLevel; leader?: User } {
  for (const level of LEVELS) {
    const leader = leaderOf(users, p, level)
    if (leader) return { level, leader }
  }
  return { level: "cell" }
}

interface ReportSeed {
  id: string
  code: number
  title: string
  description: string
  category: CategoryId
  priority: Priority
  status: ReportStatus
  /** Only needed outside Kigali: sector names repeat across the country. */
  district?: string
  sector: string
  cell: string
  village: string
  address: string
  author: string
  hoursAgo: number
  /** Hours from sending to the fix, on resolved reports. Defaults to 85% of the report's age. */
  tookHours?: number
  anonymous?: boolean
  upvotes?: number
  views?: number
  institution?: boolean
  /** Level of local government handling the report; it climbed there from the cell. Defaults to the cell. */
  level?: AdminLevel
  comments?: { by: string; body: string; hoursAgo: number; official?: boolean }[]
  flagged?: string
  /** Why the report was closed without action, and who closed it: the cell leader unless an administrator took it down. */
  closedWhy?: string
  closedBy?: string
  /** Photos from the library, sent with the report. */
  photos?: PhotoKey[]
  /** Progress photos a responder added once work started. */
  update?: PhotoKey[]
  /** Photos of the finished fix, on resolved reports. */
  after?: PhotoKey[]
}

/** The institution in charge of a report type when the demo starts. Administrators can change it. */
function inChargeOf(category: CategoryId) {
  return INSTITUTIONS.find((i) => i.categories.includes(category))?.id
}

function institutionName(id?: string) {
  return INSTITUTIONS.find((i) => i.id === id)?.name ?? "the responsible institution"
}

/** The hours a report's handling took, from the first step to the last. Open reports are still being handled. */
const handlingHours = (s: Pick<ReportSeed, "status" | "hoursAgo" | "tookHours">) =>
  s.status === "resolved" && s.tookHours !== undefined ? Math.min(s.hoursAgo, s.tookHours / 0.85) : s.hoursAgo

/** How long ago the step at this fraction of the handling happened. */
const stepAgo = (s: Pick<ReportSeed, "status" | "hoursAgo" | "tookHours">, fraction: number) => s.hoursAgo - handlingHours(s) * fraction

/** New reports wait for their first answer; after this many hours the cell office has been to look. */
const FIRST_LOOK = 14

function buildTimeline(seed: ReportSeed, users: User[], p: Place, institutionId: string | undefined): TimelineEvent[] {
  const at = (fraction: number) => ago(stepAgo(seed, fraction))
  // A village with no leader on the platform is not part of the way up: its reports start at the cell.
  const chain = chainFor(users, p).filter((o) => o.level !== "village" || o.leader)
  const rank = Math.max(chain.findIndex((o) => o.level === (seed.level ?? "cell")), 0)
  const cellLeader = chain[0].leader?.id ?? "u_bosco"
  const leader = chain[rank].leader?.id ?? cellLeader
  const events: TimelineEvent[] = [
    { id: `${seed.id}_e0`, kind: "created", label: msg("Report submitted"), byId: seed.author, at: ago(seed.hoursAgo) },
  ]

  if (seed.status === "closed") {
    events.push({
      id: `${seed.id}_e1`,
      kind: "status",
      label: seed.closedBy ? msg("Taken off the public list") : msg("Closed without action"),
      byId: seed.closedBy ?? leader,
      at: at(0.3),
      note: seed.closedWhy,
    })
    return events
  }

  // Nobody approves a report. It is with the cell office from the start, and a new one has had no answer yet.
  if (seed.status === "received" && rank === 0 && !institutionId && seed.hoursAgo < FIRST_LOOK) return events
  events.push({ id: `${seed.id}_e2`, kind: "note", label: msg("Checked on site by {office}", { office: chain[0].code }), byId: cellLeader, at: at(0.1) })

  // Each office passed it up to the next one.
  for (let i = 1; i <= rank; i++) {
    events.push({
      id: `${seed.id}_up${i}`,
      kind: "escalated",
      label: msg("Escalated to {office}", { office: chain[i].code }),
      byId: chain[i - 1].leader?.id ?? cellLeader,
      at: at(0.12 + 0.04 * i),
    })
  }

  if (institutionId) {
    events.push({
      id: `${seed.id}_e3`,
      kind: "escalated",
      label: msg("Escalated to {name}", { name: institutionName(institutionId) }),
      byId: leader,
      at: at(0.16 + 0.04 * rank),
    })
  }
  if (seed.status === "in_progress" || seed.status === "resolved") {
    const worker = institutionId ? institutionWorker(institutionId) ?? leader : leader
    events.push({ id: `${seed.id}_e4`, kind: "status", label: msg("Work started"), byId: worker, at: at(0.45) })
    if (seed.update?.length) {
      events.push({ id: `${seed.id}_e4p`, kind: "photos", label: msg("Photos added"), byId: worker, at: at(0.5) })
    }
    if (seed.status === "resolved") {
      events.push({ id: `${seed.id}_e5`, kind: "status", label: msg("Marked as resolved"), byId: worker, at: at(0.85) })
      if (seed.after?.length) {
        events.push({ id: `${seed.id}_e5p`, kind: "photos", label: msg("Photos of the fix added"), byId: worker, at: at(0.85) })
      }
    }
  }
  return events
}

function institutionWorker(institutionId: string) {
  return DEMO_INSTITUTION_ACCOUNTS[institutionId]
}

/** The seed's library photos as report photos: the reporter's first, then the responder's. */
function seedPhotos(seed: ReportSeed, responderId: string): ReportPhoto[] {
  const working = seed.status === "in_progress" || seed.status === "resolved"
  const shots = (keys: PhotoKey[] | undefined, stage: PhotoStage, byId: string, hoursAgo: number) =>
    (keys ?? []).map((key, i) => ({ id: `${seed.id}_${stage}${i}`, src: PHOTOS[key].src, byId, at: ago(hoursAgo), stage }))
  return [
    ...shots(seed.photos, "report", seed.author, seed.hoursAgo),
    ...(working ? shots(seed.update, "update", responderId, stepAgo(seed, 0.5)) : []),
    ...(seed.status === "resolved" ? shots(seed.after, "after", responderId, stepAgo(seed, 0.85)) : []),
  ]
}

function fromSeed(seed: ReportSeed, users: User[]): Report {
  const p = seedPlace(seed)
  const level = seedLevel(seed)
  const leader = leaderOf(users, p, level)
  const institutionId = seed.institution ? inChargeOf(seed.category) : undefined
  const timeline = buildTimeline({ ...seed, level }, users, p, institutionId)
  const responderId = (institutionId ? institutionWorker(institutionId) : undefined) ?? leader?.id ?? "u_bosco"
  const comments: Comment[] = (seed.comments ?? []).map((c, i) => ({
    id: `${seed.id}_c${i}`,
    authorId: c.by,
    body: c.body,
    createdAt: ago(Math.min(c.hoursAgo, seed.hoursAgo - 0.2)),
    official: c.official,
  }))
  return {
    id: seed.id,
    code: `TR-${seed.code}`,
    title: seed.title,
    description: seed.description,
    category: seed.category,
    priority: seed.priority,
    status: seed.status,
    place: p,
    address: seed.address,
    pin: pinFor(p, seed.id),
    authorId: seed.author,
    anonymous: !!seed.anonymous,
    createdAt: ago(seed.hoursAgo),
    updatedAt: timeline[timeline.length - 1].at,
    occurredAt: ago(seed.hoursAgo + 1.5),
    upvotes: crowd(seed.upvotes ?? 0),
    followers: [seed.author],
    views: seed.views ?? (seed.upvotes ?? 0) * 6 + 14,
    level,
    leaderId: leader?.id,
    institutionId,
    flagged: seed.flagged ? { reason: seed.flagged, byId: "n_0", at: ago(seed.hoursAgo * 0.5) } : undefined,
    closedReason: seed.closedWhy,
    photos: seedPhotos(seed, responderId),
    timeline,
    comments,
  }
}

const openStatus = (status: ReportStatus) => status === "received" || status === "in_progress"
const seedPlace = (s: Pick<ReportSeed, "district" | "sector" | "cell" | "village">) => place(s.sector, s.cell, s.village, s.district)
const seedLevel = (s: Pick<ReportSeed, "status" | "level">): AdminLevel => (s.status === "closed" ? "cell" : (s.level ?? "cell"))

const FEATURED: ReportSeed[] = [
  {
    id: "r01", photos: ["nightHillRoad", "darkRoad"], update: ["lineWorker"], code: 3042, title: sample("Street light out on KG 11 Ave near the health centre"),
    description: sample("The street light opposite the Kibagabaga health centre gate has been off for four nights. The stretch is very dark and people walking home from the bus stop are afraid to pass."),
    category: "lighting", priority: "medium", status: "in_progress", sector: "Kimironko", cell: "Kibagabaga", village: "Akintwari",
    address: sample("KG 11 Ave, opposite the health centre gate"), level: "sector", author: "u_aline", hoursAgo: 52, upvotes: 14, institution: true,
    comments: [
      { by: "u_kevin", body: sample("Same on the next pole towards the market. It is completely dark after 7pm."), hoursAgo: 44 },
      { by: "u_bosco", body: sample("Thank you. I have escalated this to the energy utility and a crew is scheduled for Thursday morning."), hoursAgo: 30, official: true },
      { by: "u_fabrice", body: sample("Crew assigned. We will replace the lamp and check the cabling on the whole stretch."), hoursAgo: 12, official: true },
    ],
  },
  {
    id: "r02", photos: ["busStop", "cityBusPark"], code: 3043, title: sample("Phone snatching at the Kibagabaga bus stop"),
    description: sample("Two young men on a motorbike snatched a phone from a woman waiting at the bus stop around 19:30. This is the third time I have heard of this here this month."),
    category: "theft", priority: "high", status: "received", sector: "Kimironko", cell: "Kibagabaga", village: "Karisimbi",
    address: sample("Kibagabaga bus stop, KG 15 Rd"), author: "u_kevin", hoursAgo: 20, upvotes: 9,
    comments: [{ by: "u_aline", body: sample("Please be careful there in the evening. It happened to my neighbour last week too."), hoursAgo: 16 }],
  },
  {
    id: "r03", photos: ["leakRoad", "floodedRoad"], update: ["mainRepair"], code: 3044, title: sample("Burst water pipe flooding the road"),
    description: sample("A main pipe has burst near the Bibare junction. Water is running down the road since early morning and is starting to damage the road edge."),
    category: "water", priority: "high", status: "in_progress", sector: "Kimironko", cell: "Bibare", village: "Inyange",
    address: sample("Bibare junction, KG 9 Ave"), level: "sector", author: "u_olivier", hoursAgo: 30, upvotes: 21, institution: true,
    comments: [{ by: "u_bosco", body: sample("Water utility has been notified and a team is on site."), hoursAgo: 22, official: true }],
  },
  {
    id: "r04", photos: ["potholeRoad", "marketRoad", "pothole"], code: 3045, title: sample("Large pothole outside Kimironko market"),
    description: sample("A deep pothole has opened at the market entrance. Motos swerve to avoid it and nearly hit pedestrians. It fills with water when it rains so it is hard to see."),
    category: "road", priority: "medium", status: "received", sector: "Kimironko", cell: "Bibare", village: "Imanzi",
    address: sample("Kimironko market, main entrance"), author: "u_aline", hoursAgo: 5, upvotes: 3,
  },
  {
    id: "r05", photos: ["nightParked", "nightStreet"], code: 3046, title: sample("Unknown men checking parked cars at night"),
    description: sample("Around 2am I saw three men walking along the street trying car door handles. They left when a dog started barking. This is the second night."),
    category: "suspicious", priority: "high", status: "in_progress", sector: "Kimironko", cell: "Kibagabaga", village: "Kageyo",
    address: sample("Kageyo village, street behind the church"), level: "sector", author: "u_aline", anonymous: true, hoursAgo: 70, upvotes: 17, institution: true,
    comments: [{ by: "u_innocent", body: sample("Night patrols have been increased between 22:00 and 04:00. Please call the station line if you see them again."), hoursAgo: 40, official: true }],
  },
  {
    id: "r06", photos: ["nightLane"], code: 3047, title: sample("Loud bar music past midnight every weekend"),
    description: sample("The bar at the corner plays music at full volume until 2am on Fridays and Saturdays. Children cannot sleep."),
    category: "noise", priority: "low", status: "resolved", sector: "Kimironko", cell: "Kibagabaga", village: "Akintwari",
    address: sample("Corner of KG 11 Ave and KG 208 St"), level: "sector", author: "u_kevin", hoursAgo: 9 * 24, upvotes: 12,
    comments: [{ by: "u_bosco", body: sample("I met with the owner, who has agreed to stop music at 23:00. Please report again if it continues."), hoursAgo: 5 * 24, official: true }],
  },
  {
    id: "r07", photos: ["rubbishSmoke", "schoolBuilding"], after: ["rubbishTruck"], code: 3048, title: sample("Garbage burning behind the school"),
    description: sample("Someone is burning a large pile of rubbish behind the primary school during class hours. The smoke is going into the classrooms."),
    category: "fire", priority: "high", status: "resolved", sector: "Kimironko", cell: "Bibare", village: "Inyange",
    address: sample("Behind Bibare primary school"), author: "u_aline", hoursAgo: 14 * 24, upvotes: 8, institution: true,
  },
  {
    id: "r08", photos: ["barredWindow", "redGate"], code: 3049, title: sample("House break-in on Akintwari street"),
    description: sample("A house was broken into while the family was at church. The back door was forced and electronics were taken. Neighbours saw a white car parked nearby."),
    category: "burglary", priority: "critical", status: "in_progress", sector: "Kimironko", cell: "Kibagabaga", village: "Akintwari",
    address: sample("Akintwari village, KG 208 St"), level: "sector", author: "u_olivier", hoursAgo: 10, upvotes: 25, institution: true,
    comments: [
      { by: "u_aline", body: sample("We saw the same white car on Tuesday. I have the partial plate if the police need it."), hoursAgo: 7 },
      { by: "u_patrick", body: sample("Officers have visited the scene. Anyone with information can message the station directly."), hoursAgo: 4, official: true },
    ],
  },
  {
    id: "r09", photos: ["graffitiWall"], code: 3050, title: sample("Graffiti on the community hall"),
    description: sample("Someone sprayed paint all over the front wall of the community hall."),
    category: "vandalism", priority: "low", status: "closed", sector: "Kimironko", cell: "Kibagabaga", village: "Karisimbi",
    address: sample("Kibagabaga community hall"), author: "u_kevin", hoursAgo: 6 * 24, upvotes: 2, closedWhy: sample("Duplicate of TR-3037, which is already being handled."), closedBy: "u_grace",
  },
  {
    id: "r10", photos: ["motoNight"], code: 3051, title: sample("Motorbikes racing on KG 17 Ave at night"),
    description: sample("Groups of motorbikes race up and down KG 17 Ave late at night. It is very dangerous for pedestrians crossing near the stadium."),
    category: "traffic", priority: "high", status: "received", sector: "Remera", cell: "Rukiri II", village: "Amahoro",
    address: sample("KG 17 Ave near the stadium"), level: "district", author: "u_claudine", hoursAgo: 26, upvotes: 11,
  },
  {
    id: "r11", photos: ["blockedDrain"], update: ["drainCrew"], code: 3052, title: sample("Missing drain cover near the stadium"),
    description: sample("A drain cover is missing on the pavement. It is a deep hole and someone could fall in, especially at night."),
    category: "road", priority: "high", status: "in_progress", sector: "Remera", cell: "Rukiri I", village: "Ubumwe",
    address: sample("Pavement outside gate 3, Remera"), level: "sector", author: "u_claudine", hoursAgo: 4 * 24, upvotes: 19, institution: true,
  },
  {
    id: "r12", photos: ["supermarket"], code: 3053, title: sample("Bag snatched outside the supermarket"),
    description: sample("A woman's bag was snatched as she came out of the supermarket. The thief ran towards the bus park."),
    category: "theft", priority: "medium", status: "resolved", sector: "Remera", cell: "Nyabisindu", village: "Gihogere",
    address: sample("Supermarket entrance, Remera"), author: "u_josiane", hoursAgo: 11 * 24, upvotes: 6, institution: true,
  },
  {
    id: "r13", photos: ["nyabugogoCrowd"], update: ["ambulance"], code: 3054, title: sample("Person collapsed at the bus park"),
    description: sample("An elderly man collapsed near the ticket office. People are helping but we need an ambulance."),
    category: "medical", priority: "critical", status: "resolved", sector: "Remera", cell: "Nyabisindu", village: "Kagara",
    address: sample("Remera bus park, ticket office"), author: "u_claudine", hoursAgo: 3 * 24, upvotes: 4, institution: true,
  },
  {
    id: "r14", photos: ["trafficLights", "roundabout"], update: ["craneTruck"], code: 3055, title: sample("Broken traffic light at Kacyiru roundabout"),
    description: sample("The traffic lights at the roundabout are stuck on red in all directions and drivers are ignoring them. Several near-misses this morning."),
    category: "traffic", priority: "high", status: "in_progress", sector: "Kacyiru", cell: "Kamatamu", village: "Amajyambere",
    address: sample("Kacyiru roundabout"), level: "district", author: "u_yvonne", hoursAgo: 15, upvotes: 13, institution: true,
  },
  {
    id: "r15", photos: ["nightLane"], code: 3056, title: sample("Street lights flickering along the main road"),
    description: sample("About six lights in a row are flickering on and off every night."),
    category: "lighting", priority: "low", status: "received", sector: "Kimihurura", cell: "Kamukina", village: "Isano",
    address: sample("KG 5 Ave, Kimihurura"), author: "u_josiane", hoursAgo: 3, upvotes: 1,
  },
  {
    id: "r16", photos: ["bentFence"], code: 3057, title: sample("Fence torn down at the children's playground"),
    description: sample("The fence around the playground has been pulled down and children can now run straight onto the road."),
    category: "vandalism", priority: "medium", status: "received", sector: "Kimihurura", cell: "Rugando", village: "Gasasa",
    address: sample("Rugando playground"), author: "u_yvonne", hoursAgo: 8, upvotes: 5, flagged: sample("Possible personal information in the description"),
  },
  {
    id: "r17", photos: ["padlockDoor"], code: 3058, title: sample("Shop broken into overnight"),
    description: sample("My shop's padlock was cut and stock was stolen overnight. The night guard says he heard nothing."),
    category: "burglary", priority: "high", status: "in_progress", sector: "Nyarugenge", cell: "Biryogo", village: "Isoko",
    address: sample("Biryogo market street"), author: "u_samuel", hoursAgo: 18, upvotes: 7, institution: true,
  },
  {
    id: "r18", photos: ["openSewer", "floodedJunction"], code: 3059, title: sample("Sewage overflowing near the market"),
    description: sample("Sewage is overflowing onto the footpath next to the market. The smell is very strong and children play nearby."),
    category: "water", priority: "medium", status: "received", sector: "Nyamirambo", cell: "Rugarama", village: "Munanira",
    address: sample("Nyamirambo market, east side"), level: "district", author: "u_samuel", hoursAgo: 48, upvotes: 10,
  },
  {
    id: "r19", photos: ["leaningPole"], code: 3060, title: sample("Electricity cable hanging low over the footpath"),
    description: sample("A power cable has come loose and is hanging at head height over the footpath. People are ducking under it."),
    category: "lighting", priority: "critical", status: "in_progress", sector: "Kimisagara", cell: "Kimisagara", village: "Kove",
    address: sample("Mpazi footpath, near the bridge"), level: "sector", author: "u_thierry", hoursAgo: 7, upvotes: 16, institution: true,
  },
  {
    id: "r20", photos: ["nyabugogoBuses"], code: 3061, title: sample("Assault near the Nyabugogo taxi park"),
    description: sample("A man was beaten by a group near the taxi park late last night. He was helped by passers-by."),
    category: "assault", priority: "critical", status: "received", sector: "Muhima", cell: "Nyabugogo", village: "Ubucuruzi",
    address: sample("Nyabugogo taxi park, north exit"), level: "sector", author: "u_samuel", anonymous: true, hoursAgo: 4, upvotes: 6,
  },
  {
    id: "r21", photos: ["landslide", "suburb"], code: 3062, title: sample("Landslide risk after heavy rain"),
    description: sample("Part of the hillside above the houses has cracked after the rains. Families below are worried it will slide."),
    category: "disaster", priority: "high", status: "received", sector: "Kagarama", cell: "Muyange", village: "Mugeyo",
    address: sample("Rebero hill, upper road"), author: "u_esther", hoursAgo: 6, upvotes: 4,
  },
  {
    id: "r22", photos: ["parkedCar"], after: ["cobbledStreet"], code: 3063, title: sample("Abandoned car blocking the lane"),
    description: sample("A car with flat tyres has been left in the middle of the lane for two weeks."),
    category: "traffic", priority: "low", status: "resolved", sector: "Niboye", cell: "Gatare", village: "Rurembo",
    address: sample("Gatare lane 4"), author: "u_sandrine", hoursAgo: 8 * 24, upvotes: 3,
  },
  {
    id: "r23", photos: ["busShelter"], code: 3064, title: sample("Suspicious package at the bus stop"),
    description: sample("An unattended bag has been left at the bus stop for over an hour."),
    category: "suspicious", priority: "critical", status: "resolved", sector: "Gikondo", cell: "Kinunga", village: "Kigugu I",
    address: sample("Gikondo bus stop"), author: "u_esther", hoursAgo: 5 * 24, upvotes: 9, institution: true,
  },
  {
    id: "r24", photos: ["strayDog"], code: 3065, title: sample("Dogs attacking pedestrians"),
    description: sample("A pack of stray dogs has bitten two people on this road this week."),
    category: "other", priority: "medium", status: "received", sector: "Kicukiro", cell: "Gasharu", village: "Sakirwa",
    address: sample("Karama road"), author: "u_sandrine", hoursAgo: 1, upvotes: 2, flagged: sample("Reported as inaccurate by 3 users"),
  },
  {
    id: "r27", photos: ["schoolRoad"], code: 3068, title: sample("No safe crossing outside Bibare primary school"),
    description: sample("Children cross the main road to the school between fast motos and cars. There is no zebra crossing and no speed bump. The cell has asked parents to walk the children over, but it needs road markings and a speed bump."),
    category: "traffic", priority: "high", status: "received", sector: "Kimironko", cell: "Bibare", village: "Imanzi", level: "sector",
    address: sample("Main road outside Bibare primary school"), author: "u_olivier", hoursAgo: 28, upvotes: 15,
  },
  {
    id: "r25", photos: ["floodedJunction", "floodedRoad"], code: 3066, title: sample("Nyabugogo floods every time it rains"),
    description: sample("Every heavy rain floods the roads around the taxi park. Water gets into the shops and people wade through it to reach the buses. The drains cannot carry the water coming down from the hills, and the cell and sector say the works needed are bigger than their budget."),
    category: "road", priority: "high", status: "received", sector: "Muhima", cell: "Nyabugogo", village: "Ubucuruzi", level: "province",
    address: sample("Around the Nyabugogo taxi park and market"), author: "u_samuel", hoursAgo: 4 * 24, upvotes: 31,
    comments: [
      { by: "u_gilbert", body: sample("The City is preparing a plan to widen the drainage channels. We will share the timeline with residents."), hoursAgo: 20, official: true },
    ],
  },
  {
    id: "r26", photos: ["landslide", "muddyRoad"], code: 3067, title: sample("Landslide cut the road into town"),
    description: sample("After three days of rain, part of the hillside slid onto the road and the road edge has collapsed. Cars and buses cannot pass, and the houses above are at risk. The district says it needs national support to rebuild this stretch."),
    category: "disaster", priority: "critical", status: "received", district: "Musanze", sector: "Muhoza", cell: "Ruhengeri", village: "Susa", level: "country",
    address: sample("Road between Ruhengeri cell and the town centre"), author: "u_aimable", hoursAgo: 30, upvotes: 44,
    comments: [
      { by: "u_angelique", body: sample("The national disaster response team has been told. A temporary route is being opened while engineers check the slope."), hoursAgo: 10, official: true },
    ],
  },
  {
    id: "r28", code: 3069, title: sample("Old grenade found while digging a field"),
    description: sample("Farmers digging near the wetland found a rusty grenade in the soil. They covered the spot with branches and told everyone to keep away. Children pass here on the way to school."),
    category: "security", priority: "critical", status: "in_progress", district: "Bugesera", sector: "Nyamata", cell: "Maranyundo", village: "Rugarama", level: "district",
    address: sample("Field below the Maranyundo cell office"), author: "u_ange", hoursAgo: 9, upvotes: 12, institution: true,
    comments: [
      { by: "u_didier", body: sample("An army team is on its way to remove it. Keep everyone at least 100 metres away until they arrive."), hoursAgo: 3, official: true },
    ],
  },
  // Jobs neighbours can do themselves: two on the list for the next Umuganda, one done at the last.
  {
    id: "r29", photos: ["blockedDrain", "floodedRoad"], code: 3070, title: sample("Drainage channel blocked with rubbish along KG 15 Rd"),
    description: sample("The open channel beside the road is full of plastic and soil. When it rains the water runs over the road and into the houses below. It needs clearing before the rainy season gets worse."),
    category: "water", priority: "medium", status: "received", sector: "Kimironko", cell: "Kibagabaga", village: "Karisimbi", level: "sector",
    address: sample("KG 15 Rd, between the bus stop and the church"), author: "u_olivier", hoursAgo: 6 * 24, upvotes: 18,
  },
  {
    id: "r30", photos: ["dustyStreet"], code: 3071, title: sample("Bushes hiding the footpath to the school"),
    description: sample("The bushes along the footpath have grown so tall that children cannot be seen from the road, and people feel unsafe walking there after dark."),
    category: "other", priority: "low", status: "received", sector: "Kimironko", cell: "Kibagabaga", village: "Akintwari",
    address: sample("Footpath from Akintwari village to the primary school"), author: "u_kevin", hoursAgo: 9 * 24, upvotes: 7,
  },
  {
    id: "r31", photos: ["muddyRoad"], after: ["drainCleanup"], code: 3072, title: sample("Path to Akintwari washed out by the rain"),
    description: sample("Rain has cut a deep channel across the path. Motos cannot pass and older people struggle to cross it."),
    category: "road", priority: "medium", status: "resolved", sector: "Kimironko", cell: "Kibagabaga", village: "Akintwari",
    address: sample("Path below the Akintwari water point"), author: "u_aline", hoursAgo: 40 * 24, upvotes: 11,
  },
]

type HistoryShots = Pick<ReportSeed, "photos" | "update" | "after">
type HistoryItem = { title: string; description: string } & HistoryShots
const item = (title: string, description: string, shots: HistoryShots): HistoryItem => ({ title, description, ...shots })

const HISTORY: Record<CategoryId, HistoryItem[]> = {
  theft: [
    item(sample("Phone stolen at the market"), sample("A phone was taken from a shopper's bag in the busiest part of the market."), { photos: ["marketRoad"] }),
    item(sample("Bicycle stolen from the yard"), sample("A bicycle was taken from a locked yard during the night."), { photos: ["bikeRack"] }),
    item(sample("Wallet taken on the bus"), sample("A passenger's wallet was taken on a crowded bus during the morning rush."), { photos: ["cityBus"] }),
  ],
  burglary: [
    item(sample("Break-in at a family home"), sample("A family home was broken into while everyone was out. A back window was forced."), { photos: ["smashedWindow"] }),
    item(sample("Office window forced open"), sample("An office window was forced open overnight and a laptop is missing."), { photos: ["barredWindow"] }),
    item(sample("Shop padlock cut overnight"), sample("The padlock on a shop door was cut overnight and goods were taken."), { photos: ["padlockHasp"] }),
  ],
  assault: [
    item(sample("Fight outside the bar"), sample("Several men were fighting outside the bar late at night. One person was hurt."), { photos: ["nightParked"] }),
    item(sample("Man threatened with a knife"), sample("A man was threatened with a knife and made to hand over his phone."), { photos: ["darkRoad"] }),
  ],
  suspicious: [
    item(sample("Strangers watching houses"), sample("Two strangers have stood near the houses for several evenings, watching who comes and goes."), { photos: ["suburb"] }),
    item(sample("Car circling the block at night"), sample("The same car has driven slowly around the block several times after midnight."), { photos: ["trafficNight"] }),
  ],
  vandalism: [
    item(sample("Bus shelter glass smashed"), sample("The glass panels of the bus shelter have been smashed and there is broken glass on the pavement."), { photos: ["shatteredGlass", "busShelter"] }),
    item(sample("Benches damaged in the park"), sample("Several benches in the park have been broken and pulled out of the ground."), { photos: ["brokenBench"] }),
  ],
  traffic: [
    item(sample("Speeding near the school gate"), sample("Cars and motos drive very fast past the school gate while children are arriving."), { photos: ["schoolRoad"] }),
    item(sample("Lorry parked on the pavement"), sample("A lorry is parked on the pavement, so people have to walk in the road."), { photos: ["lorryPavement"] }),
  ],
  road: [
    item(sample("Pothole on the main road"), sample("A large pothole on the main road makes motos swerve into the other lane."), { photos: ["pothole"], after: ["roadCrew"] }),
    item(sample("Blocked drain causing flooding"), sample("The drain is blocked with rubbish and the road floods every time it rains."), { photos: ["blockedDrain", "floodedJunction"], after: ["drainCleanup"] }),
    item(sample("Broken pavement slabs"), sample("Several pavement slabs are broken or missing, and people trip over them at night."), { photos: ["brokenPavement"] }),
  ],
  lighting: [
    item(sample("Street light not working"), sample("The street light has not worked for over a week and the street is very dark."), { photos: ["darkRoad"], after: ["nightStreet"] }),
    item(sample("Several lamps out on the avenue"), sample("Several street lamps in a row are out along the avenue."), { photos: ["nightHillRoad"], update: ["lineWorker"], after: ["nightStreet"] }),
  ],
  water: [
    item(sample("Water pipe leaking"), sample("Clean water has been leaking from a pipe at the roadside for several days."), { photos: ["leakLane"], update: ["mainRepair"] }),
    item(sample("Blocked sewer line"), sample("The sewer line is blocked and waste water is coming up into the street."), { photos: ["openSewer"], update: ["drainCrew"] }),
    item(sample("No water for three days"), sample("The houses on this street have had no running water for three days."), { photos: ["jerrycans", "cleanWater"], update: ["waterTanker"] }),
  ],
  fire: [
    item(sample("Bush fire on the hillside"), sample("A bush fire is spreading on the hillside above the houses."), { photos: ["bushFire"], after: ["burntGrass"] }),
    item(sample("Electrical fire in a kiosk"), sample("A small kiosk caught fire after an electrical fault. Neighbours put it out."), { photos: ["kiosk"] }),
  ],
  medical: [
    item(sample("Accident victim needs help"), sample("A moto rider was hurt in a collision and is lying at the roadside."), { photos: ["cityAmbulance"] }),
    item(sample("Child injured at the playground"), sample("A child fell from the climbing frame and hurt their arm."), { photos: ["ambulance"] }),
  ],
  security: [
    item(sample("Old explosive found in a garden"), sample("A rusty explosive was found while digging a garden. Neighbours have been told to keep away."), {}),
    item(sample("Armed men seen near the forest"), sample("Several people saw armed men walking along the forest edge at dusk."), { photos: ["suburb"] }),
  ],
  disaster: [
    item(sample("Houses flooded after heavy rain"), sample("Several houses at the bottom of the hill were flooded overnight and families have moved in with neighbours."), { photos: ["floodedRoad"] }),
    item(sample("Storm brought a tree down on a house"), sample("A large tree fell on a house during the storm. Nobody was hurt, but the roof is broken."), { photos: ["fallenTree"] }),
  ],
  noise: [
    item(sample("Generator running all night"), sample("A generator next door runs all night and nobody nearby can sleep."), { photos: ["generator"] }),
    item(sample("Loud church speakers at night"), sample("Loudspeakers are used late into the night several times a week."), { photos: ["nightCity"] }),
  ],
  other: [
    item(sample("Illegal dumping of rubbish"), sample("People are dumping bags of rubbish on the empty plot at the corner."), { photos: ["dumpedRubbish"], after: ["rubbishTruck"] }),
    item(sample("Fallen tree across the path"), sample("A tree has fallen across the footpath and people cannot get past."), { photos: ["fallenTree"], update: ["roadCrew"] }),
  ],
  // Private reports are never part of the sample data.
  abuse: [],
}

const LANDMARKS = [
  sample("Main road"),
  sample("Near the cell office"),
  sample("Next to the primary school"),
  sample("Behind the market"),
  sample("Near the health centre"),
  sample("By the bus stop"),
  sample("Opposite the church"),
  sample("Near the football field"),
]

/** How often each type is reported, out of about a hundred. */
const HOW_OFTEN: Record<CategoryId, number> = {
  water: 16, road: 16, lighting: 12, theft: 9, other: 8, traffic: 7, burglary: 6, noise: 5, suspicious: 5, disaster: 4, assault: 4, vandalism: 4, medical: 3, fire: 3, security: 2, abuse: 0,
}

/** Towns outside Kigali, where more is reported than in the countryside around them. */
const TOWNS = new Set([
  "Musanze/Muhoza", "Musanze/Cyuve", "Huye/Ngoma", "Huye/Tumba", "Rubavu/Gisenyi", "Rubavu/Rubavu", "Rusizi/Kamembe", "Muhanga/Nyamabuye", "Bugesera/Nyamata",
  "Nyagatare/Nyagatare", "Rwamagana/Kigabiro", "Kayonza/Mukarange", "Ngoma/Kibungo", "Karongi/Bwishyura", "Gicumbi/Byumba", "Nyanza/Busasamana", "Ruhango/Ruhango",
])

const TURNED_DOWN = [
  sample("Not enough detail to act on. Please resubmit with a location."),
  sample("Duplicate of a report from the same street."),
  sample("This was checked on site and there was nothing left to fix."),
]

const FLAG_REASONS = [
  sample("Reported as inaccurate by 3 users"),
  sample("Possible personal information in the description"),
  sample("A neighbour says this was already fixed last week"),
]

/** At least one report from every cell in Rwanda over the last ten weeks, and more from Kigali and the larger towns. */
function buildHistory(users: User[]): ReportSeed[] {
  const rand = prng(20261203)
  const pick = <T,>(list: T[]) => list[Math.floor(rand() * list.length)]
  const types = CATEGORIES.flatMap((c) => Array.from({ length: HOW_OFTEN[c.id] }, () => c.id))
  const residents = new Map<string, User[]>()
  for (const u of users) {
    if (u.role !== "resident" || u.status !== "active") continue
    for (const key of [u.place.district, `${u.place.district}/${u.place.sector}`]) residents.set(key, [...(residents.get(key) ?? []), u])
  }

  const seeds: Omit<ReportSeed, "code">[] = []
  const addFrom = (district: string, sector: string, cell: string, first: boolean) => {
    const category = pick(types)
    const village = pick(villagesOf(district, sector, cell))
    const hoursAgo = 0.6 + 24 * 74 * rand() ** 1.2
    const days = hoursAgo / 24
    const roll = rand()
    // The longer ago it was sent, the likelier it is fixed: [received, in progress, resolved], the rest closed.
    const odds = days < 1 ? [0.85, 1, 1] : days < 5 ? [0.34, 0.74, 0.96] : days < 14 ? [0.08, 0.32, 0.95] : [0.012, 0.045, 0.955]
    const found = odds.findIndex((limit) => roll < limit)
    // Every cell keeps at least one report people can open.
    const status: ReportStatus = found === 0 ? "received" : found === 1 ? "in_progress" : found === 2 || first ? "resolved" : "closed"
    const climb = rand()
    const level: AdminLevel = hoursAgo < FIRST_LOOK || climb < 0.66 ? "cell" : climb < 0.9 ? "sector" : climb < 0.975 ? "district" : climb < 0.995 ? "province" : "country"
    const urgency = rand()
    const { title, description, ...shots } = pick(HISTORY[category])
    const near = residents.get(rand() < 0.7 ? `${district}/${sector}` : district) ?? residents.get(district)!
    const handed = rand()
    seeds.push({
      id: `h${seeds.length.toString().padStart(4, "0")}`,
      title,
      description,
      category,
      priority: urgency < 0.26 ? "low" : urgency < 0.68 ? "medium" : urgency < 0.93 ? "high" : "critical",
      status,
      district,
      sector,
      cell,
      village,
      address: pick(LANDMARKS),
      author: pick(near).id,
      level,
      hoursAgo,
      tookHours: status === "resolved" ? Math.min(hoursAgo * 0.85, 5 + rand() ** 2 * 290) : undefined,
      upvotes: Math.floor(rand() * 14),
      institution: !!inChargeOf(category) && (status === "in_progress" ? handed < 0.7 : status === "resolved" ? handed < 0.8 : status === "received" && hoursAgo > 24 && handed < 0.25),
      closedWhy: status === "closed" ? pick(TURNED_DOWN) : undefined,
      ...shots,
    })
  }
  for (const district of DISTRICTS) {
    for (const { name: sector } of GEOGRAPHY[district]) {
      const busy = kigali().includes(district) || TOWNS.has(`${district}/${sector}`)
      for (const cell of cellsOf(district, sector)) {
        const count = 1 + (busy ? Math.floor(rand() * 3) : rand() < 0.1 ? 1 : 0)
        for (let n = 0; n < count; n++) addFrom(district, sector, cell, n === 0)
      }
    }
  }
  // Residents flagged a few of the open ones.
  seeds.filter((r) => openStatus(r.status) && r.hoursAgo > 3 && r.hoursAgo < 24 * 9).filter((_, n) => n % 45 === 20).forEach((r, n) => (r.flagged = FLAG_REASONS[n % FLAG_REASONS.length]))
  // Codes run in the order the reports came in, up to the hand-written ones.
  return seeds.sort((a, b) => a.hoursAgo - b.hoursAgo).map((r, n) => ({ ...r, code: 3036 - n }))
}

/* ── Alerts, inbox, notifications, safety log ───────────────── */

/** "TR-3045 · Title", with the title translated when it is sample text. */
export const codeTitle = (code: string, title: string): Text => msg("{code} · {title}", { code, title })

function buildAlerts(): Alert[] {
  return [
    {
      id: "a1", cover: "/photos/kimironko-market.jpg", title: sample("Fire at Kimironko market: avoid the area"),
      message: sample("Fire & Rescue are on site at the market's north wing. Roads around KG 9 Ave are closed. Please keep clear so emergency vehicles can pass."),
      severity: "critical", area: "Kimironko, Gasabo", createdById: "u_diane", createdAt: ago(2), expiresAt: later(10),
      active: true, pinned: true, acknowledgedBy: crowd(41, "ack"),
      guidance: [sample("Stay away from KG 9 Ave and the market's north entrance"), sample("Follow directions from police and fire officers"), sample("Call 112 only for emergencies")],
    },
    {
      id: "a2", title: sample("Rise in phone snatching around Remera bus stops"),
      message: sample("Several phone snatching incidents have been reported at bus stops between 18:00 and 21:00. Keep phones out of sight and wait in groups where possible."),
      severity: "warning", area: "Remera, Gasabo", createdById: "u_chantal", createdAt: ago(20), expiresAt: later(24 * 6),
      active: true, acknowledgedBy: crowd(23, "ack"),
      guidance: [sample("Keep phones in an inside pocket at bus stops"), sample("Report incidents with the time and direction the thief went")],
    },
    {
      id: "a3", cover: "/photos/night-city.jpg", title: sample("Planned power interruption on Thursday"),
      message: sample("The energy utility will interrupt power on Thursday from 09:00 to 14:00 for maintenance on the Kicukiro network."),
      severity: "warning", area: sample("Kicukiro district"), createdById: "u_diane", createdAt: ago(30), expiresAt: later(48),
      active: true, acknowledgedBy: crowd(12, "ack"),
    },
    {
      id: "a4", cover: "/photos/umuganda.jpg", title: sample("Umuganda community work this Saturday"),
      message: sample("Monthly community work starts at 08:00 at the Kibagabaga cell office. This month we are clearing the drainage channels along KG 11 Ave."),
      severity: "info", area: sample("Kibagabaga cell, Kimironko"), createdById: "u_bosco", createdAt: ago(46), expiresAt: later(24 * 3),
      active: true, acknowledgedBy: crowd(58, "ack"),
    },
    {
      id: "a5", cover: "/photos/night-street.jpg", title: sample("New street lights on KG 15 Rd"),
      message: sample("Twelve new solar street lights have been installed between the bus stop and the health centre. Thank you to everyone who reported the dark stretch."),
      severity: "info", area: sample("Kibagabaga cell, Kimironko"), createdById: "u_bosco", createdAt: ago(24 * 6), expiresAt: later(24 * 4),
      active: true, acknowledgedBy: crowd(17, "ack"),
    },
    {
      id: "a6", cover: "/photos/rain.jpg", title: sample("Flooding risk in Nyabugogo after heavy rain"),
      message: sample("Low-lying roads near the Nyabugogo river may flood. Avoid crossing flooded roads on foot or by moto."),
      severity: "warning", area: "Muhima, Nyarugenge", createdById: "u_emmanuel", createdAt: ago(24 * 9), expiresAt: ago(24 * 6),
      active: false, acknowledgedBy: crowd(36, "ack"),
    },
  ]
}

function buildMessages(): Message[] {
  return [
    {
      id: "m1", to: "u_bosco", fromId: "u_patrick", reportId: "r08",
      subject: sample("Break-in on Akintwari street: request for information"),
      body: sample("Good afternoon. We are following up on TR-3049. Could you share contacts of the neighbours who saw the white car? A short statement from them would help the investigation."),
      createdAt: ago(3), read: false, replies: [],
    },
    {
      id: "m2", to: "u_bosco", fromId: "u_diane",
      subject: sample("Monthly safety review: Kimironko"),
      body: sample("Hello Jean Bosco, the monthly review is next Tuesday at 10:00 at the sector office. Please bring your open reports and any recurring issues you would like the institutions to prioritise."),
      createdAt: ago(26), read: false, replies: [],
    },
    {
      id: "m3", to: "u_bosco", fromId: "u_aline", reportId: "r04",
      subject: sample("Pothole at the market is getting worse"),
      body: sample("Muraho! The pothole I reported at the market entrance got much bigger after yesterday's rain. A moto fell this morning. Can it be prioritised?"),
      createdAt: ago(4), read: false, replies: [],
    },
    {
      id: "m4", to: "u_bosco", fromId: "u_chantal",
      subject: sample("Coordinating night patrols"),
      body: sample("Since the snatching cases are rising on both sides of the boundary, shall we coordinate the volunteer night patrols between Remera and Kibagabaga?"),
      createdAt: ago(50), read: true,
      replies: [{ id: "m4r1", fromId: "u_bosco", body: sample("Yes, good idea. Let us meet on Monday to agree on the routes."), createdAt: ago(44) }],
    },
    {
      id: "m5", to: "institution:inst_rnp", fromId: "u_bosco", reportId: "r05",
      subject: sample("Escalation: men checking car doors at night"),
      body: sample("Residents of Kageyo have reported men trying car doors at around 2am on two consecutive nights. Requesting increased patrols in the area."),
      createdAt: ago(50), read: true,
      replies: [{ id: "m5r1", fromId: "u_innocent", body: sample("Received. Patrols are increased from tonight."), createdAt: ago(42) }],
    },
    {
      id: "m6", to: "institution:inst_rib", fromId: "u_bosco", reportId: "r08",
      subject: sample("Escalation: house break-in on Akintwari street"),
      body: sample("A house was broken into this morning while the family was at church. Neighbours saw a white car nearby. The family is available for a statement."),
      createdAt: ago(8), read: false, replies: [],
    },
    {
      id: "m7", to: "institution:inst_rnp", fromId: "u_chantal", reportId: "r10",
      subject: sample("Motorbike racing on KG 17 Ave"),
      body: sample("Residents report night-time motorbike racing on KG 17 Ave. Could traffic police schedule checks between 22:00 and 01:00?"),
      createdAt: ago(18), read: false, replies: [],
    },
    {
      id: "m8", to: "institution:inst_rib", fromId: "u_diane",
      subject: sample("Response time targets for Q1"),
      body: sample("Hello team, thank you for the strong response times this quarter. For Q1 we will aim to acknowledge all critical reports within 30 minutes."),
      createdAt: ago(24 * 4), read: true, replies: [],
    },
    ...buildFollowUps(),
  ]
}

/**
 * Institutions asking leaders how far a report has got. Each request goes to one office; requests
 * sent together share a batch. Replies from the leader asked are their progress updates.
 */
function buildFollowUps(): Message[] {
  const ask = (
    batch: string,
    reportId: string,
    code: string,
    fromId: string,
    institutionId: string,
    hoursAgo: number,
    body: string,
    offices: { level: AdminLevel; to: string; reply?: string; repliedHoursAgo?: number }[],
  ): Message[] =>
    offices.map((o) => ({
      id: `${batch}_${o.level}`,
      to: o.to,
      fromId,
      reportId,
      followUp: { batch, institutionId, level: o.level },
      subject: msg("Update request: {code}", { code }),
      body,
      createdAt: ago(hoursAgo),
      read: !!o.reply,
      replies: o.reply ? [{ id: `${batch}_${o.level}_r`, fromId: o.to, body: o.reply, createdAt: ago(o.repliedHoursAgo ?? hoursAgo / 2) }] : [],
    }))

  return [
    ...ask("f1", "r08", "TR-3049", "u_patrick", "inst_rib", 6, sample("How far have you got with the neighbours who saw the white car? Please tell us what the cell and sector know so far."), [
      { level: "cell", to: "u_pacifique", reply: sample("Two neighbours saw the white car. They will come to the cell office on Monday at 9:00 to give statements."), repliedHoursAgo: 4 },
      { level: "sector", to: "u_bosco" },
      { level: "district", to: "u_christine", reply: sample("The district security committee has the case on its list. We will support the sector with night patrols."), repliedHoursAgo: 3 },
    ]),
    ...ask("f2", "r02", "TR-3043", "u_patrick", "inst_rib", 5, sample("How far is this case? Have more phone snatchings been reported at the bus stop this week?"), [
      { level: "cell", to: "u_pacifique" },
    ]),
    ...ask("f3", "r25", "TR-3066", "u_alice", "inst_rtda", 30, sample("How far are the plans for the drainage works at Nyabugogo? We need to know what each office has done before we visit the site."), [
      { level: "cell", to: "u_cell_nyarugenge_muhima_nyabugogo", reply: sample("Residents cleared the small drains during umuganda, but the main channel is still too narrow."), repliedHoursAgo: 27 },
      { level: "sector", to: "u_sector_nyarugenge_muhima", reply: sample("We have counted 40 shops that flood. The list is with the district."), repliedHoursAgo: 25 },
      { level: "district", to: "u_district_nyarugenge", reply: sample("The district has asked the City for funds to widen the channel. We are waiting for the decision."), repliedHoursAgo: 22 },
      { level: "province", to: "u_gilbert" },
    ]),
    ...ask("f4", "r18", "TR-3059", "u_clarisse", "inst_wasac", 20, sample("How far is this? Has anyone checked where the sewage line is blocked?"), [
      { level: "sector", to: "u_emmanuel" },
      { level: "district", to: "u_district_nyarugenge" },
    ]),
    ...ask("f5", "r26", "TR-3067", "u_esperance", "inst_minema", 12, sample("How far is the road? We need to know if people can still get through before our engineers arrive."), [
      { level: "district", to: "u_district_musanze", reply: sample("The road is closed. A detour through the neighbouring cell is open for motorbikes and people on foot."), repliedHoursAgo: 9 },
      { level: "province", to: "u_province_north", reply: sample("The province has sent the request for national support. Engineers are expected tomorrow."), repliedHoursAgo: 7 },
    ]),
    ...ask("f6", "r19", "TR-3060", "u_fabrice", "inst_reg", 3, sample("How far is it on the ground? Is the cable still hanging over the footpath?"), [
      { level: "cell", to: "u_cell_nyarugenge_kimisagara_kimisagara", reply: sample("The cable is still hanging. We have put a rope barrier under it so people walk around."), repliedHoursAgo: 2 },
    ]),
  ]
}

/** Puts each follow-up request, and each answer to it, on the report's activity. */
function addFollowUpEvents(reports: Report[], messages: Message[]) {
  for (const m of messages) {
    const report = reports.find((r) => r.id === m.reportId)
    if (!m.followUp || !report) continue
    const asked = `${m.followUp.batch}_ask`
    if (!report.timeline.some((e) => e.id === asked)) {
      report.timeline.push({
        id: asked,
        kind: "followup",
        label: msg("{name} asked for an update", { name: institutionName(m.followUp.institutionId) }),
        byId: m.fromId,
        at: m.createdAt,
        note: typeof m.body === "string" ? m.body : undefined,
      })
    }
    for (const reply of m.replies.filter((r) => r.fromId === m.to)) {
      report.timeline.push({
        id: `${reply.id}_e`,
        kind: "followup",
        label: msg("Progress update from {office}", { office: officeCode(report.place, m.followUp.level) }),
        byId: reply.fromId,
        at: reply.createdAt,
        note: reply.body,
      })
    }
    report.timeline.sort((a, b) => a.at.localeCompare(b.at))
    report.updatedAt = report.timeline[report.timeline.length - 1].at
  }
}

const KIND: Record<string, Notification["kind"]> = {
  n2: "alert", n5: "message", n8: "moderation", n9: "system", n10: "message", n11: "message", n12: "message", n13: "message", n16: "message", n17: "message", n20: "system",
}

function buildNotifications(reports: Report[]): Notification[] {
  const [week, before] = [periodSummary(reports, anchor, 7), periodSummary(reports, anchor, 7, 7)]
  const up = Math.max(0, Math.round((week.count / Math.max(1, before.count) - 1) * 100))
  const n = (id: string, userId: string, title: Text, body: Text, href: string, hoursAgo: number, read = false): Notification => ({
    id, userId, kind: KIND[id] ?? "report", title, body, href, createdAt: ago(hoursAgo), read,
  })
  return [
    n("n1", "u_aline", msg("Official update on {code}", { code: "TR-3042" }), sample("REG: crew assigned to replace the lamp."), "/reports/r01", 12),
    n("n2", "u_aline", msg("Critical alert in your area"), sample("Fire at Kimironko market: avoid the area"), "/alerts/a1", 2),
    n("n3", "u_aline", msg("{code} status: {status}", { code: "TR-3046", status: "in_progress" }), msg("{name} has started work on your report.", { name: "Rwanda National Police" }), "/reports/r05", 40, true),
    n("n4", "u_bosco", msg("New report in {sector}", { sector: "Kimironko" }), codeTitle("TR-3045", sample("Large pothole outside Kimironko market")), "/community-leader/reports/r04", 5),
    n("n5", "u_bosco", msg("New message from {name}", { name: "Patrick Nshimiyimana" }), sample("Break-in on Akintwari street: request for information"), "/community-leader/inbox", 3),
    n("n6", "u_patrick", msg("New escalation from {name}", { name: "Jean Bosco Habimana" }), codeTitle("TR-3049", sample("House break-in on Akintwari street")), "/institution/reports/r08", 8),
    n("n7", "u_patrick", msg("Critical report routed to you"), codeTitle("TR-3061", sample("Assault near the Nyabugogo taxi park")), "/institution/reports", 4),
    n("n8", "u_diane", msg("{count} reports flagged by the community", { count: "2" }), msg("{codes} need a second look.", { codes: "TR-3057, TR-3065" }), "/admin/flagged", 1),
    n("n10", "u_pacifique", msg("Update requested on {code}", { code: "TR-3043" }), msg("{name} would like to know how far it is.", { name: "Rwanda Investigation Bureau" }), "/community-leader/reports/r02", 5),
    n("n11", "u_pacifique", msg("Update requested on {code}", { code: "TR-3049" }), msg("{name} would like to know how far it is.", { name: "Rwanda Investigation Bureau" }), "/community-leader/reports/r08", 6, true),
    n("n12", "u_bosco", msg("Update requested on {code}", { code: "TR-3049" }), msg("{name} would like to know how far it is.", { name: "Rwanda Investigation Bureau" }), "/community-leader/reports/r08", 6),
    n("n13", "u_gilbert", msg("Update requested on {code}", { code: "TR-3066" }), msg("{name} would like to know how far it is.", { name: "Rwanda Transport Development Agency" }), "/community-leader/reports/r25", 30),
    n("n14", "u_christine", msg("{code} was escalated to you", { code: "TR-3051" }), codeTitle("TR-3051", sample("Motorbikes racing on KG 17 Ave at night")), "/community-leader/reports/r10", 20),
    n("n15", "u_angelique", msg("{code} was escalated to you", { code: "TR-3067" }), codeTitle("TR-3067", sample("Landslide cut the road into town")), "/community-leader/reports/r26", 22),
    n("n16", "u_patrick", msg("{office} replied about {code}", { office: "cell:Kibagabaga", code: "TR-3049" }), sample("Two neighbours saw the white car. They will come to the cell office on Monday at 9:00 to give statements."), "/institution/reports/r08", 4),
    n("n17", "u_esperance", msg("{office} replied about {code}", { office: "province:north", code: "TR-3067" }), sample("The province has sent the request for national support. Engineers are expected tomorrow."), "/institution/reports/r26", 7),
    n("n18", "u_aline", msg("Is {code} really fixed?", { code: "TR-3048" }), msg("Tell us how it went. If the problem is still there, the report goes back to the office."), "/reports/r07", 26),
    n("n19", "u_aline", msg("{code} is on the Umuganda list", { code: "TR-3070" }), msg("Neighbours will work on it on {day}, from 8:00 to 11:00.", { day: isoDay(nextUmuganda(anchor)) }), "/reports/r29", 30),
    n("n20", "u_diane", msg("New feedback about the platform"), sample("Please let us choose a spot on the map when reporting, not only the village."), "/admin/feedbacks", 30, true),
    n("n9", "u_diane", msg("Weekly summary is ready"), msg("Reports are up {up}% this week, and {resolved}% were resolved.", { up: String(up), resolved: String(Math.round((week.rate ?? 0) * 100)) }), "/admin/analytics", 6),
  ]
}

function buildModActions(): ModAction[] {
  const a = (id: string, action: ModAction["action"], targetLabel: Text, hoursAgo: number, reason?: string, targetHref?: string): ModAction => ({
    id, byId: "u_grace", action, targetLabel, targetHref, reason, at: ago(hoursAgo),
  })
  return [
    a("ma1", "flag_cleared", codeTitle("TR-3055", sample("Broken traffic light at Kacyiru roundabout")), 11, sample("Checked with the reporter: details are accurate"), "/admin/reports/r14"),
    a("ma2", "flag_cleared", codeTitle("TR-3061", sample("Assault near the Nyabugogo taxi park")), 2, sample("Checked with the sector office: the report is accurate"), "/admin/reports/r20"),
    a("ma4", "suspended", "Thierry Habineza", 22, sample("Repeated abusive comments on other residents' reports")),
    a("ma5", "comment_removed", msg("Comment on {code}", { code: "TR-3051" }), 25, sample("Contained a phone number of a private person")),
    a("ma6", "unpublished", codeTitle("TR-3050", sample("Graffiti on the community hall")), 24 * 4.2, sample("Duplicate of TR-3037"), "/admin/reports/r09"),
    a("ma7", "warned", "Kevin Iradukunda", 24 * 5, sample("Posting the same report three times")),
    a("ma8", "flag_cleared", codeTitle("TR-3053", sample("Bag snatched outside the supermarket")), 24 * 9, sample("Checked with the reporter: details are accurate"), "/admin/reports/r12"),
  ]
}

/* ── Umuganda, follows, feedback and the audit log ───────────── */

/** Puts r29 and r30 on the list for the next Umuganda, and records r31 as fixed at the last one. */
function addUmuganda(reports: Report[]) {
  const next = isoDay(nextUmuganda(anchor))
  const now = new Date(anchor)
  const previous = lastSaturday(now.getFullYear(), now.getMonth() - (isoDay(lastSaturday(now.getFullYear(), now.getMonth())) === next ? 1 : 0))
  const find = (id: string) => reports.find((r) => r.id === id)
  const plan = (id: string, byId: string, hoursAgo: number, note: string) => {
    const r = find(id)
    if (!r) return
    r.status = "in_progress"
    r.umuganda = { date: next, byId, at: ago(hoursAgo), note }
    r.timeline.push({ id: `${id}_um`, kind: "umuganda", label: msg("Planned for Umuganda on {day}", { day: next }), byId, at: ago(hoursAgo), note })
    r.updatedAt = ago(hoursAgo)
  }
  plan("r29", "u_bosco", 30, sample("Bring hoes and sacks. We start at the bus stop end."))
  plan("r30", "u_pacifique", 52, sample("Village leaders will bring machetes. Gloves for everyone."))

  const done = find("r31")
  if (done) {
    const day = isoDay(previous)
    const at = new Date(previous.getTime() + 3 * HOUR).toISOString()
    const planned = new Date(previous.getTime() - 9 * 24 * HOUR).toISOString()
    done.umuganda = { date: day, byId: "u_pacifique", at: planned, done: { at, byId: "u_pacifique", note: sample("Forty neighbours filled the channel with stones and soil.") } }
    // The cell leader planned it and marked it done; nobody else "started work".
    const replaced = new Set(["Work started", "Marked as resolved"])
    done.timeline = done.timeline.filter((e) => !(e.kind === "status" && typeof e.label !== "string" && replaced.has(e.label.key)) && e.kind !== "photos")
    done.timeline.push(
      { id: "r31_ph", kind: "photos", label: msg("Photos of the fix added"), byId: "u_pacifique", at },
      { id: "r31_um", kind: "umuganda", label: msg("Planned for Umuganda on {day}", { day }), byId: "u_pacifique", at: planned },
      { id: "r31_umd", kind: "umuganda", label: msg("Fixed by neighbours during Umuganda"), byId: "u_pacifique", at, note: sample("Forty neighbours filled the channel with stones and soil.") },
      { id: "r31_res", kind: "status", label: msg("Marked as resolved"), byId: "u_pacifique", at },
    )
    done.photos = done.photos.map((p) => (p.stage === "after" ? { ...p, at, byId: "u_pacifique" } : p))
    done.timeline.sort((a, b) => a.at.localeCompare(b.at))
    done.updatedAt = at
  }
}

/** Reports some demo users follow, and when they last looked, so their lists show what is new. */
function addFollows(reports: Report[]) {
  const follow = (userId: string, id: string, seenHoursAfterCreated?: number) => {
    const r = reports.find((x) => x.id === id)
    if (!r) return
    if (!r.followers.includes(userId)) r.followers.push(userId)
    if (seenHoursAfterCreated !== undefined) {
      r.seenBy = { ...r.seenBy, [userId]: new Date(new Date(r.createdAt).getTime() + seenHoursAfterCreated * HOUR).toISOString() }
    }
  }
  follow("u_aline", "r02", 1)
  follow("u_aline", "r03", 29)
  follow("u_aline", "r27", 2)
  follow("u_aline", "r29")
  follow("u_bosco", "r08", 9)
  follow("u_bosco", "r27", 27)
  follow("u_patrick", "r20", 1)
  follow("u_diane", "r25", 40)
  follow("u_diane", "r26", 2)
  follow("u_diane", "r28", 8)
  // Aline has seen how her older reports ended.
  for (const r of reports) if (r.authorId === "u_aline" && r.id.startsWith("h")) r.seenBy = { ...r.seenBy, u_aline: r.updatedAt }
}

const FEEDBACK_NOTES = [
  sample("Fixed quickly. Thank you to the team that came."),
  sample("It took a while, but it is done and the street feels safer."),
  sample("Good work. The leader kept us informed the whole time."),
  sample("Resolved, but nobody told us when they were coming."),
  sample("Very happy. The crew cleaned up after themselves too."),
  sample("It was fixed, but it took more than two weeks."),
]

/** Reporters' verdicts on resolved reports, and a few notes about the platform. */
function buildFeedback(reports: Report[]): Feedback[] {
  const rand = prng(42_26)
  const list: Feedback[] = []
  for (const r of reports) {
    // Aline has not rated TR-3048 yet, so her dashboard asks her to.
    if (r.status !== "resolved" || r.id === "r07" || r.authorId.startsWith("n_") || rand() < 0.25) continue
    const done = resolvedAt(r) ?? new Date(r.updatedAt).getTime()
    const roll = rand()
    const rating = (roll < 0.05 ? 1 : roll < 0.13 ? 2 : roll < 0.3 ? 3 : roll < 0.62 ? 4 : 5) as Feedback["rating"]
    const note = rand() < 0.55 ? FEEDBACK_NOTES[rating >= 5 ? (rand() < 0.5 ? 0 : 4) : rating === 4 ? (rand() < 0.5 ? 1 : 2) : rand() < 0.5 ? 3 : 5] : undefined
    const at = new Date(Math.min(anchor - HOUR, done + (2 + rand() * 40) * HOUR)).toISOString()
    list.push({ id: `fb_${r.id}`, userId: r.authorId, reportId: r.id, rating, fixed: true, comment: note, at })
    r.timeline.push({ id: `${r.id}_fb`, kind: "feedback", label: msg("The reporter rated the response {rating} out of 5", { rating: String(rating) }), byId: r.authorId, at, note })
  }
  const platform = (id: string, userId: string, rating: Feedback["rating"], topic: Feedback["topic"], comment: string, hoursAgo: number): Feedback => ({ id, userId, rating, topic, comment, at: ago(hoursAgo) })
  list.push(
    platform("fb_p1", "u_kevin", 4, "idea", sample("Please let us choose a spot on the map when reporting, not only the village."), 30),
    platform("fb_p2", "u_josiane", 5, "praise", sample("Reporting in Kinyarwanda makes it easy for my parents to use."), 70),
    platform("fb_p3", "u_samuel", 2, "problem", sample("Photos take a long time to upload on a weak connection."), 24 * 4),
    platform("fb_p4", "u_claudine", 4, "idea", sample("An SMS when my report changes status would help, I do not always open the app."), 24 * 9),
  )
  return list.sort((a, b) => b.at.localeCompare(a.at))
}

/** What the audit log already knows: every step in the sample reports, sign-ins, alerts and settings. */
function buildAudit(state: Pick<DemoState, "users" | "reports" | "alerts" | "modActions" | "feedback">): AuditEntry[] {
  const known = new Set(state.users.map((u) => u.id))
  const list: AuditEntry[] = []
  const add = (e: Omit<AuditEntry, "id">) => {
    if (known.has(e.actorId)) list.push({ id: `au_${list.length}`, ...e })
  }

  for (const r of state.reports) {
    const target = codeTitle(r.code, r.title)
    const href = `/admin/reports/${r.id}`
    for (const e of r.timeline) {
      const key = typeof e.label === "string" ? e.label : e.label.key
      const base = { actorId: e.byId, target, href, at: e.at, detail: e.label }
      switch (e.kind) {
        case "created":
          add({ ...base, area: "reports", action: msg("Submitted a report"), detail: msg("{category} · {priority}", { category: r.category, priority: r.priority }) })
          break
        case "status":
          if (key === "Taken off the public list") add({ ...base, area: "moderation", action: msg("Unpublished a report"), detail: e.note })
          else add({ ...base, area: "reports", action: msg("Changed the status") })
          break
        case "escalated":
          add({ ...base, area: "reports", action: key === "Escalated to {name}" ? msg("Handed a report to an institution") : msg("Escalated a report") })
          break
        case "assigned":
          add({ ...base, area: "reports", action: msg("Took charge of a report") })
          break
        case "photos":
          add({ ...base, area: "reports", action: key === "Photos of the fix added" ? msg("Added photos of the fix") : msg("Added photos"), detail: undefined })
          break
        case "followup":
          add({ ...base, area: key === "Progress update from {office}" ? "messages" : "reports", action: key === "Progress update from {office}" ? msg("Replied to a message") : msg("Asked offices for an update"), detail: e.note })
          break
        case "note":
          add({ ...base, area: "reports", action: key === "Checked on site by {office}" ? msg("Checked a report on site") : msg("Posted an official update"), detail: undefined })
          break
        case "umuganda":
          add({ ...base, area: "reports", action: key === "Fixed by neighbours during Umuganda" ? msg("Marked an Umuganda task as done") : msg("Planned a report for Umuganda") })
          break
        case "feedback":
          add({ ...base, area: "feedback", action: msg("Rated how a report was handled"), detail: e.note })
          break
        case "priority":
          add({ ...base, area: "reports", action: msg("Changed the priority") })
          break
      }
    }
  }

  for (const a of state.alerts) add({ actorId: a.createdById, area: "alerts", action: msg("Sent an alert"), target: a.title, href: "/admin/alerts", at: a.createdAt, detail: msg("{severity} · {area}", { severity: a.severity, area: a.area }) })

  for (const f of state.feedback) {
    if (!f.reportId) add({ actorId: f.userId, area: "feedback", action: msg("Sent feedback about the platform"), href: "/admin/feedbacks", at: f.at, detail: f.comment })
  }

  const MOD: Record<ModAction["action"], { area: AuditEntry["area"]; action: Text } | undefined> = {
    unpublished: undefined, // already in the report's timeline
    flag_cleared: { area: "moderation", action: msg("Cleared a flag") },
    suspended: { area: "people", action: msg("Suspended an account") },
    reinstated: { area: "people", action: msg("Reinstated an account") },
    warned: { area: "moderation", action: msg("Warned a user") },
    comment_removed: { area: "moderation", action: msg("Removed a comment") },
    report_deleted: { area: "moderation", action: msg("Deleted a report") },
    photo_removed: { area: "moderation", action: msg("Removed a photo") },
  }
  for (const a of state.modActions) {
    const kind = MOD[a.action]
    if (kind) add({ actorId: a.byId, ...kind, target: a.targetLabel, href: a.targetHref, at: a.at, detail: a.reason })
  }

  // New residents created their own accounts; staff sign in most working mornings.
  for (const u of state.users) {
    const days = (anchor - new Date(u.joinedAt).getTime()) / (24 * HOUR)
    if (u.role === "resident" && days < 90) add({ actorId: u.id, area: "auth", action: msg("Created an account"), target: u.name, at: u.joinedAt, detail: msg("{sector}, {district}", { sector: u.place.sector, district: u.place.district }) })
  }
  const rand = prng(7_2026)
  const regulars = ["u_diane", "u_grace", "u_bosco", "u_patrick", "u_pacifique", "u_christine", "u_gilbert", "u_aline"]
  for (let day = 0; day < 21; day++) {
    for (const id of regulars) {
      if (rand() < (id === "u_aline" ? 0.3 : 0.75)) {
        add({ actorId: id, area: "auth", action: msg("Signed in"), at: ago(day * 24 + 1 + rand() * 9), detail: msg("Email and password") })
      }
    }
  }

  add({ actorId: "u_diane", area: "settings", action: msg("Turned a setting on"), target: msg("Require a photo with every report"), href: "/admin/settings", at: ago(24 * 19) })
  add({ actorId: "u_diane", area: "settings", action: msg("Turned a setting off"), target: msg("Route reports to institutions automatically"), href: "/admin/settings", at: ago(24 * 19 - 0.1) })
  add({ actorId: "u_diane", area: "people", action: msg("Added an account"), target: "Didier Kwizera", href: "/admin/users", at: ago(24 * 33), detail: msg("{role}", { role: "institution" }) })
  add({ actorId: "u_diane", area: "settings", action: msg("Updated an institution's details"), target: "Rwanda Energy Group", href: "/admin/institutions/inst_reg", at: ago(24 * 12) })

  list.sort((a, b) => b.at.localeCompare(a.at))
  // Steps on reports far outnumber everything else: keep the latest of those, and all of the rest.
  const isStep = (e: AuditEntry) => e.area === "reports" || e.area === "feedback"
  let room = AUDIT_LIMIT * 0.8 - list.filter((e) => !isStep(e)).length
  return list.filter((e) => !isStep(e) || room-- > 0).map((e, i) => ({ ...e, id: `au_${i}` }))
}

/* ── Seed ───────────────────────────────────────────────────── */

/* ── Coverage: every figure in the demo has something to show ── */

/*
 * The hand-written reports and the generated history leave some offices, institutions and people with
 * nothing in a figure or a tab. The functions below add plausible activity for exactly those gaps, so
 * every page of the demo has data to show. Each one only adds what is missing.
 */

const COVER = {
  ask: sample("How far has this got? Please tell us what your office knows so far."),
  answer: sample("We visited the site this week. The work is planned for the coming days."),
  toLeader: { subject: sample("Request for the list of open cases"), body: sample("Good morning. Could you send us the reports your office is still working on, with the latest news on each? We will prioritise the urgent ones.") },
  leaderReply: sample("Thank you. I have shared the list with my team and will send updates by Friday."),
  fromLeader: { subject: sample("Support needed for the next Umuganda"), body: sample("We are planning to clear the drainage channels at the next Umuganda. Could you lend us tools and two technicians for the morning?") },
  toInstitution: { subject: sample("Residents are asking for news"), body: sample("Hello. Residents keep asking when the work will start. Could you give us a date we can share at the next community meeting?") },
  institutionReply: sample("Our team will be on site this week. We will confirm the day once the crew is scheduled."),
  fromInstitution: { subject: sample("Please confirm the site location"), body: sample("Hello. Before our crew goes out, could you confirm the exact location and the best person to meet on site?") },
  notFixed: sample("It worked for one night and then the problem came back."),
  adminReply: sample("Thank you for raising this. I have asked the district to support you."),
}

/** A report counts as recently resolved when its fix is inside the last 25 days. */
const resolvedRecently = (s: ReportSeed) => s.status === "resolved" && stepAgo(s, 0.85) < 24 * 25

/** Report types for the reports added to each office, chosen so an institution can ask that office about them. */
const OFFICE_TYPES: Record<AdminLevel, CategoryId[]> = {
  village: ["noise", "lighting", "other"],
  cell: ["lighting", "other", "noise"],
  sector: ["road", "lighting", "water"],
  district: ["water", "road", "lighting"],
  province: ["road", "disaster", "water"],
  country: ["disaster", "security", "road"],
}

function coverageSeeds(users: User[], base: ReportSeed[]): ReportSeed[] {
  const residents = users.filter((u) => u.role === "resident" && u.status === "active")
  const sectors = DISTRICTS.flatMap((district) => GEOGRAPHY[district].map((s) => ({ ...s, district })))
  const seeds: ReportSeed[] = []
  const add = (s: Omit<ReportSeed, "id" | "code" | "title" | "description" | "address" | "author" | "district" | "sector" | "cell" | "village"> & { author?: string; where?: Place }) => {
    const n = seeds.length
    const items = HISTORY[s.category]
    const { title, description, ...shots } = items[n % items.length]
    // Spread the added reports across the country, unless the caller names a place.
    const sector = sectors[(n * 97 + 3) % sectors.length]
    const { where = placeIn(sector.district, sector.name), ...rest } = s
    const local = residents.filter((r) => r.place.district === where.district)
    seeds.push({
      id: `c${String(n).padStart(2, "0")}`,
      code: 3100 + n,
      title,
      description,
      address: LANDMARKS[(n * 3) % LANDMARKS.length],
      author: local[n % local.length].id,
      upvotes: 2 + (n % 9),
      ...shots,
      ...rest,
      ...where,
    })
  }
  const all = () => [...base, ...seeds]
  // Only the types the demo has sample reports for (HISTORY); an institution with none of them is left out.
  const sampled = INSTITUTIONS.map((i) => ({ ...i, categories: i.categories.filter((c) => HISTORY[c]?.length) })).filter((i) => i.categories.length > 0)

  // Every institution has reports handed to it at each stage, one still to start, and a new one of its types.
  for (const inst of sampled) {
    const type = (i: number) => inst.categories[i % inst.categories.length]
    const mine = () => all().filter((s) => inst.categories.includes(s.category))
    const handed = () => mine().filter((s) => s.institution)
    if (!handed().some((s) => s.status === "received")) add({ category: type(0), status: "received", institution: true, priority: "high", hoursAgo: 30, level: "sector" })
    if (!handed().some((s) => s.status === "in_progress")) add({ category: type(1), status: "in_progress", institution: true, priority: "critical", hoursAgo: 24 * 4, level: "cell" })
    if (!handed().some(resolvedRecently)) add({ category: type(2), status: "resolved", institution: true, priority: "medium", hoursAgo: 24 * 9, level: "cell" })
    if (!mine().some((s) => s.status === "received" && !s.institution && s.hoursAgo < FIRST_LOOK)) add({ category: type(0), status: "received", priority: "medium", hoursAgo: 5 })
    if (!mine().some((s) => openStatus(s.status) && (s.priority === "high" || s.priority === "critical"))) add({ category: type(1), status: "received", priority: "high", hoursAgo: 20, level: "cell" })
  }

  // At every level of office, an open report each institution can follow.
  for (const inst of sampled) {
    for (const [i, level] of LEVELS.entries()) {
      if (all().some((s) => inst.categories.includes(s.category) && !s.institution && openStatus(s.status) && seedLevel(s) === level)) continue
      add({
        category: inst.categories[i % inst.categories.length],
        status: i % 2 ? "in_progress" : "received",
        level,
        priority: level === "country" ? "high" : "medium",
        hoursAgo: 24 * (3 + i) + 7,
      })
    }
  }

  // Every demo office has reports of its own at each stage; closed ones never get past the cell.
  for (const level of LEVELS) {
    const leader = users.find((u) => u.id === DEMO_LEADERS[level])
    if (!leader) continue
    const office = () => all().filter((s) => seedLevel(s) === level && sameUnit(leader.place, seedPlace(s), level))
    const need: ReportStatus[] = level === "cell" ? ["closed", "received", "in_progress", "resolved"] : ["received", "in_progress", "resolved"]
    need.forEach((status, i) => {
      const has = office().some((s) => s.status === status && (status !== "resolved" || resolvedRecently(s)))
      if (has) return
      add({
        category: OFFICE_TYPES[level][i % OFFICE_TYPES[level].length],
        status,
        level,
        priority: status === "received" ? "high" : "medium",
        hoursAgo: status === "received" ? 26 : status === "closed" ? 24 * 3 : status === "in_progress" ? 24 * 5 : 24 * 12,
        closedWhy: status === "closed" ? sample("Not enough detail to act on. Please resubmit with a location.") : undefined,
        where: leader.place,
      })
    })
  }

  // Aline has one report that was closed without action, so her list shows every outcome.
  if (!all().some((s) => s.author === "u_aline" && s.status === "closed")) {
    add({ category: "noise", status: "closed", priority: "low", hoursAgo: 24 * 6, author: "u_aline", where: place("Kimironko", "Kibagabaga", "Akintwari"), closedWhy: sample("Not enough detail to act on. Please resubmit with a location.") })
  }
  return seeds
}

/** Update requests, and inbox conversations for every demo office and institution. */
function coverageMessages(users: User[], reports: Report[], base: Message[]): Message[] {
  const out: Message[] = []
  const messages = () => [...base, ...out]
  const accountOf = (instId: string) => DEMO_INSTITUTION_ACCOUNTS[instId]
  const ask = (inst: Institution, r: Report, answer: boolean, hoursAgo: number) => {
    if (!r.leaderId) return
    const batch = `cf${out.length}`
    out.push({
      id: `${batch}_${r.level}`,
      to: r.leaderId,
      fromId: accountOf(inst.id),
      reportId: r.id,
      followUp: { batch, institutionId: inst.id, level: r.level },
      subject: msg("Update request: {code}", { code: r.code }),
      body: COVER.ask,
      createdAt: ago(hoursAgo),
      read: answer,
      replies: answer ? [{ id: `${batch}_r`, fromId: r.leaderId, body: COVER.answer, createdAt: ago(hoursAgo / 2) }] : [],
    })
  }

  // Each institution has asked about its reports: one answered, one still waiting.
  for (const inst of INSTITUTIONS) {
    const asked = () => messages().filter((m) => m.followUp?.institutionId === inst.id)
    const candidates = reports.filter((r) => inst.categories.includes(r.category) && r.leaderId && (r.status === "received" || r.status === "in_progress"))
    // Only a report that had been sent by then can be asked about.
    const sentBefore = (hoursAgo: number) => candidates.filter((r) => r.createdAt < ago(hoursAgo))
    const answered = sentBefore(50)[0]
    if (!asked().some((m) => m.replies.some((x) => x.fromId === m.to)) && answered) ask(inst, answered, true, 50)
    const waiting = sentBefore(9).find((r) => r.id !== answered?.id) ?? sentBefore(9)[0]
    if (!asked().some((m) => !m.replies.some((x) => x.fromId === m.to)) && waiting) ask(inst, waiting, false, 9)
  }

  // Every demo office has an update request to answer.
  for (const level of LEVELS) {
    const leaderId = DEMO_LEADERS[level]
    if (messages().some((m) => m.to === leaderId && m.followUp && !m.replies.some((x) => x.fromId === leaderId))) continue
    const r = reports.find((x) => x.leaderId === leaderId && x.level === level && openStatus(x.status) && INSTITUTIONS.some((i) => i.categories.includes(x.category)))
    const inst = r && INSTITUTIONS.find((i) => i.categories.includes(r.category))
    if (r && inst) ask(inst, r, false, 10)
  }

  // Inbox conversations: one unread, one already answered, one sent.
  const converse = (inbox: string, own: string, partner: string, write: { subject: string; body: string }, reply: string, send: { subject: string; body: string }, sendTo: string) => {
    const mine = messages().filter((m) => m.to === inbox && !m.followUp)
    const key = inbox.replace(/\W/g, "")
    if (!mine.some((m) => !m.read)) out.push({ id: `cm_${key}_u`, to: inbox, fromId: partner, subject: write.subject, body: write.body, createdAt: ago(5), read: false, replies: [] })
    if (!mine.some((m) => m.replies.some((x) => x.fromId === own)))
      out.push({ id: `cm_${key}_r`, to: inbox, fromId: partner, subject: write.subject, body: write.body, createdAt: ago(60), read: true, replies: [{ id: `cm_${key}_rr`, fromId: own, body: reply, createdAt: ago(57) }] })
    if (!messages().some((m) => m.fromId === own && m.to !== inbox && !m.followUp))
      out.push({ id: `cm_${key}_s`, to: sendTo, fromId: own, subject: send.subject, body: send.body, createdAt: ago(30), read: true, replies: [] })
  }
  for (const level of LEVELS) {
    const leaderId = DEMO_LEADERS[level]
    const partner = level === "village" || level === "cell" || level === "sector" ? "u_innocent" : "u_diane"
    converse(leaderId, leaderId, partner, COVER.toLeader, COVER.leaderReply, COVER.fromLeader, `institution:${level === "district" || level === "province" ? "inst_wasac" : "inst_reg"}`)
  }
  converse(DEMO_ACCOUNTS.admin, DEMO_ACCOUNTS.admin, DEMO_LEADERS.district, COVER.fromLeader, COVER.adminReply, COVER.toLeader, DEMO_LEADERS.province)
  converse("u_grace", "u_grace", DEMO_LEADERS.sector, COVER.fromLeader, COVER.adminReply, COVER.toLeader, DEMO_LEADERS.country)
  INSTITUTIONS.forEach((inst, i) => {
    const own = accountOf(inst.id)
    if (!users.some((u) => u.id === own)) return
    // Each institution writes to a different office, so no inbox fills up with the same message.
    converse(`institution:${inst.id}`, own, DEMO_LEADERS[LEVELS[(i + 1) % LEVELS.length]], COVER.toInstitution, COVER.institutionReply, COVER.fromInstitution, DEMO_LEADERS[LEVELS[i % LEVELS.length]])
  })
  return out
}

/** Reports the demo's staff follow: one open with news since they looked, one resolved this month. */
function addCoverageFollows(users: User[], reports: Report[]) {
  const follow = (userId: string, r: Report, seen: "before" | "after") => {
    if (!r.followers.includes(userId)) r.followers.push(userId)
    const at = seen === "before" ? new Date(r.createdAt).getTime() + HOUR : new Date(r.updatedAt).getTime() + HOUR
    r.seenBy = { ...r.seenBy, [userId]: new Date(at).toISOString() }
  }
  const scopes: [string, (r: Report) => boolean][] = [
    ...LEVELS.map((level): [string, (r: Report) => boolean] => {
      const leader = users.find((u) => u.id === DEMO_LEADERS[level])!
      return [leader.id, (r) => sameUnit(leader.place, r.place, level)]
    }),
    ...INSTITUTIONS.flatMap((inst): [string, (r: Report) => boolean][] =>
      [DEMO_INSTITUTION_ACCOUNTS[inst.id], SECOND_MEMBER[inst.id]].filter(Boolean).map((id) => [id, (r) => inst.categories.includes(r.category) || r.institutionId === inst.id]),
    ),
    ["u_diane", () => true],
    ["u_grace", (r) => r.category === "suspicious" || r.category === "noise"],
  ]
  for (const [userId, inScope] of scopes) {
    const followed = () => reports.filter((r) => r.followers.includes(userId))
    const pool = reports.filter((r) => inScope(r) && r.status !== "closed" && r.timeline.length > 1)
    const news = pool.find((r) => openStatus(r.status) && !r.followers.includes(userId))
    if (news && !followed().some((r) => { const seen = r.seenBy?.[userId]; return !seen || r.updatedAt > seen })) follow(userId, news, "before")
    const fixed = pool.find((r) => r.status === "resolved" && (resolvedAt(r) ?? 0) > anchor - 25 * 24 * HOUR && !r.followers.includes(userId))
    if (fixed && !followed().some((r) => r.status === "resolved" && (resolvedAt(r) ?? 0) > anchor - 25 * 24 * HOUR)) follow(userId, fixed, "before")
    const calm = pool.find((r) => openStatus(r.status) && !r.followers.includes(userId))
    if (calm && followed().length < 3) follow(userId, calm, "after")
  }
  // Aline has confirmed reports her neighbours sent.
  reports
    .filter((r) => r.place.sector === "Kimironko" && r.authorId !== "u_aline" && r.status !== "closed")
    .slice(0, 3)
    .forEach((r) => {
      if (!r.upvotes.includes("u_aline")) r.upvotes.push("u_aline")
    })
}

/** A rating for every institution's recent work, and one fix the reporter says did not hold. */
function addCoverageFeedback(reports: Report[], feedback: Feedback[]) {
  const recent = (fb: Feedback) => new Date(fb.at).getTime() > anchor - 80 * 24 * HOUR
  INSTITUTIONS.forEach((inst, i) => {
    const handed = reports.filter((r) => r.institutionId === inst.id)
    if (feedback.some((fb) => recent(fb) && handed.some((r) => r.id === fb.reportId))) return
    const r = handed.find((x) => x.status === "resolved" && !feedback.some((fb) => fb.reportId === x.id))
    if (!r) return
    const at = new Date(Math.min(anchor - HOUR, (resolvedAt(r) ?? anchor) + 6 * HOUR)).toISOString()
    const rating = (i % 3 === 0 ? 4 : 5) as Feedback["rating"]
    feedback.push({ id: `fb_${r.id}`, userId: r.authorId, reportId: r.id, rating, fixed: true, comment: FEEDBACK_NOTES[i % FEEDBACK_NOTES.length], at })
    r.timeline.push({ id: `${r.id}_fb`, kind: "feedback", label: msg("The reporter rated the response {rating} out of 5", { rating: String(rating) }), byId: r.authorId, at })
  })
  if (feedback.some((fb) => fb.reopened)) return
  // The reporter said a fix did not hold, which sent the report back to the office.
  // A fix whose office and institution have others, so reopening it empties no one's figures. One already
  // rated is fine: the reporter changed their mind, so the new verdict replaces the old one.
  const offices = new Set(Object.values(DEMO_LEADERS))
  const resolved = reports.filter((x) => x.status === "resolved" && !x.authorId.startsWith("n_"))
  const spare = (x: Report) => !offices.has(x.leaderId ?? "") && (!x.institutionId || resolved.filter((y) => y.institutionId === x.institutionId).length > 2)
  const r = resolved.find((x) => spare(x) && !feedback.some((fb) => fb.reportId === x.id)) ?? resolved.find(spare)
  if (!r) return
  const old = feedback.findIndex((fb) => fb.reportId === r.id)
  if (old >= 0) feedback.splice(old, 1)
  r.timeline = r.timeline.filter((e) => e.kind !== "feedback")
  const at = ago(20)
  feedback.push({ id: `fb_${r.id}`, userId: r.authorId, reportId: r.id, rating: 2, fixed: false, reopened: true, comment: COVER.notFixed, at })
  r.timeline.push({ id: `${r.id}_fb`, kind: "feedback", label: msg("The reporter rated the response {rating} out of 5", { rating: "2" }), byId: r.authorId, at, note: COVER.notFixed })
  r.timeline.push({ id: `${r.id}_reopen`, kind: "status", label: msg("Reopened: the reporter says it is not fixed"), byId: r.authorId, at })
  r.status = "received"
  r.updatedAt = at
}

/** The second team member at each institution that has one. */
const SECOND_MEMBER: Record<string, string> = { inst_rib: "u_jado", inst_rnp: "u_fiston", inst_reg: "u_liliane", inst_wasac: "u_honore", inst_rtda: "u_vedaste" }

/**
 * Reports an institution has started or finished belong to one team member. Its demo account takes the
 * first, then the second member and the account take turns; reports not started yet stay with nobody.
 */
function assignWork(users: User[], reports: Report[]) {
  const turn = new Map<string, number>()
  const byOldest = [...reports].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  // Reports being worked on first, so the account always has one in progress.
  for (const r of [...byOldest.filter((x) => x.status === "in_progress"), ...byOldest.filter((x) => x.status === "resolved")]) {
    const inst = r.institutionId
    if (!inst) continue
    const account = DEMO_INSTITUTION_ACCOUNTS[inst]
    const second = SECOND_MEMBER[inst]
    const n = turn.get(inst) ?? 0
    turn.set(inst, n + 1)
    const who = second && n % 2 === 1 ? second : account
    if (!users.some((u) => u.id === who)) continue
    r.assigneeId = who
    if (who !== account) for (const e of r.timeline) if (e.byId === account && e.kind !== "escalated") e.byId = who
    const started = r.timeline.find((e) => e.kind === "status" && e.byId === who)
    const name = users.find((u) => u.id === who)!.name
    r.timeline.push({ id: `${r.id}_as`, kind: "assigned", label: msg("Assigned to {name}", { name }), byId: account, at: started?.at ?? r.updatedAt })
  }
}

/** Alerts each demo office broadcast: one live and critical, one that has ended. */
function coverageAlerts(): Alert[] {
  const live = (id: string, by: string, area: string, title: string, message: string, hours: number, acks: number): Alert => ({
    id, title, message, severity: "critical", area, createdById: by, createdAt: ago(hours), expiresAt: later(18), active: true, acknowledgedBy: crowd(acks, `${id}_ack`),
  })
  const ended = (id: string, by: string, area: string, title: string, message: string, hours: number, acks: number): Alert => ({
    id, title, message, severity: "warning", area, createdById: by, createdAt: ago(hours), expiresAt: ago(hours - 48), active: true, acknowledgedBy: crowd(acks, `${id}_ack`),
  })
  const notice = (id: string, by: string, severity: Alert["severity"], area: string, title: string, message: string, hours: number, until: number, acks: number): Alert => ({
    id, title, message, severity, area, createdById: by, createdAt: ago(hours), expiresAt: later(until), active: true, acknowledgedBy: crowd(acks, `${id}_ack`),
  })
  return [
    live("ca1", "u_pacifique", sample("Kibagabaga cell, Kimironko"), sample("Fallen power cable on KG 15 Rd: keep away"), sample("A power cable came down near the Kibagabaga health centre after the storm. REG has been called. Keep children and animals away until it is repaired."), 3, 34),
    ended("ca2", "u_pacifique", sample("Kibagabaga cell, Kimironko"), sample("Water cut in Kibagabaga on Tuesday"), sample("WASAC cut the water on Tuesday from 08:00 to 16:00 to repair a pipe. Supply is back to normal."), 24 * 8, 21),
    live("ca3", "u_bosco", "Kimironko, Gasabo", sample("Burst water main on KG 9 Ave: road closed"), sample("A water main burst near the market and the road is flooded. Use KG 11 Ave instead until WASAC finishes the repair."), 5, 47),
    ended("ca4", "u_bosco", "Kimironko, Gasabo", sample("Night patrols during the market festival"), sample("Extra night patrols ran in Kimironko during the market festival. Thank you for staying alert."), 24 * 12, 30),
    live("ca5", "u_christine", sample("Gasabo district"), sample("Landslide risk on hillside roads in Gasabo"), sample("After three days of heavy rain, the slopes above several roads in Gasabo are unstable. Avoid walking along them and report any cracks."), 8, 62),
    ended("ca6", "u_christine", sample("Gasabo district"), sample("Road works on the Kimironko–Remera road"), sample("Road works slowed traffic between Kimironko and Remera for a week. The road is fully open again."), 24 * 15, 18),
    live("ca7", "u_gilbert", sample("City of Kigali"), sample("Severe storm expected across Kigali tonight"), sample("Strong winds and heavy rain are expected from 20:00. Secure roofs and loose objects and avoid low-lying roads."), 2, 88),
    ended("ca8", "u_gilbert", sample("City of Kigali"), sample("Car-free day on Sunday"), sample("Main roads in the city centre were closed to cars on Sunday morning for the car-free day."), 24 * 9, 40),
    live("ca9", "u_angelique", "Rwanda", sample("Flood warning near rivers across the country"), sample("Rivers are rising after heavy rain in several provinces. Stay away from riverbanks and do not cross flooded bridges."), 6, 120),
    // Elsewhere in the country, from the districts themselves.
    notice("ca11", "u_district_musanze", "warning", sample("Musanze district"), sample("Road into Musanze closed by a landslide"), sample("The road into town is blocked by a landslide. Motorbikes and people on foot can use the path through the neighbouring cell. Cars should wait until the road is cleared."), 28, 24 * 2, 39),
    notice("ca12", "u_district_rubavu", "warning", sample("Rubavu district"), sample("Strong winds on Lake Kivu: keep boats ashore"), sample("Strong winds are expected on the lake until tomorrow evening. Fishing boats and small passenger boats should stay ashore."), 9, 30, 26),
    notice("ca13", "u_district_nyagatare", "warning", sample("Nyagatare district"), sample("Bush fire risk after three dry weeks"), sample("Grass and bush are very dry. Do not burn fields or rubbish, and report any smoke at once."), 40, 24 * 5, 31),
    notice("ca14", "u_district_huye", "info", sample("Huye district"), sample("Water cut in Huye town on Wednesday"), sample("WASAC will repair the main pipe on Wednesday from 08:00 to 15:00. Please store enough water for the day."), 22, 24 * 2, 18),
    notice("ca15", "u_district_rusizi", "info", sample("Rusizi district"), sample("New street lights in Kamembe"), sample("Forty new street lights now work between the market and the bus park. Thank you to everyone who reported the dark stretch."), 24 * 3, 24 * 4, 22),
    ended("ca10", "u_angelique", "Rwanda", sample("National tree planting week"), sample("Thank you to everyone who joined the national tree planting week in every district."), 24 * 20, 75),
  ]
}

/** Recent notifications for every demo account: an alert, a report update and a message, the newest unread. */
function coverageNotifications(users: User[], reports: Report[], alerts: Alert[], base: Notification[]): Notification[] {
  const out: Notification[] = []
  const week = anchor - 7 * 24 * HOUR
  const alertHref: Record<User["role"], (a: Alert) => string> = {
    resident: (a) => `/alerts/${a.id}`,
    leader: () => "/community-leader/alerts",
    institution: () => "/institution",
    admin: () => "/admin/alerts",
  }
  const accounts = [DEMO_ACCOUNTS.resident, ...LEVELS.map((l) => DEMO_LEADERS[l]), ...Object.values(DEMO_INSTITUTION_ACCOUNTS), ...Object.values(SECOND_MEMBER), "u_grace", DEMO_ACCOUNTS.admin]
  const liveAlert = alerts.find((a) => a.id === "ca7") ?? alerts[0]
  accounts.forEach((userId, i) => {
    const user = users.find((u) => u.id === userId)
    if (!user) return
    const mine = [...base, ...out].filter((n) => n.userId === userId)
    const recent = (kind: Notification["kind"]) => mine.some((n) => (n.kind ?? "report") === kind && new Date(n.createdAt).getTime() > week)
    const push = (kind: Notification["kind"], title: Text, body: Text, href: string, hoursAgo: number, read: boolean) =>
      out.push({ id: `cn_${userId}_${kind}`, userId, kind, title, body, href, createdAt: ago(hoursAgo), read })
    if (!recent("alert")) push("alert", msg("Critical alert in your area"), liveAlert.title, alertHref[user.role](liveAlert), 2 + (i % 4), false)
    if (!recent("report")) {
      const r = reports.find((x) => x.status === "in_progress" && x.followers.includes(userId)) ?? reports.find((x) => x.status === "in_progress")
      if (r) push("report", msg("{code} status: {status}", { code: r.code, status: r.status }), codeTitle(r.code, r.title), reportHref(user.role, r.id), 6 + (i % 5), true)
    }
    // Only leaders and institutions have an inbox.
    if ((user.role === "leader" || user.role === "institution") && !recent("message"))
      push("message", msg("New message from {name}", { name: "Diane Ingabire" }), COVER.toLeader.subject, `${ROLE_MAP[user.role].home}/inbox`, 20 + (i % 7), true)
  })
  return out
}

/** The platform's settings before an administrator changes them: for the seed and the sample data alike. */
export const STARTING_SETTINGS: DemoState["settings"] = {
  allowAnonymous: true,
  requirePhoto: true,
  autoRouteToInstitutions: false,
  smsAlerts: true,
  emailDigest: true,
  disabledCategories: [],
  responseCritical: 30,
  responseHigh: 4 * 60,
  responseMedium: 24 * 60,
  responseLow: 3 * 24 * 60,
  resolveDays: 14,
}

/** The sample data as it is at a moment, in milliseconds. The same moment always gives the same data. */
export function createSeed(at = Math.floor(Date.now() / 60_000) * 60_000): DemoState {
  anchor = at
  const users = buildUsers()
  const seeds = [...FEATURED, ...buildHistory(users)]
  const reports = [...seeds, ...coverageSeeds(users, seeds)]
    .map((s) => fromSeed(s, users))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  assignWork(users, reports)
  const base = buildMessages()
  const messages = [...base, ...coverageMessages(users, reports, base)]
  addFollowUpEvents(reports, messages)
  addUmuganda(reports)
  const feedback = buildFeedback(reports)
  addCoverageFeedback(reports, feedback)
  feedback.sort((a, b) => b.at.localeCompare(a.at))
  // Follows come after feedback, which can reopen a report, so they see each report as it ends up.
  addFollows(reports)
  addCoverageFollows(users, reports)
  for (const r of reports) r.timeline.sort((a, b) => a.at.localeCompare(b.at))
  // About a third of residents asked for critical alerts by SMS.
  for (const u of users) if (u.role === "resident" && hash(u.id) % 3 === 0) u.prefs = { areaAlerts: true, reportUpdates: true, comments: true, sms: true, weeklyDigest: false }
  const alerts = [...buildAlerts(), ...coverageAlerts()]
  // Aline acknowledged the alerts for her cell.
  for (const a of alerts) if (["a4", "a5", "ca1"].includes(a.id) && !a.acknowledgedBy.includes("u_aline")) a.acknowledgedBy.push("u_aline")
  const baseNotifications = buildNotifications(reports)
  const notifications = [...baseNotifications, ...coverageNotifications(users, reports, alerts, baseNotifications)].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const modActions = buildModActions()

  return {
    version: DEMO_VERSION,
    seededAt: at,
    currentUserId: null,
    users,
    institutions: INSTITUTIONS.map((i) => ({ ...i, leaderId: DEMO_INSTITUTION_ACCOUNTS[i.id] })),
    reports,
    alerts,
    messages,
    notifications,
    modActions,
    feedback,
    audit: buildAudit({ users, reports, alerts, modActions, feedback }),
    settings: { ...STARTING_SETTINGS, disabledCategories: [...STARTING_SETTINGS.disabledCategories] },
  }
}
