// Villages qui suivent leur seigneur (Paul, 2026-12-12, `lieux.rally`) : un village tenu par un royaume ne se prend
// plus en bataille ; il passe au royaume dont un bourg, une ville, un château ou un fortin pèse le plus sur lui.
import { describe, expect, it } from 'vitest';
import { CONFIG, Match, addLieu, buildView, isLieu, rallyMessage, type Building, type PlayerId, type TargetRef } from '../src';
import { flatTerrain, run, legacySystems } from './helpers';

legacySystems();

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
const errors = (m: Match, pid: PlayerId) => m.world.events.filter((e) => e.e === 'error' && e.player === pid).map((e) => (e as { msg: string }).msg);
const delay = () => CONFIG.lieux.rally.delay;

describe('villages qui suivent leur seigneur', () => {
  it('un village de royaume ne se prend pas en bataille ; un village neutre, si', () => {
    const m = lieuxMatch([[600, 2400], [3600, 2400]]);
    const mine = castleOf(m, 'p0');
    const theirs = addLieu(m.world, 'p1', 'village', 3300, 2400);
    const free = addLieu(m.world, 'neutral', 'village', 1000, 2400);
    mine.garrison = 200;
    levy(m, 'p0', [mine], 50, at(theirs));
    m.step();
    expect(errors(m, 'p0')).toContain(rallyMessage);
    expect([...m.world.armies.values()].filter((a) => !a.dead && a.owner === 'p0')).toHaveLength(0);
    levy(m, 'p0', [mine], 50, at(free));
    run(m, 15);
    expect(free.owner).toBe('p0');
  });

  it('il passe, vide, au royaume dont un bourg pèse plus que son maître, au bout de lieux.rally.delay s ; sa garnison rentre', () => {
    const m = lieuxMatch([[600, 2400], [3600, 2400]]);
    const v = addLieu(m.world, 'p1', 'village', 2000, 2400);
    const b = addLieu(m.world, 'p0', 'bourg', 1850, 2400); // 150 u du village ; le château de p1 est à 1 600 u
    v.garrison = 30;
    b.garrison = 50;
    run(m, 1.5);
    const view = buildView(m.world, 'p1').buildings.find((o) => o.id === v.id)!;
    expect(view.rally?.to).toBe('p0');
    expect(v.owner).toBe('p1');
    run(m, delay());
    expect(v.owner).toBe('p0');
    expect(v.garrison).toBeLessThan(1); // passé vide (il recrute ensuite pour son nouveau maître)
    const back = [...m.world.armies.values()].find((a) => !a.dead && a.owner === 'p1');
    expect(back?.count).toBeGreaterThanOrEqual(30); // sa garnison au moment du passage (elle a recruté en attendant)
    expect(back?.target).toEqual({ t: 'building', id: castleOf(m, 'p1').id });
    expect(m.world.stats.rallied).toBe(1);
  });

  it('les villages ne comptent pas : seul un bourg, une ville, un château ou un fortin les tient', () => {
    const m = lieuxMatch([[600, 2400], [3600, 2400]]);
    const v = addLieu(m.world, 'p1', 'village', 3350, 2400); // à 250 u du château de p1
    addLieu(m.world, 'p0', 'village', 3250, 2400); // un village de p0 tout près ne l'emporte pas
    run(m, delay() + 3);
    expect(v.owner).toBe('p1');
    expect(v.rally ?? null).toBeNull();
    expect(v.heldBy).toBe(castleOf(m, 'p1').id);
  });

  it('pas de passage entre royaumes en paix ou alliés, ni pendant la trêve', () => {
    // un troisième royaume, sans quoi la paix entre les deux seuls royaumes tomberait (un seul vainqueur)
    const m = lieuxMatch([[600, 2400], [3600, 2400], [2400, 600]]);
    const v = addLieu(m.world, 'p1', 'village', 2000, 2400);
    addLieu(m.world, 'p0', 'bourg', 1850, 2400);
    m.world.truceEnds = Math.max(m.world.tick, m.world.placementEnds) + 60 * CONFIG.tickRate;
    run(m, delay() + 3);
    expect(v.owner).toBe('p1');
    m.world.truceEnds = 0;
    const until = m.world.tick + 300 * CONFIG.tickRate;
    m.world.players.get('p0')!.naps.set('p1', until);
    m.world.players.get('p1')!.naps.set('p0', until);
    run(m, delay() + 3);
    expect(v.owner).toBe('p1');
  });

  it('une colonne qui arrive sur un village passé à un autre royaume en route rentre', () => {
    const m = lieuxMatch([[600, 2400], [3600, 2400]]);
    const mine = castleOf(m, 'p0');
    const free = addLieu(m.world, 'neutral', 'village', 2400, 2400);
    mine.garrison = 200;
    levy(m, 'p0', [mine], 50, at(free));
    m.step();
    free.owner = 'p1'; // pris par p1 pendant la marche
    const seen: string[] = [];
    for (let i = 0; i < 90 * CONFIG.tickRate; i++) { m.step(); seen.push(...errors(m, 'p0')); }
    expect(free.owner).toBe('p1');
    expect(seen.some((e) => e.startsWith(rallyMessage))).toBe(true);
    expect([...m.world.buildings.values()].filter((b) => isLieu(b) && b.owner === 'p0').length).toBe(1);
  });
});
