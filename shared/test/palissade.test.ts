// Palissade de frontière (Paul, 2026-12-12, `lieux.palisade`) : posée sur ses terres, payée en hommes par un lieu ;
// une colonne ennemie s'arrête à son pied `halt` s, puis passe ; les chemins des autres la contournent si c'est plus court.
import { describe, expect, it } from 'vitest';
import { CONFIG, Match, addLieu, buildView, palisadeCost, type Building, type PlayerId } from '../src';
import { flatTerrain, run } from './helpers';

function match(castles: [number, number][]) {
  const m = new Match(7, castles.map((_, i) => ({ id: `p${i}`, name: `P${i}`, isBot: false })), flatTerrain(), {
    neutrals: false, spots: castles.map(([x, y]) => ({ x, y })),
  });
  m.world.truceEnds = 0;
  m.world.castleTruceEnds = 0;
  return m;
}
const castleOf = (m: Match, pid: PlayerId) => m.world.buildings.get(m.world.players.get(pid)!.castleId!)!;
const errors = (m: Match, pid: PlayerId) => m.world.events.filter((e) => e.e === 'error' && e.player === pid).map((e) => (e as { msg: string }).msg);
const pal = (m: Match, pid: PlayerId, b: Building, x1: number, y1: number, x2: number, y2: number) =>
  m.queueCommand(pid, { t: 'palisade', at: b.id, x1, y1, x2, y2 });
const P = () => CONFIG.lieux.palisade;

describe('palissade de frontière', () => {
  it('se paie en hommes du lieu, se pose sur ses terres seulement, une par lieu', () => {
    const m = match([[600, 2400], [3600, 2400]]);
    const c = castleOf(m, 'p0');
    c.garrison = 100;
    run(m, 1);
    pal(m, 'p0', c, 1000, 2300, 1000, 2500); // hors de ses terres (à 400 u, au-delà de son influence)
    m.step();
    expect(errors(m, 'p0').some((e) => e.includes('vos terres'))).toBe(true);
    const g = c.garrison;
    pal(m, 'p0', c, 800, 2300, 800, 2500);
    m.step();
    expect(errors(m, 'p0')).toEqual([]);
    expect(m.world.palisades.size).toBe(1);
    expect(g - c.garrison).toBeGreaterThanOrEqual(palisadeCost(200) - 1);
    pal(m, 'p0', c, 750, 2300, 750, 2500);
    m.world.events.length = 0;
    m.step();
    expect(errors(m, 'p0')).toContain('Ce lieu tient déjà une palissade');
    expect(buildView(m.world, 'p1').palisades).toHaveLength(1); // vue de tous
  });

  it('arrête une colonne ennemie halt s à son pied, puis la laisse passer ; ni le maître ni ses colonnes', () => {
    const m = match([[600, 2400], [3600, 2400]]);
    const c0 = castleOf(m, 'p0'), c1 = castleOf(m, 'p1');
    // la colonne part avant que la palissade soit achevée : son chemin va tout droit, puis la palissade se dresse
    c0.garrison = 200;
    run(m, 1);
    pal(m, 'p0', c0, 800, 2300, 800, 2500);
    m.step();
    const v = addLieu(m.world, 'p0', 'bourg', 450, 2400);
    v.garrison = 5;
    c1.garrison = 300;
    m.queueCommand('p1', { t: 'levy', from: [c1.id], pct: 50, target: { t: 'building', id: v.id } });
    let haltedAt = -1;
    for (let k = 0; k < 120 * CONFIG.tickRate; k++) {
      m.step();
      const a = [...m.world.armies.values()].find((o) => !o.dead && o.owner === 'p1');
      if (!a) break;
      if (a.halt && haltedAt < 0) { haltedAt = m.world.tick; expect(Math.abs(a.x - 800)).toBeLessThan(5); }
      if (haltedAt >= 0 && !a.halt && a.x < 795) { expect(m.world.tick - haltedAt).toBeGreaterThanOrEqual(P().halt * CONFIG.tickRate - 1); break; }
    }
    expect(haltedAt).toBeGreaterThan(0);
    expect(m.world.stats.palisades?.halts).toBe(1);
  });

  it('les chemins des autres la contournent quand le détour coûte moins que la halte', () => {
    const m = match([[600, 2400], [3600, 2400]]);
    const c0 = castleOf(m, 'p0');
    c0.garrison = 200;
    run(m, 1);
    pal(m, 'p0', c0, 800, 2300, 800, 2500);
    m.step();
    run(m, P().buildSeconds + 1);
    const from = { x: 1400, y: 2400 }, to = { x: 400, y: 2400 };
    const mine = m.world.nav.findPath(from, to)!;
    const theirs = (m.world.nav.findPath(from, to, (idx) => (m.world.palisadeCells.has(idx) ? (P().halt * CONFIG.speed.base) / m.world.terrain.cell / 2 : 0)))!;
    // un pas du chemin coupe-t-il le segment x = 800, 2300 ≤ y ≤ 2500 ?
    const crosses = (path: { x: number; y: number }[]) => path.some((q, i) => {
      if (i === 0) return false;
      const a = path[i - 1];
      if ((a.x - 800) * (q.x - 800) > 0 || a.x === q.x) return false;
      const y = a.y + ((q.y - a.y) * (800 - a.x)) / (q.x - a.x);
      return y > 2300 && y < 2500;
    });
    expect(crosses(mine)).toBe(true);
    expect(crosses(theirs)).toBe(false);
  });

  it('tombe quand son lieu change de maître', () => {
    const m = match([[600, 2400], [3600, 2400], [2400, 600]]);
    const b = addLieu(m.world, 'p0', 'bourg', 1200, 2400);
    b.garrison = 100;
    run(m, 1);
    pal(m, 'p0', b, 1300, 2300, 1300, 2500);
    m.step();
    expect(m.world.palisades.size).toBe(1);
    b.owner = 'p1';
    run(m, 1);
    expect(m.world.palisades.size).toBe(0);
  });
});
