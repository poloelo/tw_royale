import type { BuildableKind, EntityId, Vec } from '@tdr/shared';

export type Tool = { type: 'none' } | { type: 'build'; kind: 'castle' | BuildableKind } | { type: 'route'; from: EntityId } | { type: 'mercs'; gold: number };
export type Selection = { t: 'building' | 'army'; id: EntityId } | null;

/** État d'interface partagé entre saisie, rendu et panneaux. */
export interface UiState {
  tool: Tool;
  /** Mur : premier point cliqué. */
  wallStart: Vec | null;
  /** Souris en coordonnées monde / écran (null hors carte). */
  hover: Vec | null;
  hoverScreen: Vec | null;
  selected: Selection;
  /** Pourcentage de la garnison envoyé (1..100). */
  sendPercent: number;
  /** Trajet prévu vers la position de la souris. */
  plannedPath: Vec[] | null;
  /** Calque de fertilité (touche F). */
  showFertility: boolean;
}

export const createUiState = (): UiState => ({
  tool: { type: 'none' }, wallStart: null, hover: null, hoverScreen: null, selected: null, sendPercent: 50, plannedPath: null, showFertility: false,
});
