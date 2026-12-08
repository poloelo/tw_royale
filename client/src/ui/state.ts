import type { BuildableKind, EntityId, PlayerId, Vec } from '@tdr/shared';

export type Tool = { type: 'none' } | { type: 'build'; kind: 'castle' | BuildableKind };
export type Selection = { t: 'building' | 'army'; id: EntityId } | null;

/** État d'interface partagé entre saisie, rendu et panneaux. */
export interface UiState {
  tool: Tool;
  /** Souris en coordonnées monde / écran (null hors carte). */
  hover: Vec | null;
  hoverScreen: Vec | null;
  selected: Selection;
  /** Pourcentage de la réserve envoyé depuis un château (10..100, global). */
  sendPercent: number;
  /** Trajet prévu vers la position de la souris. */
  plannedPath: Vec[] | null;
  /** Calque de fertilité (touche F). */
  showFertility: boolean;
  /** Royaume sélectionné (clic sur sa zone, un de ses châteaux ou son nom) : panneau diplomatique, liens commerciaux. */
  kingdom: PlayerId | null;
}

export const createUiState = (): UiState => ({
  tool: { type: 'none' }, hover: null, hoverScreen: null, selected: null, sendPercent: 50, plannedPath: null, showFertility: false, kingdom: null,
});
