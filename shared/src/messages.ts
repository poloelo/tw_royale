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
  /** Marque une cible pour son royaume (seigneur et vassaux) ; null efface la marque. */
  | { t: 'mark'; id: EntityId | null };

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
  | { e: 'victory'; players: PlayerId[]; how: 'kingdom' | 'crown' | 'score' }
  /** Un royaume commence à tenir le centre seul (null : plus personne). */
  | { e: 'crown'; kingdom: PlayerId | null }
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
}

export interface PlayerView {
  id: PlayerId;
  name: string;
  color: number;
  alive: boolean;
  isBot: boolean;
  rank: number | null;
  allies: PlayerId[];
  overlord: PlayerId | null;
  /** Personnalité (bots, pour l'étiquette de débogage). */
  personality: Personality | null;
  /** Cible marquée (visible seulement des membres du même royaume). */
  mark: { id: EntityId; x: number; y: number } | null;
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
  events: GameEvent[];
  winners: PlayerId[];
  /** Royaumes indépendants restants. */
  kingdoms: number;
  /** Couronne : royaume qui tient le centre et depuis combien de secondes (active à partir de sa minute). */
  crown: { active: boolean; holder: PlayerId | null; held: number; contested: boolean };
  victory: 'kingdom' | 'crown' | 'score' | null;
}
