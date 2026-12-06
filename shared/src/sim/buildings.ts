// Création, destruction et caractéristiques des bâtiments.
import { CONFIG } from '../config';
import type { BuildingKind, PlayerId } from '../types';
import type { ExtraCost } from '../world/nav';
import { distToSegment, forCellsNearSegment, waterDistance } from '../world/terrain';
import { allied, type Building, type World } from './state';

export function maxHpOf(kind: BuildingKind, level: number, wallLen = 0): number {
  if (kind === 'castle') return CONFIG.castle.hp[level];
  if (kind === 'wall') return Math.round(wallLen * CONFIG.wall.hpPerUnit);
  return CONFIG.buildings[kind].hp;
}

export function visionOf(b: { kind: BuildingKind; level: number }): number {
  return b.kind === 'castle' ? CONFIG.castle.vision[b.level] : CONFIG.buildings[b.kind].vision;
}

export function fieldIncome(b: Building): number {
  return CONFIG.economy.fieldIncome * (1 + b.waterBonus);
}

/** Bonus d'un champ selon la distance à l'eau (même formule pour l'aperçu client). */
export function fieldWaterBonusAt(world: Pick<World, 'terrain'>, x: number, y: number): number {
  const e = CONFIG.economy;
  const d = waterDistance(world.terrain, x, y, e.fieldWaterRange);
  return e.fieldWaterBonus * Math.max(0, 1 - d / e.fieldWaterRange);
}

export function createBuilding(world: World, owner: PlayerId, kind: BuildingKind, x: number, y: number, x2 = x, y2 = y): Building {
  const len = Math.hypot(x2 - x, y2 - y);
  const hp = maxHpOf(kind, 0, len);
  const b: Building = {
    id: world.nextId++, owner, kind, x, y, r: CONFIG.buildings[kind].radius, hp, maxHp: hp, level: 0,
    garrison: 0, prodAcc: 0, x2, y2, gate: false, waterBonus: 0, shotAcc: 0, lastHitBy: null, lastHitCount: 0,
  };
  if (kind === 'field') b.waterBonus = fieldWaterBonusAt(world, x, y);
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

export const hasGarrison = (kind: BuildingKind) => kind === 'castle' || kind === 'village';

export function garrisonCap(b: Building): number {
  return b.kind === 'castle' ? CONFIG.castle.garrisonCap[b.level] : CONFIG.village.garrisonCap;
}

export function production(b: Building): number {
  return b.kind === 'castle' ? CONFIG.castle.production[b.level] : b.kind === 'village' ? CONFIG.village.production : 0;
}
