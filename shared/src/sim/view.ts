// Construit la vue d'un joueur : uniquement ce qu'il voit (anti-triche quand c'est le serveur qui l'envoie).
import { armyOut, joinBlocked, type Leg, garrisonBonus, isHold, onRoads, roadArmyCount, roadArmyLimit } from './roadMove';
import type { ArmyView, BattleView, BridgeView, BuildingView, CaravanView, CartView, GameEvent, MarchView, OfferKind, RouteView, WorldView } from '../messages';
import { NEUTRAL, type EntityId, type PlayerId } from '../types';
import { CONFIG } from '../config';
import { betrayalMult, napLeft, traitorLeft } from './treaties';
import { fieldIncome, fieldSupplied, sendingBlocked } from './buildings';
import type { PositionMod } from './combat';
import { garrisonSide, isLieu, lieuCap, lieuDefense, lieuxCount, productionRate } from './lieux';
import { roadsView } from './roads';
import { siegeKind, siegeLeft, siegeSeconds } from './siege';
import { homeCastles, territory } from './territory';
import { maturity } from './trade';
import type { Army, Battle, Building, Player, World } from './state';
import { battleFronts } from './battles';
import { allied, campOf } from './state';
import { castleTruceLeft, truceLeft } from './endgame';
import { banLeft, banLeftOf } from './ban';
import { raiseCost, raiseWait } from './works';
export { powers } from './economy';
import { armyVisible, computeVision, type Vision } from './visibility';
import { T, typeAt } from '../world/terrain';

const r1 = (v: number) => Math.round(v * 10) / 10;
const r2 = (v: number) => Math.round(v * 100) / 100;

function buildingView(world: World, b: Building, mine: boolean, tick: number, battleAt?: Map<EntityId, EntityId>): BuildingView {
  const v: BuildingView = {
    id: b.id, owner: b.owner, kind: b.kind, x: r1(b.x), y: r1(b.y), r: b.r,
    level: b.level, garrison: Math.floor(b.garrison),
    income: mine && b.kind === 'field' ? Math.round(fieldIncome(b, tick) * 100) / 100 : 0,
    growth: b.kind === 'field' ? Math.min(1, Math.round(((tick - b.builtTick) / (CONFIG.economy.fieldGrowTime * CONFIG.tickRate)) * 100) / 100) : 1,
  };
  if (b.siege) v.siege = { by: b.siege.by, p: Math.min(1, Math.round((b.siege.t / siegeSeconds(siegeKind(b))) * 100) / 100), left: siegeLeft(b) };
  if (sendingBlocked(b)) v.blocked = true;
  const home = b.owner !== NEUTRAL ? homeCastles(world).get(b.id) : undefined;
  if (home !== undefined) v.home = home;
  if (b.raidedBy !== null) v.raided = true;
  if (b.town) v.town = b.town;
  if (b.kind === 'castle' && b.buildLeft > 0) v.build = Math.ceil(b.buildLeft);
  if (b.consolidUntil > tick) v.consolid = Math.ceil((b.consolidUntil - tick) / CONFIG.tickRate);
  if (isLieu(b)) {
    v.cap = lieuCap(b);
    // rework « routes » : la garnison d'un fort ou d'un château vaut × `combat.garrisonMult` au front
    const holdOnRoads = onRoads(world) && isHold(b);
    v.defense = r2(holdOnRoads ? garrisonBonus(b.garrison, lieuCap(b)) : lieuDefense(b));
    if (holdOnRoads && b.owner !== NEUTRAL) {
      // une armée par bâtiment militaire : son armée dehors (mât vide), visible de tous
      const out = armyOut(world, b);
      if (out) v.out = out.id;
      // désertion au-dessus du plafond (`routes.desertion`) : hommes par seconde
      const excess = b.garrison - lieuCap(b);
      if (excess > 0.5 && !battleAt?.has(b.id)) v.deserting = r2(Math.min(excess, Math.max(CONFIG.routes.desertion.min, excess * CONFIG.routes.desertion.perSecond)));
    }
    v.prodMult = r2(b.prodMult);
    if (b.owner !== NEUTRAL) v.production = r2(productionRate(b) * betrayalMult(world, b.owner));
    const bt = battleAt?.get(b.id);
    if (bt !== undefined) v.battle = bt;
    if (b.structures.some((s) => s)) v.structures = b.structures.map((s) => (s ? { kind: s.kind, level: s.level, next: s.next, left: Math.ceil(s.left) } : null));
    else if (b.owner !== NEUTRAL) v.structures = b.structures.map(() => null);
    if (b.engine !== null) v.engine = Math.ceil(b.engine);
    if (b.encircled) v.encircled = { by: b.encircled.by, left: Math.ceil(b.garrison * CONFIG.lieux.encircle.lossEvery) };
    if (b.raise) v.raise = Math.ceil(b.raise);
    if (b.join) v.join = { to: b.join.to, f: Math.round((b.join.t / CONFIG.routes.villageJoin.seconds) * 100) / 100, ...(joinBlocked(world, b, b.join.to) ? { paused: true } : {}) };
    if (b.rally) v.rally = { to: b.rally.to, left: Math.max(0, Math.ceil(b.rally.left)) };
    if (b.heldBy !== undefined && b.heldBy !== null) v.heldBy = b.heldBy;
    if ((b.burnUntil ?? -1) > tick) v.burning = Math.ceil((b.burnUntil! - tick) / CONFIG.tickRate);
    if (b.seat !== undefined && b.owner !== NEUTRAL) {
      v.seat = b.seat;
      const seat = onRoads(world) ? world.buildings.get(b.seat) : undefined;
      // fort ou château plein : la charrette attend (vu de son maître seulement, A4)
      if (b.kind === 'village' && mine && seat && seat.owner === b.owner && seat.garrison >= lieuCap(seat)) v.waiting = true;
    }
  }
  if (b.kind === 'field') {
    v.fertility = Math.round(b.fertility * 100) / 100;
    if (b.resource) v.resource = b.resource;
    if (mine) { v.grain = Math.floor(b.grain); v.supplied = fieldSupplied(world, b); }
  }
  return v;
}

/** Lieu hors de vue : garnison inconnue (et ce qui la trahirait : défense diluée au-dessus du plafond, désertion). */
function hideGarrison(bv: BuildingView, roads: boolean): BuildingView {
  const out: BuildingView = { ...bv, garrison: -1, stale: true, ...(bv.encircled ? { encircled: { by: bv.encircled.by } } : {}) };
  // la désertion reste visible de tous, même hors de vue (Paul, 2026-12-15)
  if (roads && out.defense !== undefined && (out.kind === 'fort' || out.kind === 'castle')) out.defense = CONFIG.routes.combat.garrisonMult;
  return out;
}

/** Effectif arrondi à la tranche la plus proche (échelle logarithmique) : ~20, ~50, ~100… */
export function bucketCount(n: number): number {
  let best = CONFIG.fog.buckets[0];
  for (const b of CONFIG.fog.buckets) if (Math.abs(Math.log(n / b)) < Math.abs(Math.log(n / best))) best = b;
  return best;
}

function armyView(world: World, a: Army, mine: boolean): ArmyView {
  const v: ArmyView = { id: a.id, owner: a.owner, count: a.count, x: r1(a.x), y: r1(a.y), r: r1(a.r), holding: a.path.length === 0, sieging: a.sieging };
  if (mine) {
    v.path = a.path.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }));
    // emplacement d'un fortin (refonte) : cible `site`
    if (a.target) v.target = a.target.t === 'point' ? { t: 'site', x: Math.round(a.target.x), y: Math.round(a.target.y) } : { t: a.target.t, id: a.target.id };
    if (a.source !== null) v.source = a.source;
  }
  // rework « routes » : le trajet restant de toute armée vue (pointillés, point sur la cible) et le corps du régiment
  if (world.roadNet) {
    if (!mine) v.path = a.path.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }));
    if (a.trail) v.trail = a.trail.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }));
  }
  if (a.battle !== null) v.battle = a.battle;
  // une armée par bâtiment militaire : sa maison (visible de tous, comme sa bannière), le porte-drapeau ; sans maison
  // (bâtiment tombé), bannière déchirée
  if (a.home != null) v.home = a.home;
  if (a.home !== undefined && world.roadNet) {
    if (a.standard) v.standard = true;
    if (a.home === null) v.torn = true;
  }
  // embuscade : visible (pas de règle cachée), postée au bord de la route ; `true` une fois à sa place
  if (a.ambush) v.ambush = !!a.ambush.ready;
  if (a.supply && a.target?.t === 'army') v.supply = a.target.id;
  if (world.roadNet && a.path.length > 0 && a.battle === null) {
    const k = (a.path[0] as Leg).k;
    if (k === 'ford' || k === 'off') v.slow = k;
  }
  if (a.engine) v.engine = engineAim(world, a);
  if (a.ban) v.ban = { ...engineAim(world, a), left: banLeftOf(world, a.ban.until) };
  if (a.breach) v.breach = true;
  if (a.wallStop && !a.path.length) v.wallStop = a.wallStop.need;
  return v;
}

/** Point visé par une colonne qui emmène un engin (annoncé à tous) : sa cible, sinon le bout de sa route. */
function engineAim(world: World, a: Army): { tx: number; ty: number } {
  const t = a.target;
  const o = t?.t === 'building' ? world.buildings.get(t.id) : t?.t === 'army' ? world.armies.get(t.id) : t?.t === 'point' ? t : undefined;
  const end = o ?? a.path[a.path.length - 1] ?? a;
  return { tx: Math.round(end.x), ty: Math.round(end.y) };
}

/** Propositions reçues : pactes (`pactTo`), échanges et demandes de passage. */
function offersFor(world: World, pid: PlayerId): { kind: OfferKind; from: PlayerId; left: number }[] {
  const out: { kind: OfferKind; from: PlayerId; left: number }[] = [];
  for (const o of world.players.values()) if (o.pactTo === pid && o.alive) out.push({ kind: 'pact', from: o.id, left: Math.max(0, Math.ceil((o.pactUntil - world.tick) / CONFIG.tickRate)) });
  for (const f of world.offers) if (f.to === pid) out.push({ kind: f.kind, from: f.from, left: Math.max(0, Math.ceil((f.until - world.tick) / CONFIG.tickRate)) });
  return out;
}

function eventVisible(world: World, e: GameEvent, pid: PlayerId, vision: Vision | null): boolean {
  switch (e.e) {
    case 'error': return e.player === pid;
    case 'eliminated': case 'victory': case 'march': case 'pact': case 'pactBroken': case 'castleFell': return true;
    case 'siegeAlert': return e.owner === pid;
    case 'loot': return e.to === pid || e.from === pid || !vision || vision.sees(e.x, e.y);
    case 'levied': case 'merged': return e.owner === pid || !vision || vision.sees(e.x, e.y);
    case 'towerAlert': return e.owner === pid;
    case 'pactOffer': return e.from === pid || e.to === pid;
    case 'trade': case 'offer': case 'offerAnswer': case 'passage': return e.from === pid || e.to === pid;
    case 'trespass': return e.owner === pid || e.by === pid;
    case 'raided': return e.owner === pid || e.by === pid || !vision || vision.sees(e.x, e.y);
    case 'neutralTaken': return e.by === pid || !vision || vision.sees(e.x, e.y);
    case 'captured': return e.from === pid || e.by === pid || !vision || vision.sees(e.x, e.y);
    case 'castleBuilt': return e.owner === pid || !vision || vision.sees(e.x, e.y);
    case 'destroyed': return e.owner === pid || e.by === pid || !vision || vision.sees(e.x, e.y);
    case 'combat': return e.a.owner === pid || e.b.owner === pid || !vision || vision.sees(e.x, e.y);
    case 'shot': return allied(world, e.owner, pid) || !vision || vision.sees(e.tx, e.ty);
    case 'convoyLooted': return e.owner === pid || e.by === pid || !vision || vision.sees(e.x, e.y);
    // un lieu qui change de main se voit sur la carte politique : tout le monde l'apprend
    case 'lieuTaken': case 'alliancesEnd': case 'kingdomFell': case 'fiefFreed': case 'villageJoined': return true;
    case 'pillaged': return e.owner === pid || e.by === pid || !vision || vision.sees(e.x, e.y);
    case 'cut': case 'cartPillaged': case 'ambush': return e.owner === pid || e.by === pid || !vision || vision.sees(e.x, e.y);
    case 'bridgeBurnt': return e.by === pid || !vision || vision.sees(e.x, e.y);
    case 'encircled': case 'encircleFall': return e.owner === pid || e.by === pid || !vision || vision.sees(e.x, e.y);
    case 'encircleEnd': return e.owner === pid || !vision || vision.sees(e.x, e.y);
    case 'rallyStart': return e.owner === pid || e.to === pid || !vision || vision.sees(e.x, e.y);
    case 'rallied': return e.from === pid || e.by === pid || !vision || vision.sees(e.x, e.y);
    case 'rallyEnd': return e.owner === pid || !vision || vision.sees(e.x, e.y);
    case 'assault': return e.owner === pid || e.by === pid || !vision || vision.sees(e.x, e.y);
    case 'intercept': return e.owner === pid || e.by === pid || !vision || vision.sees(e.x, e.y);
    case 'wall': return e.owner === pid || !vision || vision.sees(e.x, e.y);
    case 'breach': return e.owner === pid || e.by === pid || !vision || vision.sees(e.x, e.y);
    case 'wallStop': return e.owner === pid || e.by === pid || !vision || vision.sees(e.x, e.y);
    case 'built': return e.kind === 'castle' || e.owner === pid || !vision || vision.sees(e.x, e.y);
    // l'engin de siège est annoncé à tous : son départ, sa frappe, sa perte
    case 'engineOut': case 'engineStrike': case 'engineLost': return true;
    // le ban aussi : son départ est annoncé à tous, sa dispersion à son maître et à qui la voit
    case 'banOut': return true;
    case 'banEnd': return e.owner === pid || !vision || vision.sees(e.x, e.y);
    // diplomatie : les liens et les trahisons sont publics
    case 'nap': case 'napEnd': case 'betrayal': return true;
  }
}

/** Observation (partie personnalisée) : `reveal`, toute la carte visible comme pour un spectateur ; `exact`, la
 *  garnison de chaque lieu connue même hors de vue. */
export interface ViewObserve { reveal?: boolean; exact?: boolean }

/** `events` : événements à filtrer (par défaut ceux du tick courant). */
export function buildView(world: World, pid: PlayerId, events: GameEvent[] = world.events, observe: ViewObserve = {}): WorldView {
  // spectateur : identifiant hors partie, sans royaume, qui voit toute la carte
  const spectator = !world.players.has(pid);
  const p: Player = world.players.get(pid) ?? spectatorPlayer(pid);
  // Pendant le placement, toute la carte est visible. Un joueur éliminé devient spectateur.
  const vision = world.phase === 'placement' || !p.alive || observe.reveal ? null : computeVision(world, pid);
  const battleAt = new Map<EntityId, EntityId>();
  for (const bt of world.battles.values()) { const k = garrisonSide(bt); if (k !== null) battleAt.set(bt.sides[k].garrison!, bt.id); }
  const buildings: BuildingView[] = [];
  for (const b of world.buildings.values()) {
    const mine = allied(world, b.owner, pid);
    if (mine || !vision || vision.sees(b.x, b.y, b.r)) {
      const bv = buildingView(world, b, b.owner === pid, world.tick, battleAt);
      buildings.push(bv);
    } else if (isLieu(b)) {
      // lieux : toujours visibles (place, sorte, maître) ; la garnison d'un neutre est connue (fixe), celle d'un
      // royaume seulement en vue
      const bv = buildingView(world, b, false, world.tick);
      // hors de vue : l'encerclement se voit, pas le temps qu'il lui reste (il dirait la garnison)
      buildings.push(b.owner === NEUTRAL || observe.exact ? bv : hideGarrison(bv, onRoads(world)));
    } else if (b.kind === 'town') {
      // ville libre : toujours visible, avec sa garnison (connue de tous)
      const { siege: _s, ...bv } = buildingView(world, b, false, world.tick);
      buildings.push(bv);
    } else if (b.kind === 'castle') {
      // les châteaux de tous les joueurs restent visibles (couleur, niveau), sans leur état
      const { siege: _s, ...bv } = buildingView(world, b, false, world.tick);
      buildings.push(hideGarrison(bv, onRoads(world)));
    }
  }
  const armies: ArmyView[] = [];
  // refonte : plus d'annonce des grandes marches (décision de Paul, étape 2) ; le champ reste vide
  const marches: MarchView[] = [];
  let inArmies = 0;
  for (const a of world.armies.values()) {
    if (a.dead) continue;
    if (a.owner === pid) inArmies += a.count;
    const friend = allied(world, a.owner, pid);
    if (friend || !vision || armyVisible(world, vision, a.x, a.y, a.r, a.count)) armies.push(armyView(world, a, a.owner === pid));
    else if (a.engine || a.ban) {
      // colonne avec un engin, ou du ban, hors de vue : vue de tous, à travers le brouillard, effectif arrondi
      armies.push({ ...armyView(world, a, false), path: undefined, count: bucketCount(a.count), approx: true });
    }
    else if (typeAt(world.terrain, a.x, a.y) !== T.forest && vision.sees(a.x, a.y, a.r + CONFIG.fog.farExtra)) {
      // de loin : position et effectif arrondi seulement
      armies.push({ id: a.id, owner: a.owner, count: bucketCount(a.count), x: Math.round(a.x / 10) * 10, y: Math.round(a.y / 10) * 10, r: r1(a.r), holding: a.path.length === 0, sieging: null, approx: true });
    }
  }
  // refonte : plus d'or ni de réserve (champs de l'ancien jeu à zéro) ; la puissance d'un royaume, c'est le nombre
  // de ses lieux
  const lieux = lieuxCount(world);
  let men = inArmies, castles = 0;
  for (const b of world.buildings.values()) {
    if (b.owner !== pid || !isLieu(b)) continue;
    men += b.garrison;
    if (b.kind === 'castle') castles++;
  }
  const zero = { castle: 0, fields: 0, holdings: 0, trade: 0, upkeep: 0, recruit: 0 };
  return {
    tick: world.tick,
    phase: world.phase,
    spectator,
    placementLeft: Math.max(0, world.placementEnds - world.tick),
    spots: world.phase === 'placement' ? world.spots.map((s) => ({ ...s, lieux: { ...s.lieux } })) : [],
    me: {
      id: pid, gold: 0, goldCap: 0, goldLost: 0, castleBans: [], income: 0, breakdown: zero, fieldCost: 0, alive: p.alive,
      castleId: p.castleId, home: p.home ?? undefined, soldiers: Math.floor(men), inArmies,
      lieux: lieux.get(pid) ?? 0, men: Math.floor(men),
      reserve: 0, reserveCap: 0, production: 0,
      campaign: onRoads(world) && !spectator ? roadArmyCount(world, pid) : 0, maxArmies: onRoads(world) && !spectator ? roadArmyLimit(world, pid) : 0,
      castles: spectator ? 0 : castles, nextCastle: spectator ? 0 : raiseCost(world, pid), raiseIn: spectator ? 0 : raiseWait(world, pid),
      castlesLost: p.castlesLost ?? 0,
      rank: p.rank, cause: p.cause,
      survivedTicks: p.eliminatedTick ?? world.tick,
      tradeOpen: [...p.tradeOpen],
      passageOpen: [...p.passage],
      offers: spectator ? [] : offersFor(world, pid),
      banIn: spectator ? 0 : banLeft(world, pid),
      offersSent: spectator ? [] : [
        ...(p.pactTo !== null ? [{ kind: 'pact' as const, to: p.pactTo }] : []),
        ...world.offers.filter((f) => f.from === pid).map((f) => ({ kind: f.kind, to: f.to })),
      ],
    },
    players: [...world.players.values()].map((o) => {
      return {
        id: o.id, name: o.name, color: o.color, pattern: o.pattern, alive: o.alive, isBot: o.isBot, rank: o.rank, allies: [...o.allies], personality: o.personality,
        tradeWithMe: o.tradeOpen.has(pid),
        passageForMe: o.passage.has(pid),
        pactTo: o.id === pid || o.pactTo === pid ? o.pactTo : null,
        traitor: o.alive && world.tick < o.traitorUntil,
        ...(o.alive && traitorLeft(world, o.id) > 0 ? { traitorLeft: Math.ceil(traitorLeft(world, o.id)) } : {}),
        betrayals: o.betrayals,
        ...(napLeft(world, o.id, pid) > 0 && o.id !== pid ? { nap: Math.ceil(napLeft(world, o.id, pid) / CONFIG.tickRate) } : {}),
        power: lieux.get(o.id) ?? 0,
        lieux: lieux.get(o.id) ?? 0,
      };
    }),
    buildings,
    armies,
    arrows: world.arrows.filter((ar) => !vision || vision.sees(ar.x0, ar.y0) || armies.some((v) => v.id === ar.army))
      .map((ar) => ({ x0: Math.round(ar.x0), y0: Math.round(ar.y0), army: ar.army, dx: r1(ar.dx), dy: r1(ar.dy), shot: ar.shot, land: ar.land, hit: ar.hit })),
    // rework « routes » (étape 3) : ponts brûlés ou en recharge (vus de tous, comme le réseau), charrettes en vue
    ...(onRoads(world) ? {
      bridges: bridgesView(world),
      burnIn: Math.max(0, Math.ceil(((p.burnReadyAt ?? 0) - world.tick) / CONFIG.tickRate)),
      wagons: [...world.wagons.values()].filter((w) => allied(world, w.owner, pid) || !vision || vision.sees(w.x, w.y)).map((w) => {
        const n = w.path[0], d = n ? Math.hypot(n.x - w.x, n.y - w.y) || 1 : 1;
        return { id: w.id, owner: w.owner, x: r1(w.x), y: r1(w.y), men: w.men, dx: n ? r1((n.x - w.x) / d) : 1, dy: n ? r1((n.y - w.y) / d) : 0 };
      }),
    } : {}),
    // murs de frontière : vus de tous, comme les lieux
    walls: [...world.walls.values()].map((w) => ({ id: w.id, owner: w.owner, cells: [...w.cells], hp: w.hp.map((h) => Math.ceil(h)), ...(w.buildLeft > 0 ? { build: Math.ceil(w.buildLeft) } : {}) })),
    marches,
    ...tradeView(world),
    roads: roadsView(world),
    carts: cartsView(world, vision, pid),
    battles: battlesView(world, vision, pid),
    resources: world.resources,
    territory: territory(world),
    events: events.filter((e) => eventVisible(world, e, pid, vision)),
    winners: world.winners,
    kingdoms: new Set([...world.players.values()].filter((o) => o.alive).map((o) => campOf(world, o.id))).size,
    victory: world.victory,
    domination: { lord: null, share: 0, mine: 0 },
    truce: truceLeft(world),
    castleTruce: castleTruceLeft(world),
  };
}

/** Joueur fictif d'un spectateur : jamais ajouté au monde, seulement pour remplir sa vue. */
function spectatorPlayer(pid: PlayerId): Player {
  return {
    id: pid, name: 'Spectateur', isBot: false, color: 0xffffff, alive: false, gold: 0, castleId: null, eliminatedTick: null, cause: null, killedBy: null,
    rank: null, allies: new Set(), naps: new Map(), betrayals: 0, tradeOpen: new Set(), passage: new Set(), reserve: 0, goldCap: CONFIG.economy.treasuryPerCastle[0], castleBans: [], raidAlertAt: -1e9, pattern: 0, pactTo: null, pactUntil: 0, traitorUntil: 0, lastMarch: -1e9, home: null, personality: null,
    stats: { built: {}, soldiersProduced: 0, soldiersKilled: 0, castleSpot: null, firstFallTick: null, goldEarned: 0, castlesTaken: 0, townsTaken: 0, tradeGold: 0, lootGold: 0, grainGold: 0, goldRecruit: 0, goldUpkeep: 0, goldOverflow: 0, soldiersDeserted: 0, trespasses: 0 },
  };
}

/** Liens commerciaux et caravanes : identiques pour tous, calculés une fois par tick. */
const tradeCache = new WeakMap<World, { tick: number; routes: RouteView[]; caravans: CaravanView[] }>();
function tradeView(world: World): { routes: RouteView[]; caravans: CaravanView[] } {
  const c = tradeCache.get(world);
  if (c && c.tick === world.tick) return { routes: c.routes, caravans: c.caravans };
  const routes: RouteView[] = [];
  for (const r of world.routes.values()) {
    const ma = world.buildings.get(r.a), mb = world.buildings.get(r.b);
    if (!ma || !mb) continue;
    const mult = maturity(world, r);
    routes.push({ id: r.id, a: r.a, b: r.b, ownerA: ma.owner, ownerB: mb.owner, ax: Math.round(ma.x), ay: Math.round(ma.y), bx: Math.round(mb.x), by: Math.round(mb.y), length: Math.round(r.length), gold: r.gold, mult: Math.round(mult * 100) / 100, mature: Math.round(((mult - 1) / (CONFIG.trade.maxMult - 1)) * 100) / 100 });
  }
  const caravans: CaravanView[] = [...world.caravans.values()].map((k) => ({ id: k.id, route: k.route, owner: k.owner, x: Math.round(k.x), y: Math.round(k.y) }));
  tradeCache.set(world, { tick: world.tick, routes, caravans });
  return { routes, caravans };
}

/** Ponts brûlés ou en recharge, en secondes. */
function bridgesView(world: World): BridgeView[] {
  const sec = (t: number) => Math.max(0, Math.ceil((t - world.tick) / CONFIG.tickRate));
  const out: BridgeView[] = [];
  for (const [edge, cool] of world.bridgeCool) {
    if (cool <= world.tick) continue;
    out.push({ edge, left: sec(world.burnt.get(edge) ?? 0), cool: sec(cool) });
  }
  return out;
}

function cartsView(world: World, vision: Vision | null, pid: PlayerId): CartView[] {
  const out: CartView[] = [];
  for (const c of world.carts.values()) {
    if (vision && !allied(world, c.owner, pid) && !vision.sees(c.x, c.y)) continue;
    out.push({ id: c.id, owner: c.owner, x: Math.round(c.x), y: Math.round(c.y), loaded: !c.back });
  }
  return out;
}

/** Fronts d'une bataille (rework « routes ») pour la vue : seulement s'il y en a plusieurs. */
function frontsView(world: World, bt: Battle): Pick<BattleView, 'fronts' | 'core' | 'encircled'> {
  const f = battleFronts(world, bt);
  if (!f) return {};
  return { fronts: f.angles.map((x) => Math.round(x * 100) / 100), core: (bt.core ?? 1) === 1 ? 'b' : 'a', ...(f.encircled ? { encircled: true } : {}) };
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
    // effets de position actifs dans chaque camp : ceux des armées à leur entrée, ceux de la garnison (valeur après
    // plafond : une garnison a déjà son bonus propre)
    const mods = (k: 0 | 1): PositionMod[] => {
      const s = bt.sides[k], out: PositionMod[] = [];
      const put = (q: PositionMod) => {
        const i = out.findIndex((o) => o.kind === q.kind);
        if (i < 0) out.push(q);
        else if (q.mult > out[i].mult) out[i] = q;
      };
      for (const id of s.armies) {
        const a = world.armies.get(id);
        if (!a || a.dead) continue;
        for (const kind of s.mods[id] ?? []) put({ kind, mult: kind === 'ford' ? CONFIG.battle.fordMult : CONFIG.defense.mountain });
      }
      // refonte : la garnison n'a pas d'effet de position, seulement la défense de son lieu (champ `defense`)
      return out;
    };
    const lieu = (k: 0 | 1) => {
      const g = bt.sides[k].garrison !== null ? world.buildings.get(bt.sides[k].garrison!) : undefined;
      return g ? { lieu: g.id, defense: r2(lieuDefense(g)) } : {};
    };
    out.push({
      id: bt.id, x: Math.round(bt.x), y: Math.round(bt.y), since: Math.round((world.tick - bt.start) / CONFIG.tickRate * 10) / 10,
      a: { owner: s0.owner, count: count(0), engaged: s0.engaged, mods: mods(0), ...lieu(0) },
      b: { owner: s1.owner, count: count(1), engaged: s1.engaged, mods: mods(1), ...lieu(1) },
      ...frontsView(world, bt),
    });
  }
  return out;
}
