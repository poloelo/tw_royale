// Messages échangés entre la simulation (serveur / hôte local) et les clients.
import type { BuildableKind, BuildingKind, EntityId, GamePhase, Personality, PlayerId, Vec } from './types';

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
  /** Pacte de coalition contre le royaume leader (null : retirer la proposition). */
  | { t: 'pact'; to: PlayerId | null }
  | { t: 'acceptPact'; from: PlayerId }
  /** Engage des mercenaires contre un bâtiment ennemi (effectif selon l'or payé). */
  | { t: 'mercs'; target: EntityId; gold: number }
  /** L'armée allume un feu sur sa position (forêt, champ ou bâtiment). */
  | { t: 'ignite'; army: EntityId }
  /** L'armée abat la forêt autour d'elle (coupe-feu) et éteint ce qui y brûle. */
  | { t: 'firebreak'; army: EntityId };

// ---- Événements ------------------------------------------------------------

export interface Side { owner: PlayerId; count: number }

export type GameEvent =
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
  /** Un royaume commence à tenir le centre seul (null : plus personne). */
  | { e: 'crown'; kingdom: PlayerId | null }
  | { e: 'fealtyOffer'; from: PlayerId; to: PlayerId }
  | { e: 'coalition'; leader: PlayerId; on: boolean }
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
  /** Trajet restant (armées du joueur uniquement). */
  path?: Vec[];
  /** Compagnie de mercenaires. */
  merc?: boolean;
  /** Vue de loin : effectif arrondi par tranches, position seulement. */
  approx?: boolean;
}

/** Grande armée en marche, signalée à tous même dans le brouillard (effectif arrondi). */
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
  /** À qui ce joueur propose un pacte de coalition (visible du destinataire et de lui-même). */
  pactTo: PlayerId | null;
  /** À qui ce joueur propose son allégeance (visible du destinataire et de lui-même). */
  fealtyTo: PlayerId | null;
  /** Étiquette « Incendiaire » (visible de tous). */
  arsonist: boolean;
  /** S'est rebellé contre son seigneur (étiquette « Traître »). */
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
  events: GameEvent[];
  winners: PlayerId[];
  /** Royaumes indépendants restants. */
  kingdoms: number;
  /** Couronne : royaume qui tient le centre et depuis combien de secondes (active à partir de sa minute). */
  crown: { active: boolean; holder: PlayerId | null; held: number; contested: boolean };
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
  coalition: { leader: PlayerId | null; share: number };
  /** Prochain incendie possible dans N s (0 = maintenant). */
  fireIn: number;
}

export type VictoryKind = 'kingdom' | 'domination' | 'crown' | 'score';
