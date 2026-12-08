// Emplacements de départ des châteaux : calculés d'après la carte seule (graine, taille, type), si bien que l'aperçu
// du menu et la partie montrent exactement les mêmes. Chaque château est posé, parmi des candidats tirés au hasard,
// le plus loin possible des autres et des bords (répartition régulière), avec un léger bonus de sol fertile.
import { CONFIG } from '../config';
import { Rng } from '../rng';
import { buildCheck } from '../sim/build';
import { fertilityAt, type Terrain } from './terrain';

export interface Spot { x: number; y: number }

export function startSpots(terrain: Terrain, n: number, seed: number): Spot[] {
  // carte serrée : un tirage glouton peut laisser des royaumes sans place ; on recommence (même graine → même résultat)
  let best: Spot[] = [];
  for (let attempt = 0; attempt < 8 && best.length < n; attempt++) {
    const s = trySpots(terrain, n, seed + attempt * 7919, attempt);
    if (s.length > best.length) best = s;
  }
  return best;
}

function trySpots(terrain: Terrain, n: number, seed: number, attempt: number): Spot[] {
  const rng = new Rng((seed * 2654435761) ^ 0x5b075);
  const size = terrain.size, m = CONFIG.mapSize.margin;
  const spots: Spot[] = [];
  const shapes = () => spots.map((s, i) => ({ kind: 'castle' as const, owner: `s${i}`, x: s.x, y: s.y, r: CONFIG.buildings.castle.radius }));
  for (let i = 0; i < n; i++) {
    const others = shapes();
    let best: (Spot & { s: number }) | null = null;
    for (let k = 0, tries = 0; k < CONFIG.mapSize.spotCandidates * (1 + attempt) && tries < 4000 * (1 + attempt); tries++) {
      const x = Math.round(m + rng.next() * (size - 2 * m)), y = Math.round(m + rng.next() * (size - 2 * m));
      if (buildCheck({ terrain, buildings: others as never }, 'new', 'castle', x, y)) continue;
      k++;
      let near = Infinity;
      for (const o of spots) near = Math.min(near, Math.hypot(o.x - x, o.y - y));
      // un bord compte comme un voisin à la moitié de l'espacement : on ne colle pas les royaumes aux bords
      const edge = Math.min(x, y, size - x, size - y) * 2;
      const s = Math.min(near, edge + m) + fertilityAt(terrain, x, y) * 40 + rng.next() * 20;
      if (!best || s > best.s) best = { x, y, s };
    }
    if (!best) break; // carte trop petite : le placement automatique fera au mieux
    spots.push({ x: best.x, y: best.y });
  }
  return spots;
}

/** Distance moyenne de chaque château à son plus proche voisin (u). */
export function meanNearest(spots: Spot[]): number {
  if (spots.length < 2) return 0;
  let sum = 0;
  for (const a of spots) {
    let d = Infinity;
    for (const b of spots) if (a !== b) d = Math.min(d, Math.hypot(a.x - b.x, a.y - b.y));
    sum += d;
  }
  return sum / spots.length;
}
