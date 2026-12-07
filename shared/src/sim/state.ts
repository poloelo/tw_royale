// État du monde. Aucune dépendance au réseau ni au rendu.
import type { GameEvent, TargetRef, VictoryKind } from '../messages';
import { Rng } from '../rng';
import type { BuildingKind, EntityId, GamePhase, Personality, PlayerId, ResourceKind, Vec } from '../types';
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
  /** Or rapporté par les caravanes arrivées, et volé aux caravanes des autres. */
  tradeGold: number;
  lootGold: number;
  /** Or livré par les charrettes de grain. */
  grainGold: number;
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
  /** Désertion (caisse vide) en cours d'accumulation. */
  desertAcc: number;
  /** S'est rebellé : une nouvelle chute de son château l'élimine. */
  rebelled: boolean;
  /** Cible marquée pour son royaume (levée du ban) : point de ralliement, et `go` quand l'assaut part. */
  mark: { id: EntityId; rx: number; ry: number; go: boolean } | null;
  /** Proposition d'allégeance en attente (à qui, jusqu'à quel tick). */
  fealtyTo: PlayerId | null;
  fealtyUntil: number;
  /** Dernière alerte « vassal attaqué » émise pour ce joueur. */
  lastAttackAlert: number;
  /** Mercenaires de nouveau disponibles à ce tick. */
  mercsReady: number;
  /** Réserve du royaume : hommes mobilisables, hors carte (levés dans un château ou un village). */
  reserve: number;
  /** Motif de la zone politique (0 = uni), attribué avec la couleur. */
  pattern: number;
  /** Proposition de pacte (à qui, jusqu'à quand) ; fin de l'étiquette « Traître » après une rupture (tick). */
  traitorUntil: number;
  /** Proposition de route commerciale à un joueur non allié (son marché b, le mien a). */
  routeOffer: { to: PlayerId; a: EntityId; b: EntityId; length: number; until: number } | null;
  pactTo: PlayerId | null;
  pactUntil: number;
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
  /** Champ : fertilité du sol (multiplicateur du grain), ressource spéciale exploitée. */
  fertility: number;
  resource: ResourceKind | null;
  /** Tour : temps écoulé depuis le dernier tir (s), tick de la dernière alerte de passage. */
  shotAcc: number;
  alertAt: number;
  lastHitBy: PlayerId | null;
  lastHitCount: number;
  /** Champ : tick de construction (pousse), grain stocké (en or, pillable), prochaine charrette possible (tick). */
  builtTick: number;
  grain: number;
  cartReady: number;
  /** Camp neutre : or rapporté par sa prise (0 : valeur par défaut). */
  reward: number;
  /** Levée en cours : soldats restant à sortir, cadence, armée en formation, destination. */
  levy: Levy | null;
}

export interface Levy {
  owner: PlayerId;
  left: number;
  total: number;
  acc: number;
  rate: number;
  army: EntityId | null;
  x: number;
  y: number;
  target: TargetRef | null;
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
  /** Pertes au feu et en bataille en cours d'accumulation. */
  fireAcc: number;
  lossAcc: number;
  /** Bataille en cours (armée immobilisée). */
  battle: EntityId | null;
  /** Fin de la retraite (tick) : pas de nouvel accrochage avant. */
  retreatUntil: number;
  repathAt: number;
  /** Armée en cours de levée dans ce lieu (immobile tant que la levée n'est pas finie). */
  musterAt: EntityId | null;
  dead: boolean;
}

export interface World {
  seed: number;
  tick: number;
  phase: GamePhase;
  placementEnds: number;
  /** Fin de la trêve du début (tick). */
  truceEnds: number;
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
  /** Comment la partie s'est terminée. */
  victory: VictoryKind | null;
  /** Routes commerciales et caravanes en chemin. */
  routes: Map<EntityId, Route>;
  caravans: Map<EntityId, Caravan>;
  /** Nombre de routes qui passent sur chaque cellule de navigation (les armées y vont plus vite). */
  roadCount: Uint16Array;
  /** Routes pavées passant sur chaque cellule (encore plus rapides), et routes de chaque cellule (trafic). */
  pavedCount: Uint16Array;
  cellRoutes: Map<number, EntityId[]>;
  /** Ressources spéciales (visibles de tous dès le départ). */
  resources: Resource[];
  /** Charrettes de grain en chemin, batailles en cours. */
  carts: Map<EntityId, Cart>;
  battles: Map<EntityId, Battle>;
  /** Mercenaires achetés, pas encore apparus. */
  pendingMercs: PendingMercs[];
  /** Incendies et vent. */
  fire: FireState;
  /** Statistiques globales (diagnostic). */
  stats: { fires: number; cellsBurnt: number; fireBuildingsDestroyed: number; fireHpDamage: number; fireSoldiersKilled: number; deserted: number; battles: number; battleTicks: number };
}

export interface Resource { id: EntityId; kind: ResourceKind; x: number; y: number }

/** Charrette : apporte la charge d'un champ au château ou village le plus proche, puis revient à vide. */
export interface Cart {
  id: EntityId;
  field: EntityId;
  owner: PlayerId;
  dest: EntityId;
  path: Vec[];
  cum: number[];
  length: number;
  dist: number;
  load: number;
  back: boolean;
  x: number;
  y: number;
}

/** Un camp d'une bataille : armées (et garnison) alliées entre elles ; multiplicateur défensif de chaque armée. */
export interface BattleSide {
  owner: PlayerId;
  armies: EntityId[];
  mult: Record<number, number>;
  garrison: EntityId | null;
  garrisonAcc: number;
  /** Soldats engagés en tout (bilan). */
  engaged: number;
}

/** Bataille : chaque camp perd `rate` de force effective par seconde jusqu'à ce que l'un disparaisse. */
export interface Battle {
  id: EntityId;
  x: number;
  y: number;
  sides: [BattleSide, BattleSide];
  rate: number;
  start: number;
}

/** Route entre deux bâtiments : entre deux marchés (convois de marchandises) ou simple. */
export interface Route {
  id: EntityId;
  kind: 'trade' | 'road';
  a: EntityId;
  b: EntityId;
  path: Vec[];
  /** Longueur cumulée au début de chaque point du trajet. */
  cum: number[];
  length: number;
  nextDeparture: number;
  /** Prochain départ depuis a (0) ou b (1). */
  side: 0 | 1;
  /** Cellules de navigation accélérées par la route. */
  cells: number[];
  /** Or apporté par chaque caravane, qui l'a payée. */
  gold: number;
  by: PlayerId;
  /** Passages de convois (1 = un parcours complet) ; au-delà d'un seuil, la route est pavée. */
  traffic: number;
  paved: boolean;
}

export interface Caravan {
  id: EntityId;
  route: EntityId;
  /** Partie de a (0) ou de b (1) ; distance parcourue sur le trajet. */
  from: 0 | 1;
  dist: number;
  x: number;
  y: number;
  owner: PlayerId;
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
    truceEnds: 0,
    rng: new Rng(seed ^ 0xabcdef),
    terrain,
    nav,
    players: new Map(),
    buildings: new Map(),
    armies: new Map(),
    wallCells: new Map(),
    nextId: 1,
    events: [],
    winners: [],
    victory: null,
    routes: new Map(),
    caravans: new Map(),
    roadCount: new Uint16Array(nav.road.length),
    pavedCount: new Uint16Array(nav.road.length),
    cellRoutes: new Map(),
    resources: [],
    carts: new Map(),
    battles: new Map(),
    pendingMercs: [],
    fire: createFire(terrain, nav),
    stats: { fires: 0, cellsBurnt: 0, fireBuildingsDestroyed: 0, fireHpDamage: 0, fireSoldiersKilled: 0, deserted: 0, battles: 0, battleTicks: 0 },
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
