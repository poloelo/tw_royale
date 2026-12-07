import { describe, expect, it } from 'vitest';
import { CONFIG, T, blockingWall, buildCheck, spawnArmy } from '../src';
import { flatTerrain, playingMatch, run } from './helpers';

describe('construction et collisions', () => {
  it('refuse l’eau, le chevauchement et hors de la zone constructible', () => {
    const m = playingMatch(flatTerrain((i, j) => (i < 25 && j > 40 && j < 45 ? T.lake : undefined)));
    const ctx = { terrain: m.world.terrain, buildings: m.world.buildings.values() };
    expect(buildCheck(ctx, 'p0', 'field', 700, 600)).toBeNull();
    expect(buildCheck({ ...ctx, buildings: m.world.buildings.values() }, 'p0', 'field', 610, 610)).toBe('Chevauche un bâtiment');
    expect(buildCheck({ ...ctx, buildings: m.world.buildings.values() }, 'p0', 'field', 300, 850)).toBe('Terrain impossible');
    expect(buildCheck({ ...ctx, buildings: m.world.buildings.values() }, 'p0', 'field', 1600, 600)).toBe('Hors de votre zone constructible');
  });

  it('les tours et villages étendent la zone constructible', () => {
    const m = playingMatch();
    m.queueCommand('p0', { t: 'build', kind: 'tower', x: 900, y: 900 });
    m.step();
    const ctx = () => ({ terrain: m.world.terrain, buildings: m.world.buildings.values() });
    expect(buildCheck(ctx(), 'p0', 'field', 1050, 1030)).toBeNull();
  });

  it('les châteaux doivent être éloignés', () => {
    const m = playingMatch();
    const ctx = () => ({ terrain: m.world.terrain, buildings: m.world.buildings.values() });
    expect(buildCheck(ctx(), 'p2', 'castle', 800, 800)).toBe('Trop près d’un autre château');
    // château supplémentaire : dans sa zone et loin de ses propres châteaux
    expect(buildCheck(ctx(), 'p0', 'castle', 800, 600)).toBe('Trop près de votre château');
    expect(buildCheck(ctx(), 'p0', 'castle', 1700, 1700)).toBe('Hors de votre zone constructible');
  });

  it('un mur qui ferme un goulet est contourné si possible, sinon assiégé puis franchi', () => {
    // bande de lac verticale (x 800-1000) avec un seul passage entre y=360 et y=660
    const m = playingMatch(flatTerrain((i, j) => (i >= 40 && i < 50 && (j < 18 || j > 32) ? T.lake : undefined)));
    m.queueCommand('p0', { t: 'build', kind: 'wall', x: 900, y: 362, x2: 900, y2: 658 });
    m.step();
    const wall = [...m.world.buildings.values()].find((b) => b.kind === 'wall')!;
    expect(blockingWall(m.world, 'p1', 900, 500, 15)?.id).toBe(wall.id);
    const a = spawnArmy(m.world, 'p1', 80, 1100, 500);
    m.queueCommand('p1', { t: 'move', army: a.id, x: 750, y: 500 });
    run(m, 6);
    expect(a.sieging === wall.id || !m.world.buildings.has(wall.id)).toBe(true);
    expect(a.x).toBeGreaterThan(900 - 1);
    run(m, 40);
    expect(m.world.buildings.has(wall.id)).toBe(false);
    expect(a.x).toBeLessThan(800);
  });

  it('un mur laisse passer son propriétaire, arrête l’ennemi', () => {
    const m = playingMatch();
    m.queueCommand('p0', { t: 'build', kind: 'wall', x: 900, y: 350, x2: 900, y2: 650 });
    m.step();
    expect(blockingWall(m.world, 'p0', 900, 500, 15)).toBeNull();
    expect(blockingWall(m.world, 'p1', 900, 500, 15)).not.toBeNull();
    expect(CONFIG.wall.thickness).toBeGreaterThan(0);
  });
});
