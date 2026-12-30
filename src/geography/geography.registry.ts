import { Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { geographyLoaded, PROVINCE_IDS, setGeography, type Geography, type ProvinceId, type SectorGeo } from '../domain/catalog.js';
import { Database } from '../database/database.service.js';

const RETRY_MS = 15_000;
const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name);

/**
 * Holds Rwanda's administrative hierarchy in memory, read from the database (Province … Village).
 * Place checks, alerts' areas and the map need it on every request, and it changes only with a new seed,
 * so it is read once at startup and again after a seed. If the database is not ready yet, it tries again.
 */
@Injectable()
export class GeographyRegistry implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(GeographyRegistry.name);
  private retry?: NodeJS.Timeout;
  /** Goes up with every load, so anything built from the hierarchy knows to build it again. */
  version = 0;

  constructor(private readonly db: Database) {}

  get loaded(): boolean {
    return geographyLoaded();
  }

  async onModuleInit(): Promise<void> {
    await this.reload().catch((error: unknown) => this.tryAgainLater(error));
  }

  onApplicationShutdown(): void {
    clearTimeout(this.retry);
  }

  /** Reads the hierarchy again. Returns the number of villages, 0 when the database has none yet. */
  async reload(): Promise<number> {
    const started = Date.now();
    const geography = await this.read();
    if (!geography) {
      this.logger.warn('The database has no administrative hierarchy yet: run npm run db:seed:geography');
      return 0;
    }
    setGeography(geography);
    this.version++;
    const sectors = Object.values(geography.sectors).flat();
    const cells = sectors.flatMap((s) => Object.values(s.cells));
    const villages = cells.reduce((n, list) => n + list.length, 0);
    this.logger.log(
      `Hierarchy loaded: ${geography.provinces.length} provinces, ${Object.keys(geography.sectors).length} districts, ${sectors.length} sectors, ${cells.length} cells, ${villages} villages (${Date.now() - started} ms)`,
    );
    return villages;
  }

  private tryAgainLater(error: unknown) {
    this.logger.error(`Could not read the administrative hierarchy; trying again in ${RETRY_MS / 1000} s`, { error: (error as Error)?.message });
    this.retry = setTimeout(() => void this.reload().catch((e: unknown) => this.tryAgainLater(e)), RETRY_MS);
    this.retry.unref();
  }

  private async read(): Promise<Geography | null> {
    const orm = this.db.orm;
    const [provinces, districts, sectors, cells, villages] = await Promise.all([
      orm.Province.select('id', 'name', 'position').all(),
      orm.District.select('id', 'name', 'provinceId').all(),
      orm.Sector.select('id', 'name', 'districtId', 'mapX', 'mapY', 'mapRadius').all(),
      orm.Cell.select('id', 'name', 'sectorId').all(),
      orm.Village.select('name', 'cellId').all(),
    ]);
    if (provinces.length === 0) return null;

    const villagesOf = new Map<string, string[]>();
    for (const v of villages) (villagesOf.get(v.cellId) ?? villagesOf.set(v.cellId, []).get(v.cellId)!).push(v.name);
    const cellsOf = new Map<string, typeof cells>();
    for (const c of cells) (cellsOf.get(c.sectorId) ?? cellsOf.set(c.sectorId, []).get(c.sectorId)!).push(c);
    const sectorsOf = new Map<string, typeof sectors>();
    for (const s of sectors) (sectorsOf.get(s.districtId) ?? sectorsOf.set(s.districtId, []).get(s.districtId)!).push(s);

    const districtName = new Map(districts.map((d) => [d.id, d.name]));
    const byDistrict: Record<string, SectorGeo[]> = {};
    for (const [districtId, list] of sectorsOf) {
      byDistrict[districtName.get(districtId)!] = list.sort(byName).map((s) => ({
        name: s.name,
        at: { x: s.mapX, y: s.mapY },
        r: s.mapRadius,
        cells: Object.fromEntries(
          (cellsOf.get(s.id) ?? []).sort(byName).map((c) => [c.name, (villagesOf.get(c.id) ?? []).sort((a, b) => a.localeCompare(b))]),
        ),
      }));
    }
    return {
      provinces: provinces
        .filter((p): p is typeof p & { id: ProvinceId } => (PROVINCE_IDS as string[]).includes(p.id))
        .sort((a, b) => a.position - b.position)
        .map((p) => ({
          id: p.id,
          label: p.name,
          districts: districts
            .filter((d) => d.provinceId === p.id)
            .map((d) => d.name)
            .sort((a, b) => a.localeCompare(b)),
        })),
      sectors: byDistrict,
    };
  }
}
