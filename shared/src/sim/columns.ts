// Colonnes de la refonte « Lieux, colonnes et châteaux » (docs/rework.md). Une levée fait partir de chaque lieu choisi
// sa propre colonne vers une cible : un lieu (le prendre, ou le renforcer s'il est à soi) ou une colonne ennemie
// (l'intercepter). Les colonnes marchent avec l'A* (rivières, lacs et sommets bloquent, les gués passent, montagne et
// forêt ralentissent, routes ×1,4) et laissent des routes derrière elles.
// - Une colonne ne se bat qu'à l'arrivée sur un lieu ennemi ou neutre, ou contre la colonne ennemie qu'elle vise : deux
//   colonnes ennemies qui se croisent passent l'une à côté de l'autre.
// - Deux colonnes d'un même seigneur qui vont au même lieu fusionnent au contact ; une colonne qui arrive sur un de ses
//   lieux y entre (renfort), même pendant une bataille.
// - Devant un lieu où d'autres se battent : elle rejoint son camp (alliés compris), ou attend la fin de la bataille.
// - Une colonne qui en vise une autre lui coupe la route : elle marche vers le premier point de sa route qu'elle peut
//   atteindre avant elle (à vol d'oiseau, à leurs vitesses du moment), sinon droit sur elle.
// - Colonne visée détruite : elle entre dans le plus proche de ses lieux. Lieu visé disparu : elle rentre à son lieu de
//   départ.
import { CONFIG } from '../config';
import type { TargetRef } from '../messages';
import { NEUTRAL, type EntityId, type PlayerId, type Vec } from '../types';
import { armySpeed, sameDestination, setCount, spawnArmy } from './armies';
import { engage, engageGarrison, joinBattle, refreshBattle } from './battles';
import { castleShielded, castleTruceLeft, truceLeft } from './endgame';
import { dissolveBan, garrisonSide, homeward, isLieu, lieuBattle, routesVillages, seatHolds, takeLieu } from './lieux';
import { breaching, columnPath, hitWall, stoppedAtWall, wallAhead } from './wall';
import { noteMove } from './roads';
import { armyOut, isHold, bodyLength, bodyHalfWidth, bodyLine, bodyRows, distToLine, projectOnLine, isNodeAt, legSpeed, mayLeaveRoad, onRoads, type Leg } from './roadMove';
import { SpatialHash } from './spatial';
import { nodeNear } from '../world/roadNet';
import { allied, type Army, type Building, type Target, type World } from './state';
import { engineStrike, launchEngine, storeEngine } from './engines';
import { atPeace, napMessage } from './treaties';
import { followsInfluence, rallyMessage } from './rally';

/** Vitesse d'une colonne : celle des armées, × `engine.slow` si elle emmène un engin de siège. */
export const columnSpeed = (world: World, a: Army) => armySpeed(world, a.x, a.y, a.count) * (a.engine ? CONFIG.lieux.engine.slow : 1);

const offroadMessage = `Plus de ${CONFIG.routes.offroadMax} hommes : une armée suit les routes (visez un lieu ou un carrefour)`;
const truceMessage = (world: World) => `Trêve : seuls les lieux neutres sont attaquables encore ${truceLeft(world)} s`;
const castleTruceMessage = (world: World) => `Trêve des châteaux : aucun château n'est attaquable avant ${Math.round(CONFIG.lieux.castleTruce / 60)} min (encore ${castleTruceLeft(world)} s)`;

/**
 * Vérifie la cible d'une levée : sa position et la cible que gardera la colonne, ou un message de refus. (L'emplacement
 * de fortin, cible `site`, n'existe plus : le fortin a été retiré, Paul 2026-12-12.)
 */
export function levyTarget(world: World, pid: PlayerId, target: TargetRef): { x: number; y: number; to: Target } | string {
  if (target?.t === 'site') {
    // rework « routes » : un carrefour (toute armée) ou un point du terrain (petites troupes, vérifié à chaque colonne)
    if (!onRoads(world) || !Number.isFinite(target.x) || !Number.isFinite(target.y)) return 'Ordre indisponible';
    return { x: target.x, y: target.y, to: { t: 'point', x: target.x, y: target.y } };
  }
  const to = (pos: { x: number; y: number }) => ({ x: pos.x, y: pos.y, to: { t: target.t, id: target.id } as Target });
  if (target?.t === 'building') {
    const b = world.buildings.get(target.id);
    if (!b || !isLieu(b)) return 'Cible inconnue';
    if (b.owner !== pid && b.owner !== NEUTRAL && allied(world, b.owner, pid)) return 'Lieu allié';
    if (b.owner !== pid && b.owner !== NEUTRAL && atPeace(world, b.owner, pid)) return napMessage(world, b.owner);
    if (b.owner !== pid && b.owner !== NEUTRAL && truceLeft(world) > 0) return truceMessage(world);
    if (b.owner !== pid && castleShielded(world, b)) return castleTruceMessage(world);
    if (b.owner !== pid && followsInfluence(b)) return rallyMessage;
    if (b.owner === pid && b.encircled) return 'Lieu encerclé : vos colonnes ne peuvent plus y entrer';
    return to(b);
  }
  if (target?.t === 'army') {
    const a = world.armies.get(target.id);
    if (!a || a.dead) return 'Colonne introuvable';
    // rework « routes » : rejoindre une de ses armées (fusion au contact, `routes.merge`)
    if (a.owner === pid && onRoads(world)) return to(a);
    if (allied(world, a.owner, pid)) return 'Colonne amie';
    if (atPeace(world, a.owner, pid)) return napMessage(world, a.owner);
    if (truceLeft(world) > 0) return truceMessage(world);
    return to(a);
  }
  return 'Cible inconnue';
}

/** Mesure seulement : ce que veut un ordre vers un lieu (rework « routes ») : prendre (neutre, fort ou château d'un
 *  autre, village sans fort qui tienne) ou piller (village ennemi dont le fort tient) ; rien vers un des siens. */
function aimOf(world: World, pid: PlayerId, target: Target): Army['aim'] {
  if (!onRoads(world) || target.t !== 'building') return undefined;
  const b = world.buildings.get(target.id);
  if (!b || b.owner === pid || (b.owner !== NEUTRAL && allied(world, b.owner, pid))) return undefined;
  return b.kind === 'village' && b.owner !== NEUTRAL && seatHolds(world, b) ? 'pillage' : 'take';
}

/** Mesure seulement : une armée arrive sur un lieu qui n'est plus la cible voulue par son ordre (`stats.badArrivals`,
 *  par raison). */
function badArrival(world: World, a: Army, why: string) {
  if (!a.aim) return;
  const m = (world.stats.badArrivals ??= {});
  m[why] = (m[why] ?? 0) + 1;
}

/**
 * Levée : chaque lieu de `from` (à soi, hors bataille) envoie `pct` % de ses hommes (arrondi en dessous) vers `target`,
 * en une colonne. Renvoie un message si rien n'est parti.
 */
export function levy(world: World, pid: PlayerId, from: EntityId[], pct: number, target: TargetRef, engine = false, ambush = false): string | null {
  if (!Array.isArray(from) || from.length === 0) return 'Choisissez au moins un de vos lieux';
  if (!Number.isFinite(pct)) return 'Part invalide';
  const share = Math.max(1, Math.min(100, pct)) / 100;
  const dest = levyTarget(world, pid, target);
  if (typeof dest === 'string') return dest;
  const spot = ambush ? ambushSpot(world, target) : null;
  if (typeof spot === 'string') return spot;
  let sent = 0, err: string | null = null, engines = 0;
  // ravitaillement (`routes.supply`) : vers une de ses armées, la colonne est un renfort, pas une armée de plus
  const supplying = onRoads(world) && CONFIG.routes.supply.enabled && target.t === 'army' && world.armies.get(target.id)?.owner === pid;
  for (const id of new Set(from)) {
    const b = world.buildings.get(id);
    if (!b || b.owner !== pid || !isLieu(b)) { err ??= 'Ce lieu n’est pas à vous'; continue; }
    if (target.t === 'building' && target.id === b.id) continue;
    if (lieuBattle(world, b.id)) { err ??= 'Lieu en bataille : ses hommes se battent'; continue; }
    const n = Math.floor(b.garrison * share + 1e-9);
    if (n < 1) { err ??= 'Pas assez d’hommes'; continue; }
    if (onRoads(world)) {
      // une armée par bâtiment militaire (Paul, 2026-12-15) : un fort ou le château, sans son armée dehors, envoie au
      // moins `minArmy` hommes ; hors route : petites troupes seulement
      if (!isHold(b)) { err ??= 'Seuls un fort ou le château lèvent une armée'; continue; }
      if (supplying) {
        if (n < CONFIG.routes.supply.min) { err ??= `Un renfort compte au moins ${CONFIG.routes.supply.min} hommes`; continue; }
      } else if (armyOut(world, b)) { err ??= `${b.kind === 'castle' ? 'Le château' : 'Ce fort'} a déjà son armée dehors : donnez-lui un ordre, ou attendez qu’elle rentre`; continue; }
      else if (n < CONFIG.routes.minArmy) { err ??= `Une armée compte au moins ${CONFIG.routes.minArmy} hommes`; continue; }
      if (target.t === 'site' && !mayLeaveRoad(n) && !isNodeAt(world, dest)) { err ??= offroadMessage; continue; }
    }
    const path = columnPath(world, pid, b, dest, n);
    if (!path) { err ??= 'Cible inaccessible'; continue; }
    b.garrison -= n;
    const a = spawnArmy(world, pid, n, b.x, b.y);
    a.source = b.id;
    if (supplying) {
      a.supply = true;
      world.stats.supplies = (world.stats.supplies ?? 0) + 1;
      world.stats.supplyMen = (world.stats.supplyMen ?? 0) + n;
    } else if (onRoads(world)) { a.home = b.id; a.standard = true; }
    a.path = path.slice(1);
    a.target = { ...dest.to };
    a.aim = aimOf(world, pid, a.target);
    a.repathAt = world.tick + Math.round(CONFIG.army.chaseRepath * CONFIG.tickRate);
    if (spot) setAmbush(world, a, spot);
    world.events.push({ e: 'levied', owner: pid, x: Math.round(b.x), y: Math.round(b.y), army: a.id, count: n });
    // l'engin de siège part avec la colonne de son château, si on le demande (vers un lieu seulement)
    if (engine && target.t === 'building' && launchEngine(world, a, b, dest.x, dest.y, target.id)) engines++;
    sent++;
  }
  if (sent > 0 && engine && engines === 0) world.events.push({ e: 'error', player: pid, msg: target.t === 'building' ? 'Aucun engin prêt dans les lieux choisis : la levée part sans' : 'L’engin ne part que vers un lieu' });
  return sent > 0 ? null : err ?? 'Rien à envoyer';
}

/**
 * Nouvel ordre : chacune de ses colonnes de `armies` qui ne se bat pas part vers `target` depuis là où elle est (une
 * colonne qui attendait devant un lieu en bataille le quitte). Renvoie un message si aucune n'a changé de route.
 */
export function redirect(world: World, pid: PlayerId, armies: EntityId[], target: TargetRef, ambush = false): string | null {
  if (!Array.isArray(armies) || armies.length === 0) return 'Choisissez au moins une de vos colonnes';
  const dest = levyTarget(world, pid, target);
  if (typeof dest === 'string') return dest;
  const spot = ambush ? ambushSpot(world, target) : null;
  if (typeof spot === 'string') return spot;
  let moved = 0, err: string | null = null;
  for (const id of new Set(armies)) {
    const a = world.armies.get(id);
    if (!a || a.dead || a.owner !== pid) { err ??= 'Cette colonne n’est pas à vous'; continue; }
    if (target.t === 'army' && target.id === a.id) continue;
    if (a.ban && (target.t !== 'building' || world.buildings.get(target.id)?.owner === pid)) { err ??= 'Le ban ne vise qu’un lieu neutre ou ennemi'; continue; }
    if (a.battle !== null) { err ??= 'Colonne en bataille : elle ne peut pas partir'; continue; }
    if (onRoads(world) && target.t === 'site' && !mayLeaveRoad(a.count) && !isNodeAt(world, dest)) { err ??= offroadMessage; continue; }
    const path = columnPath(world, pid, a, dest, a.count);
    if (!path) { err ??= 'Cible inaccessible'; continue; }
    a.sieging = null;
    a.breach = null;
    a.wallStop = null;
    a.path = path.slice(1);
    a.target = { ...dest.to };
    a.aim = aimOf(world, pid, a.target);
    a.repathAt = world.tick + Math.round(CONFIG.army.chaseRepath * CONFIG.tickRate);
    a.ambush = null;
    if (spot) setAmbush(world, a, spot);
    moved++;
  }
  return moved > 0 ? null : err ?? 'Rien à envoyer';
}

/** Point où viser une colonne : le premier de sa route que le chasseur atteint avant elle, sinon sa position. */
export function interceptPoint(world: World, hunter: Army, prey: Army): { x: number; y: number } {
  const vh = columnSpeed(world, hunter), vp = columnSpeed(world, prey);
  const step = CONFIG.lieux.interceptStep;
  let px = prey.x, py = prey.y, along = 0;
  for (const next of prey.path) {
    const d = Math.hypot(next.x - px, next.y - py);
    for (let s = 0; s < d; s += step) {
      const x = px + ((next.x - px) * s) / d, y = py + ((next.y - py) * s) / d;
      if (Math.hypot(x - hunter.x, y - hunter.y) / vh <= (along + s) / vp) return { x, y };
    }
    along += d;
    px = next.x;
    py = next.y;
  }
  return { x: prey.x, y: prey.y };
}

/** Marche des colonnes : interception d'une colonne visée (trajet recalculé régulièrement), retour sans cible. */
export function moveColumns(world: World, dt: number) {
  const every = Math.round(CONFIG.army.chaseRepath * CONFIG.tickRate);
  for (const a of world.armies.values()) {
    if (a.dead || a.battle !== null) continue;
    const t = a.target;
    if (t?.t === 'army') {
      const o = world.armies.get(t.id);
      if (a.supply && o && !o.dead && o.target?.t === 'building') a.supplyDest = o.target.id;
      if (!o || o.dead) { if (a.supply) supplyBack(world, a); else if (onRoads(world)) postAt(a); else homeward(world, a, true); }
      else if (world.tick >= a.repathAt) {
        const p = columnPath(world, a.owner, a, interceptPoint(world, a, o), a.count);
        if (p) a.path = p.slice(1);
        a.repathAt = world.tick + every;
      }
    } else if (t?.t === 'building' && !world.buildings.has(t.id)) homeward(world, a);
    // rework « routes » : un fort ou un château a changé de maître, la route peut s'ouvrir ou se fermer
    if (onRoads(world) && a.blockSeen !== world.blockVersion) rerouteAround(world, a);
    // rework « routes » : un tiers attend devant une bataille qui n'est pas la sienne (`roadContacts`)
    if (a.waitUntil !== undefined && world.tick <= a.waitUntil) continue;
    // colonne qui ronge un mur ennemi (`lieux.wall`)
    if (breaching(world, a, dt)) continue;
    stoppedAtWall(world, a);
    if (a.dead) continue;
    // temps de marche : sur le réseau (rework « routes »), chaque point dit ce que l'on foule pour y arriver
    let time = dt;
    while (time > 1e-9 && a.path.length > 0) {
      const next = a.path[0] as Leg;
      const v = next.k ? legSpeed(world, a, next.k) : columnSpeed(world, a);
      const d = Math.hypot(next.x - a.x, next.y - a.y);
      const step = Math.min(d, v * time);
      const nx = d > 0 ? a.x + ((next.x - a.x) / d) * step : next.x;
      const ny = d > 0 ? a.y + ((next.y - a.y) / d) * step : next.y;
      const wall = wallAhead(world, a.x, a.y, nx, ny);
      if (wall) {
        // un mur achevé : personne ne passe (`lieux.wall`) ; la colonne s'arrête à son pied
        hitWall(world, a, wall, nx, ny);
        break;
      }
      noteMove(world, a.x, a.y, nx, ny);
      a.x = nx;
      a.y = ny;
      time -= v > 0 ? step / v : time;
      if (step >= d - 1e-6) { a.path.shift(); if (a.trail) noteTrail(a, next); }
    }
    // rework « routes » : arrivée sur un carrefour ou un point du terrain, l'armée y reste postée
    if (a.path.length === 0 && a.target?.t === 'point' && onRoads(world)) a.target = null;
  }
}

/** Recalcule le trajet d'une armée vers sa destination (forts et châteaux qui bloquent : `blockedNodes` ; ponts
 *  brûlés). Sans route, elle s'arrête là où elle est (avant le pont). */
function rerouteAround(world: World, a: Army) {
  const first = a.blockSeen === undefined;
  a.blockSeen = world.blockVersion;
  if (first || a.path.length === 0 || a.target?.t === 'army') return;
  const end = a.target?.t === 'building' ? world.buildings.get(a.target.id) : a.path[a.path.length - 1];
  if (!end) return;
  const p = columnPath(world, a.owner, a, { x: end.x, y: end.y }, a.count);
  if (p) { a.path = p.slice(1); return; }
  a.path = [];
  a.target = null;
  a.sieging = null;
  world.events.push({ e: 'error', player: a.owner, msg: 'Plus de route vers la cible (pont brûlé, fort ou château) : l’armée s’arrête' });
}

/** Corps du régiment (rework « routes ») : les sommets de son trajet derrière sa tête, assez pour sa longueur. */
function noteTrail(a: Army, p: { x: number; y: number }) {
  const t = a.trail!;
  t.push({ x: p.x, y: p.y });
  const keep = bodyLength(a.count) + CONFIG.routes.body.rowGap * 4;
  let len = Math.hypot(a.x - t[t.length - 1].x, a.y - t[t.length - 1].y);
  for (let i = t.length - 1; i > 0; i--) {
    len += Math.hypot(t[i].x - t[i - 1].x, t[i].y - t[i - 1].y);
    if (len > keep) { t.splice(0, i - 1); break; }
  }
}

const aims = (a: Army, b: Army) => a.target?.t === 'army' && a.target.id === b.id;

function merge(into: Army, from: Army) {
  setCount(into, into.count + from.count);
  // rework « routes » : la fusion garde la maison de la plus grosse ; le porte-drapeau d'une même maison passe
  if (from.standard && into.home === from.home) into.standard = true;
  if (from.engine) { into.engine = true; from.engine = false; }
  from.dead = true;
}

/** Camp d'une bataille où se trouve une armée. */
const sideOf = (world: World, a: Army): 0 | 1 | null => {
  const bt = a.battle !== null ? world.battles.get(a.battle) : undefined;
  return !bt ? null : bt.sides[0].armies.includes(a.id) ? 0 : bt.sides[1].armies.includes(a.id) ? 1 : null;
};

/** Contacts : fusion, renfort d'une colonne amie engagée qu'on vise, interception, arrivée sur un lieu. */
export function resolveColumns(world: World) {
  const hash = new SpatialHash<Army>(200);
  for (const a of world.armies.values()) if (!a.dead) hash.insert(a, a.x, a.y, a.r);
  for (const a of world.armies.values()) {
    if (a.dead) continue;
    for (const b of hash.query(a.x, a.y, a.r)) {
      if (b.id <= a.id || b.dead || a.dead) continue;
      if (Math.hypot(a.x - b.x, a.y - b.y) > a.r + b.r) continue;
      if (allied(world, a.owner, b.owner)) {
        // une colonne libre qui vise une colonne amie engagée rejoint son camp
        for (const [free, busy] of [[a, b], [b, a]] as const) {
          // (un renfort du ravitaillement, lui, fusionne : `roadMerges`)
          const k = free.battle === null && !(free.supply && onRoads(world)) && aims(free, busy) ? sideOf(world, busy) : null;
          if (k !== null) joinBattle(world, world.battles.get(busy.battle!)!, k, free);
        }
        if (onRoads(world)) continue; // rework « routes » : `roadMerges`
        if (a.owner === b.owner && a.battle === null && b.battle === null && !a.ban && !b.ban && sameDestination(a, b)) {
          if (a.count >= b.count) merge(a, b); else merge(b, a);
        }
        continue;
      }
      // rework « routes » : contacts le long des routes (`roadContacts`)
      if (onRoads(world)) continue;
      // ennemies : on ne se bat que si l'une vise l'autre (sinon elles se croisent)
      const hunter = aims(a, b) && a.battle === null ? a : aims(b, a) && b.battle === null ? b : null;
      if (!hunter || truceLeft(world) > 0) continue;
      const prey = hunter === a ? b : a;
      // pacte de non-agression conclu en route : on ne l'attaque pas, on rentre
      if (atPeace(world, hunter.owner, prey.owner)) { homeward(world, hunter); continue; }
      engage(world, hunter, prey);
      if (hunter.battle === null) continue;
      world.stats.interceptions++;
      world.events.push({ e: 'intercept', x: Math.round(prey.x), y: Math.round(prey.y), by: hunter.owner, owner: prey.owner, count: hunter.count, target: prey.count });
    }
  }
  if (onRoads(world)) { roadMerges(world); ambushes(world); roadContacts(world); }
  for (const a of world.armies.values()) {
    if (a.dead || a.battle !== null || a.target?.t !== 'building') continue;
    const L = world.buildings.get(a.target.id);
    if (!L) { homeward(world, a); continue; }
    if (Math.hypot(a.x - L.x, a.y - L.y) > a.r + L.r + 2) continue;
    // rework « routes » (bouchon signalé par Paul, 2026-12-15) : une armée ennemie tient le lieu (postée dessus, ou
    // déjà en bataille dessus) : on se bat d'abord contre elle, au lieu de prendre le lieu à côté d'elle et de s'y poster
    if (onRoads(world) && truceLeft(world) <= 0) {
      const foe = occupant(world, a, L);
      if (foe) {
        const bt = foe.battle !== null ? world.battles.get(foe.battle) : undefined;
        if (bt && !bt.sides.some((sd) => allied(world, sd.owner, a.owner))) { a.waitUntil = world.tick + 1; continue; }
        engage(world, a, foe);
        if (a.battle !== null) continue;
      }
    }
    arrive(world, a, L);
  }
}

/** Armée ennemie (ni alliée ni en paix) sur le lieu `L`, à moins de son rayon : la plus proche de son centre. */
function occupant(world: World, a: Army, L: Building): Army | null {
  let best: Army | null = null, bd = Infinity;
  for (const b of world.armies.values()) {
    if (b.dead || b.count < 1 || allied(world, a.owner, b.owner) || atPeace(world, a.owner, b.owner)) continue;
    const d = Math.hypot(b.x - L.x, b.y - L.y);
    if (d <= L.r + b.r && d < bd) { bd = d; best = b; }
  }
  return best;
}

/** Renfort (`routes.supply`) qui n'a plus d'armée : si elle est entrée dans le lieu qu'elle visait (prise, renfort), il
 *  l'y suit ; sinon il rentre à son fort ou château s'il est encore à lui, sinon il reste posté là (un groupe sans
 *  maison). */
function supplyBack(world: World, a: Army) {
  const into = a.supplyDest !== undefined ? world.buildings.get(a.supplyDest) : undefined;
  const there = into && into.owner === a.owner ? columnPath(world, a.owner, a, into, a.count) : null;
  if (into && there) {
    world.stats.supplyInto = (world.stats.supplyInto ?? 0) + 1;
    a.path = there.slice(1);
    a.target = { t: 'building', id: into.id };
    a.supply = false;
    return;
  }
  const src = a.source !== null ? world.buildings.get(a.source) : undefined;
  const path = src && src.owner === a.owner ? columnPath(world, a.owner, a, src, a.count) : null;
  world.stats.supplyLost = (world.stats.supplyLost ?? 0) + 1;
  if (!src || !path) { a.supply = false; postAt(a); return; }
  a.path = path.slice(1);
  a.target = { t: 'building', id: src.id };
  a.supply = false;
}

/** Armée postée (rework « routes ») : arrivée, sans chemin ni cible, hors bataille. */
const postedArmy = (a: Army) => a.battle === null && a.path.length === 0 && a.target === null;

/**
 * Fusion (rework « routes », Paul 2026-12-15, `routes.merge`) : une armée qui a l'ordre d'en rejoindre une autre de son
 * royaume s'y fond quand sa tête touche son corps ; deux armées postées à moins de `merge.at` u l'une de l'autre (même
 * carrefour, même village) n'en font qu'une. La plus grosse garde sa bannière et sa maison ; le fort ou le château de
 * l'autre récupère sa place (l'armée absorbée n'existe plus). Pas au-delà de `merge.max` hommes.
 */
function roadMerges(world: World) {
  const M = CONFIG.routes.merge, C = CONFIG.routes.combat;
  const hash = new SpatialHash<Army>(200);
  for (const b of world.armies.values()) if (!b.dead && b.count >= 1) hash.insert(b, b.x, b.y, bodyLength(b.count) + bodyHalfWidth(b.count) + C.contact);
  for (const a of world.armies.values()) {
    if (a.dead || a.battle !== null || a.ban) continue;
    const joining = a.target?.t === 'army' ? world.armies.get(a.target.id) : undefined;
    for (const b of hash.query(a.x, a.y, Math.max(M.at, C.contact))) {
      // un renfort du ravitaillement rejoint son armée même en bataille (`routes.supply`)
      const feeds = a.supply && joining === b;
      if (b === a || b.dead || a.dead || b.owner !== a.owner || (b.battle !== null && !feeds) || b.ban) continue;
      if (a.count + b.count > M.max) continue;
      let ok = false;
      if (joining === b) ok = distToLine(a.x, a.y, bodyLine(b)) <= C.contact + bodyHalfWidth(b.count);
      else if (b.id > a.id && postedArmy(a) && postedArmy(b)) ok = Math.hypot(a.x - b.x, a.y - b.y) <= M.at;
      if (!ok) continue;
      // la plus grosse reste (à égalité : celle qu'on rejoint, ou la plus ancienne)
      const keep = feeds ? b : a.count > b.count ? a : b.count > a.count ? b : joining === b ? b : a.id < b.id ? a : b;
      if (feeds) world.stats.supplyJoined = (world.stats.supplyJoined ?? 0) + 1;
      roadMerge(world, keep, keep === a ? b : a);
      if (a.dead) break;
    }
  }
}

function roadMerge(world: World, into: Army, from: Army) {
  const fromHome = from.home ?? undefined;
  const aimed = into.target?.t === 'army' && into.target.id === from.id;
  merge(into, from);
  // celle qui rejoignait était la plus grosse : elle prend la suite de l'autre (postée, ou sa route)
  if (aimed) { into.path = from.path.map((p) => ({ ...p })); into.target = from.target ? { ...from.target } : null; into.aim = from.aim; }
  if (from.ambush && postedArmy(into) && !into.ambush) into.ambush = { ...from.ambush };
  world.stats.merges = (world.stats.merges ?? 0) + 1;
  world.stats.maxArmy = Math.max(world.stats.maxArmy ?? 0, into.count);
  world.events.push({ e: 'merged', owner: into.owner, x: Math.round(into.x), y: Math.round(into.y), count: into.count, army: from.id, into: into.id, ...(fromHome !== undefined && fromHome !== into.home ? { home: fromHome } : {}) });
}

/** Embuscade (`routes.ambush`) : le carrefour visé et la place au bord de la route, du côté le plus libre (au milieu
 *  du plus grand angle entre ses routes), ou un message si ce n'est pas un carrefour. */
function ambushSpot(world: World, target: TargetRef): { at: Vec; x: number; y: number } | string {
  const net = world.roadNet;
  if (!net || target.t !== 'site') return 'L’embuscade se tend à un carrefour';
  const id = nodeNear(net, target.x, target.y, 3);
  if (id < 0) return 'L’embuscade se tend à un carrefour';
  const nd = net.nodes[id];
  if ([...world.buildings.values()].some((b) => isHold(b) && Math.hypot(b.x - nd.x, b.y - nd.y) < 3)) return 'Pas d’embuscade dans un fort ou un château';
  const dirs = net.adj[id].map((ei) => {
    const e = net.edges[ei], p = e.a === id ? e.pts[1] : e.pts[e.pts.length - 2];
    return p ? Math.atan2(p.y - nd.y, p.x - nd.x) : 0;
  }).sort((p, q) => p - q);
  let ang = Math.PI / 2;
  if (dirs.length === 1) ang = dirs[0] + Math.PI;
  else if (dirs.length > 1) {
    let gap = -1;
    for (let i = 0; i < dirs.length; i++) {
      const a0 = dirs[i], a1 = i + 1 < dirs.length ? dirs[i + 1] : dirs[0] + 2 * Math.PI;
      if (a1 - a0 > gap) { gap = a1 - a0; ang = (a0 + a1) / 2; }
    }
  }
  const off = CONFIG.routes.ambush.offset;
  return { at: { x: nd.x, y: nd.y }, x: nd.x + Math.cos(ang) * off, y: nd.y + Math.sin(ang) * off };
}

function setAmbush(world: World, a: Army, spot: { at: Vec; x: number; y: number }) {
  a.path.push({ x: spot.x, y: spot.y, k: 'off' } as Leg);
  a.ambush = { x: spot.x, y: spot.y, at: { ...spot.at }, ready: false };
  world.stats.ambushes = (world.stats.ambushes ?? 0) + 1;
}

/** Une armée embusquée et à sa place (pas en bataille) ; ignorée des colonnes qui passent, sauf celle qui la vise. */
const lurking = (a: Army) => !!a.ambush?.ready && a.battle === null && !a.dead;

/**
 * Embuscades (`routes.ambush`) : une armée arrivée à sa place guette ; quand une colonne ennemie qui marche a passé
 * son carrefour sur `frac` de sa longueur, elle charge depuis le bord de la route et la coupe à cet endroit (règle de
 * la coupe ; si la colonne est trop courte pour être coupée, elle l'attaque entière). Pas pendant la trêve, ni contre
 * un royaume en paix.
 */
function ambushes(world: World) {
  const C = CONFIG.routes.combat, A = CONFIG.routes.ambush;
  const lurkers: Army[] = [];
  for (const a of world.armies.values()) {
    if (!a.ambush || a.dead) continue;
    if (a.battle !== null || (a.path.length > 0 && a.ambush.ready)) { a.ambush = null; continue; }
    if (!a.ambush.ready && a.path.length === 0) a.ambush.ready = true;
    if (a.ambush.ready) lurkers.push(a);
  }
  if (!lurkers.length || truceLeft(world) > 0) return;
  const hash = new SpatialHash<Army>(200);
  for (const b of world.armies.values()) if (!b.dead && b.count >= 1 && b.battle === null && b.path.length > 0) hash.insert(b, b.x, b.y, bodyLength(b.count) + bodyHalfWidth(b.count) + C.contact);
  for (const a of lurkers) {
    const at = a.ambush!.at;
    for (const b of hash.query(at.x, at.y, C.contact)) {
      if (b.dead || b.battle !== null || b.path.length === 0 || allied(world, a.owner, b.owner) || atPeace(world, a.owner, b.owner)) continue;
      const line = bodyLine(b);
      if (line.length < 2 || distToLine(at.x, at.y, line) > C.contact + bodyHalfWidth(b.count)) continue;
      const hit = projectOnLine(at.x, at.y, line);
      let len = 0;
      for (let i = 1; i < line.length; i++) len += Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y);
      if (hit.along < A.frac * Math.min(len, bodyLength(b.count))) continue;
      // la charge : depuis le bord de la route jusqu'au point de passage
      a.x = hit.x; a.y = hit.y;
      a.trail = [{ x: hit.x, y: hit.y }];
      a.ambush = null;
      world.stats.ambushCharges = (world.stats.ambushCharges ?? 0) + 1;
      const rear = cutColumn(world, a, b, line);
      if (rear) world.stats.ambushCuts = (world.stats.ambushCuts ?? 0) + 1;
      const foe = rear ?? b;
      world.events.push({ e: 'ambush', x: Math.round(hit.x), y: Math.round(hit.y), by: a.owner, owner: b.owner, count: a.count, target: foe.count, cut: !!rear });
      engage(world, a, foe);
      break;
    }
  }
}

/**
 * Rework « routes » (étape 2, docs/rework-routes.md §4) : la tête d'une armée qui marche (ou qui en chasse une autre)
 * touche le corps d'une armée ennemie, à `combat.contact` u plus la demi-largeur de celle-ci : elles se battent (une
 * armée déjà en bataille y entraîne l'autre, dans le camp opposé). Une colonne qui marche, prise sur sa longueur, est
 * coupée (`cutColumn`). Pas pendant la trêve, ni entre royaumes en paix. Une bataille dont aucun camp n'est le sien :
 * l'armée (un tiers) s'arrête et attend qu'elle finisse. Une armée postée (ou arrêtée) au contact d'une bataille où se
 * bat un camp allié le rejoint.
 */
function roadContacts(world: World) {
  if (truceLeft(world) > 0) return;
  const C = CONFIG.routes.combat;
  const hash = new SpatialHash<Army>(200);
  const lines = new Map<number, ReturnType<typeof bodyLine>>();
  for (const b of world.armies.values()) {
    if (b.dead || b.count < 1) continue;
    hash.insert(b, b.x, b.y, bodyLength(b.count) + bodyHalfWidth(b.count) + C.contact);
  }
  const touches = (a: Army, b: Army) => {
    let line = lines.get(b.id);
    if (!line) lines.set(b.id, (line = bodyLine(b)));
    return distToLine(a.x, a.y, line) <= C.contact + bodyHalfWidth(b.count) ? line : null;
  };
  for (const a of world.armies.values()) {
    if (a.dead || a.battle !== null || a.count < 1) continue;
    const posted = a.path.length === 0 && a.target?.t !== 'army';
    // postée (elle ne charge pas, elle peut être chargée) : elle rejoint une bataille de son camp qu'elle touche
    if (lurking(a)) continue; // embusquée : elle guette (`ambushes`)
    if (posted || (a.waitUntil !== undefined && world.tick <= a.waitUntil + 1)) {
      for (const b of hash.query(a.x, a.y, C.contact)) {
        if (b === a || b.dead || b.battle === null) continue;
        const bt = world.battles.get(b.battle);
        const k = !bt ? -1 : allied(world, bt.sides[0].owner, a.owner) ? 0 : allied(world, bt.sides[1].owner, a.owner) ? 1 : -1;
        if (k < 0 || !touches(a, b)) continue;
        joinBattle(world, bt!, k as 0 | 1, a);
        break;
      }
      if (posted || a.battle !== null) continue;
    }
    for (const b of hash.query(a.x, a.y, C.contact)) {
      if (b === a || b.dead || allied(world, a.owner, b.owner) || atPeace(world, a.owner, b.owner)) continue;
      if (lurking(b) && !aims(a, b)) continue; // on passe à côté d'une embuscade sans la voir venir
      const line = touches(a, b);
      if (!line) continue;
      // une bataille où aucun camp n'est le sien : le tiers s'arrête et attend qu'elle finisse
      if (b.battle !== null) {
        const bt = world.battles.get(b.battle);
        if (bt && !bt.sides.some((s) => allied(world, s.owner, a.owner))) { a.waitUntil = world.tick + 1; break; }
      }
      const foe = cutColumn(world, a, b, line) ?? b;
      engage(world, a, foe);
      if (a.battle === null) continue;
      world.stats.interceptions++;
      world.events.push({ e: 'intercept', x: Math.round(a.x), y: Math.round(a.y), by: a.owner, owner: b.owner, count: a.count, target: b.count });
      break;
    }
  }
}

/**
 * Coupe (étape 3, docs/rework-routes.md §4) : `a` touche la colonne `b` qui marche, sur sa longueur (à plus de
 * `combat.cutRows` rangs de sa tête et de sa queue, chaque morceau d'au moins `cutMinMen` hommes). L'avant (`b`)
 * continue vers sa cible ; l'arrière, une nouvelle armée au point de coupe, garde la même route et la même cible, et se
 * bat contre `a` (s'il gagne, il reprend la route). Renvoie l'arrière, ou null si la colonne n'est pas coupée.
 */
function cutColumn(world: World, a: Army, b: Army, line: Vec[]): Army | null {
  const C = CONFIG.routes.combat;
  if (b.battle !== null || b.path.length === 0 || line.length < 2) return null;
  const hit = projectOnLine(a.x, a.y, line);
  const rows = bodyRows(b.count), r = Math.round(hit.along / CONFIG.routes.body.rowGap);
  if (r < C.cutRows || r > rows - 1 - C.cutRows) return null;
  const front = Math.round((b.count * r) / rows), back = b.count - front;
  if (front < C.cutMinMen || back < C.cutMinMen) return null;
  setCount(b, front);
  const rear = spawnArmy(world, b.owner, back, hit.x, hit.y);
  rear.source = b.source;
  rear.target = b.target ? { ...b.target } : null;
  rear.aim = b.aim;
  // le porte-drapeau est en tête : l'arrière est un groupe sans bannière, mais reste l'armée du même bâtiment
  if (b.home !== undefined) { rear.home = b.home; rear.standard = false; }
  if (b.supply) rear.supply = true;
  // jusqu'à la tête de la colonne (là où l'avant est passé), puis la même route
  const ahead: Leg[] = [];
  for (let i = hit.seg - 1; i >= 0; i--) ahead.push({ x: line[i].x, y: line[i].y, k: 'road' });
  rear.path = [...ahead, ...b.path.map((p) => ({ ...p }))];
  rear.trail = [...line.slice(hit.seg).reverse().map((p) => ({ x: p.x, y: p.y })), { x: hit.x, y: hit.y }];
  rear.repathAt = b.repathAt;
  rear.blockSeen = world.blockVersion;
  world.stats.cuts = (world.stats.cuts ?? 0) + 1;
  world.events.push({ e: 'cut', x: Math.round(hit.x), y: Math.round(hit.y), owner: b.owner, by: a.owner, front, rear: back, rearId: rear.id });
  return rear;
}

/** L'armée reste postée là où elle est (rework « routes »). */
function postAt(a: Army) {
  a.path = [];
  a.target = null;
  a.sieging = null;
}

/** Une colonne touche le lieu qu'elle vise. */
function arrive(world: World, a: Army, L: Building) {
  if (!isLieu(L)) { homeward(world, a); return; }
  const bt = lieuBattle(world, L.id);
  // un de ses lieux encerclé : elle n'y entre pas, elle rentre ailleurs (jouabilité 2a)
  if (L.owner === a.owner && L.encircled) {
    world.events.push({ e: 'error', player: a.owner, msg: 'Lieu encerclé : la colonne ne peut pas y entrer, elle rentre' });
    homeward(world, a);
    return;
  }
  // le ban ne renforce pas : devant un de ses lieux (pris en route), il se disperse (jouabilité 2b)
  if (L.owner === a.owner && a.ban) { dissolveBan(world, a); return; }
  // rework « routes » : un village n'a pas de garnison. Le sien : on s'y poste. Neutre (ou ennemi sans fort qui tienne) :
  // pris à l'arrivée, l'armée y reste postée. Ennemi dont le fort tient : pillé, il brûle (docs/rework-routes.md §4).
  const villageRoads = L.kind === 'village' && routesVillages(world);
  if (L.owner === a.owner) badArrival(world, a, 'déjà à soi');
  else if (L.owner !== NEUTRAL && (allied(world, L.owner, a.owner) || atPeace(world, L.owner, a.owner))) badArrival(world, a, 'allié ou en paix');
  else if (villageRoads && L.owner !== NEUTRAL && seatHolds(world, L)) {
    if (a.aim === 'take') badArrival(world, a, 'plus prenable : fort tenu');
    else if ((L.burnUntil ?? -1) > world.tick) badArrival(world, a, 'déjà en feu');
  }
  a.aim = undefined;
  if (villageRoads && L.owner === a.owner) { postAt(a); return; }
  // un de ses lieux : la colonne y entre (renfort), même pendant une bataille
  if (L.owner === a.owner) {
    storeEngine(a, L);
    L.garrison += a.count;
    a.dead = true;
    if (bt) refreshBattle(world, bt);
    return;
  }
  // lieu d'un allié : on l'aide s'il se bat, sinon on rentre
  if (L.owner !== NEUTRAL && allied(world, L.owner, a.owner)) {
    if (bt) joinBattle(world, bt, garrisonSide(bt)!, a); else homeward(world, a);
    return;
  }
  // lieu d'un royaume avec qui l'on a conclu la non-agression en route : on rentre
  if (L.owner !== NEUTRAL && atPeace(world, L.owner, a.owner)) {
    world.events.push({ e: 'error', player: a.owner, msg: `${napMessage(world, L.owner)} : la colonne rentre` });
    homeward(world, a);
    return;
  }
  // lieu passé à un seigneur en route, pendant la trêve : on rentre
  if (L.owner !== NEUTRAL && truceLeft(world) > 0) {
    world.events.push({ e: 'error', player: a.owner, msg: `${truceMessage(world)} : la colonne rentre` });
    homeward(world, a);
    return;
  }
  // château d'un autre seigneur pendant la trêve des châteaux (devenu château, ou pris, en route) : on rentre
  if (L.owner !== a.owner && castleShielded(world, L)) {
    world.events.push({ e: 'error', player: a.owner, msg: `${castleTruceMessage(world)} : la colonne rentre` });
    homeward(world, a);
    return;
  }
  // village d'un autre royaume (pris ou passé à lui en route) : il suit l'influence, on ne le prend pas (`lieux.rally`)
  if (L.owner !== a.owner && followsInfluence(L)) {
    world.events.push({ e: 'error', player: a.owner, msg: `${rallyMessage} : la colonne rentre` });
    if (a.ban) dissolveBan(world, a); else homeward(world, a);
    return;
  }
  if (villageRoads) {
    if (L.owner !== NEUTRAL && seatHolds(world, L)) {
      const s = CONFIG.routes.combat.pillage;
      L.burnUntil = world.tick + Math.round(s * CONFIG.tickRate);
      world.events.push({ e: 'pillaged', id: L.id, x: Math.round(L.x), y: Math.round(L.y), owner: L.owner, by: a.owner, seconds: s });
    } else takeLieu(world, L, a.owner, 0);
    postAt(a);
    return;
  }
  // le ban arrive : il se dispersera `ban.afterArrival` s plus tard au plus
  if (a.ban) a.ban.until = Math.min(a.ban.until, world.tick + Math.round(CONFIG.lieux.ban.afterArrival * CONFIG.tickRate));
  if (bt) {
    const gk = garrisonSide(bt)!, ak = gk === 0 ? 1 : 0;
    // les assaillants sont des nôtres : on rejoint leur camp ; sinon on attend devant le lieu la fin de la bataille
    if (allied(world, bt.sides[ak].owner, a.owner)) { a.sieging = null; engineStrike(world, a, L); joinBattle(world, bt, ak, a); }
    else { a.sieging = L.id; a.path = []; }
    return;
  }
  a.sieging = null;
  engineStrike(world, a, L);
  // lieu vide : pris sans combat
  if (L.garrison < 1) {
    if (a.ban) { world.stats.banTaken++; if (L.kind === 'castle') world.stats.banCastles++; }
    takeLieu(world, L, a.owner, a.count);
    a.dead = true;
    return;
  }
  engageGarrison(world, a, L);
  world.stats.assaults++;
  world.events.push({ e: 'assault', id: L.id, kind: L.kind, x: Math.round(L.x), y: Math.round(L.y), owner: L.owner, by: a.owner, count: a.count });
}
