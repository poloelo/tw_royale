// Commerce : le joueur trace une route de marché à marché (les siens, ceux d'un allié, ou ceux d'un autre joueur
// qui accepte). Le prix dépend de la longueur. Des caravanes la parcourent et rapportent de l'or aux deux bouts :
// une route proche est sûre mais rapporte peu, une route lointaine rapporte beaucoup mais s'expose. Toute armée
// circule plus vite sur une route. Une armée ennemie pille les caravanes qu'elle touche, et coupe la route si elle
// s'y arrête. Routes et caravanes sont visibles de tous.
import { CONFIG } from '../config';
import type { EntityId, PlayerId, Vec } from '../types';
import { distToSegment, forCellsNearSegment } from '../world/terrain';
import { addGold } from './economy';
import { SpatialHash } from './spatial';
import { allied, type Army, type Route, type World } from './state';

/** Prix d'une route selon la longueur de son trajet. */
export function routeCost(length: number): number {
  const T = CONFIG.trade;
  return Math.round(T.routeBase + T.routePerUnit * length);
}

/** Or apporté par chaque caravane à chaque propriétaire des deux marchés. */
export function routeGold(length: number): number {
  const T = CONFIG.trade;
  return Math.max(1, Math.round(T.goldPer1000 * Math.pow(length / 1000, T.exponent)));
}

/** Revenu moyen (or/s) d'une route pour un propriétaire de l'un de ses marchés. */
export function routeIncome(length: number): number {
  return routeGold(length) / CONFIG.trade.caravanEvery;
}

/** Prix d'une route simple. */
export function roadCost(length: number): number {
  return Math.round(CONFIG.roads.base + CONFIG.roads.perUnit * length);
}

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

const routesOf = (world: World, id: EntityId, kind: Route['kind']) => [...world.routes.values()].filter((r) => r.kind === kind && (r.a === id || r.b === id)).length;
const linked = (world: World, a: EntityId, b: EntityId) => [...world.routes.values()].some((r) => (r.a === a && r.b === b) || (r.a === b && r.b === a));

/** Vérifie une route entre deux marchés ; renvoie le trajet ou une erreur. */
function checkRoute(world: World, pid: PlayerId, a: EntityId, b: EntityId): { err: string } | { path: Vec[]; cum: number[]; length: number; cost: number } {
  const T = CONFIG.trade;
  const ma = world.buildings.get(a), mb = world.buildings.get(b);
  if (!ma || ma.kind !== 'market' || ma.owner !== pid) return { err: 'Choisissez d’abord un de vos marchés' };
  if (!mb || mb.kind !== 'market' || a === b) return { err: 'La route doit relier deux marchés' };
  if (linked(world, a, b)) return { err: 'Ces deux marchés sont déjà reliés' };
  if (routesOf(world, a, 'trade') >= T.maxPerMarket || routesOf(world, b, 'trade') >= T.maxPerMarket) return { err: `Un marché accueille ${T.maxPerMarket} routes au plus` };
  const p = pathOf(world, ma, mb);
  if (!p) return { err: 'Aucun chemin praticable entre ces marchés' };
  if (p.length > T.maxLength) return { err: `Route trop longue (${Math.round(p.length)} / ${T.maxLength})` };
  return { ...p, cost: routeCost(p.length) };
}

function setRoad(world: World, cells: number[], add: boolean) {
  for (const idx of cells) {
    world.roadCount[idx] = Math.max(0, world.roadCount[idx] + (add ? 1 : -1));
    world.nav.road[idx] = world.roadCount[idx] > 0 ? CONFIG.speed.road : 1;
  }
}

/** Vérifie une route simple entre deux bâtiments (le premier à soi, le second à soi ou à un allié). */
function checkRoad(world: World, pid: PlayerId, a: EntityId, b: EntityId): { err: string } | { path: Vec[]; cum: number[]; length: number; cost: number } {
  const R = CONFIG.roads;
  const ba = world.buildings.get(a), bb = world.buildings.get(b);
  if (!ba || ba.kind === 'wall' || ba.owner !== pid) return { err: 'Choisissez d’abord un de vos bâtiments' };
  if (!bb || bb.kind === 'wall' || a === b) return { err: 'La route doit relier deux bâtiments' };
  if (!allied(world, bb.owner, pid)) return { err: 'Une route relie vos bâtiments ou ceux d’un allié' };
  if (linked(world, a, b)) return { err: 'Ces deux bâtiments sont déjà reliés' };
  if (routesOf(world, a, 'road') >= R.maxPerBuilding || routesOf(world, b, 'road') >= R.maxPerBuilding) return { err: `${R.maxPerBuilding} routes au plus par bâtiment` };
  const p = pathOf(world, ba, bb);
  if (!p) return { err: 'Aucun chemin praticable' };
  if (p.length > R.maxLength) return { err: `Route trop longue (${Math.round(p.length)} / ${R.maxLength})` };
  return { ...p, cost: roadCost(p.length) };
}

function createRoute(world: World, by: PlayerId, a: EntityId, b: EntityId, p: { path: Vec[]; cum: number[]; length: number }, kind: Route['kind'] = 'trade'): Route {
  const cellSet = new Set<number>();
  for (let i = 1; i < p.path.length; i++) {
    const u = p.path[i - 1], v = p.path[i];
    forCellsNearSegment(world.terrain, u.x, u.y, v.x, v.y, CONFIG.trade.roadWidth / 2, (idx) => cellSet.add(idx));
  }
  const r: Route = {
    id: world.nextId++, kind, a, b, path: p.path, cum: p.cum, length: p.length, cut: false,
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

/** Trace une route depuis l'un de ses bâtiments : de marché à marché, une route commerciale (vers un joueur non allié,
 *  c'est une proposition à accepter) ; sinon une route simple entre ses bâtiments (ou vers un allié). */
export function drawRoute(world: World, pid: PlayerId, a: EntityId, b: EntityId): string | null {
  const p = world.players.get(pid);
  if (!p || !p.alive) return 'Joueur inconnu';
  if (world.buildings.get(a)?.kind !== 'market' || world.buildings.get(b)?.kind !== 'market') {
    const r = checkRoad(world, pid, a, b);
    if ('err' in r) return r.err;
    if (p.gold < r.cost) return `Pas assez d’or (${r.cost})`;
    p.gold -= r.cost;
    createRoute(world, pid, a, b, r, 'road');
    return null;
  }
  const c = checkRoute(world, pid, a, b);
  if ('err' in c) return c.err;
  const other = world.buildings.get(b)!.owner;
  if (other !== pid && !allied(world, pid, other)) {
    p.routeOffer = { to: other, a, b, length: c.length, until: world.tick + CONFIG.trade.offerSeconds * CONFIG.tickRate };
    world.events.push({ e: 'routeOffer', from: pid, to: other, length: Math.round(c.length), gold: routeGold(c.length) });
    return null;
  }
  if (p.gold < c.cost) return `Pas assez d’or (${c.cost})`;
  p.gold -= c.cost;
  createRoute(world, pid, a, b, c);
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
  createRoute(world, from, offer.a, offer.b, c);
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

/** Une armée est-elle hostile aux deux bouts d'une route ? */
const hostile = (world: World, a: Army, ownerA: PlayerId, ownerB: PlayerId) => !allied(world, a.owner, ownerA) && !allied(world, a.owner, ownerB);

/** Escorte : une armée alliée au moins aussi nombreuse que le pillard, à portée d'escorte, protège le convoi. */
export function escorted(world: World, hash: SpatialHash<Army>, x: number, y: number, owner: PlayerId, thief: Army): boolean {
  const R = CONFIG.escort.radius;
  for (const a of hash.query(x, y, R)) {
    if (a.dead || a === thief || a.count < thief.count || !allied(world, a.owner, owner)) continue;
    if (Math.hypot(a.x - x, a.y - y) <= R + a.r) return true;
  }
  return false;
}

/** Pillard au contact d'un convoi (hostile à tous les `owners`, assez nombreux, pas repoussé par une escorte). */
export function findThief(world: World, hash: SpatialHash<Army>, x: number, y: number, radius: number, min: number, owners: PlayerId[]): Army | null {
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
  // coupures : une armée ennemie arrêtée sur le trajet (vérifié chaque seconde)
  if (world.tick % CONFIG.tickRate === 0) {
    for (const r of world.routes.values()) {
      const oa = world.buildings.get(r.a)!.owner, ob = world.buildings.get(r.b)!.owner;
      let cut = false;
      for (let i = 1; i < r.path.length && !cut; i++) {
        const u = r.path[i - 1], v = r.path[i];
        const mx = (u.x + v.x) / 2, my = (u.y + v.y) / 2, half = Math.hypot(v.x - u.x, v.y - u.y) / 2;
        for (const a of hash.query(mx, my, half + T.cutRadius + 40)) {
          if (a.dead || a.count < T.cutMin || a.path.length > 0 || !hostile(world, a, oa, ob)) continue;
          if (distToSegment(a.x, a.y, u.x, u.y, v.x, v.y) <= T.cutRadius + a.r) { cut = true; break; }
        }
      }
      if (cut !== r.cut) {
        r.cut = cut;
        if (r.kind === 'trade') world.events.push({ e: 'routeCut', id: r.id, cut, a: oa, b: ob });
      }
    }
  }
  // départs
  for (const r of world.routes.values()) {
    if (r.kind !== 'trade' || r.cut || world.tick < r.nextDeparture) continue;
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
    c.dist += T.caravanSpeed * dt;
    const p = pointAt(r, c.from === 0 ? c.dist : r.length - c.dist);
    c.x = p.x; c.y = p.y;
    const oa = world.buildings.get(r.a)!.owner, ob = world.buildings.get(r.b)!.owner;
    const thief = findThief(world, hash, c.x, c.y, T.lootRadius, T.lootMin, [oa, ob]);
    if (thief) {
      world.caravans.delete(c.id);
      addGold(world, thief.owner, r.gold);
      const pt = world.players.get(thief.owner);
      if (pt) pt.stats.lootGold += r.gold;
      world.events.push({ e: 'caravanLooted', x: c.x, y: c.y, by: thief.owner, owner: c.owner, gold: r.gold });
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
