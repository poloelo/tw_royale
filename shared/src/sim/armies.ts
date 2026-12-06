// Armées : création, ordres, déplacement, contacts (combat, siège, garnison, fusion).
import { armyRadius, CONFIG, sizeSpeed } from '../config';
import type { TargetRef } from '../messages';
import type { PlayerId } from '../types';
import { terrainSpeed, typeAt } from '../world/terrain';
import { addGold } from './economy';
import { armyExtraCost, blockingWall, canSendFrom, removeBuilding } from './buildings';
import { defenseMult, fight } from './combat';
import { garrisonMult } from './endgame';
import { SpatialHash } from './spatial';
import { allied, type Army, type Building, type Target, type World } from './state';

export function spawnArmy(world: World, owner: PlayerId, count: number, x: number, y: number): Army {
  const a: Army = { id: world.nextId++, owner, count, x, y, r: armyRadius(count), path: [], target: null, sieging: null, siegeSince: null, mercUntil: null, fireAcc: 0, repathAt: 0, dead: false };
  world.armies.set(a.id, a);
  return a;
}

export function setCount(a: Army, count: number) {
  a.count = Math.max(0, Math.round(count));
  a.r = armyRadius(a.count);
  if (a.count <= 0) a.dead = true;
}

function targetPos(world: World, t: Target): { x: number; y: number } | null {
  if (t.t === 'point') return t;
  const e = t.t === 'building' ? world.buildings.get(t.id) : world.armies.get(t.id);
  return e && !('dead' in e && e.dead) ? { x: e.x, y: e.y } : null;
}

/** Donne une destination (et éventuellement une cible) à une armée. Renvoie une erreur ou null. */
export function orderArmy(world: World, a: Army, x: number, y: number, ref?: TargetRef): string | null {
  let target: Target = { t: 'point', x, y };
  if (ref) {
    if (ref.t === 'building' && world.buildings.has(ref.id)) target = { t: 'building', id: ref.id };
    else if (ref.t === 'army' && ref.id !== a.id && world.armies.has(ref.id)) target = { t: 'army', id: ref.id };
  }
  const dest = targetPos(world, target) ?? { x, y };
  const path = world.nav.findPath(a, dest, armyExtraCost(world, a.owner));
  if (!path) return 'Destination inaccessible';
  a.path = path.slice(1);
  a.target = target;
  announceMarch(world, a, dest);
  a.sieging = null;
  a.repathAt = world.tick + Math.round(CONFIG.army.chaseRepath * CONFIG.tickRate);
  return null;
}

/** Une grande armée qui marche sur un bâtiment ennemi est annoncée à tous (une fois par seigneur toutes les N s). */
function announceMarch(world: World, a: Army, dest: { x: number; y: number }) {
  const t = a.target?.t === 'building' ? world.buildings.get(a.target.id) : null;
  if (!t || allied(world, t.owner, a.owner) || a.count < CONFIG.army.marchAnnounce) return;
  const p = world.players.get(a.owner);
  if (!p || world.tick - p.lastMarch < CONFIG.army.marchAnnounceEvery * CONFIG.tickRate) return;
  p.lastMarch = world.tick;
  world.events.push({ e: 'march', owner: a.owner, count: a.count, x: Math.round(a.x), y: Math.round(a.y), tx: Math.round(dest.x), ty: Math.round(dest.y) });
}

export function holdArmy(a: Army) {
  a.path = [];
  a.target = null;
  a.sieging = null;
}

/** Garnison alliée la plus proche (pour le rappel). */
export function nearestGarrison(world: World, a: Army): Building | null {
  let best: Building | null = null, bestD = Infinity;
  for (const b of world.buildings.values()) {
    if (b.owner !== a.owner || !canSendFrom(b.kind)) continue;
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    if (d < bestD) { bestD = d; best = b; }
  }
  return best;
}

/** Vitesse d'une armée : terrain × route × effectif (les petites armées sont rapides). */
export function armySpeed(world: World, x: number, y: number, count: number): number {
  const s = terrainSpeed(typeAt(world.terrain, x, y)) || CONFIG.speed.ford;
  const road = world.nav.road[Math.floor(y / world.terrain.cell) * world.terrain.w + Math.floor(x / world.terrain.cell)] ?? 1;
  return CONFIG.speed.base * s * road * sizeSpeed(count);
}

export function moveArmies(world: World, dt: number) {
  for (const a of world.armies.values()) {
    if (a.dead || a.sieging !== null) continue;
    if (a.target?.t === 'army' && world.tick >= a.repathAt) {
      const t = world.armies.get(a.target.id);
      if (!t || t.dead) holdArmy(a);
      else orderArmy(world, a, t.x, t.y, { t: 'army', id: t.id });
    }
    let budget = armySpeed(world, a.x, a.y, a.count) * dt;
    while (budget > 0 && a.path.length > 0) {
      const next = a.path[0];
      const d = Math.hypot(next.x - a.x, next.y - a.y);
      const step = Math.min(d, budget);
      const nx = d > 0 ? a.x + ((next.x - a.x) / d) * step : next.x;
      const ny = d > 0 ? a.y + ((next.y - a.y) / d) * step : next.y;
      const wall = blockingWall(world, a.owner, nx, ny, a.r);
      if (wall) {
        if (wall.owner !== a.owner && !allied(world, wall.owner, a.owner)) a.sieging = wall.id;
        else holdArmy(a);
        break;
      }
      a.x = nx;
      a.y = ny;
      budget -= step;
      if (step >= d - 1e-6) a.path.shift();
    }
    if (a.path.length === 0 && a.target?.t === 'point') a.target = null;
  }
}

/** Résout les contacts : combats entre armées, entrée en garnison, fusion, début de siège. */
export function resolveContacts(world: World) {
  const hash = new SpatialHash<Army>(200);
  for (const a of world.armies.values()) if (!a.dead) hash.insert(a, a.x, a.y, a.r);

  for (const a of world.armies.values()) {
    if (a.dead) continue;
    for (const b of hash.query(a.x, a.y, a.r)) {
      if (b.id <= a.id || b.dead || a.dead) continue;
      if (Math.hypot(a.x - b.x, a.y - b.y) > a.r + b.r) continue;
      if (allied(world, a.owner, b.owner)) {
        // fusion volontaire : l'une vise l'autre
        if (a.mercUntil !== null || b.mercUntil !== null) continue; // les mercenaires restent entre eux
        if (a.owner === b.owner && a.target?.t === 'army' && a.target.id === b.id) merge(b, a);
        else if (a.owner === b.owner && b.target?.t === 'army' && b.target.id === a.id) merge(a, b);
        continue;
      }
      armyBattle(world, a, b);
    }
  }

  raidFields(world, hash);

  for (const a of world.armies.values()) {
    if (a.dead || a.target?.t !== 'building' || a.sieging !== null) continue;
    const b = world.buildings.get(a.target.id);
    if (!b) { holdArmy(a); continue; }
    if (Math.hypot(a.x - b.x, a.y - b.y) > a.r + b.r + 2) continue;
    if (allied(world, b.owner, a.owner)) {
      if (b.owner === a.owner && canSendFrom(b.kind) && a.mercUntil === null) {
        b.garrison += a.count;
        a.dead = true;
      } else holdArmy(a);
    } else {
      a.sieging = b.id;
      a.siegeSince = world.tick;
    }
  }
}

/** Une armée ennemie au contact d'un champ le détruit et vole une partie de son or récent. */
function raidFields(world: World, hash: SpatialHash<Army>) {
  const e = CONFIG.economy;
  for (const f of [...world.buildings.values()]) {
    if (f.kind !== 'field') continue;
    const raider = hash.query(f.x, f.y, f.r).find((a) => !a.dead && !allied(world, a.owner, f.owner) && Math.hypot(a.x - f.x, a.y - f.y) <= a.r + f.r + 2);
    if (!raider) continue;
    const victim = world.players.get(f.owner);
    const steal = Math.min(victim?.gold ?? 0, Math.max(e.raidMinGold, f.recent * e.raidStealShare));
    if (victim) victim.gold -= steal;
    addGold(world, raider.owner, steal);
    removeBuilding(world, f, raider.owner);
    world.events.push({ e: 'raided', x: f.x, y: f.y, owner: f.owner, by: raider.owner, gold: Math.round(steal) });
    if (raider.target?.t === 'building' && raider.target.id === f.id) holdArmy(raider);
  }
}

function merge(into: Army, from: Army) {
  setCount(into, into.count + from.count);
  from.dead = true;
}

function armyBattle(world: World, a: Army, b: Army) {
  const before = { a: { owner: a.owner, count: a.count }, b: { owner: b.owner, count: b.count } };
  const r = fight(a.count, defenseMult(world, a.owner, a.x, a.y), b.count, defenseMult(world, b.owner, b.x, b.y));
  setCount(a, r.aLeft);
  setCount(b, r.bLeft);
  creditKills(world, a.owner, before.b.count - r.bLeft);
  creditKills(world, b.owner, before.a.count - r.aLeft);
  const winner = r.aLeft > 0 ? a.owner : r.bLeft > 0 ? b.owner : null;
  world.events.push({ e: 'combat', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, a: before.a, b: before.b, winner, left: r.aLeft + r.bLeft });
}

export function creditKills(world: World, owner: PlayerId, n: number) {
  const p = world.players.get(owner);
  if (p) p.stats.soldiersKilled += n;
}

/** Combat d'une armée contre la garnison d'un bâtiment. */
export function garrisonBattle(world: World, a: Army, b: Building) {
  const before = { a: { owner: a.owner, count: a.count }, b: { owner: b.owner, count: b.garrison } };
  const r = fight(a.count, defenseMult(world, a.owner, a.x, a.y), b.garrison, garrisonMult(world, b, a));
  setCount(a, r.aLeft);
  b.garrison = r.bLeft;
  creditKills(world, a.owner, before.b.count - r.bLeft);
  creditKills(world, b.owner, before.a.count - r.aLeft);
  const winner = r.aLeft > 0 ? a.owner : r.bLeft > 0 ? b.owner : null;
  world.events.push({ e: 'combat', x: b.x, y: b.y, a: before.a, b: before.b, winner, left: r.aLeft + r.bLeft });
}
