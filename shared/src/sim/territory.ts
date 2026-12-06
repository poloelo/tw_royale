// Territoire de ravitaillement : chaque case de la carte appartient au bâtiment le plus influent
// (influence = 1 − distance / rayon). Dans sa zone (ou celle d'un allié) : on construit, on voit tout,
// on va plus vite et on ne s'use pas. Dehors et hors route, les armées perdent peu à peu des soldats.
import { CONFIG } from '../config';
import { NEUTRAL, type BuildingKind, type PlayerId } from '../types';
import { setCount } from './armies';
import { allied, type World } from './state';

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

export type Ground = 'own' | 'enemy' | 'neutral';

/** Nature du terrain pour un joueur : sa zone ou une zone alliée, une zone ennemie, ou personne. */
export function groundFor(world: World, pid: PlayerId, x: number, y: number): Ground {
  const o = territoryAt(territory(world), x, y);
  if (o === null) return 'neutral';
  return allied(world, o, pid) ? 'own' : 'enemy';
}

/** Une route (ou une route commerciale) passe-t-elle ici ? */
export function onRoad(world: World, x: number, y: number): boolean {
  const t = world.terrain;
  const i = Math.floor(x / t.cell), j = Math.floor(y / t.cell);
  if (i < 0 || j < 0 || i >= t.w || j >= t.h) return false;
  return world.roadCount[j * t.w + i] > 0;
}

/** L'armée s'use-t-elle (hors de sa zone ou d'une zone alliée, hors route) ? Les mercenaires sont payés d'avance. */
export function suffersAttrition(world: World, owner: PlayerId, x: number, y: number, merc = false): boolean {
  return !merc && groundFor(world, owner, x, y) !== 'own' && !onRoad(world, x, y);
}

/** Multiplicateur de vitesse : avantage du terrain chez soi, gêne chez l'ennemi. */
export function homeSpeed(world: World, owner: PlayerId, x: number, y: number): number {
  const g = groundFor(world, owner, x, y);
  return g === 'own' ? CONFIG.territory.homeSpeed : g === 'enemy' ? CONFIG.territory.enemySpeed : 1;
}

/** Usure des armées hors ravitaillement. */
export function stepAttrition(world: World, dt: number) {
  const rate = CONFIG.territory.attrition;
  if (rate <= 0) return;
  for (const a of world.armies.values()) {
    if (a.dead || !suffersAttrition(world, a.owner, a.x, a.y, a.mercUntil !== null)) continue;
    a.supplyAcc += a.count * rate * dt;
    const lost = Math.floor(a.supplyAcc);
    if (lost > 0) {
      a.supplyAcc -= lost;
      setCount(a, a.count - lost);
      world.stats.attritionDeaths += lost;
    }
  }
}
