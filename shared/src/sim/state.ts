// État du monde. Aucune dépendance au réseau ni au rendu.
import type { GameEvent } from '../messages';
import { Rng } from '../rng';
import type { BuildingKind, EntityId, GamePhase, PlayerId, Vec } from '../types';
import { NavGrid } from '../world/nav';
import { generateTerrain, type Terrain } from '../world/terrain';

export interface PlayerStats {
  built: Record<string, number>;
  soldiersProduced: number;
  soldiersKilled: number;
  castleSpot: Vec | null;
}

export interface Player {
  id: PlayerId;
  name: string;
  color: number;
  isBot: boolean;
  alive: boolean;
  gold: number;
  castleId: EntityId | null;
  eliminatedTick: number | null;
  cause: string | null;
  killedBy: PlayerId | null;
  rank: number | null;
  allies: Set<PlayerId>;
  stats: PlayerStats;
}

export interface Building {
  id: EntityId;
  owner: PlayerId;
  kind: BuildingKind;
  x: number;
  y: number;
  r: number;
  hp: number;
  maxHp: number;
  level: number;
  garrison: number;
  prodAcc: number;
  /** Mur : extrémité B (x, y = extrémité A) et option porte. */
  x2: number;
  y2: number;
  gate: boolean;
  /** Champ : bonus de rendement lié à l'eau (0..fieldWaterBonus). */
  waterBonus: number;
  /** Tour : accumulateur de tirs. */
  shotAcc: number;
  lastHitBy: PlayerId | null;
  lastHitCount: number;
}

export type Target =
  | { t: 'point'; x: number; y: number }
  | { t: 'building'; id: EntityId }
  | { t: 'army'; id: EntityId };

export interface Army {
  id: EntityId;
  owner: PlayerId;
  count: number;
  x: number;
  y: number;
  r: number;
  /** Points restants à atteindre. */
  path: Vec[];
  target: Target | null;
  sieging: EntityId | null;
  repathAt: number;
  dead: boolean;
}

export interface World {
  seed: number;
  tick: number;
  phase: GamePhase;
  placementEnds: number;
  rng: Rng;
  terrain: Terrain;
  nav: NavGrid;
  players: Map<PlayerId, Player>;
  buildings: Map<EntityId, Building>;
  armies: Map<EntityId, Army>;
  /** Cellule de navigation → murs qui la couvrent. */
  wallCells: Map<number, EntityId[]>;
  nextId: number;
  events: GameEvent[];
  winners: PlayerId[];
}

export function createWorld(seed: number, terrain = generateTerrain(seed)): World {
  return {
    seed,
    tick: 0,
    phase: 'placement',
    placementEnds: 0,
    rng: new Rng(seed ^ 0xabcdef),
    terrain,
    nav: new NavGrid(terrain),
    players: new Map(),
    buildings: new Map(),
    armies: new Map(),
    wallCells: new Map(),
    nextId: 1,
    events: [],
    winners: [],
  };
}

export function allied(world: World, a: PlayerId, b: PlayerId): boolean {
  return a === b || (world.players.get(a)?.allies.has(b) ?? false);
}

export const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);
