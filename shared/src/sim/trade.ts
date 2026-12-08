// Commerce choisi : chaque marché commerce avec ses marchés les plus proches à portée, les siens ou ceux d'un royaume
// avec qui le commerce est ouvert des deux côtés (fermé par défaut). Des caravanes font l'aller-retour et versent de l'or aux deux propriétaires à chaque arrivée
// (davantage sur un long trajet). Visibles de tous ; une armée ennemie au contact les pille. Leurs passages font naître
// des routes, y compris entre royaumes : commercer enrichit, mais ouvre un axe d'invasion.
import { CONFIG } from '../config';
import type { EntityId, PlayerId, Vec } from '../types';
import { cartSpeed } from './carts';
import { addGold, incomeBreakdowns } from './economy';
import { noteMove } from './roads';
import { SpatialHash } from './spatial';
import { allied, tradeOpen, type Army, type Building, type Route, type World } from './state';

/** Or apporté par chaque caravane à chaque propriétaire des deux marchés : selon la longueur, la taille des deux
 *  économies (`econ`, voir `econFactor`) et la maturité du lien (`mult`). */
export function routeGold(length: number, econ = 1, mult = 1): number {
  const T = CONFIG.trade;
  return Math.max(1, Math.round(T.goldPer1000 * Math.pow(length / 1000, T.exponent) * econ * mult));
}

/** Taille des deux économies : √(revenu A × revenu B) / refIncome, bornée (revenus hors commerce, or/s). */
export function econFactor(incomeA: number, incomeB: number): number {
  const T = CONFIG.trade;
  return Math.min(T.econMax, Math.max(T.econMin, Math.sqrt(Math.max(0, incomeA) * Math.max(0, incomeB)) / T.refIncome));
}

/** Multiplicateur de maturité d'un lien : ×1 à sa naissance, ×maxMult après `matureSeconds` sans interruption. */
export function maturity(world: World, r: Pick<Route, 'since'>): number {
  const T = CONFIG.trade;
  const k = Math.min(1, (world.tick - r.since) / (T.matureSeconds * CONFIG.tickRate));
  return 1 + (T.maxMult - 1) * k;
}

/** Les liens entre deux royaumes repartent de zéro (pillage, rupture de pacte, guerre). */
export function resetMaturity(world: World, a: PlayerId, b: PlayerId) {
  for (const r of world.routes.values()) {
    const oa = world.buildings.get(r.a)?.owner, ob = world.buildings.get(r.b)?.owner;
    if ((oa === a && ob === b) || (oa === b && ob === a)) {
      if (maturity(world, r) >= CONFIG.trade.maxMult - 0.01) world.stats.matureRoutesLost++;
      r.since = world.tick;
    }
  }
}

/** Revenu hors commerce de chaque joueur (or/s), pour la taille des économies. */
function baseIncomes(world: World): Map<PlayerId, number> {
  const out = new Map<PlayerId, number>();
  for (const [id, b] of incomeBreakdowns(world)) out.set(id, b.castle + b.fields + b.holdings);
  return out;
}

/** Or d'une caravane partant maintenant sur ce lien. */
function currentGold(world: World, r: Route, incomes: Map<PlayerId, number>): number {
  const oa = world.buildings.get(r.a)?.owner, ob = world.buildings.get(r.b)?.owner;
  const ia = (oa && incomes.get(oa)) || 0, ib = (ob && incomes.get(ob)) || 0;
  return routeGold(r.length, econFactor(ia, ib), maturity(world, r));
}

/** Revenu moyen (or/s) d'un lien pour un propriétaire de l'un de ses marchés. */
export function routeIncome(length: number): number {
  return routeGold(length) / CONFIG.trade.caravanEvery;
}

/** Trajet praticable de a à b (il suit les routes quand c'est plus rapide), avec longueurs cumulées. */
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

/** Position à la distance `d` le long du trajet (depuis a). */
export function pointAt(r: Pick<Route, 'path' | 'cum' | 'length'>, d: number): Vec {
  const k = Math.max(0, Math.min(r.length, d));
  let i = 1;
  while (i < r.cum.length - 1 && r.cum[i] < k) i++;
  const u = r.path[i - 1], v = r.path[i], seg = r.cum[i] - r.cum[i - 1];
  const t = seg > 0 ? (k - r.cum[i - 1]) / seg : 0;
  return { x: u.x + (v.x - u.x) * t, y: u.y + (v.y - u.y) * t };
}

/** Pillard au contact d'un convoi : une armée hostile à tous les `owners`, quelle que soit sa taille. */
export function findThief(world: World, hash: SpatialHash<Army>, x: number, y: number, owners: PlayerId[]): Army | null {
  const radius = CONFIG.convoys.lootRadius;
  for (const a of hash.query(x, y, radius + 40)) {
    if (a.dead || owners.some((o) => allied(world, a.owner, o))) continue;
    if (Math.hypot(a.x - x, a.y - y) > radius + a.r) continue;
    return a;
  }
  return null;
}

/** Partenaires commerciaux : chaque marché avec ses `partners` marchés les plus proches à portée parmi ceux avec qui
 *  il peut commercer (`can`), paires a < b. */
export function tradePairs<M extends Pick<Building, 'id' | 'x' | 'y'>>(markets: M[], can: (a: M, b: M) => boolean = () => true): [EntityId, EntityId][] {
  const T = CONFIG.trade, pairs = new Set<string>(), out: [EntityId, EntityId][] = [];
  for (const m of markets) {
    const near = markets.filter((o) => o.id !== m.id && Math.hypot(o.x - m.x, o.y - m.y) <= T.maxDistance && can(m, o))
      .sort((p, q) => Math.hypot(p.x - m.x, p.y - m.y) - Math.hypot(q.x - m.x, q.y - m.y) || p.id - q.id)
      .slice(0, T.partners);
    for (const o of near) {
      const a = Math.min(m.id, o.id), b = Math.max(m.id, o.id), k = `${a}:${b}`;
      if (!pairs.has(k)) { pairs.add(k); out.push([a, b]); }
    }
  }
  return out;
}

const marketsKey = new WeakMap<World, string>();

/** Met les liens commerciaux à jour quand les marchés ou les commerces ouverts changent. */
function syncLinks(world: World) {
  const markets = [...world.buildings.values()].filter((b) => b.kind === 'market');
  const owners = [...new Set(markets.map((m) => m.owner))].sort();
  const open: string[] = [];
  for (let i = 0; i < owners.length; i++) for (let j = i + 1; j < owners.length; j++) if (tradeOpen(world, owners[i], owners[j])) open.push(`${owners[i]}~${owners[j]}`);
  const key = markets.map((m) => `${m.id}@${m.owner}`).join() + '|' + open.join();
  if (marketsKey.get(world) === key) return;
  marketsKey.set(world, key);
  const wanted = new Set(tradePairs(markets, (a, b) => tradeOpen(world, a.owner, b.owner)).map(([a, b]) => `${a}:${b}`));
  for (const r of [...world.routes.values()]) if (!wanted.has(`${r.a}:${r.b}`)) removeRoute(world, r);
  const have = new Set([...world.routes.values()].map((r) => `${r.a}:${r.b}`));
  for (const k of wanted) {
    if (have.has(k)) continue;
    const [a, b] = k.split(':').map(Number);
    const ma = world.buildings.get(a)!, mb = world.buildings.get(b)!;
    const p = pathOf(world, ma, mb);
    if (!p || p.length > CONFIG.trade.maxDistance * 1.6) continue;
    const r: Route = { id: world.nextId++, a, b, path: p.path, cum: p.cum, length: p.length, nextDeparture: world.tick, side: 0, gold: routeGold(p.length), at: world.tick, since: world.tick };
    world.routes.set(r.id, r);
  }
}

export function removeRoute(world: World, r: Route) {
  world.routes.delete(r.id);
  for (const c of [...world.caravans.values()]) if (c.route === r.id) world.caravans.delete(c.id);
}

export function stepTrade(world: World, dt: number) {
  const T = CONFIG.trade;
  syncLinks(world);
  if (world.routes.size === 0 && world.caravans.size === 0) return;
  const hash = new SpatialHash<Army>(200);
  for (const a of world.armies.values()) if (!a.dead) hash.insert(a, a.x, a.y, a.r);
  // départs (et trajet recalculé de temps en temps : il suit les routes nées entre-temps)
  let incomes: Map<PlayerId, number> | null = null;
  for (const r of world.routes.values()) {
    if (world.tick < r.nextDeparture) continue;
    incomes ??= baseIncomes(world);
    if (world.tick - r.at >= T.repath * CONFIG.tickRate && ![...world.caravans.values()].some((c) => c.route === r.id)) {
      const p = pathOf(world, world.buildings.get(r.a)!, world.buildings.get(r.b)!);
      if (p) { r.path = p.path; r.cum = p.cum; r.length = p.length; }
      r.at = world.tick;
    }
    r.gold = currentGold(world, r, incomes);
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
    const step = cartSpeed(world, c.x, c.y) * dt;
    c.dist += step;
    const p = pointAt(r, c.from === 0 ? c.dist : r.length - c.dist);
    c.x = p.x; c.y = p.y;
    noteMove(world, c.x, c.y, step);
    const oa = world.buildings.get(r.a)!.owner, ob = world.buildings.get(r.b)!.owner;
    const thief = findThief(world, hash, c.x, c.y, [oa, ob]);
    if (thief) {
      world.caravans.delete(c.id);
      addGold(world, thief.owner, r.gold);
      const pt = world.players.get(thief.owner);
      if (pt) pt.stats.lootGold += r.gold;
      world.events.push({ e: 'convoyLooted', x: Math.round(c.x), y: Math.round(c.y), by: thief.owner, owner: c.owner, gold: r.gold });
      // le lien pillé perd sa maturité
      if (maturity(world, r) >= CONFIG.trade.maxMult - 0.01) world.stats.matureRoutesLost++;
      r.since = world.tick;
      continue;
    }
    if (c.dist >= r.length) {
      world.caravans.delete(c.id);
      addGold(world, oa, r.gold);
      if (ob !== oa) addGold(world, ob, r.gold);
      for (const o of new Set([oa, ob])) { const po = world.players.get(o); if (po) po.stats.tradeGold += r.gold; }
      if (maturity(world, r) >= CONFIG.trade.maxMult - 0.01) world.stats.matureArrivals++;
    }
  }
}
