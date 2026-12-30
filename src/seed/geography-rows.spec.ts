import { geographyRows, slug } from './geography-rows.js';
import { bundledGeography } from './places.js';

const rows = geographyRows(bundledGeography());

describe('geography rows', () => {
  it('covers the whole country', () => {
    expect(rows.provinces).toHaveLength(5);
    expect(rows.districts).toHaveLength(30);
    expect(rows.sectors).toHaveLength(416);
    expect(rows.cells.length).toBeGreaterThan(2100);
    expect(rows.villages.length).toBeGreaterThan(14_000);
  });

  it('gives every unit a unique, readable path id under its parent', () => {
    for (const list of [rows.districts, rows.sectors, rows.cells, rows.villages]) expect(new Set(list.map((r) => r.id)).size).toBe(list.length);
    const ids = new Set([...rows.provinces, ...rows.districts, ...rows.sectors, ...rows.cells].map((r) => r.id));
    expect(rows.sectors.every((s) => ids.has(s.districtId) && s.id.startsWith(`${s.districtId}.`))).toBe(true);
    expect(rows.villages.every((v) => ids.has(v.cellId) && v.id.startsWith(`${v.cellId}.`))).toBe(true);
    expect(rows.cells.find((c) => c.name === 'Kibagabaga')?.id).toBe('gasabo.kimironko.kibagabaga');
  });

  it('makes slugs without accents or spaces', () => {
    expect(slug('Rutagara II')).toBe('rutagara-ii');
    expect(slug("Ku Mu'ri")).toBe('ku-mu-ri');
    expect(slug('Gisozi ')).toBe('gisozi');
  });
});
