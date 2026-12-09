// Zones, étape 1 (suite) : un bâtiment posé sur une case qui n'est pas à son maître (zone d'un autre royaume) est
// rattaché, comme un village, au château achevé de son maître le plus influent chez lui ; il part avec ce château.
// Refonte « Lieux, colonnes et châteaux », étape 1 (docs/rework.md) : les tests marqués `it.skip` portent sur des
// systèmes débranchés (or, réserve, sièges à durée, villes libres, zones rattachées, diplomatie, ancien bot…). Gardés, pas supprimés.
import { describe, expect, it } from 'vitest';
import { CONFIG, castleSubZone, createBuilding, markTerritoryDirty, spawnArmy, territory, territoryAt, type Building, type Match } from '../src';
import { playingMatch } from './helpers';

const castleOf = (m: Match, pid: string) => m.world.buildings.get(m.world.players.get(pid)!.castleId!)!;

/**
 * p1 : château principal (3000, 3000) et château ouest (2200, 3000) niveau 2. p2 a un village et une tour dont les
 * cases couvrent deux champs de p1 : l'un près du château ouest, l'autre près du château principal.
 */
function orphans() {
  const m = playingMatch(undefined, [[600, 600], [3000, 3000], [600, 3800]]);
  const main = castleOf(m, 'p1');
  const west = createBuilding(m.world, 'p1', 'castle', 2200, 3000);
  west.level = 2;
  createBuilding(m.world, 'p2', 'village', 1900, 2700);
  createBuilding(m.world, 'p2', 'tower', 3600, 3550);
  const fWest = createBuilding(m.world, 'p1', 'field', 1950, 2700);
  const fMain = createBuilding(m.world, 'p1', 'field', 3560, 3560);
  markTerritoryDirty(m.world);
  return { m, main, west, fWest, fMain };
}

describe('zones : bâtiments orphelins', () => {
  it.skip('posés sur la zone d’un autre royaume, ils dépendent du château de leur maître le plus influent chez eux', () => {
    const { m, main, west, fWest, fMain } = orphans();
    const t = territory(m.world);
    expect(territoryAt(t, fWest.x, fWest.y)).toBe('p2');
    expect(territoryAt(t, fMain.x, fMain.y)).toBe('p2');
    expect(castleSubZone(m.world, west)).toContain(fWest);
    expect(castleSubZone(m.world, west)).not.toContain(fMain);
    expect(castleSubZone(m.world, main)).toContain(fMain);
    // la vue le dit (le survol d'un château entoure ce qui partirait avec lui)
    const view = m.viewFor('p1', []);
    expect(view.buildings.find((b) => b.id === fWest.id)?.home).toBe(west.id);
    expect(view.buildings.find((b) => b.id === fMain.id)?.home).toBe(main.id);
  });

  it.skip('ils partent avec ce château quand il tombe, pas avec un autre', () => {
    const { m, west, fWest, fMain } = orphans();
    const a = spawnArmy(m.world, 'p0', 400, west.x - west.r - 40, west.y);
    m.queueCommand('p0', { t: 'move', army: a.id, x: west.x, y: west.y, target: { t: 'building', id: west.id } });
    for (let i = 0; i < (CONFIG.siege.seconds.castle + 30) * CONFIG.tickRate && west.owner !== 'p0'; i++) m.step();
    expect(west.owner).toBe('p0');
    expect(fWest.owner).toBe('p0'); // sur la zone de p2, mais rattaché au château ouest
    expect(fMain.owner).toBe('p1');
    const p2 = [...m.world.buildings.values()].filter((b: Building) => b.owner === 'p2');
    expect(p2.length).toBe(3); // château, village et tour de p2 n'ont pas bougé
  });
});
