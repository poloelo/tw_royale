import type { PowerKind, TurretKind } from '@tdr/shared';

export type Tool =
  | { type: 'none' }
  | { type: 'build'; kind: TurretKind }
  | { type: 'power'; power: PowerKind };

/** État d'interface partagé entre saisie, rendu et HUD. */
export interface UiState {
  tool: Tool;
  /** Position de la souris en coordonnées monde (cases), ou null hors plateau. */
  hover: { x: number; y: number } | null;
  selected: number | null;
}

export const createUiState = (): UiState => ({ tool: { type: 'none' }, hover: null, selected: null });
