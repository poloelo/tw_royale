// Villes libres : calculées d'après la carte et les emplacements de départ seuls (graine, taille, type, nombre de
// joueurs), si bien que l'aperçu du menu et la partie montrent exactement les mêmes.
// - quelques bourgs autour de chaque emplacement de départ (la première expansion) ;
// - les autres villes ENTRE les royaumes (deux emplacements presque à égale distance) : villes fertiles sur les bonnes
//   terres, villes de passage à un gué ou à un col, quelques villes riches. Ce sont les points de conflit.
import { CONFIG } from '../config';
import { Rng } from '../rng';
import { siteCheck } from '../sim/build';
import { TOWN_KINDS, type TownKind } from '../types';
import type { Spot } from './spots';
import { T, fertilityAt, isBuildableTerrain, typeAt, type Terrain } from './terrain';

export interface TownSite { x: number; y: number; kind: TownKind; garrison: number; r: number }

/** Rayon d'une ville libre (une ville riche est plus grande). */
export const townRadius = (kind: TownKind) => (kind === 'riche' ? CONFIG.towns.richRadius : CONFIG.buildings.town.radius);

/** Points de passage : gués (cases de gué regroupées) et cols (case praticable entre deux sommets infranchissables). */
export function crossings(t: Terrain): Spot[] {
  const out: Spot[] = [];
  const far = (x: number, y: number, d: number) => out.every((o) => Math.hypot(o.x - x, o.y - y) >= d);
  const step = 20;
  for (let y = 60; y < t.size - 60; y += step) {
    for (let x = 60; x < t.size - 60; x += step) {
      const ty = typeAt(t, x, y);
      if (ty === T.ford) { if (far(x, y, 220)) out.push({ x, y }); continue; }
      if (ty !== T.mountain && ty !== T.plain && ty !== T.forest) continue;
      // col : sommets de part et d'autre (sur un axe), passage libre sur l'axe perpendiculaire
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 4, ca = Math.cos(a), sa = Math.sin(a);
        const blocked = (d: number) => typeAt(t, x + ca * d, y + sa * d) === T.peak;
        const open = (d: number) => isBuildableTerrain(typeAt(t, x - sa * d, y + ca * d));
        if ((blocked(50) || blocked(80)) && (blocked(-50) || blocked(-80)) && open(60) && open(-60) && open(120) && open(-120)) {
          if (far(x, y, 260)) out.push({ x, y });
          break;
        }
      }
    }
  }
  return out;
}

export function townSites(terrain: Terrain, spots: Spot[], seed: number): TownSite[] {
  const W = CONFIG.towns, size = terrain.size, rng = new Rng((seed * 40503) ^ 0x70e5);
  const out: TownSite[] = [];
  const shapes = () => [
    ...spots.map((s) => ({ owner: 's', kind: 'castle' as const, x: s.x, y: s.y, r: CONFIG.buildings.castle.radius, level: 0 })),
    ...out.map((o) => ({ owner: 'n', kind: 'town' as const, x: o.x, y: o.y, r: o.r, level: 0 })),
  ];
  const free = (x: number, y: number, kind: TownKind) => {
    const m = 150;
    if (x < m || y < m || x > size - m || y > size - m) return false;
    if (out.some((o) => Math.hypot(o.x - x, o.y - y) < W.spacing)) return false;
    const r = townRadius(kind);
    if (siteCheck({ terrain, buildings: shapes() }, 'town', x, y)) return false;
    if (r > CONFIG.buildings.town.radius && siteCheck({ terrain, buildings: shapes() }, 'castle', x, y)) return false;
    return true;
  };
  const garrison = (kind: TownKind) => {
    const [a, b] = W.kinds[kind].garrison;
    return Math.round(a + rng.next() * (b - a));
  };
  const add = (x: number, y: number, kind: TownKind) => out.push({ x: Math.round(x), y: Math.round(y), kind, garrison: garrison(kind), r: townRadius(kind) });

  // 1. bourgs de départ : autour de chaque emplacement, plus près de lui que de tout autre
  const [d0, d1] = W.start.distance;
  for (const s of spots) {
    let placed = 0;
    for (let i = 0; i < 200 && placed < W.start.perPlayer; i++) {
      const a = rng.next() * Math.PI * 2, d = d0 + rng.next() * (d1 - d0);
      const x = s.x + Math.cos(a) * d, y = s.y + Math.sin(a) * d;
      if (spots.some((o) => o !== s && Math.hypot(o.x - x, o.y - y) < d + 120)) continue;
      if (!free(x, y, 'bourg')) continue;
      add(x, y, 'bourg');
      placed++;
    }
  }

  // 2. villes entre les royaumes : rapport des deux plus proches distances (1 = à égale distance)
  const between = (x: number, y: number, relax: number) => {
    if (spots.length < 2) return { ok: spots.length === 0 || Math.hypot(spots[0].x - x, spots[0].y - y) >= W.fromCastle, ratio: 0.8 };
    let a = Infinity, b = Infinity;
    for (const s of spots) {
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    return { ok: a >= W.fromCastle && b <= W.betweenMax / relax && a / b >= W.betweenRatio * relax, ratio: a / b };
  };
  const total = Math.round(W.perPlayer * Math.max(1, spots.length));
  const counts = {} as Record<TownKind, number>;
  let left = total;
  for (const k of TOWN_KINDS) { counts[k] = Math.floor(total * W.mix[k]); left -= counts[k]; }
  for (let i = 0; left > 0; i++, left--) counts[TOWN_KINDS[i % TOWN_KINDS.length]]++;
  if (total > 0 && counts.riche === 0) { counts.riche = 1; counts.bourg = Math.max(0, counts.bourg - 1); }

  const pass = crossings(terrain);
  // ordre : les plus exigeantes d'abord (passages, terres fertiles), riches au plus disputé
  const order: TownKind[] = ['passage', 'riche', 'fertile', 'bourg'];
  for (const kind of order) {
    for (let n = 0; n < counts[kind]; n++) {
      let best: { x: number; y: number; s: number } | null = null;
      // carte encombrée (eau, montagnes) : on relâche peu à peu la condition « entre deux royaumes »
      for (const relax of [1, 0.85, 0.7]) {
      if (best) break;
      for (let i = 0; i < W.candidates; i++) {
        let x: number, y: number;
        if (kind === 'passage') {
          if (pass.length === 0) break;
          const c = pass[Math.floor(rng.next() * pass.length)];
          const a = rng.next() * Math.PI * 2, d = 40 + rng.next() * (W.passage.reach - 40);
          x = c.x + Math.cos(a) * d; y = c.y + Math.sin(a) * d;
        } else { x = rng.next() * size; y = rng.next() * size; }
        const bw = between(x, y, relax);
        if (!bw.ok || !free(x, y, kind)) continue;
        let s = bw.ratio * 100 + rng.next() * 15;
        if (kind === 'fertile') {
          let f = 0;
          for (let k = 0; k < 8; k++) f += fertilityAt(terrain, x + Math.cos(k * 0.785) * 140, y + Math.sin(k * 0.785) * 140);
          f /= 8;
          if (f < W.minFertility * relax) continue;
          s += f * 120;
        }
        if (kind === 'riche') s += bw.ratio * 100; // la plus disputée possible
        // pas deux villes « entre » collées : on préfère s'écarter des autres
        let near = Infinity;
        for (const o of out) near = Math.min(near, Math.hypot(o.x - x, o.y - y));
        s += Math.min(near, 600) * 0.05;
        if (!best || s > best.s) best = { x, y, s };
      }
      }
      if (best) add(best.x, best.y, kind);
      // pas assez de gués ou de cols : une ville fertile à la place ; pas de bonne terre : un bourg
      else if (kind === 'passage') counts.fertile++;
      else if (kind !== 'bourg') counts.bourg++;
    }
  }
  return out;
}
