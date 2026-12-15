// Bug signalé par Paul (2026-12-11) : une colonne envoyée contre une colonne ennemie rentrait à son lieu de départ quand
// sa cible mourait, souvent loin du front. Désormais, elle entre dans le plus proche de ses lieux.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CONFIG, Match, addLieu, isLieu, type Army, type Building, type PlayerId, type TargetRef } from '../src';
import { flatTerrain, run, legacyScale } from './helpers';

legacyScale();

function lieuxMatch(castles: [number, number][]) {
  const m = new Match(7, castles.map((_, i) => ({ id: `p${i}`, name: `P${i}`, isBot: false })), flatTerrain(), {
    neutrals: false, spots: castles.map(([x, y]) => ({ x, y })),
  });
  m.world.truceEnds = 0;
  m.world.castleTruceEnds = 0;
  return m;
}
const castleOf = (m: Match, pid: PlayerId) => m.world.buildings.get(m.world.players.get(pid)!.castleId!)!;
const levy = (m: Match, pid: PlayerId, from: Building[], pct: number, target: TargetRef) =>
  m.queueCommand(pid, { t: 'levy', from: from.map((b) => b.id), pct, target });
const at = (b: Building) => ({ t: 'building' as const, id: b.id });
const columns = (m: Match, pid: PlayerId) => [...m.world.armies.values()].filter((a) => !a.dead && a.owner === pid);
const nearestLieu = (m: Match, a: Army) => [...m.world.buildings.values()]
  .filter((b) => b.owner === a.owner && isLieu(b))
  .sort((p, q) => Math.hypot(p.x - a.x, p.y - a.y) - Math.hypot(q.x - a.x, q.y - a.y))[0];


// Ces scénarios attaquent des villages tenus par un royaume : la règle des villages qui suivent leur seigneur
// (`lieux.rally`, testée dans lieux-ralliement) est coupée ici pour qu'ils gardent leur sens.
let rallyKinds = CONFIG.lieux.rally.kinds;
beforeAll(() => { rallyKinds = CONFIG.lieux.rally.kinds; CONFIG.lieux.rally.kinds = []; });
afterAll(() => { CONFIG.lieux.rally.kinds = rallyKinds; });

describe('colonne dont la cible meurt', () => {
  it('après avoir battu la colonne qu’elle visait, elle entre dans le plus proche de mes lieux, pas à son départ', () => {
    // mon château est au sud de leur route : je les rattrape en rase campagne, près de mon village w
    const m = lieuxMatch([[2000, 3400], [3600, 2400]]);
    const mine = castleOf(m, 'p0'), foe = castleOf(m, 'p1');
    const v = addLieu(m.world, 'p0', 'village', 600, 2400);
    const w = addLieu(m.world, 'p0', 'village', 2600, 2650);
    v.garrison = 20; w.garrison = 0; mine.garrison = 200; foe.garrison = 300;
    levy(m, 'p1', [foe], 20, at(v));
    run(m, 1);
    const prey = columns(m, 'p1')[0];
    levy(m, 'p0', [mine], 50, { t: 'army', id: prey.id });
    run(m, 1);
    const hunter = columns(m, 'p0')[0];
    for (let i = 0; i < 60 * CONFIG.tickRate && !prey.dead; i++) m.step();
    expect(prey.dead).toBe(true);
    expect(m.world.stats.interceptions).toBe(1);
    m.step();
    expect(hunter.dead).toBe(false);
    expect(hunter.target).toEqual({ t: 'building', id: nearestLieu(m, hunter).id });
    expect(hunter.target).not.toEqual({ t: 'building', id: mine.id });
    const men = hunter.count;
    run(m, 30);
    expect(hunter.dead).toBe(true);
    expect(w.garrison).toBeGreaterThanOrEqual(men);
  });

  it('si la colonne visée meurt ailleurs (sur mon village) avant que je l’atteigne, même chose', () => {
    const m = lieuxMatch([[600, 2400], [3400, 2400]]);
    const mine = castleOf(m, 'p0'), foe = castleOf(m, 'p1');
    const v = addLieu(m.world, 'p0', 'village', 2400, 2400);
    const w = addLieu(m.world, 'p0', 'village', 1500, 2600);
    v.garrison = 60; w.garrison = 0; mine.garrison = 200; foe.garrison = 300;
    levy(m, 'p1', [foe], 10, at(v)); // 30 contre 60 : elle meurt sur le village
    run(m, 1);
    const prey = columns(m, 'p1')[0];
    levy(m, 'p0', [mine], 50, { t: 'army', id: prey.id });
    run(m, 1);
    const hunter = columns(m, 'p0')[0];
    for (let i = 0; i < 60 * CONFIG.tickRate && !prey.dead; i++) m.step();
    m.step();
    expect(hunter.dead).toBe(false);
    expect(hunter.target).toEqual({ t: 'building', id: nearestLieu(m, hunter).id });
    expect(hunter.target).not.toEqual({ t: 'building', id: mine.id });
  });
});
