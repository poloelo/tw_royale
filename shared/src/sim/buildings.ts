// Création, destruction et caractéristiques des bâtiments.
import { CONFIG } from '../config';
import { NEUTRAL, type BuildingKind, type PlayerId } from '../types';
import type { ExtraCost } from '../world/nav';
import { distToSegment, fertilityAt, forCellsNearSegment } from '../world/terrain';
import { allied, type Building, type Resource, type World } from './state';
import { markTerritoryDirty, territory, territoryAt } from './territory';

export function maxHpOf(kind: BuildingKind, level: number, wallLen = 0): number {
  if (kind === 'castle') return CONFIG.castle.hp[level];
  if (kind === 'wall') return Math.round(wallLen * CONFIG.wall.hpPerUnit);
  return CONFIG.buildings[kind].hp;
}

export function visionOf(b: { kind: BuildingKind; level: number }): number {
  return b.kind === 'castle' ? CONFIG.castle.vision[b.level] : CONFIG.buildings[b.kind].vision;
}

/** Grain potentiel d'un champ par seconde (fertilité, ou filon d'or), sans tenir compte de la pousse.
 *  Pêcherie : revenu continu (pas de grain) ; pâturage : aucun or. */
export function fieldYield(b: Pick<Building, 'fertility' | 'resource'>): number {
  if (b.resource === 'gold') return CONFIG.resources.gold.yield;
  if (b.resource === 'fish' || b.resource === 'pasture') return 0;
  return CONFIG.economy.fieldIncome * b.fertility;
}

/** Ressource spéciale libre à portée d'un point (un champ posé là l'exploite). */
export function resourceAt(world: Pick<World, 'resources'>, x: number, y: number, buildings?: Iterable<{ kind: string; x: number; y: number }>): Resource | null {
  const snap = CONFIG.resources.snap;
  for (const r of world.resources) {
    if (Math.hypot(r.x - x, r.y - y) > snap) continue;
    if (buildings) for (const b of buildings) if (b.kind === 'field' && Math.hypot(b.x - r.x, b.y - r.y) <= snap) return null;
    return r;
  }
  return null;
}

/** Le champ est-il dans sa zone (ou une zone alliée) ? Sinon il ne produit rien. */
export function fieldSupplied(world: World, b: Building): boolean {
  const o = territoryAt(territory(world), b.x, b.y);
  return o !== null && allied(world, o, b.owner);
}

export function fieldGrown(b: Building, tick: number): boolean {
  return tick - b.builtTick >= CONFIG.economy.fieldGrowTime * CONFIG.tickRate;
}

export function fieldIncome(b: Building, tick: number): number {
  return fieldGrown(b, tick) ? fieldYield(b) : 0;
}

/** Revenu continu d'une pêcherie mûre. */
export function fisheryIncome(b: Building, tick: number): number {
  return b.resource === 'fish' && fieldGrown(b, tick) ? CONFIG.resources.fish.income : 0;
}

/** Nombre de bâtiments d'un type possédés (prix croissant des champs et des tours). */
export function countOwned(world: World, owner: PlayerId, kind: BuildingKind): number {
  let n = 0;
  for (const b of world.buildings.values()) if (b.owner === owner && b.kind === kind) n++;
  return n;
}
export const fieldsOwned = (world: World, owner: PlayerId) => countOwned(world, owner, 'field');


export function createBuilding(world: World, owner: PlayerId, kind: BuildingKind, x: number, y: number, x2 = x, y2 = y): Building {
  const len = Math.hypot(x2 - x, y2 - y);
  const hp = maxHpOf(kind, 0, len);
  const b: Building = {
    id: world.nextId++, owner, kind, x, y, r: CONFIG.buildings[kind].radius, hp, maxHp: hp, level: 0,
    garrison: 0, prodAcc: 0, x2, y2, gate: false, fertility: 1, resource: null, shotAcc: 0, alertAt: -1e9, reward: 0, lastHitBy: null, lastHitCount: 0,
    builtTick: world.tick, grain: 0, cartReady: 0,
  };
  if (kind === 'field') {
    b.fertility = fertilityAt(world.terrain, x, y);
    const res = resourceAt(world, x, y, world.buildings.values());
    if (res) b.resource = res.kind;
  }
  markTerritoryDirty(world);
  if (kind === 'wall') rasterizeWall(world, b, true);
  world.buildings.set(b.id, b);
  const p = world.players.get(owner);
  if (p) p.stats.built[kind] = (p.stats.built[kind] ?? 0) + 1;
  return b;
}

function rasterizeWall(world: World, b: Building, add: boolean) {
  const r = CONFIG.wall.thickness / 2 + world.terrain.cell * 0.7;
  forCellsNearSegment(world.terrain, b.x, b.y, b.x2, b.y2, r, (idx) => {
    const list = world.wallCells.get(idx) ?? [];
    const next = add ? [...list, b.id] : list.filter((id) => id !== b.id);
    if (next.length) world.wallCells.set(idx, next); else world.wallCells.delete(idx);
  });
}

export function removeBuilding(world: World, b: Building, by: PlayerId | null) {
  if (b.kind === 'wall') rasterizeWall(world, b, false);
  world.buildings.delete(b.id);
  markTerritoryDirty(world);
  world.events.push({ e: 'destroyed', x: b.x, y: b.y, kind: b.kind, owner: b.owner, by });
}

/** Un mur bloque-t-il cette armée ? 'pass' (porte alliée), 'block' (mur allié), 'siege' (mur ennemi). */
export function wallRelation(world: World, wall: Building, owner: PlayerId): 'pass' | 'block' | 'siege' {
  if (!allied(world, wall.owner, owner)) return 'siege';
  return wall.gate ? 'pass' : 'block';
}

/** Coût supplémentaire de pathfinding pour une armée : murs alliés infranchissables, murs ennemis à assiéger. */
export function armyExtraCost(world: World, owner: PlayerId): ExtraCost {
  return (idx) => {
    const ids = world.wallCells.get(idx);
    if (!ids) return 0;
    let extra = 0;
    for (const id of ids) {
      const w = world.buildings.get(id);
      if (!w) continue;
      const rel = wallRelation(world, w, owner);
      if (rel === 'block') return Infinity;
      if (rel === 'siege') extra = CONFIG.wall.siegePathCost;
    }
    return extra;
  };
}

/** Premier mur qui bloque physiquement une armée de rayon r au point (x, y). */
export function blockingWall(world: World, owner: PlayerId, x: number, y: number, r: number): Building | null {
  const t = world.terrain;
  const ci = Math.floor(x / t.cell), cj = Math.floor(y / t.cell);
  for (let j = cj - 1; j <= cj + 1; j++) {
    for (let i = ci - 1; i <= ci + 1; i++) {
      if (i < 0 || j < 0 || i >= t.w || j >= t.h) continue;
      const ids = world.wallCells.get(j * t.w + i);
      if (!ids) continue;
      for (const id of ids) {
        const w = world.buildings.get(id);
        if (!w || wallRelation(world, w, owner) === 'pass') continue;
        if (distToSegment(x, y, w.x, w.y, w.x2, w.y2) < CONFIG.wall.thickness / 2 + r * 0.35) return w;
      }
    }
  }
  return null;
}

const GARRISON_KINDS = new Set<BuildingKind>(['castle', 'village', 'camp', 'hamlet', 'mine', 'city']);
export const hasGarrison = (kind: BuildingKind) => GARRISON_KINDS.has(kind);
/** Garnisons d'où un joueur peut envoyer des armées. */
export const canSendFrom = (kind: BuildingKind) => kind !== 'camp' && GARRISON_KINDS.has(kind);

export function garrisonCap(b: Building): number {
  const n = CONFIG.neutrals;
  switch (b.kind) {
    case 'castle': return CONFIG.castle.garrisonCap[b.level];
    case 'village': return CONFIG.village.garrisonCap;
    case 'hamlet': return n.hamlet.garrisonCap;
    case 'mine': return n.mine.garrisonCap;
    case 'city': return n.city.garrisonCap;
    default: return 0;
  }
}

export function production(b: Building): number {
  if (b.owner === NEUTRAL) return 0;
  if (b.kind === 'castle') return CONFIG.castle.production[b.level];
  if (b.kind === 'village') return CONFIG.village.production;
  if (b.kind === 'city') return CONFIG.neutrals.city.production;
  return 0;
}

/** Bonus défensif propre à une garnison. */
export function garrisonDefense(b: Building): number {
  const n = CONFIG.neutrals;
  if (b.owner === NEUTRAL) return n.defense;
  switch (b.kind) {
    case 'castle': return CONFIG.castle.defense[b.level];
    case 'village': return CONFIG.village.defense;
    case 'hamlet': return n.hamlet.defense;
    case 'mine': return n.mine.defense;
    case 'city': return n.city.defense;
    default: return 1;
  }
}

/** Revenu continu d'un site neutre conquis. */
export function holdingIncome(b: Building): number {
  if (b.owner === NEUTRAL) return 0;
  const n = CONFIG.neutrals;
  return b.kind === 'hamlet' ? n.hamlet.income : b.kind === 'mine' ? n.mine.income : b.kind === 'city' ? n.city.income : 0;
}
