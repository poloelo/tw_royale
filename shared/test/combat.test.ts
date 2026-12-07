import { describe, expect, it } from 'vitest';
import { CONFIG, defenseMult, fight, spawnArmy } from '../src';
import { playingMatch, run } from './helpers';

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
    const a = spawnArmy(m.world, 'p0', 30, 3000, 2500);
    m.queueCommand('p0', { t: 'move', army: a.id, x: village.x, y: village.y, target: { t: 'building', id: village.id } });
    run(m, CONFIG.siege.seconds.village + 4);
    expect(village.owner).toBe('p0');
    expect(field.owner).toBe('p0');
  });

  it('une tour tire sur les armées ennemies proches', () => {
    const m = playingMatch();
    m.queueCommand('p1', { t: 'build', kind: 'tower', x: 2800, y: 2800 });
    m.step();
    const a = spawnArmy(m.world, 'p0', 30, 2700, 2800);
    run(m, 5);
    expect(a.count).toBe(30 - Math.floor(5 / CONFIG.tower.shotEvery) * CONFIG.tower.damage);
  });

  it('une tour ignore les petits groupes et ne tire pas aussi loin qu’elle voit', () => {
    const m = playingMatch();
    m.queueCommand('p1', { t: 'build', kind: 'tower', x: 2800, y: 2800 });
    m.step();
    expect(CONFIG.tower.range).toBeLessThan(CONFIG.buildings.tower.vision);
    const small = spawnArmy(m.world, 'p0', CONFIG.tower.minTarget - 1, 2750, 2800);
    const far = spawnArmy(m.world, 'p0', 40, 2800 - CONFIG.tower.range - 60, 2400);
    far.x = 2800; far.y = 2800 - (CONFIG.tower.range + far.r + 60);
    run(m, 6);
    expect(small.count).toBe(CONFIG.tower.minTarget - 1);
    expect(far.count).toBe(40);
  });
});
