// Couleurs affichées : chaque joueur a sa teinte (attribuée selon le voisinage à la fin du placement).
import type { PlayerId, PlayerView } from '@tdr/shared';

/** Couleur affichée de chaque joueur. */
export function displayColors(players: readonly PlayerView[]): Map<PlayerId, number> {
  return new Map(players.map((p) => [p.id, p.color]));
}
