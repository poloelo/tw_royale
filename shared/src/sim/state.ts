// État du monde. Aucune dépendance au réseau ni au rendu.
import type { GameEvent } from '../messages';
import { Rng } from '../rng';
import type { BuildingKind, EntityId, GamePhase, Personality, PlayerId, Vec } from '../types';
import { NavGrid } from '../world/nav';
import { generateTerrain, type Terrain } from '../world/terrain';

export interface PlayerStats {
  built: Record<string, number>;
  soldiersProduced: number;
  soldiersKilled: number;
  castleSpot: Vec | null;
  /** Tick de la première chute du château (null si jamais tombé). */
  firstFallTick: number | null;
  goldEarned: number;
  castlesTaken: number;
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
  /** Seigneur (si vassal). */
  overlord: PlayerId | null;
  vassalSince: number | null;
  /** Nombre de chutes du château (2e chute = élimination). */
  falls: number;
  /** S'est rebellé : une nouvelle chute de son château l'élimine. */
  rebelled: boolean;
  /** Cible marquée pour son royaume (coordination seigneur / vassaux). */
  mark: EntityId | null;
  personality: Personality | null;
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
  /** Champ : tick de construction (pousse), or produit récemment (pillable), nombre de champs voisins. */
  builtTick: number;
  recent: number;
  competitors: number;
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
  /** Tick du début du siège en cours (engins de siège). */
  siegeSince: number | null;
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
  /** Les voisinages de champs sont à recalculer. */
  fieldsDirty: boolean;
  events: GameEvent[];
  winners: PlayerId[];
  /** Comment la partie s'est terminée. */
  victory: 'kingdom' | 'crown' | 'score' | null;
  /** Royaume qui tient le centre (Couronne), secondes de tenue cumulées, et s'il est contesté en ce moment. */
  crown: { holder: PlayerId; held: number; contested: boolean } | null;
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
    fieldsDirty: false,
    events: [],
    winners: [],
    victory: null,
    crown: null,
  };
}

/** Royaume d'un joueur : son seigneur s'il est vassal, sinon lui-même. */
export function kingdomOf(world: World, id: PlayerId): PlayerId {
  return world.players.get(id)?.overlord ?? id;
}

/** Même camp : soi-même, allié de pacte, ou même royaume (seigneur et vassaux). Jamais les neutres. */
export function allied(world: World, a: PlayerId, b: PlayerId): boolean {
  if (a === b) return true;
  const pa = world.players.get(a), pb = world.players.get(b);
  if (!pa || !pb) return false;
  return pa.allies.has(b) || kingdomOf(world, a) === kingdomOf(world, b);
}

export const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);
