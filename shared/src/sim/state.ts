// État du monde. Aucune dépendance au réseau ni au rendu.
import type { GameEvent, VictoryKind } from '../messages';
import { Rng } from '../rng';
import type { BuildingKind, EntityId, GamePhase, Personality, PlayerId, ResourceKind, TownKind, Vec } from '../types';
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
  /** Villes libres prises. */
  townsTaken: number;
  /** Or rapporté par les caravanes arrivées, et volé aux caravanes des autres. */
  tradeGold: number;
  lootGold: number;
  /** Or livré par les charrettes de grain. */
  grainGold: number;
  /** Or payé pour recruter (soldats entrés dans la réserve) et pour l'entretien ; or perdu au-delà du plafond du
   *  trésor ; soldats désertés faute d'entretien. */
  goldRecruit: number;
  goldUpkeep: number;
  goldOverflow: number;
  soldiersDeserted: number;
  /** Intrusions annoncées (armée sur des terres sans droit de passage). */
  trespasses: number;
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
  /** Royaumes avec qui ce joueur ouvre le commerce (fermé par défaut) ; les caravanes ne circulent qu'entre deux
   *  royaumes qui l'ont ouvert tous les deux. */
  tradeOpen: Set<PlayerId>;
  /** Royaumes à qui ce joueur ouvre ses terres et ses routes (ses alliés par défaut). */
  passage: Set<PlayerId>;
  /** Réserve du royaume : soldats hors carte, envoyés depuis ses châteaux. */
  reserve: number;
  /** Plafond du trésor (selon ses châteaux achevés, mis à jour à chaque tick) : l'or gagné au-delà est perdu. */
  goldCap: number;
  /** Châteaux perdus récemment : pas de nouveau château à moins de `castles.rebuildBan.radius` avant `until` (tick). */
  castleBans: { x: number; y: number; until: number }[];
  /** Dernière alerte « champs pillés » (tick). */
  raidAlertAt: number;
  /** Motif de la zone politique (0 = uni), attribué avec la couleur. */
  pattern: number;
  /** Proposition de pacte (à qui, jusqu'à quand) ; fin de l'étiquette « Traître » après une rupture (tick). */
  traitorUntil: number;
  pactTo: PlayerId | null;
  pactUntil: number;
  /** Dernière annonce de grande armée en marche. */
  lastMarch: number;
  personality: Personality | null;
  /** Emplacement de départ (aperçu du menu) : pendant le placement, le château se déplace à moins de
   *  `placement.moveRadius` de lui (null : placement libre). */
  home: Vec | null;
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
  /** Ville libre (et ce qu'elle devient une fois prise : village, ou château pour une ville riche) : sa sorte, qui
   *  fixe son revenu ; garnison de départ (la garnison d'une ville non prise grossit lentement, voir `towns.growth`). */
  town: TownKind | null;
  garrison0: number;
  /** Château en chantier : secondes de travaux restantes (0 : achevé). Un chantier ne produit rien, ne tire pas et
   *  ne compte pas comme château (ni pour l'élimination, ni pour envoyer des armées). */
  buildLeft: number;
  /** Lieu conquis récemment : ne rapporte que `conquest.consolidation.share` jusqu'à ce tick. */
  consolidUntil: number;
  /** Siège en cours : par qui, secondes accumulées (redescend lentement sans assiégeant actif). */
  /** t : progression en secondes à pleine vitesse (0 → durée de base) ; idle : secondes sans assiégeant ; n : effectif
   *  des assiégeants au dernier tick. */
  siege: { by: PlayerId; t: number; idle: number; n: number } | null;
  /** Dernière alerte de siège envoyée au propriétaire (tick). */
  siegeAlertAt: number;
  /** Lieu capturé : ne produit rien jusqu'à ce tick. */
  /** Champ occupé par une armée ennemie (pillé : ne produit plus tant qu'elle y reste). */
  raidedBy: PlayerId | null;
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
  /** Pertes au feu et en bataille en cours d'accumulation. */
  fireAcc: number;
  lossAcc: number;
  /** Bataille en cours (armée immobilisée). */
  battle: EntityId | null;
  /** Fin de la retraite (tick) : pas de nouvel accrochage avant. */
  retreatUntil: number;
  repathAt: number;
  dead: boolean;
  /** Renfort en route vers une de ses armées : hors limite d'armées, il s'y fond au contact. */
  reinforce: boolean;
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
  nextId: number;
  events: GameEvent[];
  winners: PlayerId[];
  /** Comment la partie s'est terminée. */
  victory: VictoryKind | null;
  /** Routes commerciales et caravanes en chemin. */
  routes: Map<EntityId, Route>;
  caravans: Map<EntityId, Caravan>;
  offers: Offer[];
  /** Dernière annonce d'intrusion par paire « propriétaire>intrus » (tick). */
  trespassAt: Map<string, number>;
  /** Routes émergentes : trace laissée par les passages sur chaque cellule de navigation, cellules devenues routes. */
  traffic: Float32Array;
  roadOn: Uint8Array;
  /** Ressources spéciales (visibles de tous dès le départ). */
  resources: Resource[];
  /** Charrettes de grain en chemin, batailles en cours. */
  carts: Map<EntityId, Cart>;
  battles: Map<EntityId, Battle>;
  /** Incendies et vent. */
  fire: FireState;
  /** Statistiques globales (diagnostic) ; sièges de château commencés, réussis, interrompus (abandonnés). */
  stats: { fires: number; cellsBurnt: number; fireBuildingsDestroyed: number; fireHpDamage: number; fireSoldiersKilled: number; battles: number; battleTicks: number; castleSieges: number; castleSiegesWon: number; castleSiegesLost: number; lootTransferred: number; lootBattles: number; sieges: number; matureRoutesLost: number; matureArrivals: number };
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
  /** Soldats ennemis tués par ce camp (butin de bataille). */
  killed: number;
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

/** Lien commercial entre deux marchés (automatique), parcouru par des caravanes. */
export interface Route {
  id: EntityId;
  a: EntityId;
  b: EntityId;
  path: Vec[];
  /** Longueur cumulée au début de chaque point du trajet. */
  cum: number[];
  length: number;
  nextDeparture: number;
  /** Prochain départ depuis a (0) ou b (1). */
  side: 0 | 1;
  /** Or apporté par chaque caravane à chaque bout ; tick du calcul du trajet. */
  gold: number;
  at: number;
  /** Début de la maturité (tick) : remis à zéro par un pillage, une rupture de pacte ou la guerre. */
  since: number;
}

/** Proposition d'échange commercial ou de droit de passage (les pactes passent par `Player.pactTo`). */
export interface Offer {
  kind: 'trade' | 'passage';
  from: PlayerId;
  to: PlayerId;
  until: number;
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
    nextId: 1,
    events: [],
    winners: [],
    victory: null,
    routes: new Map(),
    caravans: new Map(),
    offers: [],
    trespassAt: new Map(),
    traffic: new Float32Array(nav.road.length),
    roadOn: new Uint8Array(nav.road.length),
    resources: [],
    carts: new Map(),
    battles: new Map(),
    fire: createFire(terrain, nav),
    stats: { fires: 0, cellsBurnt: 0, fireBuildingsDestroyed: 0, fireHpDamage: 0, fireSoldiersKilled: 0, battles: 0, battleTicks: 0, castleSieges: 0, castleSiegesWon: 0, castleSiegesLost: 0, lootTransferred: 0, lootBattles: 0, sieges: 0, matureRoutesLost: 0, matureArrivals: 0 },
  };
}

/** Même camp : soi-même ou allié de pacte. Jamais les neutres. */
export function allied(world: World, a: PlayerId, b: PlayerId): boolean {
  if (a === b) return true;
  return !!world.players.get(a)?.allies.has(b);
}

/** Camp d'un joueur : le plus petit identifiant de son alliance (lui-même s'il n'a pas d'allié). */
export function campOf(world: World, id: PlayerId): PlayerId {
  let k = id;
  for (const o of world.players.get(id)?.allies ?? []) if (o < k) k = o;
  return k;
}

/** Commerce ouvert des deux côtés entre deux royaumes (toujours avec soi-même). */
/** `visitor` a le droit de passage sur les terres de `owner`. */
export function hasPassage(world: World, owner: PlayerId, visitor: PlayerId): boolean {
  return owner === visitor || !!world.players.get(owner)?.passage.has(visitor);
}

export function tradeOpen(world: World, a: PlayerId, b: PlayerId): boolean {
  if (a === b) return true;
  return !!world.players.get(a)?.tradeOpen.has(b) && !!world.players.get(b)?.tradeOpen.has(a);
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
