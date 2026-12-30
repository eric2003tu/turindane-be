import { Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { GEOGRAPHY, PROVINCES, provinceOf, sectorOf, type Geography } from '../domain/catalog.js';
import { GeographyRegistry } from './geography.registry.js';
import type { CellDto, PlaceMatchDto, PlaceSearchQueryDto, ProvinceDto, SectorDto } from './geography.dto.js';

/** Folds case and accents, so "kibag" finds "Kibagabaga" and "nyamata" finds "Nyamata". */
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

interface IndexedPlace extends PlaceMatchDto {
  key: string;
}

/**
 * Rwanda's provinces, districts, sectors, cells and villages. The hierarchy lives in the database;
 * GeographyRegistry keeps it in memory, so answers never wait for the database or the cache.
 */
@Injectable()
export class GeographyService {
  /** Every unit once, for search: about 17,000 entries, built on first use and again after a reload. */
  private index?: { version: number; places: IndexedPlace[] };

  constructor(private readonly registry: GeographyRegistry) {}

  /** The whole hierarchy in one answer, for apps that keep it (the frontend's place pickers and map). */
  tree(): Geography {
    if (!this.registry.loaded) throw new ServiceUnavailableException('The administrative hierarchy is not loaded yet');
    return { provinces: PROVINCES, sectors: GEOGRAPHY };
  }

  provinces(): ProvinceDto[] {
    return PROVINCES.map((p) => ({
      id: p.id,
      label: p.label,
      districts: p.districts.map((name) => ({ name, sectors: GEOGRAPHY[name]?.length ?? 0 })),
    }));
  }

  sectors(district: string): SectorDto[] {
    const sectors = GEOGRAPHY[district];
    if (!sectors) throw new NotFoundException(`No district is called ${district}`);
    return sectors.map((s) => ({ name: s.name, at: s.at, r: s.r, cells: Object.keys(s.cells).length }));
  }

  cells(district: string, sector: string): CellDto[] {
    const found = sectorOf(district, sector);
    if (!found) throw new NotFoundException(`${district} has no sector called ${sector}`);
    return Object.entries(found.cells).map(([name, villages]) => ({ name, villages }));
  }

  search({ q, level, limit }: PlaceSearchQueryDto): PlaceMatchDto[] {
    const needle = fold(q);
    const starts: PlaceMatchDto[] = [];
    const contains: PlaceMatchDto[] = [];
    for (const { key, ...place } of this.places()) {
      if (level && place.level !== level) continue;
      const at = key.indexOf(needle);
      if (at === 0) starts.push(place);
      else if (at > 0) contains.push(place);
      if (starts.length >= limit) break;
    }
    return [...starts, ...contains].slice(0, limit);
  }

  private places(): IndexedPlace[] {
    if (this.index?.version === this.registry.version) return this.index.places;
    const out: IndexedPlace[] = [];
    for (const p of PROVINCES) {
      for (const district of p.districts) {
        const province = provinceOf(district);
        out.push({ key: fold(district), level: 'district', name: district, province, district });
        for (const s of GEOGRAPHY[district] ?? []) {
          out.push({ key: fold(s.name), level: 'sector', name: s.name, province, district, sector: s.name });
          for (const [cell, villages] of Object.entries(s.cells)) {
            out.push({ key: fold(cell), level: 'cell', name: cell, province, district, sector: s.name, cell });
            for (const village of villages) out.push({ key: fold(village), level: 'village', name: village, province, district, sector: s.name, cell, village });
          }
        }
      }
    }
    // Bigger units first, so "Huye" finds the district before its villages.
    const rank = { district: 0, sector: 1, cell: 2, village: 3 };
    const places = out.sort((a, b) => rank[a.level] - rank[b.level]);
    this.index = { version: this.registry.version, places };
    return places;
  }
}
