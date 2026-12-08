// Territoire : chaque case de la carte appartient au bâtiment le plus influent (influence = 1 − distance / rayon).
// On ne construit que dans sa zone, on y voit tout ; la carte politique dessine ces zones.
// Une seule définition de zone : chaque village, tour ou chantier est rattaché au château achevé de son propriétaire
// dont l'influence est la plus forte à son emplacement ; la sous-zone d'un château, ce sont les cases gagnées par lui
// ou par un bâtiment qui lui est rattaché. Un champ ou un marché dépend du château de la sous-zone de sa case ; posé sur
// une case qui n'est pas à son maître (orphelin), du château le plus influent, comme un village. Ce qui dépend d'un
// château part avec lui, et les bâtiments posés sur les cases gagnées par un village partent avec le village (siege.ts).
import { CONFIG } from '../config';
import { NEUTRAL, type BuildingKind, type EntityId, type PlayerId, type TownKind } from '../types';
import type { World } from './state';

/** Grille du territoire, partagée telle quelle par toutes les vues (ne pas modifier). */
export interface TerritoryGrid {
  version: number;
  n: number;
  cell: number;
  /** Index dans `ids` du propriétaire de chaque case (−1 : personne). */
  owner: Int16Array;
  ids: PlayerId[];
  /** Bâtiment qui gagne chaque case : index dans `srcIds` (−1 : personne). */
  src: Int16Array;
  /** Bâtiments qui ont une zone (châteaux, chantiers, villages, tours), dans l'ordre du calcul. */
  srcIds: EntityId[];
  /** Pour chaque bâtiment de `srcIds` : le château achevé dont il dépend (lui-même pour un château ; −1 : aucun). */
  srcCastle: EntityId[];
}

/** Rayon d'influence d'un bâtiment (0 : aucun). */
export function territoryRadius(b: { kind: BuildingKind; level: number; town?: TownKind | null }): number {
  const R = CONFIG.territory.radius[b.kind] ?? 0;
  // ville de passage prise : sa zone couvre le gué ou le col qu'elle tient
  if (b.kind === 'village' && b.town === 'passage') return CONFIG.towns.passage.zone;
  return b.kind === 'castle' ? R * (1 + CONFIG.territory.castleLevelGrowth * b.level) : R;
}

/** Un bâtiment vu par le calcul du territoire (bâtiment de la simulation ou de la vue). `buildLeft` (simulation) ou
 *  `build` (vue) : chantier de château, pas encore un château achevé. Sans `id` (aperçu de construction), les
 *  sources n'ont pas d'identifiant (−1). */
export interface TerritoryShape {
  id?: EntityId; owner: PlayerId; kind: BuildingKind; x: number; y: number; level: number; town?: TownKind | null;
  buildLeft?: number; build?: number;
}

/** Château achevé (pas un chantier). */
const doneCastle = (b: TerritoryShape) => b.kind === 'castle' && !((b.buildLeft ?? 0) > 0) && !((b.build ?? 0) > 0);

/** Influence d'un bâtiment de rayon `R` au point (x, y) : 1 − distance / R (négative au-delà du rayon). */
export const influenceAt = (b: { x: number; y: number }, R: number, x: number, y: number) => 1 - Math.hypot(x - b.x, y - b.y) / R;

/**
 * Château dont dépend un bâtiment : parmi les châteaux achevés de son propriétaire, celui dont l'influence (même
 * formule, prolongée au-delà du rayon) est la plus forte à son emplacement ; à égalité, le plus petit id.
 */
export function attachCastle<C extends TerritoryShape>(b: { x: number; y: number }, castles: Iterable<C>): C | null {
  let best: C | null = null, bv = -Infinity;
  for (const c of castles) {
    const v = influenceAt(c, territoryRadius(c), b.x, b.y);
    if (v > bv || (v === bv && best !== null && (c.id ?? -1) < (best.id ?? -1))) { bv = v; best = c; }
  }
  return best;
}

/** Calcule une grille de territoire à partir de bâtiments (le client s'en sert aussi pour un aperçu). */
export function computeTerritory(buildings: Iterable<TerritoryShape>, alive: (p: PlayerId) => boolean, version = 0): TerritoryGrid {
  const cell = CONFIG.territory.cell, n = Math.ceil(CONFIG.world.size / cell);
  const best = new Float32Array(n * n), owner = new Int16Array(n * n).fill(-1), src = new Int16Array(n * n).fill(-1);
  const ids: PlayerId[] = [], idx = new Map<PlayerId, number>();
  const sources: TerritoryShape[] = [];
  const castles = new Map<PlayerId, TerritoryShape[]>();
  for (const b of buildings) {
    const R = territoryRadius(b);
    if (R <= 0 || b.owner === NEUTRAL || !alive(b.owner)) continue;
    let o = idx.get(b.owner);
    if (o === undefined) { o = ids.length; ids.push(b.owner); idx.set(b.owner, o); }
    const s = sources.length;
    sources.push(b);
    if (doneCastle(b)) (castles.get(b.owner) ?? castles.set(b.owner, []).get(b.owner)!).push(b);
    const i0 = Math.max(0, Math.floor((b.x - R) / cell)), i1 = Math.min(n - 1, Math.floor((b.x + R) / cell));
    const j0 = Math.max(0, Math.floor((b.y - R) / cell)), j1 = Math.min(n - 1, Math.floor((b.y + R) / cell));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const v = influenceAt(b, R, (i + 0.5) * cell, (j + 0.5) * cell);
        const c = j * n + i;
        if (v > 0 && v > best[c]) { best[c] = v; owner[c] = o; src[c] = s; }
      }
    }
  }
  const srcCastle = sources.map((b) => (doneCastle(b) ? b.id ?? -1 : attachCastle(b, castles.get(b.owner) ?? [])?.id ?? -1));
  return { version, n, cell, owner, ids, src, srcIds: sources.map((b) => b.id ?? -1), srcCastle };
}

/** Index de la case qui contient (x, y) (−1 : hors carte). */
export function territoryCell(t: TerritoryGrid, x: number, y: number): number {
  const i = Math.floor(x / t.cell), j = Math.floor(y / t.cell);
  return i < 0 || j < 0 || i >= t.n || j >= t.n ? -1 : j * t.n + i;
}

/** Propriétaire du territoire en (x, y) (null : personne). */
export function territoryAt(t: TerritoryGrid, x: number, y: number): PlayerId | null {
  const c = territoryCell(t, x, y);
  const o = c < 0 ? -1 : t.owner[c];
  return o < 0 ? null : t.ids[o];
}

/** Bâtiment qui gagne la case (x, y) (null : personne). */
export function sourceAt(t: TerritoryGrid, x: number, y: number): EntityId | null {
  const c = territoryCell(t, x, y);
  const s = c < 0 ? -1 : t.src[c];
  return s < 0 ? null : t.srcIds[s];
}

/** Château dont la sous-zone couvre la case `c` (null : personne). */
export function zoneCastleOfCell(t: TerritoryGrid, c: number): EntityId | null {
  const s = c < 0 ? -1 : t.src[c];
  const k = s < 0 ? -1 : t.srcCastle[s];
  return k < 0 ? null : k;
}

/** Château dont la sous-zone couvre le point (x, y) (null : personne). */
export const zoneCastleAt = (t: TerritoryGrid, x: number, y: number) => zoneCastleOfCell(t, territoryCell(t, x, y));

/**
 * Château dont dépend chaque bâtiment d'un joueur (hors châteaux achevés), c'est-à-dire celui avec qui il part :
 * village, tour, chantier → le château achevé de son maître le plus influent chez lui (`attachCastle`) ; champ, marché
 * → celui de la sous-zone de sa case, ou, si la case n'est pas à son maître (orphelin : zone d'un autre ou de
 * personne), le plus influent, comme un village. Fonction pure (grille et bâtiments donnés).
 */
export function computeHomes(t: TerritoryGrid, buildings: Iterable<TerritoryShape & { id: EntityId }>): Map<EntityId, EntityId> {
  const list = [...buildings];
  const castles = new Map<PlayerId, (TerritoryShape & { id: EntityId })[]>();
  for (const b of list) if (b.owner !== NEUTRAL && doneCastle(b)) (castles.get(b.owner) ?? castles.set(b.owner, []).get(b.owner)!).push(b);
  const homes = new Map<EntityId, EntityId>();
  for (const b of list) {
    const cs = castles.get(b.owner);
    if (!cs || doneCastle(b)) continue;
    let home: EntityId | null = null;
    if (territoryRadius(b) <= 0) {
      // champ, marché (pas de zone à eux) : la sous-zone de leur case, si elle est à leur maître
      const c = territoryCell(t, b.x, b.y), o = c < 0 ? -1 : t.owner[c];
      if (o >= 0 && t.ids[o] === b.owner) home = zoneCastleOfCell(t, c);
    }
    home ??= attachCastle(b, cs)?.id ?? null;
    if (home !== null) homes.set(b.id, home);
  }
  return homes;
}

const cache = new WeakMap<World, { grid: TerritoryGrid; dirty: boolean }>();
const homesCache = new WeakMap<TerritoryGrid, Map<EntityId, EntityId>>();

/** Le territoire change (construction, destruction, prise) : recalcul au prochain accès. */
export function markTerritoryDirty(world: World) {
  const c = cache.get(world);
  if (c) c.dirty = true;
}

/** Territoire courant : recalculé seulement après un changement (construction, destruction, prise, niveau de
 *  château, chantier achevé, élimination : chacun appelle `markTerritoryDirty`). */
export function territory(world: World): TerritoryGrid {
  const c = cache.get(world);
  if (c && !c.dirty) return c.grid;
  const grid = computeTerritory(world.buildings.values(), (p) => !!world.players.get(p)?.alive, (c?.grid.version ?? 0) + 1);
  cache.set(world, { grid, dirty: false });
  return grid;
}

/** Rattachements courants (`computeHomes`), calculés une fois par version du territoire : tout ce qui les change
 *  (construction, destruction, prise, niveau de château, chantier achevé) change aussi le territoire. */
export function homeCastles(world: World): Map<EntityId, EntityId> {
  const t = territory(world);
  let h = homesCache.get(t);
  if (!h) homesCache.set(t, (h = computeHomes(t, world.buildings.values())));
  return h;
}
