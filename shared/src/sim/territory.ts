// Territoire : chaque case de la carte appartient au bâtiment le plus influent (influence = 1 − distance / rayon).
// On ne construit que dans sa zone, on y voit tout ; la carte politique dessine ces zones.
import { CONFIG } from '../config';
import { NEUTRAL, type BuildingKind, type PlayerId } from '../types';
import type { World } from './state';

/** Grille du territoire, partagée telle quelle par toutes les vues (ne pas modifier). */
export interface TerritoryGrid {
  version: number;
  n: number;
  cell: number;
  /** Index dans `ids` du propriétaire de chaque case (−1 : personne). */
  owner: Int16Array;
  ids: PlayerId[];
}

/** Rayon d'influence d'un bâtiment (0 : aucun). */
export function territoryRadius(b: { kind: BuildingKind; level: number }): number {
  const R = CONFIG.territory.radius[b.kind] ?? 0;
  if (b.kind === 'site' && b.level > 0) return CONFIG.territory.richSiteRadius;
  return b.kind === 'castle' ? R * (1 + CONFIG.territory.castleLevelGrowth * b.level) : R;
}

interface Shape { owner: PlayerId; kind: BuildingKind; x: number; y: number; level: number }

/** Calcule une grille de territoire à partir de bâtiments (le client et les bots s'en servent aussi pour un aperçu). */
export function computeTerritory(buildings: Iterable<Shape>, alive: (p: PlayerId) => boolean, version = 0): TerritoryGrid {
  const cell = CONFIG.territory.cell, n = Math.ceil(CONFIG.world.size / cell);
  const best = new Float32Array(n * n), owner = new Int16Array(n * n).fill(-1);
  const ids: PlayerId[] = [], idx = new Map<PlayerId, number>();
  for (const b of buildings) {
    const R = territoryRadius(b);
    if (R <= 0 || b.owner === NEUTRAL || !alive(b.owner)) continue;
    let o = idx.get(b.owner);
    if (o === undefined) { o = ids.length; ids.push(b.owner); idx.set(b.owner, o); }
    const i0 = Math.max(0, Math.floor((b.x - R) / cell)), i1 = Math.min(n - 1, Math.floor((b.x + R) / cell));
    const j0 = Math.max(0, Math.floor((b.y - R) / cell)), j1 = Math.min(n - 1, Math.floor((b.y + R) / cell));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const v = 1 - Math.hypot((i + 0.5) * cell - b.x, (j + 0.5) * cell - b.y) / R;
        const c = j * n + i;
        if (v > 0 && v > best[c]) { best[c] = v; owner[c] = o; }
      }
    }
  }
  return { version, n, cell, owner, ids };
}

/** Propriétaire du territoire en (x, y) (null : personne). */
export function territoryAt(t: TerritoryGrid, x: number, y: number): PlayerId | null {
  const i = Math.floor(x / t.cell), j = Math.floor(y / t.cell);
  if (i < 0 || j < 0 || i >= t.n || j >= t.n) return null;
  const o = t.owner[j * t.n + i];
  return o < 0 ? null : t.ids[o];
}

const cache = new WeakMap<World, { tick: number; grid: TerritoryGrid; dirty: boolean }>();

/** Le territoire change (construction, destruction, prise) : recalcul au prochain accès. */
export function markTerritoryDirty(world: World) {
  const c = cache.get(world);
  if (c) c.dirty = true;
}

/** Territoire courant (recalculé au plus toutes les `refresh` s, ou après un changement de bâtiments). */
export function territory(world: World): TerritoryGrid {
  const c = cache.get(world);
  const every = Math.round(CONFIG.territory.refresh * CONFIG.tickRate);
  if (c && !c.dirty && world.tick - c.tick < every) return c.grid;
  const grid = computeTerritory(world.buildings.values(), (p) => !!world.players.get(p)?.alive, (c?.grid.version ?? 0) + 1);
  cache.set(world, { tick: world.tick, grid, dirty: false });
  return grid;
}

/** Une route (ou une route commerciale) passe-t-elle ici ? */
/** Route pavée en (x, y) ? */
export function pavedAt(world: World, x: number, y: number): boolean {
  const t = world.terrain;
  const i = Math.floor(x / t.cell), j = Math.floor(y / t.cell);
  if (i < 0 || j < 0 || i >= t.w || j >= t.h) return false;
  return world.pavedCount[j * t.w + i] > 0;
}

export function onRoad(world: World, x: number, y: number): boolean {
  const t = world.terrain;
  const i = Math.floor(x / t.cell), j = Math.floor(y / t.cell);
  if (i < 0 || j < 0 || i >= t.w || j >= t.h) return false;
  return world.roadCount[j * t.w + i] > 0;
}
