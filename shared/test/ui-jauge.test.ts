// Jauge d'envoi (Paul, 2026-12-17) : clic droit maintenu + molette. Pas de `hud.gauge.pctStep` %, d'un homme à la fois
// tant qu'il en part moins de `hud.gauge.fineBelow` ; lâcher loin du point d'appui annule.
import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src';
import { gaugeCancelled, gaugeStep } from '../../client/src/ui/gaugeStep';

const lieu = (g: number) => (p: number) => Math.floor((g * p) / 100);

describe('jauge d’envoi', () => {
  it('au-dessus du seuil : pas de 5 %, calé sur les multiples', () => {
    const men = lieu(200);
    expect(gaugeStep(50, 1, men)).toBe(50 + CONFIG.hud.gauge.pctStep);
    expect(gaugeStep(37, 1, men)).toBe(40);
    expect(gaugeStep(37, -1, men)).toBe(35);
    expect(gaugeStep(100, 1, men)).toBe(100);
  });
  it('sous le seuil : un homme à la fois', () => {
    const men = lieu(40); // 25 % = 10 hommes
    const up = gaugeStep(25, 1, men);
    expect(men(up)).toBe(11);
    const down = gaugeStep(25, -1, men);
    expect(men(down)).toBe(9);
  });
  it('ne descend pas sous 1 %', () => {
    expect(gaugeStep(1, -1, lieu(40))).toBe(1);
    expect(gaugeStep(5, -1, lieu(1000))).toBeGreaterThanOrEqual(1);
  });
  it('s’éloigner du point d’appui annule', () => {
    const d = CONFIG.hud.gauge.cancelPx;
    expect(gaugeCancelled({ x: 0, y: 0 }, { x: d - 1, y: 0 })).toBe(false);
    expect(gaugeCancelled({ x: 0, y: 0 }, { x: d + 1, y: 0 })).toBe(true);
  });
});
