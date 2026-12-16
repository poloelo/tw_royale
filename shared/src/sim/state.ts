// État du monde. Aucune dépendance au réseau ni au rendu.
import type { GameEvent, SpotView, VictoryKind } from '../messages';
import { Rng } from '../rng';
import type { BuildingKind, EntityId, GamePhase, Personality, PlayerId, ResourceKind, StructureKind, TownKind, Vec } from '../types';
import { NavGrid } from '../world/nav';
import type { RoadNet } from '../world/roadNet';
import { generateTerrain, type Terrain } from '../world/terrain';
import type { PositionModKind } from './combat';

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
  /** Pactes de non-agression (refonte) : royaume → tick de fin. */
  naps: Map<PlayerId, number>;
  /** Trahisons (pacte rompu, alliance quittée) : compteur permanent, visible de tous. */
  betrayals: number;
  /** Ban (jouabilité 2b) : tick à partir duquel le prochain est prêt (absent : la fin de la trêve). */
  banAt?: number;
  /** Châteaux achevés pris à ce royaume (D2) et tick de la dernière perte : un nouveau château coûte plus cher, et
   *  aucun ne s'élève pendant `lieux.raise.lostWait` s après une perte. */
  castlesLost?: number;
  castleLostAt?: number;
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
  /** Rework « routes » (étape 3) : tick où ce joueur peut de nouveau brûler un pont (`routes.bridges.playerCooldown`). */
  burnReadyAt?: number;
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

/** Flèche en vol : de (`x0`, `y0`) vers un homme de l'armée `army`, à (`dx`, `dy`) de sa tête au départ ; elle tombe au
 *  tick `land` et tue si `hit`. */
export interface Arrow { from: EntityId; owner: PlayerId; army: EntityId; x0: number; y0: number; dx: number; dy: number; shot: number; land: number; hit: boolean }

export interface Building {
  id: EntityId;
  owner: PlayerId;
  kind: BuildingKind;
  x: number;
  y: number;
  r: number;
  level: number;
  garrison: number;
  /** Champ : fertilité du sol (multiplicateur du grain), ressource spéciale exploitée. */
  fertility: number;
  resource: ResourceKind | null;
  /** Tour : temps écoulé depuis le dernier tir (s), tick de la dernière alerte de passage. */
  shotAcc: number;
  alertAt: number;
  /** Nœud du réseau de routes où se trouve le lieu (rework « routes »). */
  node?: number;
  /** Village (rework « routes ») : le fort ou le château de son seigneur le plus proche par la route, où vont ses recrues. */
  seat?: EntityId;
  /** Rework « routes » (`routes.villageJoin`) : fort ou château le plus proche par la route, quel que soit son maître
   *  (village), et ralliement en cours d'un village neutre au maître de ce fief (`t` : secondes écoulées). */
  fief?: EntityId;
  join?: { to: PlayerId; t: number };
  /** Village pillé (rework « routes ») : il brûle et ne produit rien jusqu'à ce tick. */
  burnUntil?: number;
  /** Recrues d'un village qui attendent la prochaine charrette (rework « routes », étape 3). */
  cartLoad?: number;
  /** Tick du prochain départ de charrette de ce village. */
  cartAt?: number;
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
  /** Lieu : facteur de production tiré de la fertilité du sol (`lieux.fertilityFactor`), fixé à sa création. */
  prodMult: number;
  /** Lieu : ses emplacements d'aménagement (null : vide). */
  structures: (Structure | null)[];
  /** Château : engin de siège (s de chantier restantes, 0 : prêt ; null : aucun). */
  engine: number | null;
  /** Lieu encerclé (jouabilité 2a) : par qui ; null ou absent : libre. */
  encircled?: { by: PlayerId } | null;
  /** Village d'un royaume (`lieux.rally`) : passe à `to` dans `left` s si rien ne change ; null ou absent : il reste. */
  rally?: { to: PlayerId; left: number } | null;
  /** Village d'un royaume : le bourg, la ville ou le château de son maître le plus influent sur lui (null :
   *  aucun ne l'atteint). Le prendre peut faire passer le village. */
  heldBy?: EntityId | null;
  /** Bourg ou ville en train de devenir un château (`lieux.raise`) : secondes de chantier restantes. */
  raise?: number | null;
}

/** Aménagement d'un lieu : `level` actif (0 : pas encore), `next` en chantier (0 : aucun), `left` s de travaux. */
export interface Structure { kind: StructureKind; level: number; next: number; left: number }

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
  /** Pertes en bataille en cours d'accumulation. */
  lossAcc: number;
  /** Bataille en cours (armée immobilisée). */
  battle: EntityId | null;
  /** Fin de la retraite (tick) : pas de nouvel accrochage avant. */
  retreatUntil: number;
  /** Rework « routes » : tiers arrêté devant une bataille qui n'est pas la sienne, jusqu'à ce tick. */
  waitUntil?: number;
  /** Rework « routes » : seuil tiré au sort de la prochaine mort au combat (`combat.randomLoss`). */
  lossAt?: number;
  repathAt: number;
  dead: boolean;
  /** Renfort en route vers une de ses armées : hors limite d'armées, il s'y fond au contact. */
  reinforce: boolean;
  /** Colonne : lieu d'où elle est partie (elle y rentre quand elle n'a plus de cible). `sieging` : lieu devant lequel
   *  elle attend la fin d'une bataille qui n'est pas la sienne. */
  source: EntityId | null;
  /** Colonne : elle emmène un engin de siège. */
  engine?: boolean;
  /** Colonne du ban (jouabilité 2b) : elle se disperse au tick `until`. */
  ban?: { until: number };
  /** Colonne qui ouvre une brèche dans un mur ennemi (`lieux.wall`) : son id, les cases de la brèche ;
   *  `breachAcc` : pertes pas encore comptées. */
  breach?: EntityId | null;
  breachCells?: number[];
  breachAcc?: number;
  /** Colonne arrêtée au pied d'un mur ennemi trop solide pour elle (P1) : le mur, où elle allait, les points de la
   *  brèche, le tick où elle cherche de nouveau un chemin. */
  wallStop?: { wall: EntityId; to: Vec; need: number; at: number } | null;
  /** Rework « routes » : les sommets du trajet derrière la tête (corps du régiment), du plus ancien au plus récent. */
  trail?: Vec[];
  /** Rework « routes » : `world.blockVersion` de son dernier trajet (forts et châteaux qui bloquent la route). */
  blockSeen?: number;
  /** Mesure seulement : ce que l'ordre voulait faire du lieu visé quand il a été donné (prendre ou piller), pour compter
   *  les arrivées sur une cible devenue invalide (`stats.badArrivals`). */
  aim?: 'take' | 'pillage';
  /** Rework « routes » (une armée par bâtiment militaire, Paul 2026-12-15) : le fort ou le château d'où elle est partie
   *  (null : il est tombé, sa bannière est déchirée, elle n'a plus de maison) ; `standard` : elle a le porte-drapeau
   *  (l'arrière d'une colonne coupée n'en a pas, mais compte comme l'armée du même bâtiment). */
  home?: EntityId | null;
  standard?: boolean;
  /** Rework « routes » (embuscade, Paul 2026-12-15, `routes.ambush`) : armée postée au bord de la route près du
   *  carrefour `at`, en (`x`, `y`) ; `ready` : arrivée à sa place, elle guette. */
  ambush?: { x: number; y: number; at: Vec; ready?: boolean } | null;
  /** Rework « routes » (ravitaillement, `routes.supply`) : colonne de renfort vers une de ses armées (sa cible) ; elle
   *  ne prend pas de place d'armée et fusionne avec elle au contact, même en bataille. */
  supply?: boolean;
  /** Ravitaillement : le dernier lieu que visait son armée (si elle y est entrée, le renfort l'y suit). */
  supplyDest?: EntityId;
}

/** Mur de frontière (décision de Paul, 2026-12-12, `lieux.wall`) : des cases de territoire (50 u) le long de sa
 *  frontière d'influence, payées en hommes. Achevé, personne ne le franchit, ni son maître ni ses alliés, et l'influence
 *  des autres royaumes ne passe pas ; une colonne ennemie peut y ouvrir une brèche (`hp` de chaque case), en y laissant
 *  un homme par point. */
export interface Wall {
  id: EntityId;
  owner: PlayerId;
  /** Cases du territoire (index de la grille), dans l'ordre de la pose ; une case percée ou perdue en sort. */
  cells: number[];
  /** Solidité restante de chaque case (même ordre). */
  hp: number[];
  /** Chantier : secondes restantes (sans effet tant qu'il dure). */
  buildLeft: number;
  /** Cellules de navigation bloquées (achevé). */
  nav: number[];
}

export interface World {
  seed: number;
  tick: number;
  phase: GamePhase;
  placementEnds: number;
  /** Emplacements de départ du placement (jouabilité ; vide sans placement). */
  spots: SpotView[];
  /** Fin de la trêve du début (tick). */
  truceEnds: number;
  /** Tick de fin de la trêve des châteaux (`lieux.castleTruce`) : avant, aucun château d'un royaume n'est attaquable. */
  castleTruceEnds: number;
  rng: Rng;
  terrain: Terrain;
  nav: NavGrid;
  /** Réseau de routes (rework « routes et régiments ») ; null : pas de réseau (anciens tests, monde fait à la main). */
  roadNet: RoadNet | null;
  /** Ponts brûlés : arête → tick où il se rouvre (étape 3). */
  burnt: Map<number, number>;
  /** Recharge de chaque pont : arête → tick où l'on peut le brûler de nouveau (`routes.bridges.cooldown`). */
  bridgeCool: Map<number, number>;
  /** Charrettes de recrues (rework « routes », étape 3) : d'un village au fort ou au château de son seigneur. */
  wagons: Map<EntityId, Wagon>;
  /** Flèches en vol (rework « routes », étape 2) : tirées d'un fort ou d'un château vers un homme d'une armée. */
  arrows: Arrow[];
  /** Change quand un fort ou un château change de maître : les armées en marche recalculent leur route. */
  blockVersion: number;
  players: Map<PlayerId, Player>;
  buildings: Map<EntityId, Building>;
  armies: Map<EntityId, Army>;
  /** Murs de frontière ; ceux qui bloquent chaque cellule de navigation ; le mur de chaque case du territoire. */
  walls: Map<EntityId, Wall>;
  wallCells: Map<number, EntityId[]>;
  wallTerr: Map<number, EntityId>;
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
  /** Statistiques globales (diagnostic) ; sièges de château commencés, réussis, interrompus (abandonnés). */
  stats: { battles: number; battleTicks: number; castleSieges: number; castleSiegesWon: number; castleSiegesLost: number; lootTransferred: number; lootBattles: number; sieges: number; matureRoutesLost: number; matureArrivals: number; interceptions: number; assaults: number; structures: Record<string, number>; structuresLost: number; engines: { built: number; launched: number; arrived: number; lost: number }; encircled: number; encircleTaken: number; bans: number; banTaken: number; banCastles: number; raised?: number; kingdomFalls?: number; castlesDemoted?: number; deserted?: number; arrowsShot?: number; arrowKills?: number; cuts?: number; merges?: number; supplies?: number; supplyMen?: number; supplyJoined?: number; supplyLost?: number; supplyInto?: number; multiFront?: number; multiFrontTicks?: number; encircledBattles?: number; frontBattles?: number; maxArmy?: number; ambushes?: number; ambushCharges?: number; ambushCuts?: number; bridgesBurnt?: number; cartsSent?: number; cartsArrived?: number; cartsPillaged?: number; cartMenPillaged?: number; cartsLost?: number; badArrivals?: Record<string, number>; desertedAt?: Record<number, number>; rallied?: number; walls?: { built: number; cells: number; breached: number; razed: number; lost: number; breachMen: number } };
}

export interface Resource { id: EntityId; kind: ResourceKind; x: number; y: number }

/** Charrette : apporte la charge d'un champ au château ou village le plus proche, puis revient à vide. */
/** Charrette de recrues (rework « routes », étape 3, `routes.carts`) : part d'un village vers le fort ou le château de
 *  son seigneur (`dest`) par la route, avec `men` recrues ; une armée ennemie qui la croise la pille. */
export interface Wagon {
  id: EntityId;
  owner: PlayerId;
  from: EntityId;
  dest: EntityId;
  men: number;
  x: number;
  y: number;
  path: (Vec & { k?: 'road' | 'bridge' | 'ford' | 'off' })[];
  /** `world.blockVersion` vue au dernier calcul de sa route. */
  blockSeen: number;
}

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
  /** Effets de position de chaque armée à son entrée en bataille (montagne, gué) : affichés sur la barre d'équilibre. */
  mods: Record<number, PositionModKind[]>;
  garrison: EntityId | null;
  garrisonAcc: number;
  /** Soldats engagés en tout (bilan). */
  engaged: number;
  /** Soldats ennemis tués par ce camp (butin de bataille). */
  killed: number;
  /** Rework « routes », bataille à plusieurs fronts (Paul, 2026-12-15, `routes.combat.fronts`) : les armées de ce camp
   *  groupées par direction d'arrivée (angle en radians, vers d'où elles viennent). Seulement pour le camp qui attaque. */
  fronts?: { angle: number; armies: EntityId[] }[];
}

/** Bataille : chaque camp perd `rate` de force effective par seconde jusqu'à ce que l'un disparaisse. */
export interface Battle {
  id: EntityId;
  x: number;
  y: number;
  sides: [BattleSide, BattleSide];
  rate: number;
  start: number;
  /** Rework « routes » : camp attaqué (au centre de la bataille, réparti entre les fronts de l'autre camp ; 1 par défaut). */
  core?: 0 | 1;
  /** Plus grand nombre de fronts qu'a eus la bataille (mesures). */
  maxFronts?: number;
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
  kind: 'trade' | 'passage' | 'nap';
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

export function createWorld(seed: number, terrain = generateTerrain(seed)): World {
  const nav = new NavGrid(terrain);
  return {
    seed,
    tick: 0,
    phase: 'placement',
    placementEnds: 0,
    spots: [],
    truceEnds: 0,
    castleTruceEnds: 0,
    rng: new Rng(seed ^ 0xabcdef),
    terrain,
    nav,
    roadNet: null,
    burnt: new Map(),
    bridgeCool: new Map(),
    wagons: new Map(),
    arrows: [],
    blockVersion: 0,
    players: new Map(),
    buildings: new Map(),
    armies: new Map(),
    walls: new Map(),
    wallCells: new Map(),
    wallTerr: new Map(),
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
    stats: { battles: 0, battleTicks: 0, castleSieges: 0, castleSiegesWon: 0, castleSiegesLost: 0, lootTransferred: 0, lootBattles: 0, sieges: 0, matureRoutesLost: 0, matureArrivals: 0, interceptions: 0, assaults: 0, structures: {}, structuresLost: 0, engines: { built: 0, launched: 0, arrived: 0, lost: 0 }, encircled: 0, encircleTaken: 0, bans: 0, banTaken: 0, banCastles: 0 },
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
