// Construit la vue d'un joueur : uniquement ce qu'il voit (anti-triche quand c'est le serveur qui l'envoie).
import type { ArmyView, BuildingView, GameEvent, MarchView, WorldView } from '../messages';
import type { PlayerId } from '../types';
import { CONFIG, fieldCost } from '../config';
import { fieldIncome, fieldsOwned } from './buildings';
import { incomeBreakdowns } from './economy';
import type { Army, Building, World } from './state';
import { allied, kingdomOf } from './state';
import { playSeconds } from './endgame';
import { dominationNeeded, kingdomSizes } from './diplomacy';
import { armyVisible, computeVision, type Vision } from './visibility';
import { T, typeAt } from '../world/terrain';

const r1 = (v: number) => Math.round(v * 10) / 10;

function buildingView(b: Building, mine: boolean, tick: number): BuildingView {
  return {
    id: b.id, owner: b.owner, kind: b.kind, x: r1(b.x), y: r1(b.y), r: b.r, hp: Math.ceil(b.hp), maxHp: b.maxHp,
    level: b.level, garrison: Math.floor(b.garrison), gate: b.gate, x2: r1(b.x2), y2: r1(b.y2),
    income: mine && b.kind === 'field' ? Math.round(fieldIncome(b, tick) * 100) / 100 : 0,
    growth: b.kind === 'field' ? Math.min(1, Math.round(((tick - b.builtTick) / (CONFIG.economy.fieldGrowTime * CONFIG.tickRate)) * 100) / 100) : 1,
  };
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

/** Puissance estimée de chaque joueur : soldats + revenu + vassaux + niveau du château. */
export function powers(world: World, incomes = incomeBreakdowns(world)): Map<string, number> {
  const P = CONFIG.power, out = new Map<string, number>();
  const soldiers = new Map<string, number>();
  for (const b of world.buildings.values()) soldiers.set(b.owner, (soldiers.get(b.owner) ?? 0) + b.garrison);
  for (const a of world.armies.values()) if (!a.dead && a.mercUntil === null) soldiers.set(a.owner, (soldiers.get(a.owner) ?? 0) + a.count);
  for (const p of world.players.values()) {
    if (!p.alive) { out.set(p.id, 0); continue; }
    const vassals = [...world.players.values()].filter((o) => o.alive && o.overlord === p.id).length;
    const castle = p.castleId !== null ? world.buildings.get(p.castleId) : undefined;
    const inc = incomes.get(p.id);
    out.set(p.id, (soldiers.get(p.id) ?? 0) * P.perSoldier + Math.max(0, inc?.net ?? 0) * P.perIncome + vassals * P.perVassal + (castle?.kind === 'castle' ? castle.level * P.perCastleLevel : 0));
  }
  return out;
}

function armyView(a: Army, mine: boolean): ArmyView {
  const v: ArmyView = { id: a.id, owner: a.owner, count: a.count, x: r1(a.x), y: r1(a.y), r: r1(a.r), holding: a.path.length === 0, sieging: a.sieging };
  if (mine) v.path = a.path.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }));
  if (a.mercUntil !== null) v.merc = true;
  return v;
}

function eventVisible(world: World, e: GameEvent, pid: PlayerId, vision: Vision | null): boolean {
  switch (e.e) {
    case 'error': return e.player === pid;
    case 'eliminated': case 'victory': case 'conquered': case 'rebellion': case 'crown':
    case 'fealty': case 'march': case 'fire': return true;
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
  }
}

/** `events` : événements à filtrer (par défaut ceux du tick courant). */
export function buildView(world: World, pid: PlayerId, events: GameEvent[] = world.events): WorldView {
  const p = world.players.get(pid)!;
  // Pendant le placement, toute la carte est visible. Un joueur éliminé devient spectateur.
  const vision = world.phase === 'placement' || !p.alive ? null : computeVision(world, pid);
  const buildings: BuildingView[] = [];
  for (const b of world.buildings.values()) {
    const mine = allied(world, b.owner, pid);
    if (mine || !vision || (b.kind === 'wall' ? vision.sees((b.x + b.x2) / 2, (b.y + b.y2) / 2, Math.hypot(b.x2 - b.x, b.y2 - b.y) / 2) : vision.sees(b.x, b.y, b.r))) {
      buildings.push(buildingView(b, b.owner === pid, world.tick));
    } else if (b.kind === 'castle') {
      // les châteaux de tous les joueurs restent visibles (couleur, niveau), sans garnison ni PV
      buildings.push({ ...buildingView(b, false, world.tick), garrison: -1, hp: b.maxHp, stale: true });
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
    if (friend || !vision || armyVisible(world, vision, a.x, a.y, a.r, a.count)) armies.push(armyView(a, a.owner === pid));
    else if (typeAt(world.terrain, a.x, a.y) !== T.forest && vision.sees(a.x, a.y, a.r + CONFIG.fog.farExtra)) {
      // de loin : position et effectif arrondi seulement
      armies.push({ id: a.id, owner: a.owner, count: bucketCount(a.count), x: Math.round(a.x / 10) * 10, y: Math.round(a.y / 10) * 10, r: r1(a.r), holding: a.path.length === 0, sieging: null, approx: true });
    } else shown = false;
    if (!friend && a.count >= CONFIG.fog.marchArrow && a.path.length > 0) {
      const end = a.path[a.path.length - 1];
      marches.push({ id: a.id, owner: a.owner, count: shown ? a.count : bucketCount(a.count), x: Math.round(a.x), y: Math.round(a.y), tx: Math.round(end.x), ty: Math.round(end.y) });
    }
  }
  for (const b of world.buildings.values()) if (b.owner === pid) garrisoned += Math.floor(b.garrison);
  const soldiers = inArmies + garrisoned;
  const incomes = incomeBreakdowns(world);
  const pow = powers(world, incomes);
  const inc = incomes.get(pid) ?? { castle: 0, fields: 0, holdings: 0, tributeIn: 0, tributeOut: 0, upkeep: 0, net: 0, soldiers: 0 };
  const r2 = (v: number) => Math.round(v * 100) / 100;
  return {
    tick: world.tick,
    phase: world.phase,
    placementLeft: Math.max(0, world.placementEnds - world.tick),
    me: {
      id: pid, gold: Math.floor(p.gold), income: r2(inc.net),
      breakdown: { castle: r2(inc.castle), fields: r2(inc.fields), holdings: r2(inc.holdings), tributeIn: r2(inc.tributeIn), tributeOut: r2(inc.tributeOut), upkeep: r2(inc.upkeep) },
      fieldCost: fieldCost(fieldsOwned(world, pid)), overlord: p.overlord, falls: p.falls, alive: p.alive,
      castleId: p.castleId, soldiers, garrisoned, inArmies, rank: p.rank, cause: p.cause,
      survivedTicks: p.eliminatedTick ?? world.tick,
    },
    players: [...world.players.values()].map((o) => {
      const mb = o.mark !== null && kingdomOf(world, o.id) === kingdomOf(world, pid) ? world.buildings.get(o.mark.id) : undefined;
      return {
        id: o.id, name: o.name, color: o.color, alive: o.alive, isBot: o.isBot, rank: o.rank, allies: [...o.allies], overlord: o.overlord, personality: o.personality,
        mark: mb && o.mark ? { id: mb.id, x: mb.x, y: mb.y, rx: o.mark.rx, ry: o.mark.ry, go: o.mark.go } : null,
        fealtyTo: o.id === pid || o.fealtyTo === pid ? o.fealtyTo : null,
        arsonist: world.tick < o.arsonUntil,
        traitor: o.rebelled && o.alive,
        power: o.id === pid ? Math.round(pow.get(o.id) ?? 0) : roundSig(pow.get(o.id) ?? 0, CONFIG.power.digits),
      };
    }),
    buildings,
    armies,
    marches,
    events: events.filter((e) => eventVisible(world, e, pid, vision)),
    winners: world.winners,
    kingdoms: new Set([...world.players.values()].filter((o) => o.alive).map((o) => kingdomOf(world, o.id))).size,
    crown: {
      active: CONFIG.crown.enabled && world.phase === 'play' && playSeconds(world) >= CONFIG.crown.from * 60,
      holder: world.crown?.holder ?? null,
      held: world.crown?.held ?? 0,
      contested: world.crown?.contested ?? false,
    },
    victory: world.victory,
    domination: dominationView(world),
    fire: fireView(world),
    wind: { dir: world.wind.dir, next: world.wind.next, inSec: Math.max(0, Math.round((world.wind.changeAt - world.tick) / CONFIG.tickRate)) },
    fireIn: Math.max(0, Math.ceil((p.fireReady - world.tick) / CONFIG.tickRate)),
    mercsIn: playSeconds(world) < CONFIG.mercs.fromMinute * 60 ? null : Math.max(0, Math.ceil((p.mercsReady - world.tick) / CONFIG.tickRate)),
  };
}

function dominationView(world: World) {
  const sizes = kingdomSizes(world);
  const alive = [...sizes.values()].reduce((s, n) => s + n, 0);
  const top = [...sizes.entries()].sort((a, b) => b[1] - a[1])[0];
  return { lord: top?.[0] ?? null, members: top?.[1] ?? 0, needed: dominationNeeded(alive) };
}

function fireView(world: World) {
  const f = world.fire, burning: number[] = [...f.active], bare: number[] = [];
  for (let k = 0; k < f.bareUntil.length; k++) if (f.bareUntil[k] > world.tick && f.burning[k] < 0) bare.push(k);
  return { burning, bare };
}
