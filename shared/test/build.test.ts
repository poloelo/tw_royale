// Refonte « Lieux, colonnes et châteaux », étape 1 (docs/rework.md) : les tests marqués `it.skip` portent sur des
// systèmes débranchés (or, réserve, sièges à durée, villes libres, zones rattachées, diplomatie, ancien bot…). Gardés, pas supprimés.
import { describe, expect, it } from 'vitest';
import { T, buildCheck } from '../src';
import { flatTerrain, playingMatch, freeEconomy } from './helpers';

freeEconomy();

describe('construction et collisions', () => {
  it('refuse l’eau, le chevauchement et hors de la zone constructible', () => {
    const m = playingMatch(flatTerrain((i, j) => (i < 25 && j > 40 && j < 45 ? T.lake : undefined)));
    const ctx = { terrain: m.world.terrain, buildings: m.world.buildings.values() };
    expect(buildCheck(ctx, 'p0', 'field', 700, 600)).toBeNull();
    expect(buildCheck({ ...ctx, buildings: m.world.buildings.values() }, 'p0', 'field', 610, 610)).toBe('Chevauche un bâtiment');
    expect(buildCheck({ ...ctx, buildings: m.world.buildings.values() }, 'p0', 'field', 300, 850)).toBe('Terrain impossible');
    expect(buildCheck({ ...ctx, buildings: m.world.buildings.values() }, 'p0', 'field', 1600, 600)).toBe('Hors de votre zone constructible');
  });

  it.skip('les tours et villages étendent la zone constructible', () => {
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
});
