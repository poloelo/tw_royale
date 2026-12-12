// Jouabilité, point 1 : phase de placement (lieux.placement).
import { describe, expect, it } from 'vitest';
import { CONFIG, Match, createGame, generateTerrain, isLieu, scaleWorld, spotScore, spotPhaseTicks } from '../src';
import { playPlacement } from './helpers';

const castles = (m: Match) => [...m.world.buildings.values()].filter((b) => b.kind === 'castle');

describe('placement', () => {
  it('avant la partie : plus d’emplacements que de joueurs, pas de château, rien d’autre que le choix', () => {
    const g = createGame({ seed: 1, bots: 9, map: 'continent', human: { id: 'me', name: 'Seigneur' } });
    const w = g.match.world;
    expect(w.phase).toBe('placement');
    expect(w.tick).toBe(-spotPhaseTicks());
    expect(w.spots.length).toBeGreaterThan(10);
    expect(w.spots.length).toBeLessThanOrEqual(10 + CONFIG.lieux.placement.extraSpots);
    expect(castles(g.match)).toHaveLength(0);
    // la carte entière est visible, avec les emplacements
    const v = g.match.viewFor('me');
    expect(v.spots).toHaveLength(w.spots.length);
    expect(v.buildings.filter((b) => isLieu(b)).every((b) => b.garrison >= 0)).toBe(true);
    // autre ordre que le choix : refusé
    g.match.queueCommand('me', { t: 'levy', from: [1], pct: 50, target: { t: 'building', id: 2 } });
    g.match.step();
    expect(w.events.some((e) => e.e === 'error' && e.player === 'me' && e.msg === 'Attendez la fin du placement')).toBe(true);
  });

  it('on choisit, on change d’avis ; un emplacement pris est refusé aux autres ; le château est posé à la fin', () => {
    const g = createGame({ seed: 2, bots: 5, map: 'continent', human: { id: 'me', name: 'Seigneur' } });
    const m = g.match, w = m.world;
    m.queueCommand('me', { t: 'pickSpot', spot: 0 });
    m.step();
    expect(w.spots[0].by).toBe('me');
    m.queueCommand('me', { t: 'pickSpot', spot: 3 });
    m.step();
    expect(w.spots[0].by).toBeNull();
    expect(w.spots[3].by).toBe('me');
    const bot = g.specs[0].id;
    m.queueCommand(bot, { t: 'pickSpot', spot: 3 });
    m.step();
    expect(w.events.some((e) => e.e === 'error' && e.player === bot && e.msg === 'Emplacement déjà pris')).toBe(true);
    playPlacement(g);
    expect(w.phase).toBe('play');
    expect(w.tick).toBe(0);
    expect(w.truceEnds).toBe(CONFIG.lieux.truce * CONFIG.tickRate);
    const mine = [...w.buildings.values()].find((b) => b.kind === 'castle' && b.owner === 'me')!;
    expect({ x: mine.x, y: mine.y }).toEqual({ x: w.spots[3].x, y: w.spots[3].y });
    // un château par joueur, chacun sur un emplacement différent ; les bots ont choisi pendant le placement
    expect(castles(m)).toHaveLength(6);
    expect(new Set(castles(m).map((c) => `${c.x},${c.y}`)).size).toBe(6);
    for (const c of castles(m)) expect(c.garrison).toBe(CONFIG.lieux.startGarrison);
    expect(m.viewFor('me').spots).toHaveLength(0);
    expect(g.bots.every((b) => (b.decisions.placement ?? 0) >= 1)).toBe(true);
    // après le placement, le choix est refusé
    m.queueCommand('me', { t: 'pickSpot', spot: 1 });
    m.step();
    expect(w.events.some((e) => e.e === 'error' && e.msg === 'Le placement est terminé')).toBe(true);
  });

  it('qui n’a pas choisi reçoit le meilleur emplacement restant', () => {
    scaleWorld(3, 'continent');
    const t = generateTerrain(4, 'continent');
    const m = new Match(4, ['a', 'b', 'c'].map((id) => ({ id, name: id, isBot: false })), t, { placement: true });
    const w = m.world;
    const order = w.spots.map((s, i) => ({ i, v: spotScore(s) })).sort((p, q) => q.v - p.v).map((p) => p.i);
    m.queueCommand('a', { t: 'pickSpot', spot: order[0] });
    while (w.phase === 'placement') m.step();
    const at = (id: string) => { const c = castles(m).find((b) => b.owner === id)!; return w.spots.findIndex((s) => s.x === c.x && s.y === c.y); };
    expect(at('a')).toBe(order[0]);
    expect(at('b')).toBe(order[1]);
    expect(at('c')).toBe(order[2]);
  });

  it('même graine, mêmes choix des bots', () => {
    const run = () => {
      const g = createGame({ seed: 3, bots: 8, map: 'archipel' });
      playPlacement(g);
      return castles(g.match).map((c) => `${c.owner}@${c.x},${c.y}`).sort();
    };
    expect(run()).toEqual(run());
  });
});
