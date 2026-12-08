// Règles de construction : terrain, collisions, zone constructible.
// Utilisable côté client (aperçu) avec les bâtiments connus.
import { CONFIG, fieldCost } from '../config';
import { NEUTRAL_KINDS, type BuildingKind, type PlayerId } from '../types';
import { inWorld, isBuildableTerrain, reachableAt, typeAt, type Terrain } from '../world/terrain';
import { territoryCosts } from './passages';
import { computeTerritory, territoryAt, type TerritoryGrid } from './territory';

export interface BuildingShape {
  owner: PlayerId;
  kind: BuildingKind;
  x: number;
  y: number;
  r: number;
  level: number;
}

export interface BuildCtx {
  terrain: Terrain;
  buildings: Iterable<BuildingShape>;
  /** Territoire courant (sinon recalculé à partir des bâtiments). */
  territory?: TerritoryGrid;
  /** Ressources spéciales : seul un champ peut s'y poser. */
  resources?: readonly { x: number; y: number }[];
  /** Châteaux perdus récemment par ce joueur : pas de nouveau château à moins de `castles.rebuildBan.radius`. */
  bans?: readonly { x: number; y: number }[];
}

const GAP = 4;

/** Distance entre la forme d'un bâtiment et un cercle (négative = chevauchement). */
export function shapeCircleGap(b: BuildingShape, x: number, y: number, r: number): number {
  return Math.hypot(b.x - x, b.y - y) - b.r - r;
}

/** Le point est-il dans la zone constructible du joueur (son propre territoire) ? */
export function inBuildZone(ctx: BuildCtx, owner: PlayerId, x: number, y: number): boolean {
  const t = ctx.territory ?? computeTerritory(ctx.buildings, () => true, territoryCosts(ctx.terrain));
  return territoryAt(t, x, y) === owner;
}

/** Prix d'un bâtiment ; `owned` (champs déjà possédés) sert au prix croissant des champs. */
export function buildCost(kind: BuildingKind, owned = 0): number {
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
export function buildCheck(context: BuildCtx, owner: PlayerId, kind: BuildingKind, x: number, y: number): string | null {
  const ctx = { terrain: context.terrain, buildings: [...context.buildings], territory: context.territory }; // un itérateur ne se parcourt qu'une fois
  if (kind !== 'field' && context.resources) {
    for (const r of context.resources) {
      const gap = Math.hypot(r.x - x, r.y - y) - CONFIG.buildings[kind].radius;
      if (gap < CONFIG.buildings.field.radius) return 'Emplacement réservé à une ressource';
    }
  }
  const t = ctx.terrain;
  if (![x, y].every(Number.isFinite)) return 'Position invalide';
  const siteErr = siteCheck(ctx, kind, x, y);
  if (siteErr) return siteErr;
  if (kind === 'castle') {
    if (x < 120 || y < 120 || x > t.size - 120 || y > t.size - 120) return 'Trop près du bord';
    // château supplémentaire : dans sa zone, à distance de ses autres châteaux
    const own = ctx.buildings.filter((b) => b.kind === 'castle' && b.owner === owner);
    if (own.length > 0) {
      if (!inBuildZone(ctx, owner, x, y)) return 'Hors de votre zone constructible';
      if (own.some((b) => Math.hypot(b.x - x, b.y - y) < CONFIG.castles.minDistance)) return 'Trop près de votre château';
      if (context.bans?.some((z) => Math.hypot(z.x - x, z.y - y) < CONFIG.castles.rebuildBan.radius)) return 'Trop près d’un château perdu récemment';
    }
    for (const b of ctx.buildings) {
      if (b.kind === 'castle' && b.owner !== owner && Math.hypot(b.x - x, b.y - y) < CONFIG.placement.minCastleDistance) return 'Trop près d’un autre château';
      if ((NEUTRAL_KINDS as readonly string[]).includes(b.kind) && Math.hypot(b.x - x, b.y - y) < CONFIG.placement.neutralClearance) return 'Trop près d’une ville libre';
    }
    return null;
  }
  if (!inBuildZone(ctx, owner, x, y)) return 'Hors de votre zone constructible';
  if (kind === 'tower') {
    for (const b of ctx.buildings) if (b.kind === 'tower' && b.owner === owner && Math.hypot(b.x - x, b.y - y) < CONFIG.tower.minSpacing) return 'Trop près d’une autre de vos tours';
  }
  return null;
}
