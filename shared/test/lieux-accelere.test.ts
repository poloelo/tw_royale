// Refonte « Lieux », étape 5 : l'accéléré de fin de partie. Une image toutes les `lieux.replay.every` s (maître de
// chaque lieu, territoire réduit), et une dernière à la fin, avec le vainqueur.
import { describe, expect, it } from 'vitest';
import { CONFIG, Match, createGame } from '../src';
import { flatTerrain, playPlacement } from './helpers';

describe('accéléré', () => {
  it('note les lieux et le territoire toutes les quelques secondes', () => {
    const g = createGame({ seed: 1, bots: 6, map: 'archipel', difficulty: 'normal' });
    playPlacement(g);
    const secs = 60;
    for (let i = 0; i < secs * CONFIG.tickRate; i++) { g.runner.tick(); g.match.step(); }
    const r = g.match.replay.replay;
    expect(r.frames.length).toBe(1 + Math.floor(secs / CONFIG.lieux.replay.every));
    expect(r.players.length).toBe(6);
    const last = r.frames[r.frames.length - 1];
    expect(last.owners.length).toBe(r.lieux.length);
    expect(last.cells.length).toBe(r.m * r.m);
    // au bout d'une minute, des neutres sont pris : les maîtres ont changé, le territoire aussi
    expect([...last.owners].filter((o) => o >= 0).length).toBeGreaterThan([...r.frames[0].owners].filter((o) => o >= 0).length);
    expect([...last.cells].some((c) => c >= 0)).toBe(true);
  });

  it('garde une dernière image à la fin de la partie, avec le vainqueur', () => {
    const m = new Match(5, [{ id: 'a', name: 'A', isBot: false }, { id: 'b', name: 'B', isBot: false }], flatTerrain(), {
      neutrals: false, spots: [{ x: 600, y: 600 }, { x: 4200, y: 4200 }],
    });
    for (let i = 0; i < 7; i++) m.step();
    m.world.buildings.get(m.world.players.get('b')!.castleId!)!.owner = 'a';
    m.step();
    expect(m.world.phase).toBe('over');
    const r = m.replay.replay;
    expect(r.frames.at(-1)!.alive).toBe(1);
    expect(r.players[r.winner].id).toBe('a');
    const n = r.frames.length;
    m.step();
    expect(r.frames.length).toBe(n);
  });
});
