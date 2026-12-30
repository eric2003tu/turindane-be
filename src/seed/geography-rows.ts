import type { Geography } from '../domain/catalog.js';

/** "Rutagara II" → "rutagara-ii", "Nyarugenge" → "nyarugenge". */
export function slug(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * The hierarchy as rows for Province, District, Sector, Cell and Village. Ids are paths of slugs
 * ("gasabo.kimironko.kibagabaga"), so they are the same in every database and readable in URLs.
 * Two names that make the same slug under one parent get "-2", "-3".
 */
export function geographyRows(geography: Geography) {
  const childId = (parent: string, name: string, taken: Set<string>) => {
    const base = parent ? `${parent}.${slug(name)}` : slug(name);
    let id = base;
    for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
    taken.add(id);
    return id;
  };

  const provinces = geography.provinces.map((p, position) => ({ id: p.id, name: p.label, position }));
  const districts: { id: string; name: string; provinceId: string }[] = [];
  const sectors: { id: string; name: string; districtId: string; mapX: number; mapY: number; mapRadius: number }[] = [];
  const cells: { id: string; name: string; sectorId: string }[] = [];
  const villages: { id: string; name: string; cellId: string }[] = [];

  const districtIds = new Set<string>();
  for (const province of geography.provinces) {
    for (const district of province.districts) {
      const districtId = childId('', district, districtIds);
      districts.push({ id: districtId, name: district, provinceId: province.id });
      const sectorIds = new Set<string>();
      for (const sector of geography.sectors[district] ?? []) {
        const sectorId = childId(districtId, sector.name, sectorIds);
        sectors.push({ id: sectorId, name: sector.name, districtId, mapX: sector.at.x, mapY: sector.at.y, mapRadius: sector.r });
        const cellIds = new Set<string>();
        for (const [cell, names] of Object.entries(sector.cells)) {
          const cellId = childId(sectorId, cell, cellIds);
          cells.push({ id: cellId, name: cell, sectorId });
          const villageIds = new Set<string>();
          for (const village of new Set(names)) villages.push({ id: childId(cellId, village, villageIds), name: village, cellId });
        }
      }
    }
  }
  return { provinces, districts, sectors, cells, villages };
}

export type GeographyRows = ReturnType<typeof geographyRows>;
