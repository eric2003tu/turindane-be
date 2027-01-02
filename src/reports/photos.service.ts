import { Injectable } from '@nestjs/common';
import { and, or } from '@prisma/orm-postgres/orm-client';
import { CacheService } from '../cache/cache.service.js';
import { unique } from '../common/batch.js';
import { pageWindow, toPage, type Page } from '../common/pagination.js';
import { Database } from '../database/database.service.js';
import { toPersonDto } from '../users/users.mapper.js';
import { UsersRepository } from '../users/users.repository.js';
import type { LibraryPhotoDto, PhotoFiguresDto, PhotosQueryDto } from './photos.dto.js';
import { codeOf } from './reports.types.js';

const CODE = /^(?:UW|TR)-?(\d+)$/i;

/** Every photo on every report, for administrators. */
@Injectable()
export class PhotosService {
  constructor(
    private readonly db: Database,
    private readonly users: UsersRepository,
    private readonly cache: CacheService,
  ) {}

  async list(query: PhotosQueryDto): Promise<Page<LibraryPhotoDto>> {
    const { stage, category, district, by } = query;
    const since = query.since ? new Date(query.since) : undefined;
    const until = query.until ? new Date(query.until) : undefined;
    const q = query.q?.trim();
    const code = q ? CODE.exec(q) : null;
    const matching = () =>
      this.db.orm.ReportPhoto.with((w) => stage !== undefined && w.where({ stage }))
        .with((w) => !!since && w.where((p) => p.at.gte(since!)))
        .with((w) => !!until && w.where((p) => p.at.lt(until!)))
        .with((w) => category !== undefined && w.where((p) => p.report.some((r) => r.category.eq(category!))))
        .with((w) => district !== undefined && w.where((p) => p.report.some((r) => r.district.eq(district!))))
        .with((w) => !!code && w.where((p) => p.report.some((r) => r.number.eq(Number(code![1])))))
        .with((w) => !!q && !code && w.where((p) => p.report.some((r) => r.title.ilike(`%${q}%`))))
        .with((w) => by === 'resident' && w.where((p) => p.by.some((u) => u.role.eq('resident'))))
        .with((w) => by === 'staff' && w.where((p) => p.by.some((u) => u.role.neq('resident'))));
    const { offset, limit } = pageWindow(query);
    const oldest = query.sort === 'oldest';
    const [rows, totals] = await Promise.all([
      matching()
        .orderBy([(p) => (oldest ? p.at.asc() : p.at.desc()), (p) => (oldest ? p.id.asc() : p.id.desc())])
        .offset(offset)
        .limit(limit)
        .all(),
      matching().aggregate((a) => ({ count: a.count() })),
    ]);
    const reportIds = unique(rows.map((p) => p.reportId));
    const userIds = unique(rows.map((p) => p.byId));
    const [reports, people] = await Promise.all([
      reportIds.length ? this.db.orm.Report.select('id', 'number', 'title', 'category', 'district', 'sector', 'cell').where((r) => r.id.in(reportIds)).all() : Promise.resolve([]),
      userIds.length ? this.users.findMany(userIds) : Promise.resolve([]),
    ]);
    const report = new Map(reports.map((r) => [r.id, r]));
    const person = new Map(people.map((u) => [u.id, toPersonDto(u)]));
    const items = rows.flatMap((p): LibraryPhotoDto[] => {
      const r = report.get(p.reportId);
      if (!r) return [];
      return [
        {
          id: p.id,
          src: p.src,
          stage: p.stage,
          at: p.at.toISOString(),
          by: p.byId ? person.get(p.byId) : undefined,
          report: { id: r.id, code: codeOf(r), title: r.title, category: r.category, district: r.district, sector: r.sector, cell: r.cell },
        },
      ];
    });
    return toPage(items, Number(totals.count), query);
  }

  figures(): Promise<PhotoFiguresDto> {
    return this.cache.remember('reports', ['photo-figures'], async () => {
      const orm = this.db.orm;
      const week = new Date(Date.now() - 7 * 86_400_000);
      const [photos, withPhotos, recent, after, openWithout] = await Promise.all([
        orm.ReportPhoto.aggregate((a) => ({ count: a.count() })),
        orm.ReportPhoto.groupBy('reportId').aggregate((a) => ({ count: a.count() })),
        orm.ReportPhoto.where((p) => p.at.gte(week)).aggregate((a) => ({ count: a.count() })),
        orm.ReportPhoto.where({ stage: 'after' }).aggregate((a) => ({ count: a.count() })),
        orm.Report.where((r) => and(or(r.status.eq('received'), r.status.eq('in_progress')), r.photos.none())).aggregate((a) => ({ count: a.count() })),
      ]);
      return {
        photos: Number(photos.count),
        reports: withPhotos.length,
        week: Number(recent.count),
        after: Number(after.count),
        openWithout: Number(openWithout.count),
      };
    }, 60_000);
  }
}
