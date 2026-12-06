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

  it('deux armées ennemies qui se touchent s’affrontent', () => {
    const m = playingMatch();
    const a = spawnArmy(m.world, 'p0', 40, 1500, 1500);
    const b = spawnArmy(m.world, 'p1', 25, 1530, 1500);
    m.step();
    expect(m.world.armies.has(b.id)).toBe(false);
    expect(a.count).toBe(15);
    expect(m.world.events.some((e) => e.e === 'combat')).toBe(true);
  });

  it('une tour amie donne un bonus défensif', () => {
    const m = playingMatch();
    m.queueCommand('p0', { t: 'build', kind: 'tower', x: 800, y: 600 });
    m.step();
    expect(defenseMult(m.world, 'p0', 820, 650, false)).toBeCloseTo(CONFIG.defense.nearTower);
    expect(defenseMult(m.world, 'p1', 820, 650, false)).toBe(1);
  });

  it('une armée assiège un bâtiment et le détruit', () => {
    const m = playingMatch();
    m.queueCommand('p1', { t: 'build', kind: 'field', x: 2800, y: 3000 });
    m.step();
    const field = [...m.world.buildings.values()].find((b) => b.kind === 'field')!;
    const a = spawnArmy(m.world, 'p0', 50, 2700, 3000);
    m.queueCommand('p0', { t: 'move', army: a.id, x: field.x, y: field.y, target: { t: 'building', id: field.id } });
    run(m, 12);
    expect(m.world.buildings.has(field.id)).toBe(false);
  });

  it('détruire le château élimine le joueur', () => {
    const m = playingMatch();
    const castle = m.world.buildings.get(m.world.players.get('p1')!.castleId!)!;
    castle.garrison = 0;
    castle.hp = 50;
    const a = spawnArmy(m.world, 'p0', 100, castle.x - 120, castle.y);
    m.queueCommand('p0', { t: 'move', army: a.id, x: castle.x, y: castle.y, target: { t: 'building', id: castle.id } });
    run(m, 5);
    const p1 = m.world.players.get('p1')!;
    expect(p1.alive).toBe(false);
    expect(p1.cause).toContain('P0');
    expect(m.world.phase).toBe('over');
    expect(m.world.winners).toEqual(['p0']);
  });

  it('capturer un village transfère ce qu’il couvrait seul', () => {
    const m = playingMatch();
    m.queueCommand('p1', { t: 'build', kind: 'village', x: 3000, y: 2650 });
    m.step();
    const village = [...m.world.buildings.values()].find((b) => b.kind === 'village')!;
    m.queueCommand('p1', { t: 'build', kind: 'field', x: 3000, y: 2420 }); // hors de portée du château, couvert par le village
    m.step();
    const field = [...m.world.buildings.values()].find((b) => b.kind === 'field')!;
    village.garrison = 0;
    village.hp = 10;
    const a = spawnArmy(m.world, 'p0', 30, 3000, 2500);
    m.queueCommand('p0', { t: 'move', army: a.id, x: village.x, y: village.y, target: { t: 'building', id: village.id } });
    run(m, 5);
    expect(village.owner).toBe('p0');
    expect(field.owner).toBe('p0');
  });

  it('une tour tire sur les armées ennemies proches', () => {
    const m = playingMatch();
    m.queueCommand('p1', { t: 'build', kind: 'tower', x: 2800, y: 2800 });
    m.step();
    const a = spawnArmy(m.world, 'p0', 30, 2700, 2800);
    run(m, 5);
    expect(a.count).toBeLessThan(30);
  });
});
