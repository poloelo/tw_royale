// Partie B (B3) : choix de l'ordre du menu circulaire selon la direction (sans DOM, testé dans shared/test).
import { CONFIG, type Vec } from '@tdr/shared';

export type RadialAct = 'ambush' | 'go' | 'recall' | 'cancel';

/** Ordres dans l'ordre haut, droite, bas, gauche. */
export const ITEMS: { act: RadialAct; icon: string; label: string }[] = [
  { act: 'ambush', icon: '🌿', label: 'Embuscade' },
  { act: 'go', icon: '🚩', label: 'Aller ici' },
  { act: 'recall', icon: '↩', label: 'Rentrer' },
  { act: 'cancel', icon: '✋', label: 'Annuler' },
];

/** Ordre visé depuis le centre du menu (écran), ou null dans le centre. */
export function radialPick(center: Vec, p: Vec, inner = CONFIG.hud.radial.inner): RadialAct | null {
  const dx = p.x - center.x, dy = p.y - center.y;
  if (Math.hypot(dx, dy) < inner) return null;
  // secteurs de 90° centrés sur haut, droite, bas, gauche
  const a = Math.atan2(dx, -dy); // 0 en haut, sens horaire
  const i = ((Math.round(a / (Math.PI / 2)) % 4) + 4) % 4;
  return ITEMS[i].act;
}

