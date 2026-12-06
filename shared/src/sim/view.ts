// Construit la vue d'un joueur : uniquement ce qu'il voit (anti-triche quand c'est le serveur qui l'envoie).
import type { ArmyView, BuildingView, GameEvent, WorldView } from '../messages';
import type { PlayerId } from '../types';
import { CONFIG, fieldCost } from '../config';
import { fieldIncome, fieldsOwned } from './buildings';
import { incomeOf } from './economy';
import type { Army, Building, World } from './state';
import { allied, kingdomOf } from './state';
import { playSeconds } from './endgame';
import { armyVisible, computeVision, type Vision } from './visibility';

const r1 = (v: number) => Math.round(v * 10) / 10;

function buildingView(b: Building, mine: boolean, tick: number): BuildingView {
  return {
    id: b.id, owner: b.owner, kind: b.kind, x: r1(b.x), y: r1(b.y), r: b.r, hp: Math.ceil(b.hp), maxHp: b.maxHp,
    level: b.level, garrison: Math.floor(b.garrison), gate: b.gate, x2: r1(b.x2), y2: r1(b.y2),
    income: mine && b.kind === 'field' ? Math.round(fieldIncome(b, tick) * 100) / 100 : 0,
    growth: b.kind === 'field' ? Math.min(1, Math.round(((tick - b.builtTick) / (CONFIG.economy.fieldGrowTime * CONFIG.tickRate)) * 100) / 100) : 1,
  };
}

function armyView(a: Army, mine: boolean): ArmyView {
  const v: ArmyView = { id: a.id, owner: a.owner, count: a.count, x: r1(a.x), y: r1(a.y), r: r1(a.r), holding: a.path.length === 0, sieging: a.sieging };
  if (mine) v.path = a.path.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }));
  return v;
}

function eventVisible(world: World, e: GameEvent, pid: PlayerId, vision: Vision | null): boolean {
  switch (e.e) {
    case 'error': return e.player === pid;
    case 'eliminated': case 'victory': case 'conquered': case 'rebellion': case 'crown': return true;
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
    }
  }
  const armies: ArmyView[] = [];
  let soldiers = 0;
  for (const a of world.armies.values()) {
    if (a.dead) continue;
    if (a.owner === pid) soldiers += a.count;
    if (allied(world, a.owner, pid) || !vision || armyVisible(world, vision, a.x, a.y, a.r, a.count)) armies.push(armyView(a, a.owner === pid));
  }
  for (const b of world.buildings.values()) if (b.owner === pid) soldiers += Math.floor(b.garrison);
  const inc = incomeOf(world, pid);
  const r2 = (v: number) => Math.round(v * 100) / 100;
  return {
    tick: world.tick,
    phase: world.phase,
    placementLeft: Math.max(0, world.placementEnds - world.tick),
    me: {
      id: pid, gold: Math.floor(p.gold), income: r2(inc.net),
      breakdown: { castle: r2(inc.castle), fields: r2(inc.fields), holdings: r2(inc.holdings), tributeIn: r2(inc.tributeIn), tributeOut: r2(inc.tributeOut), upkeep: r2(inc.upkeep) },
      fieldCost: fieldCost(fieldsOwned(world, pid)), overlord: p.overlord, falls: p.falls, alive: p.alive,
      castleId: p.castleId, soldiers, rank: p.rank, cause: p.cause,
      survivedTicks: p.eliminatedTick ?? world.tick,
    },
    players: [...world.players.values()].map((o) => {
      const mb = o.mark !== null && kingdomOf(world, o.id) === kingdomOf(world, pid) ? world.buildings.get(o.mark) : undefined;
      return { id: o.id, name: o.name, color: o.color, alive: o.alive, isBot: o.isBot, rank: o.rank, allies: [...o.allies], overlord: o.overlord, personality: o.personality, mark: mb ? { id: mb.id, x: mb.x, y: mb.y } : null };
    }),
    buildings,
    armies,
    events: events.filter((e) => eventVisible(world, e, pid, vision)),
    winners: world.winners,
    kingdoms: new Set([...world.players.values()].filter((o) => o.alive).map((o) => kingdomOf(world, o.id))).size,
    crown: {
      active: world.phase === 'play' && playSeconds(world) >= CONFIG.crown.from * 60,
      holder: world.crown?.holder ?? null,
      held: world.crown?.held ?? 0,
      contested: world.crown?.contested ?? false,
    },
    victory: world.victory,
  };
}
