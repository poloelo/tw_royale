// Zones étape 4 (lisibilité) : palette des royaumes et motifs.
import { describe, expect, it } from 'vitest';
import { CONFIG, INK_COLOR, Match, PARCHMENT_COLOR, PATTERN_COUNT, PLAYER_COLORS, colorDistance, createGame } from '../src';
import { flatTerrain, run } from './helpers';

describe('palette des royaumes', () => {
  it('chaque teinte est à au moins `colors.contrast` (OKLab) des autres, de l’encre et du parchemin', () => {
    const min = CONFIG.colors.contrast;
    for (const c of PLAYER_COLORS) {
      expect(colorDistance(c, INK_COLOR)).toBeGreaterThanOrEqual(min);
      expect(colorDistance(c, PARCHMENT_COLOR)).toBeGreaterThanOrEqual(min);
      for (const o of PLAYER_COLORS) if (o !== c) expect(colorDistance(c, o)).toBeGreaterThanOrEqual(min);
    }
    expect(new Set(PLAYER_COLORS).size).toBe(PLAYER_COLORS.length);
  });
});

/** Royaumes de même couleur : motifs tous différents (donc au plus un uni par couleur). */
function sameColorPatterns(players: { color: number; pattern: number }[]) {
  const byColor = new Map<number, number[]>();
  for (const p of players) byColor.set(p.color, [...(byColor.get(p.color) ?? []), p.pattern]);
  let reused = 0;
  for (const pats of byColor.values()) {
    expect(new Set(pats).size).toBe(pats.length);
    expect(pats.length).toBeLessThanOrEqual(PATTERN_COUNT);
    if (pats.length > 1) reused++;
  }
  return reused;
}

describe('motif obligatoire dès qu’une couleur est réutilisée', () => {
  it('partie de contrôle (archipel, 14 bots) : deux royaumes de même couleur ont des motifs différents', () => {
    const g = createGame({ seed: 1, bots: 14, map: 'archipel', difficulty: 'normal' });
    const w = g.match.world;
    while (w.phase === 'placement') { g.runner.tick(); g.match.step(); }
    const ps = [...w.players.values()];
    // sans humain, les bots ont les 12 teintes : 14 royaumes, donc au moins 2 couleurs portées deux fois
    expect(sameColorPatterns(ps)).toBeGreaterThanOrEqual(2);
  });

  it('49 joueurs dont l’humain : l’humain garde le bleu, seul, et les couleurs réutilisées ont toutes des motifs différents', () => {
    const specs = [...Array(49).keys()].map((i) => ({ id: `p${i}`, name: `P${i}`, isBot: i > 0 }));
    const m = new Match(11, specs, flatTerrain());
    run(m, CONFIG.placement.duration + 1);
    const ps = [...m.world.players.values()];
    const human = m.world.players.get('p0')!;
    expect(human.color).toBe(PLAYER_COLORS[0]);
    expect(ps.filter((p) => p.color === human.color)).toHaveLength(1);
    expect(sameColorPatterns(ps)).toBeGreaterThan(0);
  });
});
