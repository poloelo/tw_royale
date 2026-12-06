// Sièges de bâtiments, prises de châteaux (absorption, vassalité), captures et tirs des tours.
import { CONFIG } from '../config';
import { NEUTRAL } from '../types';
import { markTerritoryDirty, territoryRadius } from './territory';
import { holdArmy, creditKills, setCount } from './armies';
import { engageGarrison } from './battles';
import { addGold } from './economy';
import { hasGarrison, removeBuilding } from './buildings';
import { alertVassalAttacked } from './diplomacy';
import { leavePacts } from './pacts';
import { siegeDamageMult } from './endgame';
import { eliminate, respawnVassal } from './lifecycle';
import { SpatialHash } from './spatial';
import { allied, kingdomOf, type Army, type Building, type World } from './state';

export function stepSieges(world: World, dt: number) {
  for (const a of world.armies.values()) {
    if (a.dead || a.sieging === null) continue;
    const b = world.buildings.get(a.sieging);
    if (!b || allied(world, b.owner, a.owner)) {
      if (a.target?.t === 'building' && a.target.id === a.sieging) holdArmy(a);
      a.sieging = null; // mur tombé ou bâtiment passé dans notre camp : l'armée reprend sa route
      continue;
    }
    if (b.kind === 'castle' || b.kind === 'village') alertVassalAttacked(world, b.owner, a.owner, b.x, b.y);
    if (a.battle !== null) continue; // engagée : pas de dégâts aux murs avant la fin de la bataille
    if (hasGarrison(b.kind) && b.garrison >= 1) {
      engageGarrison(world, a, b);
      continue;
    }
    b.hp -= a.count * CONFIG.army.siegeDamagePerSoldier * siegeDamageMult(world, a) * dt;
    b.lastHitBy = a.owner;
    b.lastHitCount = a.count;
    if (b.hp <= 0) buildingFalls(world, b, a);
  }
}

function buildingFalls(world: World, b: Building, a: Army) {
  if (b.kind === 'castle') return conquer(world, b, a);
  if (b.kind === 'camp') {
    const reward = b.reward || CONFIG.neutrals.camp.reward;
    addGold(world, a.owner, reward);
    world.events.push({ e: 'neutralTaken', x: b.x, y: b.y, kind: b.kind, by: a.owner, gold: reward });
    removeBuilding(world, b, a.owner);
    if (a.target?.t === 'building' && a.target.id === b.id) holdArmy(a);
    a.sieging = null;
    return;
  }
  if (b.kind === 'village' || b.kind === 'hamlet' || b.kind === 'mine' || b.kind === 'city') return capture(world, b, a);
  removeBuilding(world, b, a.owner);
  if (a.target?.t === 'building' && a.target.id === b.id) holdArmy(a);
  a.sieging = null;
}

/**
 * Prise d'un château : le vainqueur absorbe une grosse part de l'or du vaincu, ses soldats
 * survivants, ses villages et bâtiments ; le château devient un village du vainqueur.
 * Le vaincu devient vassal (petit camp ailleurs) ; s'il était déjà tombé, il est éliminé.
 */
export function conquer(world: World, castle: Building, a: Army) {
  const loserId = castle.owner;
  const loser = world.players.get(loserId);
  const winnerId = a.owner;
  const winner = world.players.get(winnerId);
  if (!loser || !winner) return;
  const lord = kingdomOf(world, winnerId);
  markTerritoryDirty(world);

  const gold = loser.gold * CONFIG.conquest.goldShare;
  loser.gold -= gold;
  addGold(world, winnerId, gold);

  // le château devient un village du vainqueur, défendu par l'armée victorieuse
  castle.kind = 'village';
  castle.level = 0;
  castle.r = CONFIG.buildings.village.radius;
  castle.maxHp = CONFIG.buildings.village.hp;
  castle.hp = castle.maxHp * CONFIG.village.captureHp;
  castle.owner = winnerId;
  castle.garrison = a.mercUntil !== null ? 0 : a.count; // les mercenaires n'entrent pas en garnison
  castle.prodAcc = 0;
  a.dead = true;

  // absorption : bâtiments et armées survivantes
  let soldiers = 0, buildings = 0;
  for (const o of world.buildings.values()) {
    if (o.owner !== loserId) continue;
    o.owner = winnerId;
    soldiers += Math.floor(o.garrison);
    buildings++;
  }
  for (const o of world.armies.values()) {
    if (o.owner !== loserId || o.dead) continue;
    o.owner = winnerId;
    soldiers += o.count;
    if (o.target?.t === 'building') {
      const tb = world.buildings.get(o.target.id);
      if (tb && allied(world, tb.owner, winnerId)) holdArmy(o);
    }
  }
  loser.castleId = null;
  winner.stats.castlesTaken++;
  if (loser.stats.firstFallTick === null) loser.stats.firstFallTick = world.tick;
  loser.falls++;

  // les vassaux du vaincu passent au nouveau seigneur
  const vassals = [...world.players.values()].filter((p) => p.alive && p.overlord === loserId);
  for (const v of vassals) v.overlord = lord;

  world.events.push({ e: 'conquered', x: castle.x, y: castle.y, loser: loserId, by: winnerId, gold: Math.round(gold), soldiers, buildings, vassals: vassals.map((v) => v.id) });

  if (loser.falls >= 2 || loser.rebelled) {
    // déjà tombé une fois (ou rebelle repris) : élimination définitive
    eliminate(world, loserId, winnerId, loser.rebelled ? `Rebelle repris par ${winner.name}` : `Château pris une seconde fois par ${winner.name}`);
    return;
  }
  loser.overlord = lord;
  loser.vassalSince = world.tick;
  leavePacts(world, loser.id);
  if (!respawnVassal(world, loserId)) eliminate(world, loserId, winnerId, `Plus aucune terre après la prise par ${winner.name}`);
}

/** Le site change de camp ; les bâtiments qu'il était seul à couvrir passent au capteur. */
export function capture(world: World, v: Building, a: Army) {
  const from = v.owner;
  v.owner = a.owner;
  markTerritoryDirty(world);
  v.hp = v.maxHp * CONFIG.village.captureHp;
  v.garrison = a.mercUntil !== null ? 0 : a.count;
  v.prodAcc = 0;
  a.dead = true;
  if (from === NEUTRAL) {
    const reward = v.kind === 'hamlet' ? CONFIG.neutrals.hamlet.reward : CONFIG.neutrals[v.kind as 'mine' | 'city'].reward ?? 0;
    if (reward > 0) addGold(world, a.owner, reward);
    world.events.push({ e: 'neutralTaken', x: v.x, y: v.y, kind: v.kind, by: a.owner, gold: reward });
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
    if (!covered(o)) {
      o.owner = a.owner;
    }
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
