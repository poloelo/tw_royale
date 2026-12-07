// Routes : le joueur relie deux bâtiments (les siens, ou l'un des siens à celui d'un allié). Convois et armées y vont
// plus vite. Une route entre deux marchés rapporte en plus : des convois de marchandises la parcourent et versent de
// l'or aux deux bouts (davantage sur une longue route). Vers le marché d'un joueur non allié, c'est une proposition
// qu'il doit accepter. Un seul prix pour toutes les routes, selon la longueur. Convois (de grain ou de marchandises) :
// mêmes règles partout, une armée ennemie assez nombreuse au contact les pille (pas d'escorte : on tient ses terres).
// Routes et convois sont visibles de tous. Une route très fréquentée est pavée (encore plus rapide).
// Route automatique : un champ, un village ou un marché posé est relié au dépôt ou au bâtiment routier le plus proche.
import { CONFIG } from '../config';
import type { EntityId, PlayerId, Vec } from '../types';
import { cellIndex, forCellsNearSegment } from '../world/terrain';
import { cartSpeed } from './carts';
import { addGold } from './economy';
import { SpatialHash } from './spatial';
import { allied, type Army, type Building, type Route, type World } from './state';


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

/** Trajet praticable de a à b, avec longueurs cumulées. `roadBoost` : vitesse relative sur route (convois), pour
 *  suivre le réseau routier même au prix d'un détour. */
export function pathOf(world: World, a: Vec, b: Vec, roadBoost = 0): { path: Vec[]; cum: number[]; length: number } | null {
  const raw = world.nav.findPath(a, b, undefined, roadBoost);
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

function roadMul(world: World, idx: number): number {
  if (world.roadCount[idx] <= 0) return 1;
  return CONFIG.speed.road * (world.pavedCount[idx] > 0 ? CONFIG.roads.pavedSpeed : 1);
}

function setRoad(world: World, r: Route, add: boolean) {
  for (const idx of r.cells) {
    world.roadCount[idx] = Math.max(0, world.roadCount[idx] + (add ? 1 : -1));
    if (r.paved) world.pavedCount[idx] = Math.max(0, world.pavedCount[idx] + (add ? 1 : -1));
    world.nav.road[idx] = roadMul(world, idx);
    const list = world.cellRoutes.get(idx);
    if (add) { if (list) list.push(r.id); else world.cellRoutes.set(idx, [r.id]); }
    else if (list) { const k = list.indexOf(r.id); if (k >= 0) list.splice(k, 1); if (!list.length) world.cellRoutes.delete(idx); }
  }
}

/** Trafic : un convoi entre dans la cellule `idx` ; les routes qui y passent comptent une fraction de passage. */
export function noteTraffic(world: World, idx: number) {
  const list = world.cellRoutes.get(idx);
  if (!list) return;
  for (const id of list) {
    const r = world.routes.get(id);
    if (!r || r.paved) continue;
    r.traffic += 1 / Math.max(1, r.cells.length);
    if (r.traffic >= CONFIG.roads.paveAfter) {
      r.paved = true;
      for (const c of r.cells) { world.pavedCount[c]++; world.nav.road[c] = roadMul(world, c); }
      const ma = world.buildings.get(r.a);
      world.events.push({ e: 'paved', id: r.id, owner: ma?.owner ?? r.by });
    }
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
    nextDeparture: world.tick, side: 0, cells: [...cellSet], gold: kind === 'trade' ? routeGold(p.length) : 0, by, traffic: 0, paved: false,
  };
  setRoad(world, r, true);
  world.routes.set(r.id, r);
  const ma = world.buildings.get(a)!, mb = world.buildings.get(b)!;
  world.events.push({ e: 'route', id: r.id, a: ma.owner, b: mb.owner, length: Math.round(p.length), road: kind === 'road' });
  return r;
}

export function removeRoute(world: World, r: Route) {
  setRoad(world, r, false);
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

/** Pillard au contact d'un convoi (hostile à tous les `owners`, au moins army.minAttack soldats). */
export function findThief(world: World, hash: SpatialHash<Army>, x: number, y: number, owners: PlayerId[]): Army | null {
  const radius = CONFIG.convoys.lootRadius, min = CONFIG.army.minAttack;
  for (const a of hash.query(x, y, radius + 40)) {
    if (a.dead || a.count < min || owners.some((o) => allied(world, a.owner, o))) continue;
    if (Math.hypot(a.x - x, a.y - y) > radius + a.r) continue;
    return a;
  }
  return null;
}

type RoadNode = { id: EntityId; owner: PlayerId; kind: string; x: number; y: number };

/** Route automatique d'un bâtiment posé en (x, y) : vers le dépôt (château, village) ou le bâtiment déjà relié au
 *  réseau le plus proche, à soi, à moins de roads.autoMaxLength (à vol d'oiseau) et avec une place de route libre. */
export function autoRoadTarget<B extends RoadNode>(buildings: Iterable<B>, routes: Iterable<{ a: EntityId; b: EntityId }>, pid: PlayerId, kind: string, x: number, y: number): B | null {
  if (kind !== 'field' && kind !== 'village' && kind !== 'market') return null;
  const deg = new Map<EntityId, number>();
  for (const r of routes) { deg.set(r.a, (deg.get(r.a) ?? 0) + 1); deg.set(r.b, (deg.get(r.b) ?? 0) + 1); }
  let best: B | null = null, bestD = CONFIG.roads.autoMaxLength;
  for (const b of buildings) {
    if (b.owner !== pid || (b.x === x && b.y === y)) continue;
    const node = b.kind === 'castle' || b.kind === 'village' || (deg.get(b.id) ?? 0) > 0;
    if (!node || (deg.get(b.id) ?? 0) >= CONFIG.roads.maxPerBuilding) continue;
    const d = Math.hypot(b.x - x, b.y - y);
    if (d < bestD) { bestD = d; best = b; }
  }
  return best;
}

/** Prix de la route automatique (estimé à vol d'oiseau, affiché à l'avance). */
export function autoRoadCost(target: { x: number; y: number } | null, x: number, y: number): number {
  return target ? roadCost(Math.hypot(target.x - x, target.y - y)) : 0;
}

/** Trace la route automatique d'un bâtiment qui vient d'être posé (déjà payée avec lui). */
export function buildAutoRoad(world: World, b: Building) {
  const t = autoRoadTarget(world.buildings.values(), world.routes.values(), b.owner, b.kind, b.x, b.y);
  if (!t) return;
  const p = pathOf(world, b, t);
  if (!p || p.length > CONFIG.roads.maxLength) return;
  createRoute(world, b.owner, b.id, t.id, p, 'road');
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
    const before = cellIndex(world.terrain, c.x, c.y);
    c.x = p.x; c.y = p.y;
    const idx = cellIndex(world.terrain, c.x, c.y);
    if (idx !== before) noteTraffic(world, idx);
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
