// Chantiers de la refonte « Lieux, colonnes et châteaux », étape 3 : aménagements des lieux (remparts, caserne, tour de
// guet) et nouveaux châteaux. Tout se paie en hommes de la garnison du lieu (le fortin a été retiré : Paul, 2026-12-12).
// Pendant le chantier, l'effet n'est pas actif. La tour de guet signale les colonnes ennemies qui approchent.
import { CONFIG } from '../config';
import { NEUTRAL, STRUCTURE_KINDS, type EntityId, type PlayerId, type StructureKind } from '../types';
import { isLieu, lieuBattle } from './lieux';
import { hasTower, maxLevel, slotsFor, STRUCTURES, structureCost } from './structures';
import { truceLeft } from './endgame';
import { allied, type Building, type World } from './state';
import { markTerritoryDirty } from './territory';

const S = () => CONFIG.lieux.structures;
const NAMES: Record<StructureKind, string> = { remparts: 'Remparts', caserne: 'Caserne', tour: 'Tour de guet' };

/**
 * Aménagement `kind` dans l'emplacement `slot` du lieu `at` : nouveau (il remplace ce qui s'y trouve), ou remparts du
 * niveau suivant à leur place. Le coût est pris dans la garnison ; l'effet n'agit qu'après le chantier.
 */
export function buildStructure(world: World, pid: PlayerId, at: EntityId, slot: number, kind: StructureKind): string | null {
  if (!STRUCTURE_KINDS.includes(kind)) return 'Aménagement inconnu';
  const b = world.buildings.get(at);
  if (!b || b.owner !== pid || !isLieu(b)) return 'Ce lieu n’est pas à vous';
  if (!Number.isInteger(slot) || slot < 0 || slot >= b.structures.length) return 'Emplacement inconnu';
  if (lieuBattle(world, b.id)) return 'Lieu en bataille : ses hommes se battent';
  if (b.structures.some((s, i) => i !== slot && s?.kind === kind)) return `${NAMES[kind]} : déjà dans l’autre emplacement`;
  const cur = b.structures[slot];
  let level = 1, keep = 0;
  if (cur && cur.kind === kind) {
    if (cur.next > 0) return 'Déjà en chantier';
    if (cur.level >= maxLevel(kind)) return 'Niveau maximum';
    level = cur.level + 1;
    keep = cur.level; // les remparts actuels tiennent pendant le chantier du niveau suivant
  }
  const cost = structureCost(kind, level);
  if (b.garrison < cost) return `Pas assez d’hommes : il en faut ${cost}`;
  b.garrison -= cost;
  b.structures[slot] = { kind, level: keep, next: level, left: S().buildSeconds };
  return null;
}

/** Coût d'un nouveau château pour ce royaume : `raise.cost` + `raise.perCastle` par château tenu en plus du premier
 *  + `raise.perLost` par château perdu depuis le début de la partie (D2). */
export function raiseCost(world: World, pid: PlayerId): number {
  const R = CONFIG.lieux.raise;
  let n = 0;
  for (const b of world.buildings.values()) if (b.kind === 'castle' && b.owner === pid) n++;
  return R.cost + R.perCastle * Math.max(0, n - 1) + R.perLost * (world.players.get(pid)?.castlesLost ?? 0);
}

/** Secondes avant de pouvoir élever un château après en avoir perdu un (`raise.lostWait`, D2) ; 0 : possible. */
export function raiseWait(world: World, pid: PlayerId): number {
  const at = world.players.get(pid)?.castleLostAt;
  if (at === undefined) return 0;
  return Math.max(0, Math.ceil((at + CONFIG.lieux.raise.lostWait * CONFIG.tickRate - world.tick) / CONFIG.tickRate));
}

/** Pourquoi ce lieu ne peut pas devenir un château (null : il peut). */
export function raiseError(world: World, pid: PlayerId, b: Building | undefined, cost = raiseCost(world, pid)): string | null {
  const R = CONFIG.lieux.raise;
  if (!b || b.owner !== pid || !isLieu(b)) return 'Ce lieu n’est pas à vous';
  if (!R.kinds.includes(b.kind as never)) return 'Seuls un bourg ou une ville peuvent devenir un château';
  if (truceLeft(world) > 0) return `Après la trêve (encore ${truceLeft(world)} s)`;
  if (b.raise) return 'Château déjà en chantier';
  const wait = raiseWait(world, pid);
  if (wait > 0) return `Château perdu il y a moins de ${R.lostWait} s : encore ${wait} s`;
  if (b.encircled) return 'Lieu encerclé';
  if (lieuBattle(world, b.id)) return 'Lieu en bataille : ses hommes se battent';
  if (b.garrison < cost) return `Pas assez d’hommes : il en faut ${cost}`;
  return null;
}

/** Un bourg ou une ville devient un château (`lieux.raise`) : le coût est pris dans sa garnison, l'effet vient après
 *  le chantier. */
export function raiseCastle(world: World, pid: PlayerId, at: EntityId): string | null {
  const b = world.buildings.get(at), cost = raiseCost(world, pid);
  const err = raiseError(world, pid, b, cost);
  if (err) return err;
  b!.garrison -= cost;
  b!.raise = CONFIG.lieux.raise.buildSeconds;
  world.stats.raised = (world.stats.raised ?? 0) + 1;
  return null;
}

/** Le chantier d'un château s'achève : le lieu devient un château (plafond, production, défense, deux emplacements). */
function finishRaise(world: World, b: Building) {
  b.raise = null;
  b.kind = 'castle';
  b.r = CONFIG.buildings.castle.radius;
  while (b.structures.length < slotsFor('castle')) b.structures.push(null);
  const p = world.players.get(b.owner);
  if (p && p.castleId === null) p.castleId = b.id;
  markTerritoryDirty(world);
  world.events.push({ e: 'built', id: b.id, kind: 'castle', level: 1, x: Math.round(b.x), y: Math.round(b.y), owner: b.owner });
}

/** Chantiers (aménagements, châteaux) et alertes des tours de guet. */
export function stepWorks(world: World, dt: number) {
  for (const b of world.buildings.values()) {
    if (!isLieu(b)) continue;
    if (b.raise) {
      b.raise = Math.max(0, b.raise - dt);
      if (b.raise === 0) finishRaise(world, b);
    }
    for (const s of b.structures) {
      if (!s || s.next === 0) continue;
      s.left = Math.max(0, s.left - dt);
      if (s.left > 0) continue;
      s.level = s.next;
      s.next = 0;
      world.stats.structures[s.kind] = (world.stats.structures[s.kind] ?? 0) + 1;
      world.events.push({ e: 'built', id: b.id, kind: s.kind, level: s.level, x: Math.round(b.x), y: Math.round(b.y), owner: b.owner });
    }
  }
  watchTowers(world);
}

/** Tours de guet : une colonne ennemie qui entre à portée d'alerte d'un lieu est signalée une fois à son maître. */
function watchTowers(world: World) {
  const R = STRUCTURES().tour.alert;
  const towers = [...world.buildings.values()].filter((b) => isLieu(b) && b.owner !== NEUTRAL && hasTower(b));
  if (!towers.length) return;
  for (const a of world.armies.values()) {
    if (a.dead) continue;
    for (const t of towers) {
      if (allied(world, t.owner, a.owner) || Math.hypot(a.x - t.x, a.y - t.y) > R) continue;
      if (a.spotted?.includes(t.id)) continue;
      (a.spotted ??= []).push(t.id);
      world.events.push({ e: 'spotted', id: t.id, kind: t.kind, x: Math.round(t.x), y: Math.round(t.y), owner: t.owner, by: a.owner, count: a.count });
    }
  }
}
