// Mur de frontière (décision de Paul, 2026-12-12, `lieux.wall` ; remplace la palissade et la tour de guet). On le
// peint le long de sa frontière d'influence : des cases du territoire à soi qui touchent une terre qui n'est pas à soi,
// payées en hommes par ses lieux les plus proches. Achevé, personne ne le franchit, ni son maître ni ses alliés, et
// l'influence des autres royaumes ne passe pas ses cases (territory.ts) : ce qui est derrière reste à son maître. Une
// colonne d'un autre royaume qui l'atteint y ouvre une brèche (la case touchée et ses voisines), un homme perdu par
// point de solidité. Son maître le rase quand il veut ; une case qui n'est plus à lui s'écroule.
import { isNodeAt, mayLeaveRoad, offroadPath, onRoads, roadPath } from './roadMove';
import { CONFIG } from '../config';
import type { ExtraCost } from '../world/nav';
import { cellIndex, terrainSpeed, type Terrain } from '../world/terrain';
import type { EntityId, PlayerId, Vec } from '../types';
import { setCount } from './armies';
import { homeward, isLieu, lieuBattle } from './lieux';
import { allied, type Army, type Wall, type World } from './state';
import { markTerritoryDirty, territory, type TerritoryGrid } from './territory';
import { atPeace } from './treaties';

const P = () => CONFIG.lieux.wall;

/** Prix d'un mur de `cells` cases (hommes). */
export const wallCost = (cells: number) => cells * P().menPerCell;

/** Solidité d'une case (points ; un homme perdu par point). */
export const wallCellHp = () => P().menPerCell * P().solidity;

/** Point d'eau ou de sommet (infranchissable, comme pour le calcul des chemins) : la même fonction pour la simulation,
 *  le client et les bots. */
export const terrainBlocked = (terrain: Terrain) => (x: number, y: number) => !(terrainSpeed(terrain.types[cellIndex(terrain, x, y)]) > 0);

const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

/** Centre de la case `c` du territoire. */
export const cellCenter = (t: { n: number; cell: number }, c: number): Vec => ({ x: ((c % t.n) + 0.5) * t.cell, y: (Math.floor(c / t.n) + 0.5) * t.cell });

/** Case de frontière de `pid` : à lui, et un de ses côtés touche une terre (pas l'eau, pas un sommet) qui n'est pas à
 *  lui. */
export function frontierCell(t: TerritoryGrid, blocked: (x: number, y: number) => boolean, pid: PlayerId, c: number): boolean {
  const o = t.owner[c];
  if (o < 0 || t.ids[o] !== pid) return false;
  const i = c % t.n, j = Math.floor(c / t.n);
  for (const [di, dj] of N4) {
    const a = i + di, b = j + dj;
    if (a < 0 || b < 0 || a >= t.n || b >= t.n) continue;
    const q = b * t.n + a, oq = t.owner[q];
    if (oq >= 0 && t.ids[oq] === pid) continue;
    const p = cellCenter(t, q);
    if (!blocked(p.x, p.y)) return true;
  }
  return false;
}

/** Cases d'un seul tenant (voisines en diagonale comprises) ? */
function connected(n: number, cells: number[]): boolean {
  if (!cells.length) return false;
  const set = new Set(cells), seen = new Set([cells[0]]), stack = [cells[0]];
  while (stack.length) {
    const c = stack.pop()!, i = c % n, j = Math.floor(c / n);
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const q = (j + dj) * n + (i + di);
      if (i + di < 0 || i + di >= n || !set.has(q) || seen.has(q)) continue;
      seen.add(q); stack.push(q);
    }
  }
  return seen.size === set.size;
}

/** Erreur de tracé (null s'il est bon) : la même pour la simulation, le client et les bots. `walled(c)` : case déjà
 *  murée. */
export function wallShapeError(t: TerritoryGrid | null | undefined, blocked: (x: number, y: number) => boolean, pid: PlayerId, cells: number[], walled: (c: number) => boolean): string | null {
  const C = P();
  if (!t) return 'Territoire inconnu';
  if (!Array.isArray(cells) || !cells.every((c) => Number.isInteger(c) && c >= 0 && c < t.n * t.n)) return 'Tracé invalide';
  if (new Set(cells).size !== cells.length) return 'Tracé invalide';
  if (cells.length < C.minCells) return 'Peignez le mur le long de votre frontière';
  if (cells.length > C.maxCells) return `Mur trop long (${C.maxCells * t.cell} u au plus)`;
  for (const c of cells) {
    if (walled(c)) return 'Cette frontière est déjà murée';
    if (!frontierCell(t, blocked, pid, c)) return 'Un mur se pose sur votre frontière';
  }
  if (!connected(t.n, cells)) return 'Un mur d’un seul tenant';
  return null;
}

/** Ce que paient ses lieux, du plus proche au plus lointain (hors bataille, à moins de `payReach` u d'une case) :
 *  `take` hommes de chaque lieu de `pay`, `have` hommes disponibles en tout. */
export function wallPayers<L extends { id: EntityId; x: number; y: number; owner: PlayerId; garrison: number }>(t: { n: number; cell: number }, lieux: Iterable<L>, pid: PlayerId, cells: number[], inBattle: (l: L) => boolean): { pay: { lieu: L; take: number }[]; have: number; cost: number } {
  const cost = wallCost(cells.length), pts = cells.map((c) => cellCenter(t, c));
  const near: { l: L; d: number }[] = [];
  for (const l of lieux) {
    if (l.owner !== pid || inBattle(l) || l.garrison < 1) continue;
    let d = Infinity;
    for (const p of pts) d = Math.min(d, Math.hypot(p.x - l.x, p.y - l.y));
    if (d <= P().payReach) near.push({ l, d });
  }
  near.sort((a, b) => a.d - b.d || a.l.id - b.l.id);
  const pay: { lieu: L; take: number }[] = [];
  let left = cost, have = 0;
  for (const { l } of near) {
    const g = Math.floor(l.garrison);
    have += g;
    if (left > 0) { const take = Math.min(g, left); pay.push({ lieu: l, take }); left -= take; }
  }
  return { pay, have, cost };
}

/** Message quand ses lieux proches n'ont pas de quoi payer. */
export const payError = (cost: number, have: number) => `Il faut ${cost} hommes dans vos lieux à moins de ${P().payReach} u (vous en avez ${have})`;

/** Commande : peindre un mur sur ces cases de sa frontière. */
export function buildWall(world: World, pid: PlayerId, cells: number[]): string | null {
  if (!P().enabled) return 'Pas de mur de frontière dans cette partie';
  const t = territory(world);
  const err = wallShapeError(t, terrainBlocked(world.terrain), pid, cells, (c) => world.wallTerr.has(c));
  if (err) return err;
  const lieux = [...world.buildings.values()].filter(isLieu);
  const { pay, have, cost } = wallPayers(t, lieux, pid, cells, (l) => !!lieuBattle(world, l.id));
  if (have < cost) return payError(cost, have);
  for (const { lieu, take } of pay) lieu.garrison -= take;
  const hp = wallCellHp();
  const w: Wall = { id: world.nextId++, owner: pid, cells: [...cells], hp: cells.map(() => hp), buildLeft: P().buildSeconds, nav: [] };
  world.walls.set(w.id, w);
  for (const c of cells) world.wallTerr.set(c, w.id);
  const m = middle(world, w);
  world.events.push({ e: 'wall', what: 'started', id: w.id, owner: pid, x: m.x, y: m.y });
  return null;
}

/** Commande : raser un de ses murs (gratuit, tout de suite). */
export function razeWall(world: World, pid: PlayerId, id: EntityId): string | null {
  const w = world.walls.get(id);
  if (!w || w.owner !== pid) return 'Ce mur n’est pas à vous';
  fall(world, w, 'rase');
  return null;
}

/** Centre des cases du mur (événements). */
function middle(world: World, w: Wall): Vec {
  const t = territory(world);
  if (!w.cells.length) return { x: 0, y: 0 };
  let sx = 0, sy = 0;
  for (const c of w.cells) { const p = cellCenter(t, c); sx += p.x; sy += p.y; }
  return { x: Math.round(sx / w.cells.length), y: Math.round(sy / w.cells.length) };
}

/** Cellules de navigation bloquées par ces cases : celles qui touchent une case agrandie de `navPad` u (deux cases
 *  voisines en diagonale ne laissent pas de fente). */
function navCover(world: World, cells: number[]): number[] {
  const t = territory(world), nt = world.terrain, c = nt.cell, pad = P().navPad, out = new Set<number>();
  for (const k of cells) {
    const i = k % t.n, j = Math.floor(k / t.n);
    const x0 = i * t.cell - pad, x1 = (i + 1) * t.cell + pad, y0 = j * t.cell - pad, y1 = (j + 1) * t.cell + pad;
    const a0 = Math.max(0, Math.floor(x0 / c)), a1 = Math.min(nt.w - 1, Math.ceil(x1 / c) - 1);
    const b0 = Math.max(0, Math.floor(y0 / c)), b1 = Math.min(nt.h - 1, Math.ceil(y1 / c) - 1);
    for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) out.add(b * nt.w + a);
  }
  return [...out];
}

/** Pose (ou retire) les cellules de navigation d'un mur achevé (recalculées après une brèche ou un écroulement). */
function setNav(world: World, w: Wall, on: boolean) {
  for (const idx of w.nav) {
    const next = (world.wallCells.get(idx) ?? []).filter((id) => id !== w.id);
    if (next.length) world.wallCells.set(idx, next); else world.wallCells.delete(idx);
  }
  w.nav = on ? navCover(world, w.cells) : [];
  for (const idx of w.nav) world.wallCells.set(idx, [...(world.wallCells.get(idx) ?? []), w.id]);
}

/** Retire des cases d'un mur (brèche, écroulement) ; le mur tombe s'il n'en reste aucune. */
function dropCells(world: World, w: Wall, drop: Set<number>, why: 'terres' | 'breche', by?: PlayerId) {
  if (!drop.size) return;
  for (let k = w.cells.length - 1; k >= 0; k--) {
    if (!drop.has(w.cells[k])) continue;
    world.wallTerr.delete(w.cells[k]);
    w.cells.splice(k, 1); w.hp.splice(k, 1);
  }
  if (!w.cells.length) { fall(world, w, why, by); return; }
  if (w.buildLeft <= 0) { setNav(world, w, true); markTerritoryDirty(world); }
}

const stats = (world: World) => (world.stats.walls ??= { built: 0, cells: 0, breached: 0, razed: 0, lost: 0, breachMen: 0 });

function fall(world: World, w: Wall, why: 'terres' | 'breche' | 'rase', by?: PlayerId) {
  const m = middle(world, w);
  setNav(world, w, false);
  for (const c of w.cells) world.wallTerr.delete(c);
  world.walls.delete(w.id);
  for (const a of world.armies.values()) if (a.breach === w.id) a.breach = null;
  if (w.buildLeft <= 0) {
    markTerritoryDirty(world);
    const st = stats(world);
    if (why === 'rase') st.razed++; else if (why === 'terres') st.lost++;
  }
  world.events.push({ e: 'wall', what: 'fell', id: w.id, owner: w.owner, x: m.x, y: m.y, why, ...(by ? { by } : {}) });
}

const seenVersion = new WeakMap<World, number>();

/** Chantiers, et cases qui ne sont plus à leur maître (elles s'écroulent). */
export function stepWalls(world: World, dt: number) {
  if (!world.walls.size) return;
  for (const w of [...world.walls.values()]) {
    if (w.buildLeft <= 0) continue;
    w.buildLeft = Math.max(0, w.buildLeft - dt);
    if (w.buildLeft > 0) continue;
    const t = territory(world);
    dropCells(world, w, new Set(w.cells.filter((c) => { const o = t.owner[c]; return o < 0 || t.ids[o] !== w.owner; })), 'terres');
    if (!world.walls.has(w.id)) continue;
    setNav(world, w, true);
    markTerritoryDirty(world);
    const st = stats(world);
    st.built++; st.cells += w.cells.length;
    const m = middle(world, w);
    world.events.push({ e: 'wall', what: 'built', id: w.id, owner: w.owner, x: m.x, y: m.y });
  }
  const t = territory(world);
  if (seenVersion.get(world) === t.version) return;
  seenVersion.set(world, t.version);
  for (const w of [...world.walls.values()]) {
    dropCells(world, w, new Set(w.cells.filter((c) => { const o = t.owner[c]; return o < 0 || t.ids[o] !== w.owner; })), 'terres');
  }
}

/** Un mur achevé arrête tout le monde ; seuls les royaumes qui peuvent attaquer son maître (ni lui, ni allié, ni en
 *  paix) peuvent y ouvrir une brèche. */
export const mayBreach = (world: World, w: { owner: PlayerId }, owner: PlayerId) => !allied(world, w.owner, owner) && !atPeace(world, w.owner, owner);

/** Case du mur la plus proche de (x, y). */
function nearestCell(t: { n: number; cell: number }, cells: number[], x: number, y: number): number {
  let hit = -1, bd = Infinity;
  for (const c of cells) {
    const p = cellCenter(t, c), d = Math.hypot(p.x - x, p.y - y);
    if (d < bd) { bd = d; hit = c; }
  }
  return hit;
}

/** Brèche ouverte depuis la case `hit` d'un mur : la case et ses voisines murées à moins de `breachRadius` cases, et ses
 *  points (les hommes qu'elle coûte). La même fonction pour la simulation et le client. */
export function breachSpan(n: number, w: { cells: number[]; hp: number[] }, hit: number): { cells: number[]; need: number } {
  const r = P().breachRadius, hi = hit % n, hj = Math.floor(hit / n), cells: number[] = [];
  let need = 0;
  w.cells.forEach((c, k) => {
    if (Math.max(Math.abs((c % n) - hi), Math.abs(Math.floor(c / n) - hj)) > r) return;
    cells.push(c); need += w.hp[k];
  });
  return { cells, need: Math.ceil(need - 1e-6) };
}

/** Points de la brèche qu'ouvrirait une colonne arrivée en (x, y) sur ce mur. */
export function breachAt(t: { n: number; cell: number }, w: { cells: number[]; hp: number[] }, x: number, y: number): { hit: number; cells: number[]; need: number } {
  const hit = nearestCell(t, w.cells, x, y);
  return hit < 0 ? { hit, cells: [], need: 0 } : { hit, ...breachSpan(t.n, w, hit) };
}

/** Une colonne de `men` hommes peut-elle ouvrir une brèche de `need` points ? Il lui faut au moins un survivant
 *  (`wall.smallAvoid` : décoché, elle se jette sur tout mur ennemi). */
export const canBreach = (men: number, need: number) => !P().smallAvoid || men > need;

/** Coût ajouté au chemin d'une colonne de `owner` (en cellules de plaine) : infranchissable pour un mur qu'elle ne
 *  peut pas percer (pas le droit, ou trop peu d'hommes, `men`, pour la brèche à cet endroit, ou le mur `avoid`) ;
 *  `enemyPathSeconds` s de marche pour un mur ennemi, réparti sur l'épaisseur du mur (environ trois cellules). Rien
 *  s'il n'y a pas de mur. */
export function wallExtra(world: World, owner: PlayerId, men = Infinity, avoid?: EntityId): ExtraCost | undefined {
  if (!world.wallCells.size) return undefined;
  const per = (P().enemyPathSeconds * CONFIG.speed.base) / world.terrain.cell / 3;
  const nt = world.terrain, cache = new Map<number, number>();
  return (idx) => {
    const ids = world.wallCells.get(idx);
    if (!ids) return 0;
    const known = cache.get(idx);
    if (known !== undefined) return known;
    let c = 0;
    for (const id of ids) {
      const w = world.walls.get(id);
      if (!w) continue;
      if (id === avoid || !mayBreach(world, w, owner)) { c = Infinity; break; }
      if (Number.isFinite(men)) {
        const x = ((idx % nt.w) + 0.5) * nt.cell, y = (Math.floor(idx / nt.w) + 0.5) * nt.cell;
        if (!canBreach(men, breachAt(territory(world), w, x, y).need)) { c = Infinity; break; }
      }
      c = per;
    }
    cache.set(idx, c);
    return c;
  };
}

/** Chemin d'une colonne de `owner` de `men` hommes qui tient compte des murs (`avoid` : un mur qu'elle ne franchira
 *  pas). */
export function columnPath(world: World, owner: PlayerId, from: Vec, to: Vec, men = Infinity, avoid?: EntityId): Vec[] | null {
  // réseau de routes (rework « routes ») : les routes, sauf une petite troupe qui va à un point du terrain
  if (onRoads(world)) return mayLeaveRoad(men) && !isNodeAt(world, to) ? offroadPath(world, from, to) : roadPath(world, from, to, owner);
  const p = world.nav.findPath(from, to, wallExtra(world, owner, men, avoid));
  // pas d'autre chemin que par un mur trop solide pour elle : elle part quand même, et s'arrêtera à son pied
  return p || !Number.isFinite(men) || !world.wallCells.size ? p : world.nav.findPath(from, to, wallExtra(world, owner, Infinity, avoid));
}

/** Mur achevé qui bloque la cellule de navigation de (x, y), sauf s'il bloque aussi celle d'où l'on part (une colonne
 *  surprise dedans à la fin du chantier en sort librement). */
export function wallAhead(world: World, x0: number, y0: number, x: number, y: number): Wall | null {
  if (!world.wallCells.size) return null;
  const t = world.terrain;
  const ids = world.wallCells.get(cellIndex(t, x, y));
  if (!ids) return null;
  const here = world.wallCells.get(cellIndex(t, x0, y0)) ?? [];
  for (const id of ids) if (!here.includes(id)) return world.walls.get(id) ?? null;
  return null;
}

/** Le chemin (depuis `from`) passe-t-il dans une cellule de ce mur ? */
function pathCrosses(world: World, from: Vec, path: Vec[], w: Wall): boolean {
  const nav = new Set(w.nav), t = world.terrain, step = t.cell / 2;
  let a = from;
  for (const q of path) {
    const len = Math.hypot(q.x - a.x, q.y - a.y), n = Math.max(1, Math.ceil(len / step));
    for (let s = 1; s <= n; s++) if (nav.has(cellIndex(t, a.x + ((q.x - a.x) * s) / n, a.y + ((q.y - a.y) * s) / n))) return true;
    a = q;
  }
  return false;
}

/** Une colonne bute sur un mur achevé en (x, y). Un autre chemin qui l'évite : elle le prend. Sinon, un mur qu'elle ne
 *  peut pas percer : elle rentre au plus proche des siens (ou attend sur place) ; un mur ennemi : elle s'arrête et
 *  ouvre une brèche, si ses hommes y suffisent (P1, décision de Paul du 2026-12-14) ; sinon elle le contourne, ou
 *  s'arrête à son pied (`wallStop`) et repart dès qu'un chemin s'ouvre (renfort, mur tombé). */
export function hitWall(world: World, a: Army, w: Wall, x: number, y: number) {
  const dest = a.path[a.path.length - 1] ?? a.wallStop?.to;
  const path = dest ? columnPath(world, a.owner, a, dest, a.count) : null;
  if (path && !pathCrosses(world, a, path.slice(1), w)) { a.path = path.slice(1); a.wallStop = null; return; }
  if (!mayBreach(world, w, a.owner)) {
    homeward(world, a, true);
    if (a.path.length && pathCrosses(world, a, a.path, w)) a.path = [];
    return;
  }
  const t = territory(world);
  const span = breachAt(t, w, x, y);
  if (!canBreach(a.count, span.need)) {
    const around = dest ? columnPath(world, a.owner, a, dest, a.count, w.id) : null;
    if (around && !pathCrosses(world, a, around.slice(1), w)) { a.path = around.slice(1); a.wallStop = null; return; }
    if (!a.wallStop) world.events.push({ e: 'wallStop', army: a.id, owner: a.owner, by: w.owner, count: a.count, need: span.need, x: Math.round(a.x), y: Math.round(a.y) });
    a.wallStop = { wall: w.id, to: dest ?? { x: a.x, y: a.y }, need: span.need, at: world.tick + Math.round(P().stopRepath * CONFIG.tickRate) };
    a.path = [];
    return;
  }
  a.wallStop = null;
  a.breach = w.id;
  a.breachCells = span.cells;
  a.breachAcc = 0;
  world.events.push({ e: 'breach', army: a.id, owner: a.owner, by: w.owner, x: Math.round(a.x), y: Math.round(a.y) });
}

/** Colonne arrêtée au pied d'un mur trop solide pour elle : toutes les `stopRepath` s, elle cherche à repartir (un
 *  renfort l'a grossie, le mur est tombé ou entamé). */
export function stoppedAtWall(world: World, a: Army) {
  const st = a.wallStop;
  if (!st || a.path.length || a.battle !== null || world.tick < st.at) return;
  st.at = world.tick + Math.round(P().stopRepath * CONFIG.tickRate);
  const w = world.walls.get(st.wall);
  const open = !w || canBreach(a.count, (st.need = breachAt(territory(world), w, a.x, a.y).need));
  const p = columnPath(world, a.owner, a, st.to, a.count);
  // le mur tient toujours et elle n'y suffit pas : seul un chemin qui l'évite la fait repartir
  if (!p || (!open && pathCrosses(world, a, p.slice(1), w!))) return;
  a.path = p.slice(1);
  a.wallStop = null;
}

/** Une colonne qui ouvre une brèche : true si elle reste sur place ce tick. Un homme par point de solidité ; quand ses
 *  cases sont à 0, elles sortent du mur et la colonne reprend sa route. */
export function breaching(world: World, a: Army, dt: number): boolean {
  if (a.breach === undefined || a.breach === null) return false;
  const w = world.walls.get(a.breach);
  if (!w || a.battle !== null) { a.breach = null; return false; }
  const idx = (a.breachCells ?? []).map((c) => w.cells.indexOf(c)).filter((k) => k >= 0);
  if (!idx.length) {
    // une autre colonne a déjà ouvert la brèche
    a.breach = null;
    const dest = a.path[a.path.length - 1];
    const path = dest ? columnPath(world, a.owner, a, dest, a.count) : null;
    if (path) a.path = path.slice(1);
    return false;
  }
  let budget = Math.min(P().breachRate * dt, a.count - (a.breachAcc ?? 0));
  for (const k of idx) {
    if (budget <= 0) break;
    const d = Math.min(budget, w.hp[k]);
    w.hp[k] -= d; budget -= d;
    a.breachAcc = (a.breachAcc ?? 0) + d;
  }
  const lose = Math.floor((a.breachAcc ?? 0) + 1e-9);
  if (lose > 0) {
    a.breachAcc! -= lose;
    stats(world).breachMen += lose;
    setCount(a, a.count - lose);
  }
  if (idx.every((k) => w.hp[k] <= 1e-6)) {
    a.breach = null;
    stats(world).breached++;
    world.events.push({ e: 'wall', what: 'opened', id: w.id, owner: w.owner, x: Math.round(a.x), y: Math.round(a.y), by: a.owner });
    dropCells(world, w, new Set(idx.map((k) => w.cells[k])), 'breche', a.owner);
    const dest = a.path[a.path.length - 1];
    const path = dest ? columnPath(world, a.owner, a, dest, a.count) : null;
    if (path) a.path = path.slice(1);
    return false;
  }
  return !a.dead;
}

/** Murs d'un royaume. */
export function wallsOf(world: World, pid: PlayerId): Wall[] {
  return [...world.walls.values()].filter((w) => w.owner === pid);
}
