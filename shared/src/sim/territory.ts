// Territoire : chaque case de la carte appartient au bâtiment le plus influent. L'influence suit le terrain (étape 2
// des zones) : elle se propage de case en case depuis chaque bâtiment, au coût du terrain (passages.ts), et vaut
// 1 − coût / rayon ; on garde le maximum (pas de somme). L'eau ne se franchit qu'aux gués ; une case d'eau n'est à
// personne. On ne construit que dans sa zone, on y voit tout ; la carte politique dessine ces zones.
// Une seule définition de zone : chaque village, tour ou chantier est rattaché au château achevé de son propriétaire
// dont l'influence est la plus forte à son emplacement ; la sous-zone d'un château, ce sont les cases gagnées par lui
// ou par un bâtiment qui lui est rattaché. Un champ ou un marché dépend du château de la sous-zone de sa case ; posé sur
// une case qui n'est pas à son maître (orphelin), du château le plus influent, comme un village. Ce qui dépend d'un
// château part avec lui, et les bâtiments posés sur les cases gagnées par un village partent avec le village (siege.ts).
import { clockMs } from './clock';
import { CONFIG } from '../config';
import { LIEU_KINDS, NEUTRAL, type BuildingKind, type EntityId, type PlayerId, type TownKind } from '../types';
import { fieldOf, propagate, seedsOf, spreadOf, territoryCosts, type Spread, type TerritoryCosts } from './passages';
import { allied, type World } from './state';

/** Grille du territoire, partagée telle quelle par toutes les vues (ne pas modifier). */
export interface TerritoryGrid {
  version: number;
  n: number;
  cell: number;
  /** Index dans `ids` du propriétaire de chaque case (−1 : personne). */
  owner: Int16Array;
  ids: PlayerId[];
  /** Influence du bâtiment qui gagne chaque case (0 : personne) ; l'aperçu de construction s'en sert. */
  best: Float32Array;
  /** Bâtiment qui gagne chaque case : index dans `srcIds` (−1 : personne). */
  src: Int16Array;
  /** Bâtiments qui ont une zone (châteaux, chantiers, villages, tours), dans l'ordre du calcul. */
  srcIds: EntityId[];
  /** Pour chaque bâtiment de `srcIds` : le château achevé dont il dépend (lui-même pour un château ; −1 : aucun). */
  srcCastle: EntityId[];
  /** Château dont dépend chaque bâtiment d'un joueur (hors châteaux achevés) : celui avec qui il part. */
  homes: Map<EntityId, EntityId>;
}

/** Influence d'un château dont le maître a `lieux` lieux (`lieux.castleInfluence`). */
export function castleReach(lieux: number): number {
  const C = CONFIG.lieux.castleInfluence;
  return Math.min(CONFIG.lieux.kinds.castle.influence, C.base + C.perLieu * Math.max(0, lieux));
}

/** Rayon d'influence d'un bâtiment (0 : aucun). `reach` : rayon déjà calculé (château selon les lieux de son maître). */
export function territoryRadius(b: { kind: BuildingKind; level: number; town?: TownKind | null; buildLeft?: number; build?: number; reach?: number }): number {
  // lieux de la refonte : rayon d'influence de leur sorte (un lieu neutre n'a pas de zone : voir computeTerritory)
  const lieu = (CONFIG.lieux.kinds as Record<string, { influence: number } | undefined>)[b.kind];
  if (lieu) return b.reach ?? lieu.influence;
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
  buildLeft?: number; build?: number; reach?: number;
}

/** Château achevé (pas un chantier). */
const doneCastle = (b: TerritoryShape) => b.kind === 'castle' && !((b.buildLeft ?? 0) > 0) && !((b.build ?? 0) > 0);

/** Influence à vol d'oiseau d'un bâtiment de rayon `R` au point (x, y) : 1 − distance / R (négative au-delà). */
export const influenceAt = (b: { x: number; y: number }, R: number, x: number, y: number) => 1 - Math.hypot(x - b.x, y - b.y) / R;

/**
 * Repli quand aucun château n'atteint un bâtiment par le terrain (île sans gué) : le château dont l'influence à vol
 * d'oiseau, prolongée au-delà du rayon, est la plus forte à son emplacement ; à égalité, le plus petit id.
 */
export function attachCastle<C extends TerritoryShape>(b: { x: number; y: number }, castles: Iterable<C>): C | null {
  let best: C | null = null, bv = -Infinity;
  for (const c of castles) {
    const v = influenceAt(c, territoryRadius(c), b.x, b.y);
    if (v > bv || (v === bv && best !== null && (c.id ?? -1) < (best.id ?? -1))) { bv = v; best = c; }
  }
  return best;
}

/**
 * Calcule une grille de territoire à partir de bâtiments et des passages de la carte (`territoryCosts`). Chaque
 * bâtiment se propage depuis sa position ; une propagation déjà faite (même position, même rayon) est reprise du cache.
 */
/** `attach` : rattacher chaque bâtiment à un château (sous-zones, ancien jeu) ; la refonte s'en passe. `walls(owner)` :
 *  cases murées que l'influence de `owner` ne passe pas (murs de frontière des autres royaumes, `lieux.wall`). */
export function computeTerritory(buildings: Iterable<TerritoryShape>, alive: (p: PlayerId) => boolean, costs: TerritoryCosts, version = 0, cache: Map<string, Spread> | null = costs.cache, attach = true, walls?: (owner: PlayerId) => { mask: Uint8Array } | null): TerritoryGrid {
  const { n, cell } = costs, N = n * n;
  const best = new Float32Array(N), owner = new Int16Array(N).fill(-1), src = new Int16Array(N).fill(-1);
  const ids: PlayerId[] = [], idx = new Map<PlayerId, number>();
  const all: TerritoryShape[] = [], sources: TerritoryShape[] = [], spreads: Spread[] = [], radii: number[] = [];
  for (const b of buildings) {
    all.push(b);
    const R = territoryRadius(b);
    if (R <= 0 || b.owner === NEUTRAL || !alive(b.owner)) continue;
    let o = idx.get(b.owner);
    if (o === undefined) { o = ids.length; ids.push(b.owner); idx.set(b.owner, o); }
    const s = sources.length;
    let sp = spreadOf(costs, b.x, b.y, R, cache);
    const wl = walls?.(b.owner);
    if (wl) {
      // un mur d'un autre royaume à sa portée : propagation qui ne le passe pas (gardée en mémoire selon ces murs-là)
      let key = '';
      for (let k = 0; k < sp.cells.length; k++) if (wl.mask[sp.cells[k]]) key += `${sp.cells[k]}.`;
      if (key) sp = spreadOf(costs, b.x, b.y, R, cache, { mask: wl.mask, key });
    }
    sources.push(b); spreads.push(sp); radii.push(R);
    for (let k = 0; k < sp.cells.length; k++) {
      const c = sp.cells[k], v = 1 - sp.cost[k] / R;
      if (v > 0 && v > best[c]) { best[c] = v; owner[c] = o; src[c] = s; }
    }
  }
  const cellOf = (b: TerritoryShape) => {
    const i = Math.floor(b.x / cell), j = Math.floor(b.y / cell);
    return i < 0 || j < 0 || i >= n || j >= n ? -1 : j * n + i;
  };
  const ownCell = (b: TerritoryShape) => { const c = cellOf(b), o = c < 0 ? -1 : owner[c]; return o >= 0 && ids[o] === b.owner; };
  const attached = attach ? attachAll(costs, all, sources, spreads, radii, ownCell, cache === null ? null : costs.fields) : new Map<TerritoryShape, TerritoryShape>();
  const srcCastle = sources.map((b) => (doneCastle(b) ? b.id ?? -1 : attached.get(b)?.id ?? -1));
  const grid: TerritoryGrid = { version, n, cell, owner, ids, best, src, srcIds: sources.map((b) => b.id ?? -1), srcCastle, homes: new Map() };
  if (!attach) return grid;
  // château de chaque bâtiment : rattachement (villages, tours, chantiers, orphelins) ou sous-zone de sa case
  for (const b of all) {
    if (b.id === undefined || doneCastle(b)) continue;
    const home = attached.has(b) ? attached.get(b)!.id ?? null : ownCell(b) ? zoneCastleOfCell(grid, cellOf(b)) : null;
    if (home !== null && home !== undefined) grid.homes.set(b.id, home);
  }
  return grid;
}

/**
 * Rattachement des villages, tours, chantiers et orphelins (bâtiment sans zone posé hors des cases de son maître) au
 * château achevé de leur maître dont l'influence, qui suit le terrain, est la plus forte à leur emplacement ; à
 * égalité, le plus petit id. Exact sous le rayon grâce aux propagations déjà faites ; au-delà du rayon de tous les
 * châteaux, l'influence est prolongée en propageant plus loin. Aucun château joignable par le terrain : repli à vol
 * d'oiseau (`attachCastle`).
 */
function attachAll(costs: TerritoryCosts, all: TerritoryShape[], sources: TerritoryShape[], spreads: Spread[], radii: number[], ownCell: (b: TerritoryShape) => boolean, fields: Map<string, Float64Array> | null): Map<TerritoryShape, TerritoryShape> {
  const castles = new Map<PlayerId, number[]>(); // index de source des châteaux achevés, par joueur
  sources.forEach((b, s) => { if (doneCastle(b)) (castles.get(b.owner) ?? castles.set(b.owner, []).get(b.owner)!).push(s); });
  for (const cs of castles.values()) cs.sort((a, b) => (sources[a].id ?? -1) - (sources[b].id ?? -1));
  const out = new Map<TerritoryShape, TerritoryShape>();
  for (const [pid, cs] of castles) {
    const targets = all.filter((b) => b.owner === pid && !doneCastle(b) && (territoryRadius(b) > 0 || !ownCell(b)));
    if (!targets.length) continue;
    if (cs.length === 1) { for (const t of targets) out.set(t, sources[cs[0]]); continue; }
    // premières cases de chaque bâtiment visé, indexées par case : (cible, coût depuis le bâtiment)
    const byCell = new Map<number, number[]>();
    targets.forEach((t, ti) => {
      const sd = seedsOf(costs, t.x, t.y);
      for (let k = 0; k < sd.cells.length; k++) (byCell.get(sd.cells[k]) ?? byCell.set(sd.cells[k], []).get(sd.cells[k])!).push(ti, sd.cost[k]);
    });
    const norm = new Float64Array(targets.length).fill(Infinity); // coût / rayon du meilleur château (1 − influence)
    const who = new Int32Array(targets.length).fill(-1);
    const offer = (ti: number, v: number, ci: number) => { if (v < norm[ti]) { norm[ti] = v; who[ti] = ci; } };
    // 1. sous le rayon : les propagations du territoire suffisent (exact quand l'influence est positive)
    for (const ci of cs) {
      const sp = spreads[ci], R = radii[ci];
      for (let k = 0; k < sp.cells.length; k++) {
        const lst = byCell.get(sp.cells[k]);
        if (lst) for (let e = 0; e < lst.length; e += 2) offer(lst[e], (sp.cost[k] + lst[e + 1]) / R, ci);
      }
    }
    // 2. hors de portée de tous les châteaux : coûts sans limite depuis chaque château (gardés en mémoire)
    const far: number[] = [];
    targets.forEach((_, ti) => { if (!(norm[ti] < 1)) { far.push(ti); norm[ti] = Infinity; who[ti] = -1; } });
    if (far.length) {
      const seeds = far.map((ti) => seedsOf(costs, targets[ti].x, targets[ti].y));
      for (const ci of cs) {
        const c = sources[ci], R = radii[ci], f = fieldOf(costs, c.x, c.y, fields);
        far.forEach((ti, fi) => {
          const sd = seeds[fi];
          let d = Infinity;
          for (let k = 0; k < sd.cells.length; k++) d = Math.min(d, f[sd.cells[k]] + sd.cost[k]);
          offer(ti, d / R, ci);
        });
      }
    }
    const shapes = cs.map((ci) => sources[ci]);
    targets.forEach((t, ti) => {
      const c = who[ti] >= 0 ? sources[who[ti]] : attachCastle(t, shapes);
      if (c) out.set(t, c);
    });
  }
  return out;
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

const cache = new WeakMap<World, { grid: TerritoryGrid; dirty: boolean }>();

/** Le territoire change (construction, destruction, prise) : recalcul au prochain accès. */
export function markTerritoryDirty(world: World) {
  const c = cache.get(world);
  if (c) c.dirty = true;
}

/** Mesure des performances : recalculs du territoire et leur temps cumulé (ms), toutes parties du processus. */
export const territoryStats = { ms: 0, count: 0 };

/** Territoire courant : recalculé seulement après un changement (construction, destruction, prise, niveau de
 *  château, chantier achevé, élimination : chacun appelle `markTerritoryDirty`). */
export function territory(world: World): TerritoryGrid {
  const c = cache.get(world);
  if (c && !c.dirty) return c.grid;
  // refonte : pas de sous-zones (on prend les lieux un par un) ; l'influence d'un château suit le nombre de lieux de
  // son maître (jouabilité, point 1b)
  const costs = territoryCosts(world.terrain);
  const lieux = new Map<PlayerId, number>();
  for (const b of world.buildings.values()) if ((LIEU_KINDS as readonly string[]).includes(b.kind) && b.owner !== NEUTRAL) lieux.set(b.owner, (lieux.get(b.owner) ?? 0) + 1);
  const shapes = [...world.buildings.values()].map((b): TerritoryShape => (b.kind === 'castle' && b.owner !== NEUTRAL ? { id: b.id, owner: b.owner, kind: b.kind, x: b.x, y: b.y, level: b.level, buildLeft: b.buildLeft, reach: castleReach(lieux.get(b.owner) ?? 0) } : b));
  const t0 = clockMs();
  const grid = computeTerritory(shapes, (p) => !!world.players.get(p)?.alive, costs, (c?.grid.version ?? 0) + 1, costs.cache, false, wallBlocks(world, costs.n));
  territoryStats.ms += clockMs() - t0;
  territoryStats.count++;
  cache.set(world, { grid, dirty: false });
  return grid;
}

/** Murs de frontière achevés (`lieux.wall`) : pour chaque royaume, les cases murées par un royaume qui n'est pas son
 *  allié (son influence ne les passe pas). */
function wallBlocks(world: World, n: number): ((owner: PlayerId) => { mask: Uint8Array } | null) | undefined {
  const done = [...world.walls.values()].filter((w) => w.buildLeft <= 0 && w.cells.length);
  if (!done.length) return undefined;
  const memo = new Map<PlayerId, { mask: Uint8Array } | null>();
  return (owner) => {
    if (memo.has(owner)) return memo.get(owner)!;
    const cells: number[] = [];
    for (const w of done) if (!allied(world, w.owner, owner)) cells.push(...w.cells);
    let out: { mask: Uint8Array } | null = null;
    if (cells.length) {
      const mask = new Uint8Array(n * n);
      for (const c of cells) mask[c] = 1;
      out = { mask };
    }
    memo.set(owner, out);
    return out;
  };
}

/** Rattachements courants : le château dont dépend chaque bâtiment d'un joueur (calculés avec le territoire). */
export const homeCastles = (world: World): Map<EntityId, EntityId> => territory(world).homes;

/**
 * Aperçu de construction : les cases qu'un bâtiment posé en (x, y) gagnerait sur la grille `t` (même propagation que
 * le territoire ; à égalité, la case reste à celui qui la tient, comme pour un bâtiment plus récent).
 */
export function previewCells(t: TerritoryGrid, costs: TerritoryCosts, b: { kind: BuildingKind; level: number; x: number; y: number; town?: TownKind | null }): Set<number> {
  const R = territoryRadius(b), out = new Set<number>();
  if (R <= 0) return out;
  propagate(costs, b.x, b.y, R, (c, d) => { if (1 - d / R > t.best[c]) out.add(c); return 0; });
  return out;
}
