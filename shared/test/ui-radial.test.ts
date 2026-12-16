// Partie B (B3) : menu circulaire du clic droit maintenu. L'ordre visé dépend seulement de la direction depuis le
// centre ; lâcher au centre annule.
import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src';
import { radialPick } from '../../client/src/ui/radialPick';

describe('menu circulaire', () => {
  const c = { x: 500, y: 400 }, r = CONFIG.hud.radial.inner + 20;
  it('haut, droite, bas, gauche', () => {
    expect(radialPick(c, { x: 500, y: 400 - r })).toBe('ambush');
    expect(radialPick(c, { x: 500 + r, y: 400 })).toBe('go');
    expect(radialPick(c, { x: 500, y: 400 + r })).toBe('recall');
    expect(radialPick(c, { x: 500 - r, y: 400 })).toBe('cancel');
  });
  it('les diagonales tombent dans le secteur le plus proche', () => {
    expect(radialPick(c, { x: 500 + r * 0.6, y: 400 - r })).toBe('ambush');
    expect(radialPick(c, { x: 500 + r, y: 400 + r * 0.6 })).toBe('go');
  });
  it('au centre : rien', () => {
    expect(radialPick(c, { x: 505, y: 404 })).toBeNull();
  });
});
