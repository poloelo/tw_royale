import { describe, expect, it } from 'vitest';
import { CONFIG, Match, PassiveBot, computeVision, generateTerrain, spawnArmy, T } from '../src';
import { flatTerrain, playingMatch, run } from './helpers';

describe('garnisons, économie, visibilité', () => {
  it('le château produit des soldats et de l’or', () => {
    const m = playingMatch();
    const p = m.world.players.get('p0')!;
    p.gold = 0;
    const castle = m.world.buildings.get(p.castleId!)!;
    const g0 = castle.garrison;
    run(m, 10);
    expect(castle.garrison).toBeGreaterThanOrEqual(g0 + Math.floor(CONFIG.castle.production[0] * 10) - 1);
    // revenu du château moins l'entretien des soldats
    expect(p.gold).toBeGreaterThan(CONFIG.economy.castleIncome[0] * 10 - 25 * CONFIG.economy.upkeepPerSoldier * 10 - 1);
    expect(p.gold).toBeLessThan(CONFIG.economy.castleIncome[0] * 10);
  });

  it('envoyer une armée retire les soldats de la garnison', () => {
    const m = playingMatch();
    const castle = m.world.buildings.get(m.world.players.get('p0')!.castleId!)!;
    castle.garrison = 40;
    m.queueCommand('p0', { t: 'send', from: castle.id, count: 30, x: 1200, y: 600 });
    m.step();
    expect(castle.garrison).toBeCloseTo(10, 0);
    const army = [...m.world.armies.values()][0];
    expect(army.count).toBe(30);
    run(m, 20);
    expect(Math.hypot(army.x - 1200, army.y - 600)).toBeLessThan(1);
  });

  it('un spectateur (hors partie) voit toute la carte sans être un joueur', () => {
    const m = playingMatch();
    const far = spawnArmy(m.world, 'p1', 10, 2000, 2000);
    const v = m.viewFor('spectator');
    expect(v.spectator).toBe(true);
    expect(v.armies.find((a) => a.id === far.id)?.approx).toBeFalsy();
    expect(v.players.map((p) => p.id)).not.toContain('spectator');
    expect(m.world.players.has('spectator')).toBe(false);
    expect(m.viewFor('p0').spectator).toBe(false);
  });

  it('le brouillard cache les armées ennemies hors de vue, la forêt les cache de loin', () => {
    const m = playingMatch(flatTerrain((i, j) => (i >= 60 && i < 70 && j >= 25 && j < 35 ? T.forest : undefined)));
    const far = spawnArmy(m.world, 'p1', 10, 2000, 2000);
    const forest = spawnArmy(m.world, 'p1', 10, 1300, 600); // en forêt, à ~700 du château
    const near = spawnArmy(m.world, 'p1', 10, 900, 600);
    const v = m.viewFor('p0');
    const ids = v.armies.map((a) => a.id);
    expect(ids).toContain(near.id);
    expect(ids).not.toContain(far.id);
    expect(ids).not.toContain(forest.id);
    const scout = spawnArmy(m.world, 'p0', 5, 1250, 600);
    expect(m.viewFor('p0').armies.map((a) => a.id)).toContain(forest.id);
    expect(computeVision(m.world, 'p0').sees(scout.x, scout.y)).toBe(true);
  });

  it('pendant le placement, toute la carte est visible', () => {
    const m = new Match(3, [{ id: 'a', name: 'A', isBot: false }, { id: 'b', name: 'B', isBot: false }], flatTerrain());
    const spot = [...Array(40).keys()].map((k) => ({ x: 400 + (k % 8) * 500, y: 400 + Math.floor(k / 8) * 900 }))
      .find((q) => [...m.world.buildings.values()].every((b) => Math.hypot(b.x - q.x, b.y - q.y) > 400))!;
    m.queueCommand('b', { t: 'placeCastle', ...spot });
    m.step();
    expect(m.viewFor('a').buildings.filter((b) => b.kind === 'castle')).toHaveLength(1);
    expect(m.viewFor('a').buildings.some((b) => b.kind === 'site' && b.level > 0)).toBe(true);
  });

  it('même graine ⇒ même partie (avec un bot)', () => {
    const play = () => {
      const terrain = generateTerrain(5);
      const m = new Match(5, [{ id: 'a', name: 'A', isBot: true }, { id: 'b', name: 'B', isBot: true }], terrain);
      const bots = [new PassiveBot('a', terrain, 1), new PassiveBot('b', terrain, 2)];
      for (let i = 0; i < 60 * CONFIG.tickRate; i++) {
        if (i % 10 === 0) for (const b of bots) for (const c of b.think(m.viewFor(b.id))) m.queueCommand(b.id, c);
        m.step();
      }
      return JSON.stringify([...m.world.buildings.values()].map((b) => [b.kind, Math.round(b.x), Math.round(b.y), b.garrison]));
    };
    const a = play();
    expect(a).toBe(play());
    expect(JSON.parse(a).length).toBeGreaterThan(4);
  });
});
