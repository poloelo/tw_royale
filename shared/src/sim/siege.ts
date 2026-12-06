// Sièges de bâtiments, captures de villages et tirs des tours.
import { CONFIG } from '../config';
import { buildRadiusOf } from './build';
import { garrisonBattle, holdArmy, creditKills, setCount } from './armies';
import { hasGarrison, removeBuilding } from './buildings';
import { eliminate } from './lifecycle';
import { SpatialHash } from './spatial';
import { allied, type Army, type Building, type World } from './state';

export function stepSieges(world: World, dt: number) {
  for (const a of world.armies.values()) {
    if (a.dead || a.sieging === null) continue;
    const b = world.buildings.get(a.sieging);
    if (!b || allied(world, b.owner, a.owner)) {
      if (a.target?.t === 'building' && a.target.id === a.sieging) holdArmy(a);
      a.sieging = null; // mur tombé : l'armée reprend sa route
      continue;
    }
    if (hasGarrison(b.kind) && b.garrison >= 1) {
      garrisonBattle(world, a, b);
      continue;
    }
    b.hp -= a.count * CONFIG.army.siegeDamagePerSoldier * dt;
    b.lastHitBy = a.owner;
    b.lastHitCount = a.count;
    if (b.hp <= 0) buildingFalls(world, b, a);
  }
}

function buildingFalls(world: World, b: Building, a: Army) {
  if (b.kind === 'castle') {
    const name = world.players.get(a.owner)?.name ?? '?';
    eliminate(world, b.owner, a.owner, `Château détruit par ${name} (armée de ${a.count})`);
    holdArmy(a);
    return;
  }
  if (b.kind === 'village') {
    capture(world, b, a);
    return;
  }
  removeBuilding(world, b, a.owner);
  if (a.target?.t === 'building' && a.target.id === b.id) holdArmy(a);
  a.sieging = null;
}

/** Le village change de camp ; les bâtiments qu'il était seul à couvrir passent au capteur. */
export function capture(world: World, v: Building, a: Army) {
  const from = v.owner;
  v.owner = a.owner;
  v.hp = v.maxHp * CONFIG.village.captureHp;
  v.garrison = a.count;
  v.prodAcc = 0;
  a.dead = true;
  world.events.push({ e: 'captured', x: v.x, y: v.y, id: v.id, from, by: a.owner });
  const radius = buildRadiusOf(v);
  const covered = (o: Building) => {
    for (const c of world.buildings.values()) {
      if (c === v || c.owner !== from) continue;
      const r = buildRadiusOf(c);
      if (r > 0 && Math.hypot(c.x - o.x, c.y - o.y) <= r) return true;
    }
    return false;
  };
  for (const o of world.buildings.values()) {
    if (o.owner !== from || o.kind === 'castle' || Math.hypot(o.x - v.x, o.y - v.y) > radius) continue;
    if (!covered(o)) o.owner = a.owner;
  }
}

export function stepTowers(world: World, dt: number) {
  const hash = new SpatialHash<Army>(250);
  for (const a of world.armies.values()) if (!a.dead) hash.insert(a, a.x, a.y, a.r);
  const range = CONFIG.tower.range;
  for (const t of world.buildings.values()) {
    if (t.kind !== 'tower') continue;
    let best: Army | null = null, bestD = Infinity;
    for (const a of hash.query(t.x, t.y, range)) {
      if (a.dead || allied(world, a.owner, t.owner)) continue;
      const d = Math.hypot(a.x - t.x, a.y - t.y) - a.r;
      if (d <= range && d < bestD) { bestD = d; best = a; }
    }
    if (!best) { t.shotAcc = 0; continue; }
    t.shotAcc += CONFIG.tower.dps * dt;
    const k = Math.floor(t.shotAcc);
    if (k <= 0) continue;
    t.shotAcc -= k;
    const killed = Math.min(k, best.count);
    setCount(best, best.count - k);
    creditKills(world, t.owner, killed);
    world.events.push({ e: 'shot', x: t.x, y: t.y, tx: best.x, ty: best.y, owner: t.owner });
  }
}
