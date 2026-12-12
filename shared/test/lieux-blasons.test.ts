// Refonte « Lieux », étape 5 : blasons. Chaque royaume a un blason (couleur + motif parmi les 8 de la carte) que nul
// autre ne porte, l'humain compris, et la vue le donne à tous.
import { describe, expect, it } from 'vitest';
import { PATTERN_COUNT, PATTERN_NAMES, createGame } from '../src';
import { playPlacement } from './helpers';

describe('blasons', () => {
  it('deux royaumes n’ont jamais le même blason (couleur et motif), sur plusieurs cartes', () => {
    for (const [seed, map] of [[1, 'archipel'], [2, 'fleuve'], [3, 'continent']] as const) {
      const g = createGame({ seed, bots: 19, map, difficulty: 'normal', human: { id: 'me', name: 'Seigneur' } });
      playPlacement(g);
      const players = [...g.match.world.players.values()];
      expect(players.length).toBe(20);
      const blasons = players.map((p) => `${p.color}:${p.pattern}`);
      expect(new Set(blasons).size).toBe(players.length);
      for (const p of players) expect(p.pattern).toBeGreaterThanOrEqual(0), expect(p.pattern).toBeLessThan(PATTERN_COUNT);
      const view = g.match.viewFor('me');
      for (const p of view.players) expect(p.pattern).toBe(g.match.world.players.get(p.id)!.pattern);
    }
    expect(PATTERN_NAMES.length).toBe(PATTERN_COUNT);
  });
});
