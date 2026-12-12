// Zones, étape 3 : le gué comme effet de position. Une armée qui entre en bataille sur un gué s'y bat moins bien
// (force × battle.fordMult), comme la montagne la fait se battre mieux (defense.mountain) ; les deux se multiplient,
// sous le plafond defense.cap ; les effets de chaque camp sont donnés dans la vue (barre d'équilibre).
// Refonte « Lieux, colonnes et châteaux », étape 1 (docs/rework.md) : les tests marqués `it.skip` portent sur des
// systèmes débranchés (or, réserve, sièges à durée, villes libres, zones rattachées, diplomatie, ancien bot…). Gardés, pas supprimés.
import { describe, expect, it } from 'vitest';
import { CONFIG, T, buildView, positionMods, positionMult, spawnArmy, type Army, type Match } from '../src';
import { flatTerrain, freeEconomy, playingMatch } from './helpers';

freeEconomy();

// bande de gué de x 1400 à 1500, bande de montagne de x 1300 à 1400 (cases de 20 u), plaine ailleurs
const terrain = () => flatTerrain((i) => (i >= 70 && i < 75 ? T.ford : i >= 65 && i < 70 ? T.mountain : undefined));
// armées de 100 : rayon 29 u, contact à 58 u ; on les pose à 40 u l'une de l'autre
const FORD = 1460, PLAIN = 1540;

/** Bataille entre une armée de p0 et une de p1 posées au contact ; renvoie les survivants et les multiplicateurs. */
function fight(a: [number, number], b: [number, number]) {
  const m: Match = playingMatch(terrain());
  const A = spawnArmy(m.world, 'p0', a[0], a[1], 2000), B = spawnArmy(m.world, 'p1', b[0], b[1], 2000);
  m.step();
  expect(A.battle).not.toBeNull();
  expect(B.battle).toBe(A.battle);
  const bt = m.world.battles.get(A.battle!)!;
  const mult = [bt.sides[0].mult[A.id], bt.sides[1].mult[B.id]];
  const view = buildView(m.world, 'p0').battles.find((v) => v.id === bt.id)!;
  for (let i = 0; i < 60 * CONFIG.tickRate && m.world.battles.size; i++) m.step();
  const left = (x: Army) => (m.world.armies.has(x.id) ? x.count : 0);
  return { a: left(A), b: left(B), mult, view };
}

describe('gué : effet de position', () => {
  it.skip('100 contre 100, l’un sur un gué : l’armée hors du gué gagne, il lui reste environ 25 soldats', () => {
    const r = fight([100, 1480], [100, 1520]);
    expect(r.mult).toEqual([CONFIG.battle.fordMult, 1]);
    expect(r.a).toBe(0);
    expect(r.b).toBeGreaterThanOrEqual(24);
    expect(r.b).toBeLessThanOrEqual(26);
    // la vue donne l'effet du camp sur le gué, et rien à l'autre
    expect(r.view.a.mods).toEqual([{ kind: 'ford', mult: CONFIG.battle.fordMult }]);
    expect(r.view.b.mods).toEqual([]);
  });

  it.skip('les deux armées sur un gué : le résultat est identique à celui sans gué', () => {
    const both = fight([100, 1440], [80, 1480]);
    expect(both.mult).toEqual([CONFIG.battle.fordMult, CONFIG.battle.fordMult]);
    const none = fight([100, PLAIN], [80, PLAIN + 40]);
    expect(none.mult).toEqual([1, 1]);
    expect(both.b).toBe(0);
    expect(both.a).toBe(none.a);
    expect(none.a).toBe(20);
  });

  it.skip('montagne et gué cumulés : la valeur est correcte et le plafond est respecté', () => {
    const D = CONFIG.defense, F = CONFIG.battle.fordMult;
    const mountain = { kind: 'mountain' as const, mult: D.mountain }, ford = { kind: 'ford' as const, mult: F };
    expect(positionMods(terrain(), FORD, 2000)).toEqual([ford]);
    expect(positionMods(terrain(), 1360, 2000)).toEqual([mountain]);
    // les deux effets se multiplient, puis le plafond
    expect(positionMult(1, [mountain, ford])).toBeCloseTo(D.mountain * F, 10);
    expect(positionMult(1.5, [mountain, ford])).toBeCloseTo(1.5 * D.mountain * F, 10);
    expect(positionMult(1.5, [mountain])).toBe(D.cap); // 1,95 plafonné à 1,6
    expect(positionMult(2.5, [mountain, ford])).toBe(D.cap);
    // montagne contre gué : 100 × 1,3 = 130 contre 100 × 0,75 = 75 ; il reste (130 − 75) / 1,3 ≈ 42 soldats
    const r = fight([100, 1380], [100, 1420]);
    expect(r.mult).toEqual([D.mountain, F]);
    expect(r.b).toBe(0);
    expect(r.a).toBeGreaterThanOrEqual(41);
    expect(r.a).toBeLessThanOrEqual(43);
    expect(r.view.a.mods).toEqual([mountain]);
    expect(r.view.b.mods).toEqual([ford]);
  });
});
