// Construit la vue d'un joueur : uniquement ce qu'il voit (anti-triche quand c'est le serveur qui l'envoie).
import type { ArmyView, BattleView, BuildingView, CaravanView, CartView, GameEvent, MarchView, RouteView, WorldView } from '../messages';
import type { PlayerId } from '../types';
import { CONFIG, fieldCost } from '../config';
import { canSendFrom, fieldIncome, fieldsOwned, fieldSupplied } from './buildings';
import { campaignCount, guardOf, leviable, levyCapOf, reserveCap } from './levy';
import { territory } from './territory';
import { cachedIncomes, cachedPowers, deserting, pastureBonus } from './economy';
import type { Army, Building, Player, World } from './state';
import { routeCost, routeGold } from './trade';
import { allied, kingdomOf } from './state';
import { assaultK, playSeconds, truceLeft } from './endgame';
import { dominationNeeded, kingdomSizes } from './diplomacy';
import { armyStrength } from './lifecycle';
export { powers } from './economy';
import { armyVisible, computeVision, type Vision } from './visibility';
import { T, typeAt } from '../world/terrain';

const r1 = (v: number) => Math.round(v * 10) / 10;

function buildingView(world: World, b: Building, mine: boolean, tick: number): BuildingView {
  const v: BuildingView = {
    id: b.id, owner: b.owner, kind: b.kind, x: r1(b.x), y: r1(b.y), r: b.r, hp: Math.ceil(b.hp), maxHp: b.maxHp,
    level: b.level, garrison: Math.floor(b.garrison), x2: r1(b.x2), y2: r1(b.y2),
    income: mine && b.kind === 'field' ? Math.round(fieldIncome(b, tick) * 100) / 100 : 0,
    growth: b.kind === 'field' ? Math.min(1, Math.round(((tick - b.builtTick) / (CONFIG.economy.fieldGrowTime * CONFIG.tickRate)) * 100) / 100) : 1,
  };
  if (mine && canSendFrom(b.kind)) {
    v.guard = guardOf(b);
    v.levyCap = Number.isFinite(levyCapOf(b)) ? levyCapOf(b) : Math.floor(b.garrison);
    v.leviable = leviable(world, b);
    if (b.levy) v.levy = { left: b.levy.left, total: b.levy.total };
  }
  if (b.kind === 'field') {
    v.fertility = Math.round(b.fertility * 100) / 100;
    if (b.resource) v.resource = b.resource;
    if (mine) { v.grain = Math.floor(b.grain); v.supplied = fieldSupplied(world, b); }
  }
  return v;
}

/** Effectif arrondi à la tranche la plus proche (échelle logarithmique) : ~20, ~50, ~100… */
export function bucketCount(n: number): number {
  let best = CONFIG.fog.buckets[0];
  for (const b of CONFIG.fog.buckets) if (Math.abs(Math.log(n / b)) < Math.abs(Math.log(n / best))) best = b;
  return best;
}

/** Arrondi à N chiffres significatifs (puissance des autres joueurs). */
function roundSig(v: number, digits: number): number {
  if (v <= 0) return 0;
  const m = 10 ** (Math.floor(Math.log10(v)) - digits + 1);
  return Math.round(v / m) * m;
}

function armyView(world: World, a: Army, mine: boolean): ArmyView {
  const v: ArmyView = { id: a.id, owner: a.owner, count: a.count, x: r1(a.x), y: r1(a.y), r: r1(a.r), holding: a.path.length === 0, sieging: a.sieging };
  if (a.sieging !== null) {
    v.assault = Math.round(assaultK(world, a) * 100) / 100;
    if (a.siegeSince !== null) v.siegeIn = Math.max(0, Math.ceil(CONFIG.siege.assaultDelay - (world.tick - a.siegeSince) / CONFIG.tickRate));
  }
  if (mine) v.path = a.path.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }));
  if (a.mercUntil !== null) v.merc = true;
  if (a.battle !== null) v.battle = a.battle;
  return v;
}

function eventVisible(world: World, e: GameEvent, pid: PlayerId, vision: Vision | null): boolean {
  switch (e.e) {
    case 'error': return e.player === pid;
    case 'eliminated': case 'victory': case 'conquered': case 'rebellion':
    case 'fealty': case 'march': case 'fire': case 'pact': case 'pactBroken': case 'route': case 'paved': return true;
    case 'routeOffer': return e.from === pid || e.to === pid;
    case 'towerAlert': return e.owner === pid;
    case 'pactOffer': return e.from === pid || e.to === pid;
    case 'fealtyOffer': return e.from === pid || e.to === pid;
    case 'vassalAttacked': return e.vassal === pid || allied(world, e.lord, pid);
    case 'mercs': return e.by === pid || allied(world, e.owner, pid);
    case 'mercsLeft': return e.owner === pid || !vision || vision.sees(e.x, e.y);
    case 'raided': return e.owner === pid || e.by === pid || !vision || vision.sees(e.x, e.y);
    case 'neutralTaken': return e.by === pid || !vision || vision.sees(e.x, e.y);
    case 'captured': return e.from === pid || e.by === pid || !vision || vision.sees(e.x, e.y);
    case 'destroyed': return e.owner === pid || e.by === pid || !vision || vision.sees(e.x, e.y);
    case 'combat': return e.a.owner === pid || e.b.owner === pid || !vision || vision.sees(e.x, e.y);
    case 'shot': return allied(world, e.owner, pid) || !vision || vision.sees(e.tx, e.ty);
    case 'convoyLooted': return e.owner === pid || e.by === pid || !vision || vision.sees(e.x, e.y);
  }
}

/** `events` : événements à filtrer (par défaut ceux du tick courant). */
export function buildView(world: World, pid: PlayerId, events: GameEvent[] = world.events): WorldView {
  // spectateur : identifiant hors partie, sans royaume, qui voit toute la carte
  const spectator = !world.players.has(pid);
  const p: Player = world.players.get(pid) ?? spectatorPlayer(pid);
  // Pendant le placement, toute la carte est visible. Un joueur éliminé devient spectateur.
  const vision = world.phase === 'placement' || !p.alive ? null : computeVision(world, pid);
  const buildings: BuildingView[] = [];
  const pasture = pastureBonus(world);
  for (const b of world.buildings.values()) {
    const mine = allied(world, b.owner, pid);
    if (mine || !vision || (b.kind === 'wall' ? vision.sees((b.x + b.x2) / 2, (b.y + b.y2) / 2, Math.hypot(b.x2 - b.x, b.y2 - b.y) / 2) : vision.sees(b.x, b.y, b.r))) {
      const bv = buildingView(world, b, b.owner === pid, world.tick);
      const bonus = pasture.get(b.id);
      if (bonus) bv.pasture = Math.round(bonus * 100);
      buildings.push(bv);
    } else if (b.kind === 'castle') {
      // les châteaux de tous les joueurs restent visibles (couleur, niveau), sans garnison ni PV
      buildings.push({ ...buildingView(world, b, false, world.tick), garrison: -1, hp: b.maxHp, stale: true });
    }
  }
  const armies: ArmyView[] = [];
  const marches: MarchView[] = [];
  let inArmies = 0, garrisoned = 0;
  for (const a of world.armies.values()) {
    if (a.dead) continue;
    if (a.owner === pid) inArmies += a.count;
    const friend = allied(world, a.owner, pid);
    let shown = true;
    if (friend || !vision || armyVisible(world, vision, a.x, a.y, a.r, a.count)) armies.push(armyView(world, a, a.owner === pid));
    else if (typeAt(world.terrain, a.x, a.y) !== T.forest && vision.sees(a.x, a.y, a.r + CONFIG.fog.farExtra)) {
      // de loin : position et effectif arrondi seulement
      armies.push({ id: a.id, owner: a.owner, count: bucketCount(a.count), x: Math.round(a.x / 10) * 10, y: Math.round(a.y / 10) * 10, r: r1(a.r), holding: a.path.length === 0, sieging: null, approx: true });
    } else shown = false;
    if (!friend && a.count >= CONFIG.army.marchAnnounce && a.path.length > 0) {
      const end = a.path[a.path.length - 1];
      marches.push({ id: a.id, owner: a.owner, count: shown ? a.count : bucketCount(a.count), x: Math.round(a.x), y: Math.round(a.y), tx: Math.round(end.x), ty: Math.round(end.y) });
    }
  }
  for (const b of world.buildings.values()) if (b.owner === pid) garrisoned += Math.floor(b.garrison);
  const soldiers = inArmies + garrisoned + Math.floor(p.reserve);
  const incomes = cachedIncomes(world);
  const pow = cachedPowers(world);
  const inc = incomes.get(pid) ?? { castle: 0, fields: 0, holdings: 0, tributeIn: 0, tributeOut: 0, trade: 0, upkeep: 0, net: 0, soldiers: 0 };
  const r2 = (v: number) => Math.round(v * 100) / 100;
  return {
    tick: world.tick,
    phase: world.phase,
    spectator,
    placementLeft: Math.max(0, world.placementEnds - world.tick),
    me: {
      id: pid, gold: Math.floor(p.gold), income: r2(inc.net),
      breakdown: { castle: r2(inc.castle), fields: r2(inc.fields), holdings: r2(inc.holdings), tributeIn: r2(inc.tributeIn), tributeOut: r2(inc.tributeOut), trade: r2(inc.trade), upkeep: r2(inc.upkeep) },
      fieldCost: fieldCost(fieldsOwned(world, pid)), overlord: p.overlord, falls: p.falls, alive: p.alive,
      castleId: p.castleId, soldiers, garrisoned, inArmies,
      reserve: Math.floor(p.reserve), reserveCap: spectator ? 0 : reserveCap(world, pid), campaign: spectator ? 0 : campaignCount(world, pid), rank: p.rank, cause: p.cause,
      survivedTicks: p.eliminatedTick ?? world.tick,
      deserting: deserting(world, pid, inc.net),
      rebellion: rebellionView(world, p),
    },
    players: [...world.players.values()].map((o) => {
      const mb = o.mark !== null && kingdomOf(world, o.id) === kingdomOf(world, pid) ? world.buildings.get(o.mark.id) : undefined;
      return {
        id: o.id, name: o.name, color: o.color, pattern: o.pattern, alive: o.alive, isBot: o.isBot, rank: o.rank, allies: [...o.allies], overlord: o.overlord, personality: o.personality,
        mark: mb && o.mark ? { id: mb.id, x: mb.x, y: mb.y, rx: o.mark.rx, ry: o.mark.ry, go: o.mark.go } : null,
        fealtyTo: o.id === pid || o.fealtyTo === pid ? o.fealtyTo : null,
        pactTo: o.id === pid || o.pactTo === pid ? o.pactTo : null,
        routeOffer: o.routeOffer && (o.id === pid || o.routeOffer.to === pid) ? offerView(o.routeOffer) : null,
        traitor: o.alive && (o.rebelled || world.tick < o.traitorUntil),
        power: o.id === pid || spectator ? Math.round(pow.get(o.id) ?? 0) : roundSig(pow.get(o.id) ?? 0, CONFIG.power.digits),
      };
    }),
    buildings,
    armies,
    marches,
    ...tradeView(world),
    carts: cartsView(world, vision, pid),
    battles: battlesView(world, vision, pid),
    resources: world.resources,
    territory: territory(world),
    events: events.filter((e) => eventVisible(world, e, pid, vision)),
    winners: world.winners,
    kingdoms: new Set([...world.players.values()].filter((o) => o.alive).map((o) => kingdomOf(world, o.id))).size,
    victory: world.victory,
    domination: dominationView(world),
    fire: fireView(world),
    truce: truceLeft(world),
    mercsIn: playSeconds(world) < CONFIG.mercs.fromMinute * 60 ? null : Math.max(0, Math.ceil((p.mercsReady - world.tick) / CONFIG.tickRate)),
  };
}

/** Joueur fictif d'un spectateur : jamais ajouté au monde, seulement pour remplir sa vue. */
function spectatorPlayer(pid: PlayerId): Player {
  return {
    id: pid, name: 'Spectateur', isBot: false, color: 0xffffff, alive: false, gold: 0, castleId: null, eliminatedTick: null, cause: null, killedBy: null,
    rank: null, allies: new Set(), overlord: null, vassalSince: null, falls: 0, desertAcc: 0, rebelled: false, mark: null,
    fealtyTo: null, fealtyUntil: 0, lastAttackAlert: -1e9, mercsReady: 0, reserve: 0, pattern: 0, pactTo: null, pactUntil: 0, traitorUntil: 0, routeOffer: null, lastMarch: -1e9, personality: null,
    stats: { built: {}, soldiersProduced: 0, soldiersKilled: 0, castleSpot: null, firstFallTick: null, goldEarned: 0, castlesTaken: 0, tradeGold: 0, lootGold: 0, grainGold: 0 },
  };
}

/** Routes et caravanes : identiques pour tous, calculées une fois par tick. */
const tradeCache = new WeakMap<World, { tick: number; routes: RouteView[]; caravans: CaravanView[] }>();
function tradeView(world: World): { routes: RouteView[]; caravans: CaravanView[] } {
  const c = tradeCache.get(world);
  if (c && c.tick === world.tick) return { routes: c.routes, caravans: c.caravans };
  const routes: RouteView[] = [];
  for (const r of world.routes.values()) {
    const ma = world.buildings.get(r.a), mb = world.buildings.get(r.b);
    if (!ma || !mb) continue;
    routes.push({
      id: r.id, kind: r.kind, a: r.a, b: r.b, ownerA: ma.owner, ownerB: mb.owner, path: r.path.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) })),
      length: Math.round(r.length), gold: r.gold, ...(r.paved ? { paved: true } : {}),
    });
  }
  const caravans: CaravanView[] = [...world.caravans.values()].map((k) => ({ id: k.id, route: k.route, owner: k.owner, x: Math.round(k.x), y: Math.round(k.y) }));
  tradeCache.set(world, { tick: world.tick, routes, caravans });
  return { routes, caravans };
}

function cartsView(world: World, vision: Vision | null, pid: PlayerId): CartView[] {
  const out: CartView[] = [];
  for (const c of world.carts.values()) {
    if (vision && !allied(world, c.owner, pid) && !vision.sees(c.x, c.y)) continue;
    out.push({ id: c.id, owner: c.owner, x: Math.round(c.x), y: Math.round(c.y), loaded: !c.back });
  }
  return out;
}

function battlesView(world: World, vision: Vision | null, pid: PlayerId): BattleView[] {
  const out: BattleView[] = [];
  for (const bt of world.battles.values()) {
    const [s0, s1] = bt.sides;
    if (vision && !allied(world, s0.owner, pid) && !allied(world, s1.owner, pid) && !vision.sees(bt.x, bt.y, 60)) continue;
    const count = (k: 0 | 1) => {
      const s = bt.sides[k];
      let n = 0;
      for (const id of s.armies) { const a = world.armies.get(id); if (a && !a.dead) n += a.count; }
      if (s.garrison !== null) n += Math.floor(world.buildings.get(s.garrison)?.garrison ?? 0);
      return n;
    };
    out.push({
      id: bt.id, x: Math.round(bt.x), y: Math.round(bt.y), since: Math.round((world.tick - bt.start) / CONFIG.tickRate * 10) / 10,
      a: { owner: s0.owner, count: count(0), engaged: s0.engaged },
      b: { owner: s1.owner, count: count(1), engaged: s1.engaged },
    });
  }
  return out;
}

function offerView(o: NonNullable<Player['routeOffer']>) {
  return { to: o.to, a: o.a, b: o.b, length: Math.round(o.length), cost: routeCost(o.length), gold: routeGold(o.length) };
}


/** Vassal : conditions de rébellion (délai restant, son armée face au seuil fixé par celle du seigneur). */
function rebellionView(world: World, p: Player) {
  if (p.overlord === null || !p.alive) return null;
  const r = CONFIG.rebellion;
  const lockLeft = p.vassalSince === null ? 0 : Math.max(0, Math.ceil(r.lockSeconds - (world.tick - p.vassalSince) / CONFIG.tickRate));
  return { lockLeft, army: Math.round(armyStrength(world, p.id)), needed: Math.floor(armyStrength(world, p.overlord) * r.minArmyShare) + 1 };
}

function dominationView(world: World) {
  const sizes = kingdomSizes(world);
  const alive = [...sizes.values()].reduce((s, n) => s + n, 0);
  const top = [...sizes.entries()].sort((a, b) => b[1] - a[1])[0];
  return { lord: top?.[0] ?? null, members: top?.[1] ?? 0, needed: dominationNeeded(alive, sizes.size) };
}

function fireView(world: World) {
  const f = world.fire, burning: number[] = [...f.active], bare: number[] = [];
  for (let k = 0; k < f.bareUntil.length; k++) if (f.bareUntil[k] > world.tick && f.burning[k] < 0) bare.push(k);
  return { burning, bare };
}
