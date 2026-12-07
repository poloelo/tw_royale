// Règles de construction : terrain, collisions, zone constructible.
// Utilisable côté client (aperçu) avec les bâtiments connus.
import { CONFIG, fieldCost } from '../config';
import { NEUTRAL_KINDS, type BuildingKind, type PlayerId } from '../types';
import { distToSegment, inWorld, isBuildableTerrain, reachableAt, typeAt, type Terrain } from '../world/terrain';
import { computeTerritory, territoryAt, type TerritoryGrid } from './territory';

export interface BuildingShape {
  owner: PlayerId;
  kind: BuildingKind;
  x: number;
  y: number;
  r: number;
  x2: number;
  y2: number;
  level: number;
}

export interface BuildCtx {
  terrain: Terrain;
  buildings: Iterable<BuildingShape>;
  /** Territoire courant (sinon recalculé à partir des bâtiments). */
  territory?: TerritoryGrid;
  /** Ressources spéciales : seul un champ peut s'y poser. */
  resources?: readonly { x: number; y: number }[];
}

const GAP = 4;

/** Distance minimale entre deux segments. */
export function segSegDist(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number): number {
  // segments sécants → 0
  const cross = (ox: number, oy: number, px: number, py: number, qx: number, qy: number) => (px - ox) * (qy - oy) - (py - oy) * (qx - ox);
  const d1 = cross(ax, ay, bx, by, cx, cy), d2 = cross(ax, ay, bx, by, dx, dy);
  const d3 = cross(cx, cy, dx, dy, ax, ay), d4 = cross(cx, cy, dx, dy, bx, by);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return 0;
  return Math.min(
    distToSegment(ax, ay, cx, cy, dx, dy), distToSegment(bx, by, cx, cy, dx, dy),
    distToSegment(cx, cy, ax, ay, bx, by), distToSegment(dx, dy, ax, ay, bx, by),
  );
}

/** Distance entre la forme d'un bâtiment et un cercle (négative = chevauchement). */
export function shapeCircleGap(b: BuildingShape, x: number, y: number, r: number): number {
  if (b.kind === 'wall') return distToSegment(x, y, b.x, b.y, b.x2, b.y2) - CONFIG.wall.thickness / 2 - r;
  return Math.hypot(b.x - x, b.y - y) - b.r - r;
}

/** Le point est-il dans la zone constructible du joueur (son propre territoire) ? */
export function inBuildZone(ctx: BuildCtx, owner: PlayerId, x: number, y: number): boolean {
  const t = ctx.territory ?? computeTerritory(ctx.buildings, () => true);
  return territoryAt(t, x, y) === owner;
}

export function wallCost(len: number): number {
  return Math.ceil(len * CONFIG.wall.costPerUnit);
}

/** Prix d'un bâtiment ; `owned` (champs déjà possédés) sert au prix croissant des champs. */
export function buildCost(kind: BuildingKind, x: number, y: number, x2?: number, y2?: number, owned = 0): number {
  if (kind === 'wall') return wallCost(Math.hypot((x2 ?? x) - x, (y2 ?? y) - y));
  if (kind === 'field') return fieldCost(owned);
  return CONFIG.buildings[kind].cost;
}

function terrainOkCircle(t: Terrain, x: number, y: number, r: number): boolean {
  if (!inWorld(t, x - r, y - r) || !inWorld(t, x + r, y + r)) return false;
  if (!isBuildableTerrain(typeAt(t, x, y)) || !reachableAt(t, x, y)) return false;
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    if (!isBuildableTerrain(typeAt(t, x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8))) return false;
  }
  return true;
}

/** Terrain praticable et aucun chevauchement (sans règle de zone). */
export function siteCheck(ctx: { terrain: Terrain; buildings: BuildingShape[] }, kind: BuildingKind, x: number, y: number): string | null {
  const r = CONFIG.buildings[kind].radius;
  if (!terrainOkCircle(ctx.terrain, x, y, r)) return 'Terrain impossible';
  for (const b of ctx.buildings) if (shapeCircleGap(b, x, y, r) < GAP) return 'Chevauche un bâtiment';
  return null;
}

/** Vérifie qu'un bâtiment peut être posé. Renvoie un message d'erreur ou null. */
export function buildCheck(context: BuildCtx, owner: PlayerId, kind: BuildingKind, x: number, y: number, x2 = x, y2 = y): string | null {
  const ctx = { terrain: context.terrain, buildings: [...context.buildings], territory: context.territory }; // un itérateur ne se parcourt qu'une fois
  if (kind !== 'field' && context.resources) {
    for (const r of context.resources) {
      const gap = kind === 'wall' ? distToSegment(r.x, r.y, x, y, x2, y2) - CONFIG.wall.thickness / 2 : Math.hypot(r.x - x, r.y - y) - CONFIG.buildings[kind].radius;
      if (gap < CONFIG.buildings.field.radius) return 'Emplacement réservé à une ressource';
    }
  }
  const t = ctx.terrain;
  if (![x, y, x2, y2].every(Number.isFinite)) return 'Position invalide';
  if (kind === 'wall') {
    const len = Math.hypot(x2 - x, y2 - y);
    if (len < CONFIG.wall.minLength) return 'Mur trop court';
    if (len > CONFIG.wall.maxLength + 0.5) return 'Mur trop long';
    const steps = Math.ceil(len / 8);
    for (let s = 0; s <= steps; s++) {
      const px = x + ((x2 - x) * s) / steps, py = y + ((y2 - y) * s) / steps;
      if (!inWorld(t, px, py) || !isBuildableTerrain(typeAt(t, px, py))) return 'Terrain impossible';
    }
    if (!inBuildZone(ctx, owner, x, y) || !inBuildZone(ctx, owner, x2, y2)) return 'Hors de votre zone constructible';
    const half = CONFIG.wall.thickness / 2;
    for (const b of ctx.buildings) {
      if (b.kind === 'wall') {
        if (b.owner !== owner && segSegDist(x, y, x2, y2, b.x, b.y, b.x2, b.y2) < CONFIG.wall.thickness + GAP) return 'Trop près d’un autre mur';
      } else if (distToSegment(b.x, b.y, x, y, x2, y2) < b.r + half + GAP) return 'Chevauche un bâtiment';
    }
    return null;
  }
  const siteErr = siteCheck(ctx, kind, x, y);
  if (siteErr) return siteErr;
  if (kind === 'castle') {
    if (x < 120 || y < 120 || x > t.size - 120 || y > t.size - 120) return 'Trop près du bord';
    // château supplémentaire : dans sa zone, à distance de ses autres châteaux
    const own = ctx.buildings.filter((b) => b.kind === 'castle' && b.owner === owner);
    if (own.length > 0) {
      if (!inBuildZone(ctx, owner, x, y)) return 'Hors de votre zone constructible';
      if (own.some((b) => Math.hypot(b.x - x, b.y - y) < CONFIG.castles.minDistance)) return 'Trop près de votre château';
    }
    for (const b of ctx.buildings) {
      if (b.kind === 'castle' && b.owner !== owner && Math.hypot(b.x - x, b.y - y) < CONFIG.placement.minCastleDistance) return 'Trop près d’un autre château';
      if ((NEUTRAL_KINDS as readonly string[]).includes(b.kind) && Math.hypot(b.x - x, b.y - y) < CONFIG.placement.neutralClearance) return 'Trop près d’un site neutre';
    }
    return null;
  }
  if (!inBuildZone(ctx, owner, x, y)) return 'Hors de votre zone constructible';
  if (kind === 'tower') {
    for (const b of ctx.buildings) if (b.kind === 'tower' && b.owner === owner && Math.hypot(b.x - x, b.y - y) < CONFIG.tower.minSpacing) return 'Trop près d’une autre de vos tours';
  }
  return null;
}
