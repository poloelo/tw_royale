// Sièges : détruire ou capturer un bâtiment prend du temps (durée selon le type), l'armée doit rester sur place.
// Barre de progression visible de tous ; une bataille d'un assiégeant remet le siège à zéro, et le siège cesse quand
// plus aucun assiégeant n'est là. Village, site, champ neutre : capturés (puis pacifiés). Château : détruit ; le
// joueur qui perd son dernier château est éliminé. Camps et sites neutres : il faut d'abord battre leur garnison.
// Défense : chaque château tire sur les armées ennemies à portée ; les tours de guet aussi, plus lentement.
import { CONFIG } from '../config';
import { NEUTRAL } from '../types';
import { markTerritoryDirty, territoryRadius } from './territory';
import { holdArmy, creditKills, setCount } from './armies';
import { engageGarrison } from './battles';
import { addGold } from './economy';
import { hasGarrison, removeBuilding } from './buildings';
import { alertVassalAttacked } from './diplomacy';
import { truceProtects } from './endgame';
import { eliminate } from './lifecycle';
import { castlesOf } from './reserve';
import { SpatialHash } from './spatial';
import { allied, type Army, type Building, type World } from './state';

/** Durée du siège d'un bâtiment (s). */
export function siegeSeconds(kind: string): number {
  const S = CONFIG.siege.seconds;
  return S[kind] ?? S.other;
}

export function stepSieges(world: World, dt: number) {
  const besiegers = new Map<number, Army[]>();
  for (const a of world.armies.values()) {
    if (a.dead || a.sieging === null) continue;
    const b = world.buildings.get(a.sieging);
    if (!b || allied(world, b.owner, a.owner)) {
      if (a.target?.t === 'building' && a.target.id === a.sieging) holdArmy(a);
      a.sieging = null; // bâtiment tombé ou passé dans notre camp : l'armée reprend sa route
      continue;
    }
    if (truceProtects(world, b)) continue; // trêve du début : l'armée attend devant le château
    let list = besiegers.get(b.id);
    if (!list) besiegers.set(b.id, (list = []));
    list.push(a);
  }
  for (const b of world.buildings.values()) {
    const list = besiegers.get(b.id);
    if (!list) { b.siege = null; continue; }
    // garnison neutre : il faut d'abord la battre (bataille), le siège ne commence qu'après
    if (hasGarrison(b) && b.garrison >= 1) {
      for (const a of list) engageGarrison(world, a, b);
      b.siege = null;
      continue;
    }
    // un assiégeant attaqué (bataille en cours) : le siège retombe à zéro
    if (list.some((a) => a.battle !== null)) { b.siege = null; continue; }
    const a = list.reduce((m, x) => (x.count > m.count ? x : m));
    if (!b.siege || !allied(world, b.siege.by, a.owner)) {
      b.siege = { by: a.owner, t: 0 };
      b.siegeAlertAt = -1e9;
    }
    b.siege.t += dt;
    if (b.owner !== NEUTRAL && world.tick - b.siegeAlertAt >= CONFIG.siege.alertEvery * CONFIG.tickRate) {
      b.siegeAlertAt = world.tick;
      world.events.push({ e: 'siegeAlert', owner: b.owner, by: a.owner, id: b.id, kind: b.kind, x: Math.round(b.x), y: Math.round(b.y) });
      if (b.kind === 'castle' || b.kind === 'village') alertVassalAttacked(world, b.owner, a.owner, b.x, b.y);
    }
    if (b.siege.t >= siegeSeconds(b.kind)) {
      b.siege = null;
      buildingFalls(world, b, a);
      for (const o of list) if (o.target?.t === 'building' && o.target.id === b.id) holdArmy(o); else o.sieging = null;
    }
  }
}

function buildingFalls(world: World, b: Building, a: Army) {
  if (b.kind === 'castle') return castleFalls(world, b, a);
  if (b.kind === 'camp') {
    const reward = b.reward || CONFIG.neutrals.camp.reward;
    addGold(world, a.owner, reward);
    world.events.push({ e: 'neutralTaken', x: b.x, y: b.y, kind: b.kind, by: a.owner, gold: reward });
    removeBuilding(world, b, a.owner);
    return;
  }
  if (b.kind === 'village' || b.kind === 'site' || b.kind === 'field') return capture(world, b, a);
  removeBuilding(world, b, a.owner);
}

/** Château détruit. Le joueur qui perd son dernier château est éliminé (ses villages et champs deviennent neutres). */
export function castleFalls(world: World, castle: Building, a: Army) {
  const loserId = castle.owner;
  const loser = world.players.get(loserId);
  const winner = world.players.get(a.owner);
  removeBuilding(world, castle, a.owner);
  if (!loser) return;
  const left = castlesOf(world, loserId);
  if (loser.castleId === castle.id) loser.castleId = left[0]?.id ?? null;
  if (winner) winner.stats.castlesTaken++;
  if (loser.stats.firstFallTick === null) loser.stats.firstFallTick = world.tick;
  world.events.push({ e: 'castleFell', x: Math.round(castle.x), y: Math.round(castle.y), owner: loserId, by: a.owner, left: left.length });
  if (left.length > 0) return;
  const gold = loser.gold * CONFIG.conquest.goldShare;
  loser.gold -= gold;
  addGold(world, a.owner, gold);
  eliminate(world, loserId, a.owner, `Dernier château détruit par ${winner?.name ?? 'un ennemi'}`);
}

/** Le lieu change de camp et se pacifie ; les bâtiments qu'il était seul à couvrir passent au capteur. */
export function capture(world: World, v: Building, a: Army) {
  const from = v.owner;
  v.owner = a.owner;
  markTerritoryDirty(world);
  v.garrison = 0;
  v.prodAcc = 0;
  v.raidedBy = null;
  if (v.kind !== 'field') v.pacifiedUntil = world.tick + Math.round(CONFIG.pacification.seconds * CONFIG.tickRate);
  if (from === NEUTRAL) {
    world.events.push({ e: 'neutralTaken', x: v.x, y: v.y, kind: v.kind, by: a.owner, gold: 0 });
    return;
  }
  world.events.push({ e: 'captured', x: v.x, y: v.y, id: v.id, from, by: a.owner });
  const radius = territoryRadius(v);
  if (radius <= 0) return;
  const covered = (o: Building) => {
    for (const c of world.buildings.values()) {
      if (c === v || c.owner !== from) continue;
      const r = territoryRadius(c);
      if (r > 0 && Math.hypot(c.x - o.x, c.y - o.y) <= r) return true;
    }
    return false;
  };
  for (const o of world.buildings.values()) {
    if (o.owner !== from || o.kind === 'castle' || Math.hypot(o.x - v.x, o.y - v.y) > radius) continue;
    if (!covered(o)) o.owner = a.owner;
  }
}

/** Défense des châteaux : chacun tire sur l'armée ennemie la plus proche à portée (quelques soldats par seconde). */
export function stepCastleFire(world: World, dt: number) {
  const D = CONFIG.castleDefense;
  let hash: SpatialHash<Army> | null = null;
  for (const c of world.buildings.values()) {
    if (c.kind !== 'castle' || c.owner === NEUTRAL) continue;
    if (!hash) { hash = new SpatialHash<Army>(250); for (const a of world.armies.values()) if (!a.dead) hash.insert(a, a.x, a.y, a.r); }
    let best: Army | null = null, bestD = Infinity;
    for (const a of hash.query(c.x, c.y, D.range + 40)) {
      if (a.dead || allied(world, a.owner, c.owner)) continue;
      const d = Math.hypot(a.x - c.x, a.y - c.y) - a.r;
      if (d <= D.range && d < bestD) { bestD = d; best = a; }
    }
    if (!best) { c.shotAcc = 0; continue; }
    c.shotAcc += dt * (D.perSecond[c.level] ?? D.perSecond[0]);
    const n = Math.min(best.count, Math.floor(c.shotAcc));
    if (n <= 0) continue;
    c.shotAcc -= n;
    setCount(best, best.count - n);
    creditKills(world, c.owner, n);
    world.events.push({ e: 'shot', x: c.x, y: c.y, tx: best.x, ty: best.y, owner: c.owner });
  }
}

/**
 * Tours de guet : surtout de la vision et un journal (alerte quand une troupe ennemie passe à portée de vue).
 * Elles tirent lentement, moins loin qu'elles ne voient, et seulement sur les groupes d'au moins `minTarget` soldats.
 */
export function stepTowers(world: World, dt: number) {
  const T = CONFIG.tower, vision = CONFIG.buildings.tower.vision;
  const hash = new SpatialHash<Army>(250);
  for (const a of world.armies.values()) if (!a.dead) hash.insert(a, a.x, a.y, a.r);
  for (const t of world.buildings.values()) {
    if (t.kind !== 'tower') continue;
    let best: Army | null = null, bestD = Infinity, seen: Army | null = null;
    for (const a of hash.query(t.x, t.y, vision)) {
      if (a.dead || a.count < T.minTarget || allied(world, a.owner, t.owner)) continue;
      const d = Math.hypot(a.x - t.x, a.y - t.y) - a.r;
      if (d <= vision && (!seen || a.count > seen.count)) seen = a;
      if (d <= T.range && d < bestD) { bestD = d; best = a; }
    }
    if (seen && world.tick - t.alertAt >= T.alertSeconds * CONFIG.tickRate) {
      t.alertAt = world.tick;
      world.events.push({ e: 'towerAlert', owner: t.owner, by: seen.owner, count: seen.count, x: seen.x, y: seen.y, tower: t.id });
    }
    if (!best) { t.shotAcc = 0; continue; }
    t.shotAcc += dt;
    if (t.shotAcc < T.shotEvery) continue;
    t.shotAcc -= T.shotEvery;
    const killed = Math.min(T.damage, best.count);
    setCount(best, best.count - killed);
    creditKills(world, t.owner, killed);
    world.events.push({ e: 'shot', x: t.x, y: t.y, tx: best.x, ty: best.y, owner: t.owner });
  }
}
