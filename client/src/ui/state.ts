import { CONFIG, type BuildableKind, type EntityId, type PlayerId, type TargetRef, type Vec } from '@tdr/shared';
import type { SplitMode } from './sendPlan';

/** Outil en cours : aucun, ban (touche V), mur (touche P : on glisse sur sa frontière), ou ancien outil de construction (débranché). */
export type Tool = { type: 'none' } | { type: 'ban' } | { type: 'wall'; stroke: number[] | null } | { type: 'build'; kind: 'castle' | BuildableKind };
export type Selection = { t: 'building' | 'army'; id: EntityId } | null;
/** Cadre de sélection en cours (coordonnées écran). */
export type Box = { x0: number; y0: number; x1: number; y1: number };

/** État d'interface partagé entre saisie, rendu et panneaux. */
export interface UiState {
  /** Outil : `ban` pour viser la cible du ban (touche V). */
  tool: Tool;
  /** Souris en coordonnées monde / écran (null hors carte). */
  hover: Vec | null;
  hoverScreen: Vec | null;
  /** Dernier élément cliqué (lieu ou colonne, à soi ou non) : panneau d'information. */
  selected: Selection;
  /** Ses lieux choisis comme sources d'envoi (clic, Maj + clic, cadre). */
  picked: EntityId[];
  /** Ses colonnes choisies (clic, Maj + clic, cadre) : nouvel ordre au clic droit. */
  columns: EntityId[];
  /** Cadre de sélection pendant qu'on le trace. */
  box: Box | null;
  /** Part des hommes de chaque lieu choisi envoyée par une levée (`lieux.sendPercents`). */
  sendPercent: number;
  /** Part de chaque groupe de sortes (`lieux.send.groups`, par nom) ; le curseur général les remet toutes à sa valeur. */
  kindPct: Record<string, number>;
  /** Groupes de sortes écartés de l'envoi (filtre du panneau « Envoi ») : leurs lieux restent choisis mais ne lèvent pas. */
  kindOff: string[];
  /** Cibles notées (Maj + clic droit, `lieux.send.maxTargets` au plus), parts de chacune (en %) et mode de partage. */
  targets: TargetRef[];
  shares: number[];
  split: SplitMode;
  /** Cibles notées à marquer sur la carte (position, rayon, numéro, part). */
  targetMarks: { x: number; y: number; r: number; label: string }[];
  /** Trajets prévus depuis chaque lieu choisi vers la cible survolée. */
  plannedPaths: Vec[][];
  /** Ancien trajet prévu (une seule source) : plus utilisé, gardé pour le rendu. */
  plannedPath: Vec[] | null;
  /** Calque de fertilité (touche F). */
  showFertility: boolean;
  /** B5 : royaume dont le territoire est survolé (frontière soulignée), ou null. */
  hoverLord: PlayerId | null;
  /** Royaume sélectionné (ancien panneau diplomatique, débranché jusqu'à l'étape 4). */
  kingdom: PlayerId | null;
  /** La prochaine levée emmène l'engin de siège prêt d'un château choisi (touche E). */
  withEngine: boolean;
  /** Lieux neutres mis en évidence au début (guide) et consigne. */
  guide: EntityId[];
  /** Placement : emplacement de départ survolé (−1 : aucun). */
  spotHover: number;
  /** Signaler les lieux pleins (garnison au plafond : ils ne recrutent plus), réglage de « Mes réservoirs ». */
  showFull: boolean;
}

export const createUiState = (): UiState => ({
  tool: { type: 'none' }, hover: null, hoverScreen: null, selected: null, picked: [], columns: [], box: null, sendPercent: 50,
  kindPct: {}, kindOff: [], targets: [], shares: [], split: CONFIG.lieux.send.split, targetMarks: [],
  plannedPaths: [], plannedPath: null, showFertility: false, hoverLord: null, kingdom: null, guide: [], withEngine: false, spotHover: -1, showFull: true,
});
