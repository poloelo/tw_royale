// Sièges : détruire ou capturer un bâtiment prend du temps (durée selon le type et l'effectif), l'armée doit rester
// sur place. Barre de progression visible de tous. Tant qu'une armée ennemie est dessus, la progression ne fait que
// monter ; sans assiégeant, elle redescend lentement et reprend où elle en est si une armée revient. Butin : une part
// de l'or du propriétaire passe à l'attaquant. Village, champ neutre : capturés (puis
// productifs aussitôt pour leur nouveau maître). Château : capturé avec tout ce qui en dépend, butin proportionnel à son
// poids dans le royaume ; le joueur qui perd son dernier château est éliminé. Chantier de château : détruit. Villes
// libres : il faut d'abord battre leur garnison ; prises, elles deviennent des villages (château pour une ville riche).
// Défense : chaque château tire sur les armées ennemies à portée (dégâts fixes et faibles) ; les tours ralentissent.
import { CONFIG } from '../config';
import { NEUTRAL, type PlayerId } from '../types';
import { markTerritoryDirty, territoryRadius } from './territory';
import { holdArmy, creditKills, setCount } from './armies';
import { engageGarrison } from './battles';
import { addGold } from './economy';
import { fieldIncome, fisheryIncome, hasGarrison, holdingIncome, isCastle, isWorksite, removeBuilding, startConsolidation, townBlocked } from './buildings';
import { truceProtects } from './endgame';
import { eliminate } from './lifecycle';
import { castlesOf, villageDistanceFactor } from './reserve';
import { SpatialHash } from './spatial';
import { allied, type Army, type Building, type World } from './state';
import { resetMaturity } from './trade';

/** Durée du siège d'un bâtiment (s). */
export function siegeSeconds(kind: string): number {
  const S = CONFIG.siege.seconds;
  return S[kind] ?? S.other;
}

/** Effectif à partir duquel le siège va à pleine vitesse. */
export const siegeFullArmy = (kind: string) => CONFIG.siege.fullArmy[kind] ?? CONFIG.siege.fullArmy.other;

/** Vitesse d'un siège mené par `n` soldats : min(1, n / fullArmy)^sizeExponent (1 = durée de base). */
export function siegeSpeed(kind: string, n: number): number {
  if (n <= 0) return 0;
  return Math.pow(Math.min(1, n / siegeFullArmy(kind)), CONFIG.siege.sizeExponent);
}

/** Durée d'un siège complet mené par `n` soldats (effectif constant). */
export const siegeDuration = (kind: string, n: number) => siegeSeconds(kind) / Math.max(1e-6, siegeSpeed(kind, n));

/** Type de siège d'un bâtiment : un chantier de château tombe comme un bâtiment ordinaire. */
export const siegeKind = (b: Pick<Building, 'kind' | 'buildLeft'>) => (isWorksite(b) ? 'other' : b.kind);

/** Secondes restantes estimées à l'effectif actuel ; null si plus personne n'assiège. */
export function siegeLeft(b: Building): number | null {
  if (!b.siege || b.siege.idle > 0 || b.siege.n <= 0) return null;
  const k = siegeKind(b);
  return Math.ceil(Math.max(0, siegeSeconds(k) - b.siege.t) / siegeSpeed(k, b.siege.n));
}

/** Soldats qu'un château tue pendant un siège complet à pleine vitesse (tir continu sur l'assiégeant). */
export const castleSiegeKills = () => CONFIG.castleDefense.perSecond * siegeSeconds('castle');

/** Butin d'un bâtiment pris ou détruit : une part de l'or de son propriétaire passe à l'attaquant. */
export function lootBuilding(world: World, b: Building, to: PlayerId) {
  if (b.owner === NEUTRAL || b.owner === to) return;
  const loser = world.players.get(b.owner);
  if (!loser || loser.gold <= 0) return;
  const share = CONFIG.loot.share[b.kind] ?? CONFIG.loot.share.other;
  const gold = Math.floor(loser.gold * share);
  if (gold <= 0) return;
  loser.gold -= gold;
  addGold(world, to, gold);
  world.stats.lootTransferred += gold;
  world.events.push({ e: 'loot', to, from: b.owner, gold, x: Math.round(b.x), y: Math.round(b.y) });
}

/**
 * Sièges. Tous les assiégeants comptent, même engagés dans une bataille (une sortie du défenseur ne fait pas
 * redescendre le siège) : tant qu'une armée ennemie est sur le bâtiment, la progression ne peut que monter, à une
 * vitesse qui dépend de l'effectif total. Sans assiégeant pendant `decayGrace` s, elle redescend lentement.
 */
export function stepSieges(world: World, dt: number) {
  const besiegers = new Map<number, Army[]>();
  for (const a of world.armies.values()) {
    if (a.dead || a.sieging === null) continue;
    const b = world.buildings.get(a.sieging);
    if (!b || allied(world, b.owner, a.owner)) {
      if (a.target?.t === 'building' && a.target.id === a.sieging) holdArmy(a);
      a.sieging = null; // bâtiment tombé ou passé dans notre camp : l'armée s'arrête là
      continue;
    }
    if (truceProtects(world, b)) continue; // trêve du début : l'armée attend devant le château
    let list = besiegers.get(b.id);
    if (!list) besiegers.set(b.id, (list = []));
    list.push(a);
  }
  for (const b of world.buildings.values()) {
    const list = besiegers.get(b.id);
    // ville libre au-delà de la limite de villages : on ne la prend pas (l'ordre est refusé au départ ; ceci couvre
    // une limite atteinte en route)
    if (list && b.kind === 'town') {
      const err = townBlocked(world, list[0].owner, b);
      if (err) {
        for (const o of list) { world.events.push({ e: 'error', player: o.owner, msg: err }); holdArmy(o); o.sieging = null; o.target = null; }
        continue;
      }
    }
    // garnison neutre : il faut d'abord la battre (bataille), le siège ne commence qu'après
    if (list && hasGarrison(b) && b.garrison >= 1) {
      for (const a of list) engageGarrison(world, a, b);
      b.siege = null;
      continue;
    }
    if (!list || list.length === 0) {
      // plus aucun assiégeant : après un court délai, la progression redescend lentement
      if (!b.siege) continue;
      b.siege.n = 0;
      b.siege.idle += dt;
      if (b.siege.idle <= CONFIG.siege.decayGrace) continue;
      b.siege.t -= CONFIG.siege.decayPerSecond * siegeSeconds(siegeKind(b)) * dt;
      if (b.siege.t <= 0) { if (isCastle(b)) world.stats.castleSiegesLost++; b.siege = null; }
      continue;
    }
    const a = list.reduce((m, x) => (x.count > m.count ? x : m));
    if (!b.siege || !allied(world, b.siege.by, a.owner)) {
      world.stats.sieges++;
      if (isCastle(b)) { if (b.siege) world.stats.castleSiegesLost++; world.stats.castleSieges++; }
      b.siege = { by: a.owner, t: 0, idle: 0, n: 0 };
      if (b.owner !== NEUTRAL) resetMaturity(world, b.owner, a.owner); // la guerre coupe la maturité du commerce
      b.siegeAlertAt = -1e9;
    }
    let n = 0;
    for (const o of list) if (allied(world, o.owner, b.siege.by)) n += o.count;
    b.siege.n = n;
    b.siege.idle = 0;
    const kind = siegeKind(b);
    b.siege.t += dt * siegeSpeed(kind, n);
    if (b.owner !== NEUTRAL && world.tick - b.siegeAlertAt >= CONFIG.siege.alertEvery * CONFIG.tickRate) {
      b.siegeAlertAt = world.tick;
      world.events.push({ e: 'siegeAlert', owner: b.owner, by: a.owner, id: b.id, kind: b.kind, x: Math.round(b.x), y: Math.round(b.y), count: n });
    }
    if (b.siege.t >= siegeSeconds(kind)) {
      b.siege = null;
      if (isCastle(b)) world.stats.castleSiegesWon++;
      if (b.kind !== 'castle') lootBuilding(world, b, a.owner);
      buildingFalls(world, b, a);
      for (const o of list) if (o.target?.t === 'building' && o.target.id === b.id) holdArmy(o); else o.sieging = null;
    }
  }
}

function buildingFalls(world: World, b: Building, a: Army) {
  if (b.kind === 'castle') return castleFalls(world, b, a);
  if (b.kind === 'town') return takeTown(world, b, a);
  if (b.kind === 'village' || b.kind === 'field') return capture(world, b, a);
  removeBuilding(world, b, a.owner);
}

/** Ville libre prise : elle devient un village du joueur avec sa zone (une ville riche, un château), sans garnison ;
 *  petit butin. Sa sorte reste (revenu, zone d'une ville de passage). */
export function takeTown(world: World, b: Building, a: Army) {
  const kind = b.town ?? 'bourg';
  const gold = CONFIG.towns.kinds[kind].loot;
  if (gold > 0) addGold(world, a.owner, gold);
  b.owner = a.owner;
  b.garrison = 0;
  b.prodAcc = 0;
  b.siege = null;
  if (kind === 'riche') {
    b.kind = 'castle';
    b.level = 0;
    b.hp = b.maxHp = CONFIG.castle.hp[0];
    b.buildLeft = 0;
    b.shotAcc = 0;
  } else {
    b.kind = 'village';
    b.hp = b.maxHp = CONFIG.buildings.village.hp;
  }
  markTerritoryDirty(world);
  const p = world.players.get(a.owner);
  if (p) p.stats.townsTaken = (p.stats.townsTaken ?? 0) + 1;
  world.events.push({ e: 'neutralTaken', x: Math.round(b.x), y: Math.round(b.y), kind: 'town', town: kind, by: a.owner, gold, id: b.id });
}

/** Revenu (or/s) d'un bâtiment. */
function goldValue(world: World, b: Building): number {
  if (b.kind === 'castle') return isCastle(b) ? CONFIG.economy.castleIncome[b.level] : 0;
  if (b.kind === 'field') return b.raidedBy === null ? fieldIncome(b, world.tick) + fisheryIncome(b, world.tick) : 0;
  return holdingIncome(b, world.tick);
}

/** Production de soldats (par seconde) d'un bâtiment : base du château, village selon sa distance aux châteaux. */
function soldierValue(world: World, b: Building, castles: Building[]): number {
  if (b.kind === 'castle') return isCastle(b) ? CONFIG.reserve.castleProduction[b.level] ?? CONFIG.reserve.castleProduction[0] : 0;
  if (b.kind === 'village') return CONFIG.villages.production * villageDistanceFactor(world, b, castles);
  return 0;
}

/** Zones d'un royaume : chaque bâtiment (hors châteaux) dépend du château achevé le plus proche de son propriétaire. */
export function castleZone(world: World, castle: Building): Building[] {
  const castles = castlesOf(world, castle.owner);
  if (!castles.includes(castle)) castles.push(castle);
  const out: Building[] = [];
  for (const b of world.buildings.values()) {
    if (b.owner !== castle.owner || b === castle || isCastle(b)) continue;
    let best: Building | null = null, bd = Infinity;
    for (const c of castles) { const d = Math.hypot(c.x - b.x, c.y - b.y); if (d < bd) { bd = d; best = c; } }
    if (best === castle) out.push(b);
  }
  return out;
}

/**
 * Poids d'un château dans son royaume, avec la puissance du classement (soldats + revenu + niveaux de château) :
 * sa zone (lui compris) apporte une part du revenu en or, ses niveaux, et une part des soldats du royaume égale à sa
 * part de la production de soldats (château et villages). Poids = puissance de la zone / puissance du royaume.
 */
export function castleWeight(world: World, castle: Building, zone = castleZone(world, castle)): number {
  const castles = castlesOf(world, castle.owner);
  if (castles.length <= 1) return 1;
  const P = CONFIG.power, pid = castle.owner;
  let gold = 0, prod = 0, zGold = 0, zProd = 0, levels = 0;
  for (const b of world.buildings.values()) {
    if (b.owner !== pid) continue;
    gold += goldValue(world, b);
    prod += soldierValue(world, b, castles);
    if (isCastle(b)) levels += b.level;
  }
  for (const b of [castle, ...zone]) { zGold += goldValue(world, b); zProd += soldierValue(world, b, castles); }
  let soldiers = Math.floor(world.players.get(pid)?.reserve ?? 0);
  for (const a of world.armies.values()) if (a.owner === pid && !a.dead) soldiers += a.count;
  const total = soldiers * P.perSoldier + gold * P.perIncome + levels * P.perCastleLevel;
  const mine = (prod > 0 ? soldiers * (zProd / prod) : 0) * P.perSoldier + zGold * P.perIncome + castle.level * P.perCastleLevel;
  return total > 0 ? Math.min(1, mine / total) : 1 / castles.length;
}

/**
 * Prise d'un château : il passe au vainqueur avec sa zone (villages, champs, marchés, tours, sites ; les chantiers de la
 * zone sont détruits). Butin : poids du château × `conquest.lootMult` du trésor du perdant. Pas de nouveau château du
 * perdant près de là pendant un délai. Dernier château : le perdant est éliminé. Un chantier pris est détruit.
 */
export function castleFalls(world: World, castle: Building, a: Army) {
  if (isWorksite(castle)) { removeBuilding(world, castle, a.owner); return; }
  const loserId = castle.owner;
  const loser = world.players.get(loserId);
  const winner = world.players.get(a.owner);
  if (!loser) { removeBuilding(world, castle, a.owner); return; }
  const zone = castleZone(world, castle);
  const weight = castleWeight(world, castle, zone);
  const gold = Math.floor(Math.max(0, loser.gold) * Math.min(1, weight * CONFIG.conquest.lootMult));
  if (gold > 0) {
    loser.gold -= gold;
    addGold(world, a.owner, gold);
    world.stats.lootTransferred += gold;
    world.events.push({ e: 'loot', to: a.owner, from: loserId, gold, x: Math.round(castle.x), y: Math.round(castle.y) });
  }
  let taken = 0;
  for (const b of zone) {
    if (isWorksite(b)) { removeBuilding(world, b, a.owner); continue; }
    b.owner = a.owner; b.siege = null; b.raidedBy = null; b.garrison = 0;
    startConsolidation(world, b);
    taken++;
  }
  castle.owner = a.owner;
  castle.siege = null;
  castle.shotAcc = 0;
  startConsolidation(world, castle);
  markTerritoryDirty(world);
  const left = castlesOf(world, loserId);
  if (loser.castleId === castle.id) loser.castleId = left[0]?.id ?? null;
  const B = CONFIG.castles.rebuildBan;
  loser.castleBans = loser.castleBans.filter((z) => z.until > world.tick);
  loser.castleBans.push({ x: Math.round(castle.x), y: Math.round(castle.y), until: world.tick + Math.round(B.seconds * CONFIG.tickRate) });
  if (winner) winner.stats.castlesTaken++;
  if (loser.stats.firstFallTick === null) loser.stats.firstFallTick = world.tick;
  world.events.push({ e: 'castleFell', x: Math.round(castle.x), y: Math.round(castle.y), owner: loserId, by: a.owner, left: left.length, gold, buildings: taken });
  if (left.length > 0) return;
  eliminate(world, loserId, a.owner, `Dernier château pris par ${winner?.name ?? 'un ennemi'}`);
}

/** Le lieu change de camp (et produit aussitôt pour son nouveau maître) ; les bâtiments qu'il était seul à couvrir passent au capteur. */
export function capture(world: World, v: Building, a: Army) {
  const from = v.owner;
  v.owner = a.owner;
  markTerritoryDirty(world);
  v.garrison = 0;
  v.prodAcc = 0;
  v.raidedBy = null;
  if (from !== NEUTRAL) startConsolidation(world, v);
  if (from === NEUTRAL) {
    world.events.push({ e: 'neutralTaken', x: Math.round(v.x), y: Math.round(v.y), kind: v.kind, town: v.town ?? undefined, by: a.owner, gold: 0, id: v.id });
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
    if (!covered(o)) { o.owner = a.owner; startConsolidation(world, o); }
  }
}

/** Défense des châteaux : chacun tire sur l'armée ennemie la plus proche à portée (dégâts fixes, faibles). */
export function stepCastleFire(world: World, dt: number) {
  const D = CONFIG.castleDefense;
  let hash: SpatialHash<Army> | null = null;
  for (const c of world.buildings.values()) {
    if (!isCastle(c) || c.owner === NEUTRAL) continue;
    if (!hash) { hash = new SpatialHash<Army>(250); for (const a of world.armies.values()) if (!a.dead) hash.insert(a, a.x, a.y, a.r); }
    let best: Army | null = null, bestD = Infinity;
    for (const a of hash.query(c.x, c.y, D.range + 40)) {
      if (a.dead || allied(world, a.owner, c.owner)) continue;
      const d = Math.hypot(a.x - c.x, a.y - c.y) - a.r;
      if (d <= D.range && d < bestD) { bestD = d; best = a; }
    }
    if (!best) { c.shotAcc = 0; continue; }
    c.shotAcc += dt * D.perSecond;
    const n = Math.min(best.count, Math.floor(c.shotAcc));
    if (n <= 0) continue;
    c.shotAcc -= n;
    setCount(best, best.count - n);
    creditKills(world, c.owner, n);
    world.events.push({ e: 'shot', x: c.x, y: c.y, tx: best.x, ty: best.y, owner: c.owner });
  }
}

/**
 * Tours de guet : vision et journal (alerte quand une troupe ennemie passe en vue) ; le ralentissement est dans
 * moveArmies. Un tir rare d'un soldat, seulement sur les armées de plus de `spare` soldats et jamais en dessous :
 * une tour seule n'élimine jamais une armée.
 */
export function stepTowers(world: World, dt: number) {
  const T = CONFIG.tower, vision = CONFIG.buildings.tower.vision;
  let hash: SpatialHash<Army> | null = null;
  for (const t of world.buildings.values()) {
    if (t.kind !== 'tower') continue;
    if (!hash) { hash = new SpatialHash<Army>(250); for (const a of world.armies.values()) if (!a.dead) hash.insert(a, a.x, a.y, a.r); }
    let best: Army | null = null, bestD = Infinity, seen: Army | null = null;
    for (const a of hash.query(t.x, t.y, vision)) {
      if (a.dead || allied(world, a.owner, t.owner)) continue;
      const d = Math.hypot(a.x - t.x, a.y - t.y) - a.r;
      if (d > vision) continue;
      if (a.count >= T.minTarget && (!seen || a.count > seen.count)) seen = a;
      if (d <= T.slowRange && a.count > T.spare && d < bestD) { bestD = d; best = a; }
    }
    if (seen && world.tick - t.alertAt >= T.alertSeconds * CONFIG.tickRate) {
      t.alertAt = world.tick;
      world.events.push({ e: 'towerAlert', owner: t.owner, by: seen.owner, count: seen.count, x: seen.x, y: seen.y, tower: t.id });
    }
    if (!best) { t.shotAcc = 0; continue; }
    t.shotAcc += dt;
    if (t.shotAcc < T.shotEvery) continue;
    t.shotAcc -= T.shotEvery;
    const killed = Math.min(T.damage, best.count - T.spare);
    if (killed <= 0) continue;
    setCount(best, best.count - killed);
    creditKills(world, t.owner, killed);
    world.events.push({ e: 'shot', x: t.x, y: t.y, tx: best.x, ty: best.y, owner: t.owner });
  }
}
