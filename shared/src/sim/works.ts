// Chantiers de la refonte « Lieux, colonnes et châteaux », étape 3 : aménagements des lieux (remparts, caserne, tour de
// guet) et fortins. Tout se paie en hommes : la garnison du lieu pour un aménagement, la colonne qui arrive pour un
// fortin. Pendant le chantier, l'effet n'est pas actif. La tour de guet signale les colonnes ennemies qui approchent.
import { CONFIG } from '../config';
import { NEUTRAL, STRUCTURE_KINDS, type EntityId, type PlayerId, type StructureKind } from '../types';
import type { WorldView } from '../messages';
import { isBuildableTerrain, reachableAt, typeAt, type Terrain } from '../world/terrain';
import { addLieu, homeward, isLieu, lieuBattle } from './lieux';
import { hasTower, maxLevel, slotsFor, STRUCTURES, structureCost } from './structures';
import { truceLeft } from './endgame';
import { allied, type Army, type Building, type World } from './state';
import { markTerritoryDirty, territory, territoryAt } from './territory';

const S = () => CONFIG.lieux.structures;
const F = () => CONFIG.lieux.fortin;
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
  if (b.kind === 'fortin' && b.buildLeft > 0) return 'Fortin en chantier';
  if (kind === 'caserne' && b.kind === 'fortin') return 'Un fortin ne produit rien : pas de caserne';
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
  if (wait > 0) return `Château perdu il y a moins de ${Math.round(R.lostWait / 60)} min : encore ${wait} s`;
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

/** Chantiers (aménagements, fortins, châteaux) et alertes des tours de guet. */
export function stepWorks(world: World, dt: number) {
  for (const b of world.buildings.values()) {
    if (!isLieu(b)) continue;
    if (b.kind === 'fortin' && b.buildLeft > 0) {
      b.buildLeft = Math.max(0, b.buildLeft - dt);
      if (b.buildLeft === 0) {
        markTerritoryDirty(world); // son influence commence
        world.events.push({ e: 'built', id: b.id, kind: 'fortin', level: 1, x: Math.round(b.x), y: Math.round(b.y), owner: b.owner });
      }
    }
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

/** Fortins d'un royaume (chantiers compris) et nombre permis : un pour `fortin.per` lieux (hors fortins). */
export function fortinRoom(world: World, pid: PlayerId): { have: number; max: number } {
  let have = 0, other = 0;
  for (const b of world.buildings.values()) {
    if (b.owner !== pid || !isLieu(b)) continue;
    if (b.kind === 'fortin') have++; else other++;
  }
  // colonnes en route pour bâtir : un fortin par emplacement visé
  const sites: { x: number; y: number }[] = [];
  for (const a of world.armies.values()) {
    if (a.dead || a.owner !== pid || a.target?.t !== 'point') continue;
    const t = a.target;
    if (!sites.some((p) => Math.hypot(p.x - t.x, p.y - t.y) < F().spacing)) sites.push(t);
  }
  return { have: have + sites.length, max: Math.floor(other / F().per) };
}

/**
 * Emplacement d'un fortin : dans son territoire, sur une terre où l'on peut bâtir, à `fortin.spacing` u au moins de
 * tout lieu. `ignore` : colonnes déjà en route vers ce même emplacement (elles ne comptent pas dans la limite).
 */
export function fortinSiteError(world: World, pid: PlayerId, x: number, y: number, room = true): string | null {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return 'Emplacement invalide';
  if (!reachableAt(world.terrain, x, y) || !isBuildableTerrain(typeAt(world.terrain, x, y))) return 'Terrain où l’on ne peut pas bâtir';
  if (territoryAt(territory(world), x, y) !== pid) return 'Un fortin se bâtit dans son territoire';
  for (const b of world.buildings.values()) {
    if (isLieu(b) && Math.hypot(b.x - x, b.y - y) < F().spacing) return `Trop près d’un lieu (${F().spacing} u au moins)`;
  }
  if (room) {
    const r = fortinRoom(world, pid);
    if (r.have >= r.max) return `Un fortin pour ${F().per} lieux : ${r.have} sur ${r.max}`;
  }
  return null;
}

/** `fortinRoom` vu par un joueur (client, bots) : ses fortins, chantiers et emplacements visés compris. */
export function fortinRoomView(view: WorldView): { have: number; max: number } {
  const me = view.me.id;
  let have = 0, other = 0;
  for (const b of view.buildings) {
    if (b.owner !== me || !(b.kind in CONFIG.lieux.kinds)) continue;
    if (b.kind === 'fortin') have++; else other++;
  }
  const sites: { x: number; y: number }[] = [];
  for (const a of view.armies) {
    const t = a.target;
    if (a.owner !== me || t?.t !== 'site') continue;
    if (!sites.some((p) => Math.hypot(p.x - t.x, p.y - t.y) < F().spacing)) sites.push(t);
  }
  return { have: have + sites.length, max: Math.floor(other / F().per) };
}

/** `fortinSiteError` vu par un joueur : mêmes règles, sur sa vue (tous les lieux y sont, le territoire aussi). */
export function fortinSiteErrorView(view: WorldView, terrain: Terrain, x: number, y: number, room = true): string | null {
  if (!reachableAt(terrain, x, y) || !isBuildableTerrain(typeAt(terrain, x, y))) return 'Terrain où l’on ne peut pas bâtir';
  if (!view.territory || territoryAt(view.territory, x, y) !== view.me.id) return 'Un fortin se bâtit dans son territoire';
  if (view.buildings.some((b) => b.kind in CONFIG.lieux.kinds && Math.hypot(b.x - x, b.y - y) < F().spacing)) return `Trop près d’un lieu (${F().spacing} u au moins)`;
  if (room) {
    const r = fortinRoomView(view);
    if (r.have >= r.max) return `Un fortin pour ${F().per} lieux : ${r.have} sur ${r.max}`;
  }
  return null;
}

/**
 * Une colonne arrive sur l'emplacement de son fortin. Avec assez d'hommes, elle le bâtit (le coût est pris sur elle,
 * le reste forme sa garnison) ; les autres colonnes en route vers cet emplacement le renforceront. Avec trop peu
 * d'hommes, elle attend sur place les colonnes qui la rejoignent. Emplacement devenu invalide : elle rentre.
 */
export function arriveSite(world: World, a: Army) {
  if (a.target?.t !== 'point') return;
  const { x, y } = a.target;
  const err = fortinSiteError(world, a.owner, x, y, false);
  if (err) {
    world.events.push({ e: 'error', player: a.owner, msg: `Fortin impossible : ${err} — la colonne rentre` });
    homeward(world, a);
    return;
  }
  if (a.count < F().cost) { a.path = []; return; } // elle attend des renforts
  const r = fortinRoom(world, a.owner);
  if (r.have > r.max) {
    world.events.push({ e: 'error', player: a.owner, msg: `Fortin impossible : un fortin pour ${F().per} lieux — la colonne rentre` });
    homeward(world, a);
    return;
  }
  const f: Building = addLieu(world, a.owner, 'fortin', x, y);
  f.buildLeft = F().buildSeconds;
  f.garrison = a.count - F().cost;
  a.dead = true;
  world.stats.fortins++;
  for (const o of world.armies.values()) {
    if (o.dead || o.owner !== a.owner || o.target?.t !== 'point') continue;
    if (Math.hypot(o.target.x - x, o.target.y - y) < F().spacing) o.target = { t: 'building', id: f.id };
  }
}
