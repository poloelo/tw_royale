import type { BuildableKind, EntityId, PlayerId, Vec } from '@tdr/shared';

export type Tool = { type: 'none' } | { type: 'build'; kind: 'castle' | BuildableKind };
export type Selection = { t: 'building' | 'army'; id: EntityId } | null;
/** Cadre de sélection en cours (coordonnées écran). */
export type Box = { x0: number; y0: number; x1: number; y1: number };

/** État d'interface partagé entre saisie, rendu et panneaux. */
export interface UiState {
  /** Ancien outil de construction : refonte « Lieux », toujours `none` (plus de construction à l'étape 2). */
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
  /** Trajets prévus depuis chaque lieu choisi vers la cible survolée. */
  plannedPaths: Vec[][];
  /** Ancien trajet prévu (une seule source) : plus utilisé, gardé pour le rendu. */
  plannedPath: Vec[] | null;
  /** Calque de fertilité (touche F). */
  showFertility: boolean;
  /** Royaume sélectionné (ancien panneau diplomatique, débranché jusqu'à l'étape 4). */
  kingdom: PlayerId | null;
  /** Lieux neutres mis en évidence au début (guide) et consigne. */
  guide: EntityId[];
}

export const createUiState = (): UiState => ({
  tool: { type: 'none' }, hover: null, hoverScreen: null, selected: null, picked: [], columns: [], box: null, sendPercent: 50,
  plannedPaths: [], plannedPath: null, showFertility: false, kingdom: null, guide: [],
});
