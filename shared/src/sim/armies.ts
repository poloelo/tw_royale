// Armées : création, ordres, déplacement, contacts (combat, siège, retour au château, fusion, pillage des champs).
import { armyRadius, CONFIG, sizeSpeed } from '../config';
import type { TargetRef } from '../messages';
import { NEUTRAL, type PlayerId } from '../types';
import { terrainSpeed, typeAt } from '../world/terrain';
import { addGold } from './economy';
import { noteMove } from './roads';
import { engage, reinforce } from './battles';
import { truceLeft, truceProtects } from './endgame';
import { SpatialHash } from './spatial';
import { sendingBlocked, townBlocked } from './buildings';
import { allied, type Army, type Building, type Target, type World } from './state';
import { trespassing } from './diplomacy';

export function spawnArmy(world: World, owner: PlayerId, count: number, x: number, y: number): Army {
  const a: Army = { id: world.nextId++, owner, count, x, y, r: armyRadius(count), path: [], target: null, sieging: null, lossAcc: 0, battle: null, retreatUntil: 0, repathAt: 0, dead: false, reinforce: false, source: null, trail: [{ x, y }], blockSeen: world.blockVersion };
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
  if (target.t === 'building') {
    const tb = world.buildings.get(target.id)!;
    const hostile = !allied(world, tb.owner, a.owner);
    if (truceProtects(world, tb) && hostile) return `Trêve : les châteaux sont inattaquables encore ${truceLeft(world)} s`;
    const full = townBlocked(world, a.owner, tb);
    if (full) return full;
  }
  const dest = targetPos(world, target) ?? { x, y };
  const path = world.nav.findPath(a, dest);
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

/** Château le plus proche de l'armée (rappel : l'armée y rentre dans la réserve). */
export function nearestCastle(world: World, a: Army): Building | null {
  let best: Building | null = null, bestD = Infinity;
  for (const b of world.buildings.values()) {
    if (b.owner !== a.owner || b.kind !== 'castle') continue;
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    if (d < bestD) { bestD = d; best = b; }
  }
  return best;
}

/** Vitesse d'une armée : terrain × route × effectif (les petites armées sont rapides) × avantage du terrain (si `owner`). */
export function armySpeed(world: World, x: number, y: number, count: number, roads = true): number {
  const s = terrainSpeed(typeAt(world.terrain, x, y)) || CONFIG.speed.ford;
  const road = roads ? world.nav.road[Math.floor(y / world.terrain.cell) * world.terrain.w + Math.floor(x / world.terrain.cell)] ?? 1 : 1;
  return CONFIG.speed.base * s * road * sizeSpeed(count);
}

/** Tours ennemies dont le rayon de ralentissement couvre ce point : l'armée est ralentie une seule fois, même sous
 *  plusieurs tours. */
export function towerSlowed(world: World, towers: Building[], owner: PlayerId, x: number, y: number): boolean {
  const R = CONFIG.tower.slowRange;
  for (const t of towers) if (Math.abs(t.x - x) <= R && Math.abs(t.y - y) <= R && Math.hypot(t.x - x, t.y - y) <= R && !allied(world, t.owner, owner)) return true;
  return false;
}

export function moveArmies(world: World, dt: number) {
  const towers: Building[] = [];
  for (const b of world.buildings.values()) if (b.kind === 'tower') towers.push(b);
  for (const a of world.armies.values()) {
    if (a.dead || a.sieging !== null || a.battle !== null) continue;
    if (a.target?.t === 'army' && world.tick >= a.repathAt) {
      const t = world.armies.get(a.target.id);
      if (!t || t.dead) { holdArmy(a); a.reinforce = false; }
      else orderArmy(world, a, t.x, t.y, { t: 'army', id: t.id });
    }
    // sans droit de passage, les routes d'autrui ne servent pas
    const onRoad = (world.nav.road[Math.floor(a.y / world.terrain.cell) * world.terrain.w + Math.floor(a.x / world.terrain.cell)] ?? 1) > 1;
    let budget = armySpeed(world, a.x, a.y, a.count, !onRoad || trespassing(world, a) === null) * dt;
    if (towers.length && a.path.length && towerSlowed(world, towers, a.owner, a.x, a.y)) budget *= CONFIG.tower.slow;
    while (budget > 0 && a.path.length > 0) {
      const next = a.path[0];
      const d = Math.hypot(next.x - a.x, next.y - a.y);
      const step = Math.min(d, budget);
      const nx = d > 0 ? a.x + ((next.x - a.x) / d) * step : next.x;
      const ny = d > 0 ? a.y + ((next.y - a.y) / d) * step : next.y;
      noteMove(world, a.x, a.y, nx, ny);
      a.x = nx;
      a.y = ny;
      budget -= step;
      if (step >= d - 1e-6) a.path.shift();
    }
    if (a.path.length === 0 && a.target?.t === 'point') a.target = null;
  }
}

/** Même destination : même bâtiment visé, l'une vise l'autre, ou deux points proches. Une armée à l'arrêt n'a pas de
 *  destination : elle ne fusionne que si l'autre la vise. */
export function sameDestination(a: Army, b: Army): boolean {
  const ta = a.target, tb = b.target;
  if (ta?.t === 'army' && ta.id === b.id) return true;
  if (tb?.t === 'army' && tb.id === a.id) return true;
  if (ta?.t === 'building' && tb?.t === 'building') return ta.id === tb.id;
  // emplacement de fortin (refonte) : même emplacement visé, même s'il attend sur place
  if (ta?.t === 'point' && tb?.t === 'point') return Math.hypot(ta.x - tb.x, ta.y - tb.y) <= CONFIG.army.mergeDistance;
  const end = (x: Army) => x.path.length ? x.path[x.path.length - 1] : null;
  const ea = end(a), eb = end(b);
  return !!ea && !!eb && ta?.t !== 'building' && tb?.t !== 'building' && Math.hypot(ea.x - eb.x, ea.y - eb.y) <= CONFIG.army.mergeDistance;
}

/** Résout les contacts : combats entre armées, retour au château, fusion, début de siège, pillage des champs. */
export function resolveContacts(world: World) {
  const hash = new SpatialHash<Army>(200);
  for (const a of world.armies.values()) if (!a.dead) hash.insert(a, a.x, a.y, a.r);

  for (const a of world.armies.values()) {
    if (a.dead) continue;
    for (const b of hash.query(a.x, a.y, a.r)) {
      if (b.id <= a.id || b.dead || a.dead) continue;
      if (Math.hypot(a.x - b.x, a.y - b.y) > a.r + b.r) continue;
      if (allied(world, a.owner, b.owner)) {
        // renfort : une armée alliée touche une armée engagée et rejoint son camp
        if ((a.battle === null) !== (b.battle === null)) {
          if (a.battle === null) reinforce(world, a, b); else reinforce(world, b, a);
          continue;
        }
        if (a.battle !== null) continue;
        if (a.owner !== b.owner || !sameDestination(a, b)) continue;
        // fusion au contact, seulement si elles vont au même endroit : celle qui vise l'autre la rejoint ; sinon la
        // plus petite rejoint la plus grande (assiégeants compris : le siège continue)
        if (a.target?.t === 'army' && a.target.id === b.id) merge(world, b, a);
        else if (b.target?.t === 'army' && b.target.id === a.id) merge(world, a, b);
        else if (a.count >= b.count) merge(world, a, b);
        else merge(world, b, a);
        continue;
      }
      engage(world, a, b);
    }
  }

  raidFields(world, hash);

  for (const a of world.armies.values()) {
    if (a.dead || a.target?.t !== 'building' || a.sieging !== null || a.battle !== null) continue;
    const b = world.buildings.get(a.target.id);
    if (!b) { holdArmy(a); continue; }
    if (Math.hypot(a.x - b.x, a.y - b.y) > a.r + b.r + 2) continue;
    if (allied(world, b.owner, a.owner)) {
      // rentrée dans un de ses châteaux : l'armée retourne à la réserve (au-delà du plafond, le surplus est gardé) ;
      // château assiégé : elle doit d'abord battre l'assiégeant
      const p = world.players.get(a.owner);
      if (b.owner === a.owner && b.kind === 'castle' && p) {
        const foe = sendingBlocked(b) ? besieger(world, b) : null;
        if (foe) engage(world, a, foe);
        else { p.reserve += a.count; a.dead = true; }
      } else holdArmy(a);
    } else if (b.kind === 'field' && b.owner !== NEUTRAL) {
      holdArmy(a); // un champ ennemi ne s'assiège pas : l'armée reste dessus et le pille
    } else {
      a.sieging = b.id;
    }
  }
}

/** Le plus gros assiégeant d'un bâtiment (à effectif égal, le plus petit id). */
function besieger(world: World, b: Building): Army | null {
  let best: Army | null = null;
  for (const o of world.armies.values()) {
    if (o.dead || o.sieging !== b.id || allied(world, o.owner, b.owner)) continue;
    if (!best || o.count > best.count || (o.count === best.count && o.id < best.id)) best = o;
  }
  return best;
}

/** Une armée ennemie sur un champ le pille : elle emporte le grain stocké, et le champ ne produit plus tant qu'elle y
 *  reste (il repart dès qu'elle s'en va). Le propriétaire reçoit une alerte (au plus une toutes les N s). */
function raidFields(world: World, hash: SpatialHash<Army>) {
  for (const f of world.buildings.values()) {
    if (f.kind !== 'field' || f.owner === NEUTRAL) continue;
    const raider = hash.query(f.x, f.y, f.r).find((a) => !a.dead && a.battle === null && !allied(world, a.owner, f.owner) && Math.hypot(a.x - f.x, a.y - f.y) <= a.r + f.r + 2);
    if (!raider) { f.raidedBy = null; continue; }
    if (f.raidedBy !== null) continue;
    f.raidedBy = raider.owner;
    const loot = Math.floor(f.grain);
    f.grain = 0;
    if (loot > 0) { addGold(world, raider.owner, loot); const pr = world.players.get(raider.owner); if (pr) pr.stats.lootGold += loot; }
    const victim = world.players.get(f.owner);
    if (victim && world.tick - victim.raidAlertAt >= CONFIG.siege.alertEvery * CONFIG.tickRate) {
      victim.raidAlertAt = world.tick;
      world.events.push({ e: 'raided', x: f.x, y: f.y, owner: f.owner, by: raider.owner, gold: loot });
    }
  }
}

function merge(world: World, into: Army, from: Army) {
  setCount(into, into.count + from.count);
  from.dead = true;
  world.events.push({ e: 'merged', owner: into.owner, x: Math.round(into.x), y: Math.round(into.y), count: into.count });
}

export function creditKills(world: World, owner: PlayerId, n: number) {
  const p = world.players.get(owner);
  if (p) p.stats.soldiersKilled += n;
}
