// Messages échangés entre la simulation (serveur / hôte local) et les clients.
import type { BuildableKind, BuildingKind, EntityId, GamePhase, Personality, PlayerId, ResourceKind, Vec } from './types';
import type { TerritoryGrid } from './sim/territory';

// ---- Commandes (client → serveur) -----------------------------------------

export type TargetRef = { t: 'building' | 'army'; id: EntityId };

export type Command =
  | { t: 'placeCastle'; x: number; y: number }
  | { t: 'build'; kind: BuildableKind; x: number; y: number; x2?: number; y2?: number }
  | { t: 'upgrade'; id: EntityId }
  | { t: 'gate'; id: EntityId }
  | { t: 'demolish'; id: EntityId }
  /** Crée une armée depuis une garnison (château ou village). */
  | { t: 'send'; from: EntityId; count: number; x: number; y: number; target?: TargetRef }
  | { t: 'move'; army: EntityId; x: number; y: number; target?: TargetRef }
  | { t: 'split'; army: EntityId }
  | { t: 'recall'; army: EntityId }
  | { t: 'hold'; army: EntityId }
  /** Le vassal se libère de son seigneur. */
  | { t: 'rebel' }
  /** Levée du ban : marque une cible pour son royaume avec un point de ralliement ; `go` lance l'assaut ; null efface. */
  | { t: 'mark'; id: EntityId | null; rx?: number; ry?: number; go?: boolean }
  /** Propose son allégeance à un joueur (null retire la proposition). */
  | { t: 'fealty'; to: PlayerId | null }
  /** Accepte l'allégeance proposée par un joueur. */
  | { t: 'acceptFealty'; from: PlayerId }
  /** Pacte (null : retirer la proposition) ; rompre ses pactes vaut l'étiquette « Traître ». */
  | { t: 'pact'; to: PlayerId | null }
  | { t: 'acceptPact'; from: PlayerId }
  | { t: 'breakPact' }
  /** Commerce : route de l'un de ses marchés vers un autre (proposition si le propriétaire n'est pas allié). */
  | { t: 'route'; from: EntityId; to: EntityId }
  | { t: 'acceptRoute'; from: PlayerId }
  | { t: 'deleteRoute'; id: EntityId }
  /** Engage des mercenaires contre un bâtiment ennemi (effectif selon l'or payé). */
  | { t: 'mercs'; target: EntityId; gold: number }
  /** L'armée allume un feu sur sa position (forêt, champ ou bâtiment). */
  | { t: 'ignite'; army: EntityId }
  /** L'armée abat la forêt autour d'elle (coupe-feu) et éteint ce qui y brûle. */
  | { t: 'firebreak'; army: EntityId };

// ---- Événements ------------------------------------------------------------

export interface Side { owner: PlayerId; count: number }

export type GameEvent =
  /** Fin d'une bataille : bilan (soldats engagés de chaque camp, survivants). */
  | { e: 'combat'; x: number; y: number; a: Side; b: Side; winner: PlayerId | null; left: number }
  | { e: 'destroyed'; x: number; y: number; kind: BuildingKind; owner: PlayerId; by: PlayerId | null }
  | { e: 'captured'; x: number; y: number; id: EntityId; from: PlayerId; by: PlayerId }
  | { e: 'shot'; x: number; y: number; tx: number; ty: number; owner: PlayerId }
  | { e: 'raided'; x: number; y: number; owner: PlayerId; by: PlayerId; gold: number }
  | { e: 'neutralTaken'; x: number; y: number; kind: BuildingKind; by: PlayerId; gold: number }
  | { e: 'conquered'; x: number; y: number; loser: PlayerId; by: PlayerId; gold: number; soldiers: number; buildings: number; vassals: PlayerId[] }
  | { e: 'rebellion'; player: PlayerId; lord: PlayerId }
  | { e: 'eliminated'; player: PlayerId; by: PlayerId | null; cause: string }
  | { e: 'victory'; players: PlayerId[]; how: VictoryKind }
  | { e: 'fealtyOffer'; from: PlayerId; to: PlayerId }
  /** Un royaume devient dominant (on) ou cesse de l'être. */
  | { e: 'dominant'; lord: PlayerId; on: boolean }
  | { e: 'pactBroken'; player: PlayerId }
  | { e: 'route'; id: EntityId; a: PlayerId; b: PlayerId; length: number; road?: boolean }
  /** Charrette de grain interceptée (cargaison volée). */
  | { e: 'cartLooted'; x: number; y: number; by: PlayerId; owner: PlayerId; gold: number }
  | { e: 'routeOffer'; from: PlayerId; to: PlayerId; length: number; gold: number }
  | { e: 'routeCut'; id: EntityId; cut: boolean; a: PlayerId; b: PlayerId }
  | { e: 'caravanLooted'; x: number; y: number; by: PlayerId; owner: PlayerId; gold: number }
  | { e: 'pactOffer'; from: PlayerId; to: PlayerId }
  | { e: 'pact'; a: PlayerId; b: PlayerId }
  /** Allégeance volontaire acceptée. */
  | { e: 'fealty'; vassal: PlayerId; lord: PlayerId }
  | { e: 'vassalAttacked'; vassal: PlayerId; lord: PlayerId; by: PlayerId; x: number; y: number }
  /** Une grande armée se met en marche (visible de tous). */
  | { e: 'march'; owner: PlayerId; count: number; x: number; y: number; tx: number; ty: number }
  /** Mercenaires engagés : alerte avec compte à rebours (arrivée estimée, en s) pour la cible. */
  | { e: 'mercs'; by: PlayerId; owner: PlayerId; target: EntityId; x: number; y: number; count: number; eta: number }
  | { e: 'mercsLeft'; owner: PlayerId; x: number; y: number }
  | { e: 'fire'; by: PlayerId; x: number; y: number }
  /** Tour de guet : une troupe ennemie passe en vue (journal du propriétaire). */
  | { e: 'towerAlert'; owner: PlayerId; by: PlayerId; count: number; x: number; y: number; tower: EntityId }
  | { e: 'error'; player: PlayerId; msg: string };

// ---- Vue envoyée à un joueur (déjà filtrée par le brouillard) ------------

export interface BuildingView {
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
  gate: boolean;
  x2: number;
  y2: number;
  /** Or/s produit (champs du joueur uniquement). */
  income: number;
  /** Champ : avancement de la pousse (0..1, 1 = productif). */
  growth: number;
  /** Champ : fertilité du sol, ressource spéciale exploitée ; grain stocké et ravitaillement (champs du joueur). */
  fertility?: number;
  resource?: ResourceKind;
  grain?: number;
  supplied?: boolean;
  /** Château hors de vue (toujours visible) : garnison et PV inconnus (garrison = -1). */
  stale?: boolean;
}

export interface ArmyView {
  id: EntityId;
  owner: PlayerId;
  count: number;
  x: number;
  y: number;
  r: number;
  holding: boolean;
  sieging: EntityId | null;
  /** Engins de siège : effet de 0 à 1 (le bonus défensif de la garnison assiégée est ignoré d'autant). */
  assault?: number;
  /** Trajet restant (armées du joueur uniquement). */
  path?: Vec[];
  /** Compagnie de mercenaires. */
  merc?: boolean;
  /** Vue de loin : effectif arrondi par tranches, position seulement. */
  approx?: boolean;
  /** Engagée dans une bataille (immobilisée). */
  battle?: EntityId;
  /** Hors ravitaillement (hors de sa zone et hors route) : perd des soldats. */
  attrition?: boolean;
}

/** Charrette de grain (vue si dans la vision). */
export interface CartView {
  id: EntityId;
  owner: PlayerId;
  x: number;
  y: number;
  /** Chargée (à l'aller) ou à vide (retour). */
  loaded: boolean;
}

/** Bataille en cours : effectifs actuels et engagés de chaque camp. */
export interface BattleView {
  id: EntityId;
  x: number;
  y: number;
  a: { owner: PlayerId; count: number; engaged: number };
  b: { owner: PlayerId; count: number; engaged: number };
  /** Secondes écoulées. */
  since: number;
}

/** Ressource spéciale (visible de tous dès le départ). */
export interface ResourceView {
  id: EntityId;
  kind: ResourceKind;
  x: number;
  y: number;
}

/** Grande armée en marche, signalée à tous même dans le brouillard (effectif arrondi). */
/** Route commerciale (visible de tous). */
export interface RouteView {
  id: EntityId;
  /** Commerciale (caravanes) ou simple (charrettes, armées). */
  kind: 'trade' | 'road';
  a: EntityId;
  b: EntityId;
  ownerA: PlayerId;
  ownerB: PlayerId;
  path: { x: number; y: number }[];
  length: number;
  /** Coupée par une armée ennemie arrêtée dessus. */
  cut: boolean;
  /** Or apporté par chaque caravane, à chaque bout. */
  gold: number;
  /** Route proche (sûre, peu rentable) ou lointaine. */
  near: boolean;
}

/** Caravane en chemin (visible de tous). */
export interface CaravanView {
  id: EntityId;
  route: EntityId;
  owner: PlayerId;
  x: number;
  y: number;
}

export interface MarchView {
  id: EntityId;
  owner: PlayerId;
  count: number;
  x: number;
  y: number;
  tx: number;
  ty: number;
}

export interface PlayerView {
  id: PlayerId;
  name: string;
  color: number;
  /** Motif de la zone politique (0 = uni). */
  pattern: number;
  alive: boolean;
  isBot: boolean;
  rank: number | null;
  allies: PlayerId[];
  overlord: PlayerId | null;
  /** Personnalité (bots, pour l'étiquette de débogage). */
  personality: Personality | null;
  /** Cible marquée et point de ralliement (visible seulement des membres du même royaume). */
  mark: { id: EntityId; x: number; y: number; rx: number; ry: number; go: boolean } | null;
  /** À qui ce joueur propose un pacte (visible du destinataire et de lui-même). */
  pactTo: PlayerId | null;
  /** Route proposée par ce joueur (visible du destinataire et de lui-même) : son marché a vers le marché b. */
  routeOffer: { to: PlayerId; a: EntityId; b: EntityId; length: number; cost: number; gold: number } | null;
  /** À qui ce joueur propose son allégeance (visible du destinataire et de lui-même). */
  fealtyTo: PlayerId | null;
  /** Étiquette « Incendiaire » (visible de tous). */
  arsonist: boolean;
  /** S'est rebellé contre son seigneur, ou a rompu un pacte récemment (étiquette « Traître »). */
  traitor: boolean;
  /** Puissance estimée (soldats + revenu + vassaux), arrondie sauf pour soi. */
  power: number;
}

export interface IncomeView {
  castle: number;
  fields: number;
  holdings: number;
  tributeIn: number;
  tributeOut: number;
  /** Revenu moyen du commerce (or apporté par les caravanes). */
  trade: number;
  upkeep: number;
}

export interface MeView {
  id: PlayerId;
  gold: number;
  /** Revenu net par seconde et son détail. */
  income: number;
  breakdown: IncomeView;
  /** Prix du prochain champ. */
  fieldCost: number;
  /** Prix de la prochaine tour (croît avec le nombre de tours possédées). */
  towerCost: number;
  overlord: PlayerId | null;
  falls: number;
  alive: boolean;
  castleId: EntityId | null;
  soldiers: number;
  /** Répartition : soldats en garnison / en armées. */
  garrisoned: number;
  inArmies: number;
  rank: number | null;
  cause: string | null;
  survivedTicks: number;
}

export interface WorldView {
  tick: number;
  phase: GamePhase;
  /** Ticks restants pour placer son château. */
  placementLeft: number;
  me: MeView;
  players: PlayerView[];
  buildings: BuildingView[];
  armies: ArmyView[];
  /** Grandes armées en marche (flèches visibles de tous). */
  marches: MarchView[];
  routes: RouteView[];
  caravans: CaravanView[];
  carts: CartView[];
  battles: BattleView[];
  resources: ResourceView[];
  /** Territoire de chaque royaume (grille partagée, ne pas modifier). */
  territory: TerritoryGrid;
  events: GameEvent[];
  winners: PlayerId[];
  /** Royaumes indépendants restants. */
  kingdoms: number;
  /** Couronne : royaume qui tient le centre et depuis combien de secondes (active à partir de sa minute). */
  victory: VictoryKind | null;
  /** Membres du plus grand royaume et seuil de domination. */
  domination: { lord: PlayerId | null; members: number; needed: number };
  /** Feu, visible de tous (la fumée se voit à travers le brouillard) : indices des cases de CONFIG.fire.cell. */
  fire: { burning: number[]; bare: number[] };
  /** Vent : direction (0 = est, sens horaire, par huitièmes de tour), prochaine direction et délai (s). */
  wind: { dir: number; next: number; inSec: number };
  /** Mercenaires : disponibles dans N s (0 = maintenant), ou null avant leur minute. */
  mercsIn: number | null;
  /** Coalition : royaume leader (null : aucune) et sa part de la puissance totale. */
  /** Royaume dominant (plus d'allégeance possible) et sa part de la puissance totale. */
  dominant: { lord: PlayerId | null; share: number };
  /** Prochain incendie possible dans N s (0 = maintenant). */
  fireIn: number;
}

export type VictoryKind = 'kingdom' | 'domination' | 'score';
