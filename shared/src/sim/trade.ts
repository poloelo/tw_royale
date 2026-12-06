// Routes : le joueur relie deux bâtiments (les siens, ou l'un des siens à celui d'un allié). Convois et armées y vont
// plus vite. Une route entre deux marchés rapporte en plus : des convois de marchandises la parcourent et versent de
// l'or aux deux bouts (davantage sur une longue route). Vers le marché d'un joueur non allié, c'est une proposition
// qu'il doit accepter. Un seul prix pour toutes les routes, selon la longueur. Convois (de grain ou de marchandises) :
// mêmes règles partout, une armée ennemie au contact les pille, sauf escorte. Routes et convois sont visibles de tous.
import { CONFIG } from '../config';
import type { EntityId, PlayerId, Vec } from '../types';
import { forCellsNearSegment } from '../world/terrain';
import { cartSpeed } from './carts';
import { addGold } from './economy';
import { SpatialHash } from './spatial';
import { allied, type Army, type Route, type World } from './state';


/** Or apporté par chaque convoi de marchandises à chaque propriétaire des deux marchés. */
export function routeGold(length: number): number {
  const T = CONFIG.trade;
  return Math.max(1, Math.round(T.goldPer1000 * Math.pow(length / 1000, T.exponent)));
}

/** Revenu moyen (or/s) d'une route pour un propriétaire de l'un de ses marchés. */
export function routeIncome(length: number): number {
  return routeGold(length) / CONFIG.trade.caravanEvery;
}

/** Prix d'une route (toutes les routes : même prix selon la longueur). */
export function roadCost(length: number): number {
  return Math.round(CONFIG.roads.base + CONFIG.roads.perUnit * length);
}

/** Alias : une route entre marchés coûte comme les autres. */
export const routeCost = roadCost;

/** Trajet praticable de a à b, avec longueurs cumulées (routes, charrettes). */
export function pathOf(world: World, a: Vec, b: Vec): { path: Vec[]; cum: number[]; length: number } | null {
  const raw = world.nav.findPath(a, b);
  if (!raw) return null;
  const path = [{ x: a.x, y: a.y }, ...raw.map((p) => ({ x: p.x, y: p.y }))];
  const last = path[path.length - 1];
  if (Math.hypot(last.x - b.x, last.y - b.y) > 1) path.push({ x: b.x, y: b.y });
  const cum = [0];
  for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y));
  return { path, cum, length: cum[cum.length - 1] };
}

const routesOf = (world: World, id: EntityId) => [...world.routes.values()].filter((r) => r.a === id || r.b === id).length;
const linked = (world: World, a: EntityId, b: EntityId) => [...world.routes.values()].some((r) => (r.a === a && r.b === b) || (r.a === b && r.b === a));

type Checked = { err: string } | { path: Vec[]; cum: number[]; length: number; cost: number; trade: boolean };

/** Vérifie une route : du bâtiment `a` (à soi) au bâtiment `b` (à soi ou à un allié ; ou le marché d'un autre joueur,
 *  si `a` est un marché : c'est alors une proposition). Renvoie le trajet ou une erreur. */
function checkRoute(world: World, pid: PlayerId, a: EntityId, b: EntityId): Checked {
  const R = CONFIG.roads;
  const ba = world.buildings.get(a), bb = world.buildings.get(b);
  if (!ba || ba.kind === 'wall' || ba.owner !== pid) return { err: 'Choisissez d’abord un de vos bâtiments' };
  if (!bb || bb.kind === 'wall' || a === b) return { err: 'La route doit relier deux bâtiments' };
  const trade = ba.kind === 'market' && bb.kind === 'market';
  if (!trade && !allied(world, bb.owner, pid)) return { err: 'Une route relie vos bâtiments ou ceux d’un allié (ou deux marchés)' };
  if (linked(world, a, b)) return { err: 'Ces deux bâtiments sont déjà reliés' };
  if (routesOf(world, a) >= R.maxPerBuilding || routesOf(world, b) >= R.maxPerBuilding) return { err: `${R.maxPerBuilding} routes au plus par bâtiment` };
  const p = pathOf(world, ba, bb);
  if (!p) return { err: 'Aucun chemin praticable' };
  if (p.length > R.maxLength) return { err: `Route trop longue (${Math.round(p.length)} / ${R.maxLength})` };
  return { ...p, cost: roadCost(p.length), trade };
}

function setRoad(world: World, cells: number[], add: boolean) {
  for (const idx of cells) {
    world.roadCount[idx] = Math.max(0, world.roadCount[idx] + (add ? 1 : -1));
    world.nav.road[idx] = world.roadCount[idx] > 0 ? CONFIG.speed.road : 1;
  }
}

function createRoute(world: World, by: PlayerId, a: EntityId, b: EntityId, p: { path: Vec[]; cum: number[]; length: number }, kind: Route['kind'] = 'trade'): Route {
  const cellSet = new Set<number>();
  for (let i = 1; i < p.path.length; i++) {
    const u = p.path[i - 1], v = p.path[i];
    forCellsNearSegment(world.terrain, u.x, u.y, v.x, v.y, CONFIG.trade.roadWidth / 2, (idx) => cellSet.add(idx));
  }
  const r: Route = {
    id: world.nextId++, kind, a, b, path: p.path, cum: p.cum, length: p.length,
    nextDeparture: world.tick, side: 0, cells: [...cellSet], gold: kind === 'trade' ? routeGold(p.length) : 0, by,
  };
  setRoad(world, r.cells, true);
  world.routes.set(r.id, r);
  const ma = world.buildings.get(a)!, mb = world.buildings.get(b)!;
  world.events.push({ e: 'route', id: r.id, a: ma.owner, b: mb.owner, length: Math.round(p.length), road: kind === 'road' });
  return r;
}

export function removeRoute(world: World, r: Route) {
  setRoad(world, r.cells, false);
  world.routes.delete(r.id);
  for (const c of [...world.caravans.values()]) if (c.route === r.id) world.caravans.delete(c.id);
}

/** Trace une route depuis l'un de ses bâtiments (vers le marché d'un joueur non allié : proposition à accepter). */
export function drawRoute(world: World, pid: PlayerId, a: EntityId, b: EntityId): string | null {
  const p = world.players.get(pid);
  if (!p || !p.alive) return 'Joueur inconnu';
  const c = checkRoute(world, pid, a, b);
  if ('err' in c) return c.err;
  const other = world.buildings.get(b)!.owner;
  if (c.trade && other !== pid && !allied(world, pid, other)) {
    p.routeOffer = { to: other, a, b, length: c.length, until: world.tick + CONFIG.trade.offerSeconds * CONFIG.tickRate };
    world.events.push({ e: 'routeOffer', from: pid, to: other, length: Math.round(c.length), gold: routeGold(c.length) });
    return null;
  }
  if (p.gold < c.cost) return `Pas assez d’or (${c.cost})`;
  p.gold -= c.cost;
  createRoute(world, pid, a, b, c, c.trade ? 'trade' : 'road');
  return null;
}

/** Accepte la route proposée par `from` (c'est lui qui paie). */
export function acceptRoute(world: World, pid: PlayerId, from: PlayerId): string | null {
  const o = world.players.get(from);
  const offer = o?.routeOffer;
  if (!o || !offer || offer.to !== pid || world.tick > offer.until) return 'Aucune proposition valable';
  o.routeOffer = null;
  if (world.buildings.get(offer.b)?.owner !== pid) return 'Ce marché n’est plus le vôtre';
  const c = checkRoute(world, from, offer.a, offer.b);
  if ('err' in c) return c.err;
  if (o.gold < c.cost) return 'Le proposant n’a plus assez d’or';
  o.gold -= c.cost;
  createRoute(world, from, offer.a, offer.b, c, 'trade');
  return null;
}

/** Supprime une route dont on possède l'un des deux marchés (sans remboursement). */
export function deleteRoute(world: World, pid: PlayerId, id: EntityId): string | null {
  const r = world.routes.get(id);
  if (!r) return 'Route inconnue';
  if (world.buildings.get(r.a)?.owner !== pid && world.buildings.get(r.b)?.owner !== pid) return 'Ce n’est pas votre route';
  removeRoute(world, r);
  return null;
}

/** Position à la distance `d` le long du trajet (depuis a). */
export function pointAt(r: Pick<Route, 'path' | 'cum' | 'length'>, d: number): Vec {
  const k = Math.max(0, Math.min(r.length, d));
  let i = 1;
  while (i < r.cum.length - 1 && r.cum[i] < k) i++;
  const u = r.path[i - 1], v = r.path[i], seg = r.cum[i] - r.cum[i - 1];
  const t = seg > 0 ? (k - r.cum[i - 1]) / seg : 0;
  return { x: u.x + (v.x - u.x) * t, y: u.y + (v.y - u.y) * t };
}

/** Escorte : une armée alliée au moins aussi nombreuse que le pillard, à portée d'escorte, protège le convoi. */
export function escorted(world: World, hash: SpatialHash<Army>, x: number, y: number, owner: PlayerId, thief: Army): boolean {
  const R = CONFIG.convoys.escortRadius;
  for (const a of hash.query(x, y, R)) {
    if (a.dead || a === thief || a.count < thief.count || !allied(world, a.owner, owner)) continue;
    if (Math.hypot(a.x - x, a.y - y) <= R + a.r) return true;
  }
  return false;
}

/** Pillard au contact d'un convoi (hostile à tous les `owners`, assez nombreux, pas repoussé par une escorte). */
export function findThief(world: World, hash: SpatialHash<Army>, x: number, y: number, owners: PlayerId[]): Army | null {
  const radius = CONFIG.convoys.lootRadius, min = CONFIG.convoys.lootMin;
  for (const a of hash.query(x, y, radius + 40)) {
    if (a.dead || a.count < min || owners.some((o) => allied(world, a.owner, o))) continue;
    if (Math.hypot(a.x - x, a.y - y) > radius + a.r) continue;
    if (owners.some((o) => escorted(world, hash, x, y, o, a))) continue;
    return a;
  }
  return null;
}

export function stepTrade(world: World, dt: number) {
  if (world.routes.size === 0 && world.caravans.size === 0) return;
  const T = CONFIG.trade;
  // routes dont un marché a disparu
  for (const r of [...world.routes.values()]) if (!world.buildings.has(r.a) || !world.buildings.has(r.b)) removeRoute(world, r);
  const hash = new SpatialHash<Army>(200);
  for (const a of world.armies.values()) if (!a.dead) hash.insert(a, a.x, a.y, a.r);
  // départs
  for (const r of world.routes.values()) {
    if (r.kind !== 'trade' || world.tick < r.nextDeparture) continue;
    r.nextDeparture = world.tick + Math.round(T.caravanEvery * CONFIG.tickRate);
    const from = r.side;
    r.side = from === 0 ? 1 : 0;
    const start = from === 0 ? r.path[0] : r.path[r.path.length - 1];
    const owner = world.buildings.get(from === 0 ? r.a : r.b)!.owner;
    world.caravans.set(world.nextId, { id: world.nextId++, route: r.id, from, dist: 0, x: start.x, y: start.y, owner });
  }
  // marche, arrivées et pillages
  for (const c of [...world.caravans.values()]) {
    const r = world.routes.get(c.route);
    if (!r) { world.caravans.delete(c.id); continue; }
    c.dist += cartSpeed(world, c.x, c.y) * dt;
    const p = pointAt(r, c.from === 0 ? c.dist : r.length - c.dist);
    c.x = p.x; c.y = p.y;
    const oa = world.buildings.get(r.a)!.owner, ob = world.buildings.get(r.b)!.owner;
    const thief = findThief(world, hash, c.x, c.y, [oa, ob]);
    if (thief) {
      world.caravans.delete(c.id);
      addGold(world, thief.owner, r.gold);
      const pt = world.players.get(thief.owner);
      if (pt) pt.stats.lootGold += r.gold;
      world.events.push({ e: 'convoyLooted', x: Math.round(c.x), y: Math.round(c.y), by: thief.owner, owner: c.owner, gold: r.gold });
      continue;
    }
    if (c.dist >= r.length) {
      world.caravans.delete(c.id);
      addGold(world, oa, r.gold);
      if (ob !== oa) addGold(world, ob, r.gold);
      for (const o of new Set([oa, ob])) { const po = world.players.get(o); if (po) po.stats.tradeGold += r.gold; }
    }
  }
}
