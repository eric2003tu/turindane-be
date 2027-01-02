import type { CategoryId, Institution } from '../domain/types.js';
import { INSTITUTIONS, STARTING_SETTINGS } from './demo-data.js';

/** An institution as a row, with no staff member: leader and institution point at each other, so it is set later if at all. */
export function institutionRow(i: Institution, at: Date) {
  return {
    id: i.id,
    name: i.name,
    shortName: i.shortName,
    description: i.description,
    phone: i.phone,
    email: i.email,
    address: i.address,
    coverage: i.coverage,
    website: i.website ?? null,
    cover: i.cover ?? null,
    logo: i.logo ?? null,
    leaderId: null,
    createdAt: at,
    updatedAt: at,
  };
}

/** The institution in charge of each type of report: the first that lists it. */
export function categoryRows(institutions: Institution[]) {
  const inCharge = new Map<CategoryId, string>();
  for (const i of institutions) for (const c of i.categories) if (!inCharge.has(c)) inCharge.set(c, i.id);
  return [...inCharge].map(([category, institutionId]) => ({ category, institutionId }));
}

/**
 * What the platform starts with, and no people: its settings, Rwanda's public institutions and the types of
 * report each is in charge of. The system administrator is added on its own (system-admin.ts).
 */
export function startingRows(at = new Date()) {
  return {
    settings: { id: 'platform', ...STARTING_SETTINGS, disabledCategories: [...STARTING_SETTINGS.disabledCategories], updatedAt: at },
    institutions: INSTITUTIONS.map((i) => institutionRow(i, at)),
    institutionCategories: categoryRows(INSTITUTIONS),
  };
}

export type StartingRows = ReturnType<typeof startingRows>;
