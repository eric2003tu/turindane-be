// Ported from the frontend (neighborhood-fe/src/lib/demo-data.ts, pinFor). Keep the two in step.
import { sectorOf } from './catalog.js';
import type { Place } from './types.js';

function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** A spot on the map inside the place's sector, always the same one for the same seed. */
export function pinFor(p: Place, seed: string) {
  const geo = sectorOf(p.district, p.sector);
  if (!geo) return { x: 0, y: 0 };
  const h = hash(seed);
  const angle = ((h % 3600) / 3600) * 2 * Math.PI;
  const distance = Math.sqrt(((h >>> 12) % 1000) / 1000) * geo.r * 0.95;
  return { x: Math.round(geo.at.x + Math.cos(angle) * distance), y: Math.round(geo.at.y + Math.sin(angle) * distance) };
}
