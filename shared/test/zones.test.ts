// Zones, étape 1 : une seule définition de zone. Rattachement d'un village ou d'une tour au château le plus influent
// (pas le plus proche), sous-zone d'un château (ce qui part avec lui), cases d'un village (ce qui part avec lui),
// déterminisme de la grille et des rattachements.
// Refonte « Lieux, colonnes et châteaux », étape 1 (docs/rework.md) : les tests marqués `it.skip` portent sur des
// systèmes débranchés (or, réserve, sièges à durée, villes libres, zones rattachées, diplomatie, ancien bot…). Gardés, pas supprimés.
import { describe, expect, it } from 'vitest';
import {
  CONFIG, attachCastle, castleSubZone, castlesOf, createBuilding, createGame, markTerritoryDirty, sourceAt, spawnArmy,
  territory, zoneCastleAt, type Building, type Match,
} from '../src';
import { playingMatch } from './helpers';

const castleOf = (m: Match, pid: string) => m.world.buildings.get(m.world.players.get(pid)!.castleId!)!;
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
const ids = (bs: Building[]) => bs.map((b) => b.id).sort((a, b) => a - b);

function until(m: Match, cond: () => boolean, max: number) {
  for (let i = 0; i < max * CONFIG.tickRate && !cond(); i++) m.step();
}

/** Assiège `b` avec une armée de p0 jusqu'à la prise. */
function take(m: Match, b: Building, count: number, seconds: number) {
  const a = spawnArmy(m.world, 'p0', count, b.x - b.r - 40, b.y);
  m.queueCommand('p0', { t: 'move', army: a.id, x: b.x, y: b.y, target: { t: 'building', id: b.id } });
  until(m, () => b.owner === 'p0', seconds);
}

/**
 * p1 : château principal (3000, 3000) niveau 0 et château ouest (2200, 3000) niveau 2 (rayon plus grand). Le village
 * du milieu est plus proche du château principal mais sous l'influence plus forte du château ouest ; le champ du milieu
 * est sur une case gagnée par ce village.
 */
function twoCastles() {
  const m = playingMatch();
  const main = castleOf(m, 'p1');
  const west = createBuilding(m.world, 'p1', 'castle', 2200, 3000);
  west.level = 2;
  markTerritoryDirty(m.world);
  const b = (kind: Building['kind'], x: number, y: number) => createBuilding(m.world, 'p1', kind, x, y);
  const vMid = b('village', 2620, 3000), fMid = b('field', 2700, 3060);
  const vWest = b('village', 2200, 2700), fWest = b('field', 2050, 3100);
  const site = b('castle', 1800, 3000);
  site.buildLeft = CONFIG.castles.buildSeconds; // chantier rattaché au château ouest
  const vMain = b('village', 3300, 3000), fMain = b('field', 3000, 3250);
  markTerritoryDirty(m.world);
  return { m, main, west, vMid, fMid, vWest, fWest, site, vMain, fMain };
}

describe('zones : rattachement au château le plus influent', () => {
  it.skip('un village entre deux châteaux de niveaux différents va au plus influent, pas au plus proche', () => {
    const { m, main, west, vMid } = twoCastles();
    expect(dist(vMid, main)).toBeLessThan(dist(vMid, west)); // plus proche du principal…
    expect(attachCastle(vMid, castlesOf(m.world, 'p1'))).toBe(west); // …mais rattaché à l'ouest (niveau 2)
    expect(zoneCastleAt(territory(m.world), vMid.x, vMid.y)).toBe(west.id);
    expect(castleSubZone(m.world, west)).toContain(vMid);
    expect(castleSubZone(m.world, main)).not.toContain(vMid);
  });

  it('à influence égale, le château de plus petit id', () => {
    const m = playingMatch();
    const a = createBuilding(m.world, 'p1', 'castle', 2000, 2000);
    const b = createBuilding(m.world, 'p1', 'castle', 2600, 2000);
    const v = createBuilding(m.world, 'p1', 'village', 2300, 2400);
    expect(attachCastle(v, [b, a])).toBe(a.id < b.id ? a : b);
    expect(attachCastle(v, [a, b])).toBe(a.id < b.id ? a : b);
  });

  it.skip('un champ appartient à la sous-zone de sa case (ici celle d’un village rattaché à l’autre château)', () => {
    const { m, main, west, fMid, vMid } = twoCastles();
    expect(dist(fMid, main)).toBeLessThan(dist(fMid, west));
    expect(sourceAt(territory(m.world), fMid.x, fMid.y)).toBe(vMid.id);
    expect(castleSubZone(m.world, west)).toContain(fMid);
  });
});

describe('zones : ce qui part avec un lieu pris', () => {
  it.skip('chute d’un château : exactement les bâtiments de sa sous-zone passent au vainqueur, ses chantiers sont détruits', () => {
    const { m, main, west, vMid, fMid, vWest, fWest, site, vMain, fMain } = twoCastles();
    const zone = castleSubZone(m.world, west);
    expect(ids(zone)).toEqual(ids([vMid, fMid, vWest, fWest, site]));
    take(m, west, 400, CONFIG.siege.seconds.castle + 30);
    expect(west.owner).toBe('p0');
    for (const b of [vMid, fMid, vWest, fWest]) expect(b.owner).toBe('p0');
    expect(m.world.buildings.has(site.id)).toBe(false);
    for (const b of [main, vMain, fMain]) expect(b.owner).toBe('p1');
    const others = [...m.world.buildings.values()].filter((b) => b.owner === 'p0' && b !== west && b !== castleOf(m, 'p0'));
    expect(ids(others)).toEqual(ids([vMid, fMid, vWest, fWest]));
    const ev = m.world.events.find((e) => e.e === 'castleFell');
    expect(ev).toMatchObject({ owner: 'p1', by: 'p0', left: 1, buildings: 4 });
  });

  it.skip('prise d’un village : seuls les bâtiments posés sur ses cases passent au preneur', () => {
    const m = playingMatch();
    const main = castleOf(m, 'p1');
    const b = (kind: Building['kind'], x: number, y: number) => createBuilding(m.world, 'p1', kind, x, y);
    const v = b('village', 3400, 3000);
    const onV = [b('field', 3480, 3000), b('market', 3400, 3150)]; // dans le rayon du château aussi, mais cases du village
    const near = b('field', 3200, 3000); // dans le rayon du village, mais case gagnée par le château
    const other = b('village', 3000, 2600), onOther = b('field', 3000, 2520);
    const t = territory(m.world);
    for (const o of onV) { expect(sourceAt(t, o.x, o.y)).toBe(v.id); expect(dist(o, main)).toBeLessThan(CONFIG.territory.radius.castle); }
    expect(sourceAt(t, near.x, near.y)).toBe(main.id);
    expect(dist(near, v)).toBeLessThan(CONFIG.territory.radius.village);
    take(m, v, 150, CONFIG.siege.seconds.village + 30);
    expect(v.owner).toBe('p0');
    for (const o of onV) expect(o.owner).toBe('p0');
    for (const o of [main, near, other, onOther]) expect(o.owner).toBe('p1');
  });
});

describe('zones : déterminisme', () => {
  it.skip('deux montages de la même partie donnent la même grille et les mêmes rattachements', () => {
    const size = CONFIG.world.size;
    try {
      const play = () => {
        const g = createGame({ seed: 5, bots: 8, map: 'archipel' });
        for (let i = 0; i < 4 * 60 * CONFIG.tickRate; i++) { g.runner.tick(); g.match.step(); }
        const t = territory(g.match.world);
        return { owner: [...t.owner], ids: [...t.ids], src: [...t.src], srcIds: [...t.srcIds], srcCastle: [...t.srcCastle], buildings: g.match.world.buildings.size };
      };
      const a = play(), b = play();
      expect(a.buildings).toBeGreaterThan(20);
      expect(a.srcCastle.filter((k, i) => k >= 0 && k !== a.srcIds[i]).length).toBeGreaterThan(0); // des rattachements, pas que des châteaux
      expect(b).toEqual(a);
    } finally {
      CONFIG.world.size = size;
    }
  }, 120_000);
});
