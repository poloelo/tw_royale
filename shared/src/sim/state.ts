// État du monde. Aucune dépendance au réseau ni au rendu.
import type { GameEvent, VictoryKind } from '../messages';
import { Rng } from '../rng';
import type { BuildingKind, EntityId, GamePhase, Personality, PlayerId, Vec } from '../types';
import { NavGrid } from '../world/nav';
import { CONFIG } from '../config';
import { T, generateTerrain, type Terrain } from '../world/terrain';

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
  /** Cible marquée pour son royaume (levée du ban) : point de ralliement, et `go` quand l'assaut part. */
  mark: { id: EntityId; rx: number; ry: number; go: boolean } | null;
  /** Proposition d'allégeance en attente (à qui, jusqu'à quel tick). */
  fealtyTo: PlayerId | null;
  fealtyUntil: number;
  /** Dernière alerte « vassal attaqué » émise pour ce joueur. */
  lastAttackAlert: number;
  /** Étiquette « Incendiaire » jusqu'à ce tick. */
  arsonUntil: number;
  /** Mercenaires de nouveau disponibles à ce tick. */
  mercsReady: number;
  /** Motif de la zone politique (0 = uni), attribué avec la couleur. */
  pattern: number;
  /** Proposition de pacte de coalition (à qui, jusqu'à quand). */
  pactTo: PlayerId | null;
  pactUntil: number;
  /** Prochain incendie possible (tick). */
  fireReady: number;
  /** Dernière annonce de grande armée en marche. */
  lastMarch: number;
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
  /** Compagnie de mercenaires : disparaît à ce tick, n'entre jamais en garnison. */
  mercUntil: number | null;
  /** Pertes au feu en cours d'accumulation. */
  fireAcc: number;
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
  /** Coalition : royaume leader contre lequel les autres peuvent faire des pactes (null : aucune). */
  coalition: { leader: PlayerId | null; since: number };
  victory: VictoryKind | null;
  /** Mercenaires achetés, pas encore apparus. */
  pendingMercs: PendingMercs[];
  /** Incendies et vent. */
  fire: FireState;
  wind: { dir: number; next: number; changeAt: number; index: number };
  /** Statistiques globales (diagnostic). */
  stats: { fires: number; cellsBurnt: number; fireBuildingsDestroyed: number; fireHpDamage: number; fireSoldiersKilled: number };
  /** Royaume qui tient le centre (Couronne), secondes de tenue cumulées, et s'il est contesté en ce moment. */
  crown: { holder: PlayerId; held: number; contested: boolean } | null;
}

export interface PendingMercs { owner: PlayerId; target: EntityId; count: number; spawnTick: number; x: number; y: number }

/** Grille de feu (cases de CONFIG.fire.cell unités). */
export interface FireState {
  n: number;
  /** Tick de début de combustion (−1 : ne brûle pas). */
  burning: Int32Array;
  /** Incendie auquel appartient la case. */
  fireOf: Int32Array;
  /** Brûlée ou abattue jusqu'à ce tick (ne peut pas brûler avant). */
  bareUntil: Int32Array;
  /** Secondes de contact d'une armée (extinction). */
  douse: Float32Array;
  /** Combustible naturel (forêt), précalculé ; 0 = rien (plaine, eau, route, montagne). */
  forest: Uint8Array;
  /** Coupe-feu naturel : rivière, lac, route dans la case. */
  barrier: Uint8Array;
  fires: Map<number, { owner: PlayerId; cells: number; start: number }>;
  nextFire: number;
  /** Cases en feu (indices), maintenues pour aller vite. */
  active: Set<number>;
}

export function createWorld(seed: number, terrain = generateTerrain(seed)): World {
  const nav = new NavGrid(terrain);
  return {
    seed,
    tick: 0,
    phase: 'placement',
    placementEnds: 0,
    rng: new Rng(seed ^ 0xabcdef),
    terrain,
    nav,
    players: new Map(),
    buildings: new Map(),
    armies: new Map(),
    wallCells: new Map(),
    nextId: 1,
    fieldsDirty: false,
    events: [],
    winners: [],
    victory: null,
    coalition: { leader: null, since: 0 },
    crown: null,
    pendingMercs: [],
    fire: createFire(terrain, nav),
    wind: { dir: 0, next: 0, changeAt: 0, index: 0 },
    stats: { fires: 0, cellsBurnt: 0, fireBuildingsDestroyed: 0, fireHpDamage: 0, fireSoldiersKilled: 0 },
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
  const ka = kingdomOf(world, a), kb = kingdomOf(world, b);
  // les pactes lient les seigneurs : leurs vassaux en profitent
  return ka === kb || pa.allies.has(b) || !!world.players.get(ka)?.allies.has(kb);
}

export const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);

function createFire(terrain: Terrain, nav: NavGrid): FireState {
  const cell = CONFIG.fire.cell, n = Math.ceil(terrain.size / cell), k = cell / terrain.cell;
  const forest = new Uint8Array(n * n), barrier = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      let f = 0, tot = 0, bar = 0;
      for (let y = 0; y < k; y++) {
        for (let x = 0; x < k; x++) {
          const ti = i * k + x, tj = j * k + y;
          if (ti >= terrain.w || tj >= terrain.h) continue;
          const t = terrain.types[tj * terrain.w + ti];
          tot++;
          if (t === T.forest) f++;
          if (t === T.river || t === T.lake || t === T.ford || (nav.road[tj * terrain.w + ti] ?? 1) > 1) bar = 1;
        }
      }
      forest[j * n + i] = tot > 0 && f / tot >= CONFIG.fire.forestShare ? 1 : 0;
      barrier[j * n + i] = bar;
    }
  }
  return {
    n, burning: new Int32Array(n * n).fill(-1), fireOf: new Int32Array(n * n), bareUntil: new Int32Array(n * n),
    douse: new Float32Array(n * n), forest, barrier, fires: new Map(), nextFire: 1, active: new Set(),
  };
}
