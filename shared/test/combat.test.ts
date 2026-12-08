import { describe, expect, it } from 'vitest';
import { CONFIG, createBuilding, defenseMult, fight, orderArmy, spawnArmy } from '../src';
import { flatTerrain, playingMatch, run, freeEconomy } from './helpers';

freeEconomy();

describe('combat par soustraction', () => {
  it('40 contre 25 → il reste 15', () => {
    expect(fight(40, 1, 25, 1)).toEqual({ aLeft: 15, bLeft: 0 });
    expect(fight(25, 1, 40, 1)).toEqual({ aLeft: 0, bLeft: 15 });
    expect(fight(30, 1, 30, 1)).toEqual({ aLeft: 0, bLeft: 0 });
  });

  it('le bonus défensif peut inverser l’issue', () => {
    expect(fight(40, 1, 30, 1.5)).toEqual({ aLeft: 0, bLeft: 3 }); // 30×1.5 = 45 > 40
  });

  it('deux armées ennemies qui se touchent s’accrochent, puis le résultat est celui de la soustraction', () => {
    const m = playingMatch();
    const a = spawnArmy(m.world, 'p0', 40, 1500, 1500);
    const b = spawnArmy(m.world, 'p1', 25, 1530, 1500);
    m.step();
    expect(a.battle).not.toBeNull();
    expect(b.battle).toBe(a.battle);
    let ended = -1;
    for (let i = 0; i < 100 && ended < 0; i++) { m.step(); if (m.world.events.some((e) => e.e === 'combat')) ended = i + 1; }
    expect(m.world.armies.has(b.id)).toBe(false);
    expect(a.count).toBe(15);
    expect(a.battle).toBeNull();
    // la plus petite force (25) s'use au rythme 25 / durée : la bataille dure ~CONFIG.battle.seconds
    expect(ended / CONFIG.tickRate).toBeGreaterThan(CONFIG.battle.seconds - 0.5);
    expect(ended / CONFIG.tickRate).toBeLessThan(CONFIG.battle.seconds + 0.5);
  });

  it('une tour ne donne pas de bonus défensif (tour de guet)', () => {
    const m = playingMatch();
    m.queueCommand('p0', { t: 'build', kind: 'tower', x: 800, y: 600 });
    m.step();
    expect(defenseMult(m.world, 'p0', 820, 650)).toBe(1);
  });

  it('une armée assiège un bâtiment et le détruit', () => {
    const m = playingMatch();
    m.queueCommand('p1', { t: 'build', kind: 'market', x: 2750, y: 3000 });
    m.step();
    const market = [...m.world.buildings.values()].find((b) => b.kind === 'market')!;
    const a = spawnArmy(m.world, 'p0', 50, 2600, 3000);
    m.queueCommand('p0', { t: 'move', army: a.id, x: market.x, y: market.y, target: { t: 'building', id: market.id } });
    run(m, CONFIG.siege.seconds.other + 5);
    expect(m.world.buildings.has(market.id)).toBe(false);
  });

  it('capturer un village transfère ce qu’il couvrait seul', () => {
    const m = playingMatch();
    m.queueCommand('p1', { t: 'build', kind: 'village', x: 3000, y: 2650 });
    m.step();
    const village = [...m.world.buildings.values()].find((b) => b.kind === 'village')!;
    m.queueCommand('p1', { t: 'build', kind: 'field', x: 3000, y: 2420 }); // hors de portée du château, couvert par le village
    m.step();
    const field = [...m.world.buildings.values()].find((b) => b.kind === 'field')!;
    const a = spawnArmy(m.world, 'p0', CONFIG.siege.fullArmy.village, 3000, 2500);
    m.queueCommand('p0', { t: 'move', army: a.id, x: village.x, y: village.y, target: { t: 'building', id: village.id } });
    run(m, CONFIG.siege.seconds.village + 4);
    expect(village.owner).toBe('p0');
    expect(field.owner).toBe('p0');
  });

  it('une tour n’élimine jamais seule une armée de 20 hommes, même longtemps', () => {
    const m = playingMatch();
    m.queueCommand('p1', { t: 'build', kind: 'tower', x: 2800, y: 2800 });
    m.step();
    const a = spawnArmy(m.world, 'p0', 20, 2760, 2800);
    run(m, 600);
    expect(a.dead).toBe(false);
    expect(a.count).toBeGreaterThanOrEqual(CONFIG.tower.spare);
    expect(a.count).toBeLessThanOrEqual(20);
  });

  it('une tour ralentit les ennemis dans son rayon, une seule fois même sous plusieurs tours', () => {
    const m = playingMatch(flatTerrain());
    createBuilding(m.world, 'p1', 'tower', 2800, 2800);
    createBuilding(m.world, 'p1', 'tower', 2800, 2900);
    const pace = (x: number, y: number, owner = 'p0') => {
      const a = spawnArmy(m.world, owner, 30, x, y);
      orderArmy(m.world, a, x + 400, y);
      const x0 = a.x;
      m.step();
      const d = a.x - x0;
      a.dead = true;
      m.world.armies.delete(a.id);
      return d;
    };
    const free = pace(1500, 1500);
    const slowed = pace(2700, 2850); // sous les deux tours
    expect(slowed).toBeCloseTo(free * CONFIG.tower.slow, 3);
    expect(pace(2700, 2850, 'p1')).toBeCloseTo(free, 3); // ses propres troupes ne sont pas ralenties
  });
});
