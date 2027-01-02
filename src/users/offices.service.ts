import { Injectable } from '@nestjs/common';
import { and, or } from '@prisma/orm-postgres/orm-client';
import { CacheService } from '../cache/cache.service.js';
import { LEVELS, levelRank, PRIVATE_FROM_LEVEL, provinceOf } from '../domain/catalog.js';
import { officeCode } from '../domain/hierarchy.js';
import type { AdminLevel, Place } from '../domain/types.js';
import { Database } from '../database/database.service.js';
import type { Orm } from '../prisma/db.js';
import type { UserRow } from './users.repository.js';

export interface Office {
  level: AdminLevel;
  /** "cell:Kibagabaga", "province:north", "country:": the frontend names it in the reader's language. */
  code: string;
  leader: UserRow | null;
}

/**
 * Local government: every place sits in a village, a cell, a sector, a district
 * and a province, and each unit, plus the country, has one leader on the platform.
 */
@Injectable()
export class OfficesService {
  constructor(
    private readonly db: Database,
    private readonly cache: CacheService,
  ) {}

  /**
   * The offices responsible for a place, from its village up to the national
   * level, each with its active leader (the longest-serving one if a unit
   * has two). One query for the whole chain; cached unless `orm` is a
   * transaction, which must read what it sees.
   */
  async chainFor(place: Place, orm?: Orm): Promise<Office[]> {
    const load = async (): Promise<Office[]> => {
      const province = provinceOf(place.district);
      const leaders = await (orm ?? this.db.orm).User.where({ role: 'leader', status: 'active' })
        .where((u) =>
          or(
            and(u.leaderLevel.eq('village'), u.district.eq(place.district), u.sector.eq(place.sector), u.cell.eq(place.cell), u.village.eq(place.village)),
            and(u.leaderLevel.eq('cell'), u.district.eq(place.district), u.sector.eq(place.sector), u.cell.eq(place.cell)),
            and(u.leaderLevel.eq('sector'), u.district.eq(place.district), u.sector.eq(place.sector)),
            and(u.leaderLevel.eq('district'), u.district.eq(place.district)),
            and(u.leaderLevel.eq('province'), u.province.eq(province)),
            u.leaderLevel.eq('country'),
          ),
        )
        .orderBy([(u) => u.joinedAt.asc(), (u) => u.id.asc()])
        .all();
      return LEVELS.map((level) => ({
        level,
        code: officeCode(place, level),
        leader: leaders.find((l) => l.leaderLevel === level) ?? null,
      }));
    };
    if (orm) return load();
    return this.cache.remember('users', ['chain', place.district, place.sector, place.cell, place.village], load);
  }

  /**
   * The leader of every unit at one level inside an area, for lists that break an area down: the sectors of
   * a district, the cells of a sector. The longest-serving one when a unit has two. Cached.
   */
  leadersIn(level: AdminLevel, area: { province?: string; district?: string; sector?: string; cell?: string }): Promise<UserRow[]> {
    return this.cache.remember('users', ['leaders-in', level, area.province ?? '', area.district ?? '', area.sector ?? '', area.cell ?? ''], async () => {
      const rows = await this.db.orm.User.where({ role: 'leader', status: 'active', leaderLevel: level })
        .with((q) => !!area.province && q.where({ province: area.province! }))
        .with((q) => !!area.district && q.where({ district: area.district! }))
        .with((q) => !!area.sector && q.where({ sector: area.sector! }))
        .with((q) => !!area.cell && q.where({ cell: area.cell! }))
        .orderBy([(u) => u.joinedAt.asc(), (u) => u.id.asc()])
        .all();
      const unit = (u: UserRow) =>
        level === 'village'
          ? `${u.district}/${u.sector}/${u.cell}/${u.village}`
          : level === 'cell'
            ? `${u.district}/${u.sector}/${u.cell}`
            : level === 'sector'
              ? `${u.district}/${u.sector}`
              : level === 'district'
                ? u.district
                : u.province;
      const seen = new Set<string>();
      return rows.filter((u) => !seen.has(unit(u)) && !!seen.add(unit(u)));
    });
  }

  /** The active leader of the unit a place is in, at one level. */
  async leaderOf(place: Place, level: AdminLevel, orm?: Orm): Promise<UserRow | null> {
    return (await this.chainFor(place, orm)).find((o) => o.level === level)?.leader ?? null;
  }

  /** The offices above `level` for a place, nearest first. */
  async above(place: Place, level: AdminLevel, orm?: Orm): Promise<Office[]> {
    return (await this.chainFor(place, orm)).filter((o) => levelRank(o.level) > levelRank(level));
  }

  /**
   * Where a private report (abuse) goes when no trained team has it: the nearest leader from the sector up.
   * The village and cell leaders are skipped: they are the likeliest to know the people involved.
   */
  async privateOffice(place: Place, orm?: Orm): Promise<Office | undefined> {
    return (await this.chainFor(place, orm)).find((o) => o.leader && levelRank(o.level) >= levelRank(PRIVATE_FROM_LEVEL));
  }

  /**
   * Where a new report starts: the lowest office with a leader, the village where it has one, else the
   * cell. With no leader at all it waits at the cell, the office residents know.
   */
  async firstOffice(place: Place, orm?: Orm): Promise<{ level: AdminLevel; leader: UserRow | null }> {
    for (const office of await this.chainFor(place, orm)) if (office.leader) return { level: office.level, leader: office.leader };
    return { level: 'cell', leader: null };
  }
}
