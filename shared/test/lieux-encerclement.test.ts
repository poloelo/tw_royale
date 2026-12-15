// Jouabilité, point 2a : encerclement (lieux.encircle).
import { describe, expect, it } from 'vitest';
import { CONFIG, Match, addLieu, detectEncirclements, markTerritoryDirty, type Building } from '../src';
import { flatTerrain, run, legacySystems } from './helpers';

legacySystems();

/** p0 et p1 loin l'un de l'autre ; un village de p0 au milieu, entouré par `ring` villages de p1 (le n° `own` à p0). */
function ringMatch(ring = 8, own = -1) {
  const m = new Match(5, [{ id: 'p0', name: 'P0', isBot: false }, { id: 'p1', name: 'P1', isBot: false }], flatTerrain(), {
    neutrals: false, spots: [{ x: 600, y: 600 }, { x: 3600, y: 3600 }],
  });
  m.world.truceEnds = 0;
  m.world.castleTruceEnds = 0;
  const v = addLieu(m.world, 'p0', 'village', 2000, 2000);
  const around: Building[] = [];
  for (let k = 0; k < ring; k++) {
    const a = (k / ring) * Math.PI * 2;
    around.push(addLieu(m.world, k === own ? 'p0' : 'p1', 'village', 2000 + Math.cos(a) * 350, 2000 + Math.sin(a) * 350));
  }
  markTerritoryDirty(m.world);
  return { m, v, around };
}
const events = (m: Match, e: string) => m.world.events.filter((x) => x.e === e);

describe('encerclement', () => {
  it('un lieu entouré de terres ennemies ne recrute plus, perd ses hommes et passe à celui qui l’encercle', () => {
    const { m, v } = ringMatch();
    expect(detectEncirclements(m.world).get(v.id)).toBe('p1');
    v.garrison = 4;
    let started = false, fell = false;
    for (let i = 0; i < 20 * CONFIG.tickRate; i++) {
      m.step();
      if (events(m, 'encircled').some((e) => e.e === 'encircled' && e.id === v.id && e.by === 'p1')) started = true;
      if (events(m, 'encircleFall').length) fell = true;
      if (v.owner === 'p1') break;
    }
    expect(started).toBe(true);
    expect(fell).toBe(true);
    expect(v.owner).toBe('p1');
    expect(v.garrison).toBe(0);
    expect(v.encircled).toBeNull();
    // 4 hommes, un toutes les lossEvery s : autour de 4 × lossEvery s
    expect(m.world.tick / CONFIG.tickRate).toBeGreaterThanOrEqual(4 * CONFIG.lieux.encircle.lossEvery);
    expect(m.world.tick / CONFIG.tickRate).toBeLessThanOrEqual(5 * CONFIG.lieux.encircle.lossEvery + 2); // il a recruté pendant la première seconde
  });

  it('une terre à soi qui touche sa zone le protège ; pas pendant la trêve', () => {
    const own = ringMatch(8, 0);
    expect(detectEncirclements(own.m.world).has(own.v.id)).toBe(false);
    const truce = ringMatch();
    truce.m.world.truceEnds = 10 * CONFIG.tickRate;
    truce.v.garrison = 4;
    run(truce.m, 5);
    expect(truce.v.encircled ?? null).toBeNull();
    expect(truce.v.garrison).toBeGreaterThan(4); // il recrute
  });

  it('les colonnes de son maître n’y entrent plus : levée refusée, colonne en route qui rentre', () => {
    const { m, v } = ringMatch();
    const castle = m.world.buildings.get(m.world.players.get('p0')!.castleId!)!;
    castle.garrison = 100;
    v.garrison = 200;
    // une colonne part avant l'encerclement (pendant la trêve)
    m.world.truceEnds = m.world.tick + 2;
    m.queueCommand('p0', { t: 'levy', from: [castle.id], pct: 50, target: { t: 'building', id: v.id } });
    run(m, 3);
    expect(v.encircled?.by).toBe('p1');
    const col = [...m.world.armies.values()].find((a) => a.owner === 'p0')!;
    expect(col).toBeDefined();
    m.queueCommand('p0', { t: 'levy', from: [castle.id], pct: 25, target: { t: 'building', id: v.id } });
    m.step();
    expect(m.world.events.some((e) => e.e === 'error' && e.player === 'p0' && e.msg.startsWith('Lieu encerclé'))).toBe(true);
    const before = v.garrison;
    run(m, 60); // la colonne arrive (près de 50 s de marche), n'entre pas et repart vers le château
    expect(v.garrison).toBeLessThan(before); // personne n'est entré
    expect(col.target).toEqual({ t: 'building', id: castle.id });
  });
});
