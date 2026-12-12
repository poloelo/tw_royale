// Refonte « Lieux, colonnes et châteaux », étape 3 (docs/rework.md) : aménagements (remparts, caserne, tour de guet)
// (le fortin a été retiré, Paul 2026-12-12), sur des petites situations construites à la main (terrain plat, sans neutres tirés au hasard).
import { describe, expect, it } from 'vitest';
import {
  CONFIG, Match, NEUTRAL, addLieu, buildView, lieuDefense, productionRate, type Building, type PlayerId, type StructureKind,
  type TargetRef,
} from '../src';
import { fixedCastleInfluence, flatTerrain, run } from './helpers';

// ces scénarios gardent l'influence fixe du château (posés avant le point 1b de la jouabilité)
fixedCastleInfluence();

const S = CONFIG.lieux.structures;

function lieuxMatch(castles: [number, number][] = [[600, 600], [3600, 3600]]) {
  const m = new Match(7, castles.map((_, i) => ({ id: `p${i}`, name: `P${i}`, isBot: false })), flatTerrain(), {
    neutrals: false, spots: castles.map(([x, y]) => ({ x, y })),
  });
  m.world.truceEnds = 0;
  m.world.castleTruceEnds = 0;
  return m;
}
const castleOf = (m: Match, pid: PlayerId) => m.world.buildings.get(m.world.players.get(pid)!.castleId!)!;
const build = (m: Match, pid: PlayerId, b: Building, slot: number, kind: StructureKind) => {
  m.queueCommand(pid, { t: 'structure', at: b.id, slot, kind });
  m.step();
  return m.world.events.find((e) => e.e === 'error' && e.player === pid);
};
const levy = (m: Match, pid: PlayerId, from: Building[], pct: number, target: TargetRef) =>
  m.queueCommand(pid, { t: 'levy', from: from.map((b) => b.id), pct, target });
const at = (b: Building) => ({ t: 'building' as const, id: b.id });

describe('aménagements', () => {
  it('le coût est pris dans la garnison ; l’effet n’agit qu’à la fin du chantier', () => {
    const m = lieuxMatch();
    const v = addLieu(m.world, 'p0', 'village', 900, 600);
    v.garrison = 50;
    const before = lieuDefense(v);
    expect(build(m, 'p0', v, 0, 'remparts')).toBeUndefined();
    expect(v.garrison).toBeCloseTo(50 - S.remparts.cost[0] + productionRate(v) / CONFIG.tickRate, 5);
    expect(lieuDefense(v)).toBe(before);
    run(m, S.buildSeconds - 1);
    expect(lieuDefense(v)).toBe(before);
    run(m, 2);
    expect(lieuDefense(v)).toBeCloseTo(before * S.remparts.defense[0]);
    expect(m.world.stats.structures.remparts).toBe(1);
  });

  it('pas assez d’hommes : refusé, rien n’est pris', () => {
    const m = lieuxMatch();
    const v = addLieu(m.world, 'p0', 'village', 900, 600);
    v.garrison = S.caserne.cost - 5;
    expect(build(m, 'p0', v, 0, 'caserne')?.e).toBe('error');
    expect(v.structures[0]).toBeNull();
    expect(v.garrison).toBeGreaterThan(S.caserne.cost - 6);
  });

  it('remparts de niveau 2 ; la défense reste plafonnée à ×2', () => {
    const m = lieuxMatch();
    const c = castleOf(m, 'p0');
    c.garrison = 200;
    build(m, 'p0', c, 0, 'remparts');
    run(m, S.buildSeconds + 1);
    expect(lieuDefense(c)).toBeCloseTo(Math.min(CONFIG.lieux.defenseCap, CONFIG.lieux.kinds.castle.defense * S.remparts.defense[0]));
    expect(build(m, 'p0', c, 0, 'remparts')).toBeUndefined();
    // pendant le chantier du niveau 2, les remparts de niveau 1 tiennent
    expect(lieuDefense(c)).toBeCloseTo(Math.min(CONFIG.lieux.defenseCap, CONFIG.lieux.kinds.castle.defense * S.remparts.defense[0]));
    run(m, S.buildSeconds + 1);
    expect(c.structures[0]).toMatchObject({ kind: 'remparts', level: 2, next: 0 });
    expect(CONFIG.lieux.kinds.castle.defense * S.remparts.defense[1]).toBeGreaterThan(CONFIG.lieux.defenseCap);
    expect(lieuDefense(c)).toBe(CONFIG.lieux.defenseCap);
    expect(build(m, 'p0', c, 0, 'remparts')?.e).toBe('error'); // niveau maximum
  });

  it('caserne : production × sa valeur ; une sorte par lieu', () => {
    const m = lieuxMatch();
    const c = castleOf(m, 'p0');
    c.garrison = 200;
    const base = productionRate(c);
    build(m, 'p0', c, 1, 'caserne');
    run(m, S.buildSeconds + 1);
    expect(productionRate(c)).toBeCloseTo(base * S.caserne.production);
    expect(build(m, 'p0', c, 0, 'caserne')?.e).toBe('error'); // déjà dans l'autre emplacement
  });

  it('un aménagement en remplace un autre dans le même emplacement', () => {
    const m = lieuxMatch();
    const v = addLieu(m.world, 'p0', 'village', 900, 600);
    v.garrison = 60;
    build(m, 'p0', v, 0, 'tour');
    run(m, S.buildSeconds + 1);
    expect(v.structures[0]).toMatchObject({ kind: 'tour', level: 1 });
    build(m, 'p0', v, 0, 'caserne');
    expect(v.structures[0]).toMatchObject({ kind: 'caserne', level: 0, next: 1 });
  });

  it('un lieu pris perd un niveau de chaque aménagement ; un chantier en cours est perdu', () => {
    const m = lieuxMatch([[600, 600], [1500, 600]]);
    const c = castleOf(m, 'p1');
    addLieu(m.world, 'p1', 'castle', 3000, 3000).garrison = 50; // un second château : p1 reste en vie après la chute du premier
    c.garrison = 300;
    build(m, 'p1', c, 0, 'remparts');
    run(m, S.buildSeconds + 1);
    build(m, 'p1', c, 0, 'remparts');
    run(m, S.buildSeconds + 1);
    build(m, 'p1', c, 1, 'caserne');
    run(m, S.buildSeconds + 1);
    expect(c.structures).toMatchObject([{ kind: 'remparts', level: 2 }, { kind: 'caserne', level: 1 }]);
    c.garrison = 1;
    const a = castleOf(m, 'p0');
    a.garrison = 400;
    levy(m, 'p0', [a], 100, at(c));
    run(m, 120);
    expect(c.owner).toBe('p0');
    // un château pris devient une ville : un emplacement, le meilleur aménagement restant
    expect(c.kind).toBe('ville');
    expect(c.structures).toEqual([{ kind: 'remparts', level: 1, next: 0, left: 0 }]);
    // chantier en cours au moment de la prise : perdu
    const v = addLieu(m.world, 'p1', 'village', 1500, 850);
    v.garrison = 40;
    build(m, 'p1', v, 0, 'remparts');
    v.garrison = 0;
    c.garrison = 100;
    levy(m, 'p0', [c], 50, at(v));
    for (let i = 0; i < 15 * CONFIG.tickRate && v.owner !== 'p0'; i++) m.step();
    expect(v.owner).toBe('p0');
    expect(v.structures).toEqual([null]);
  });

  it('tour de guet : vision étendue, et alerte quand une colonne ennemie approche', () => {
    const m = lieuxMatch([[600, 600], [1700, 600]]);
    const c = castleOf(m, 'p0');
    c.garrison = 100;
    build(m, 'p0', c, 0, 'tour');
    run(m, S.buildSeconds + 1);
    const far = CONFIG.buildings.castle.radius + S.tour.vision - 40;
    const probe = addLieu(m.world, NEUTRAL, 'village', 600 + far, 600);
    const seen = buildView(m.world, 'p0').buildings.find((b) => b.id === probe.id);
    expect(seen).toBeDefined();
    const b = castleOf(m, 'p1');
    b.garrison = 100;
    levy(m, 'p1', [b], 50, at(c));
    let spotted = 0;
    for (let i = 0; i < 40 * CONFIG.tickRate && spotted === 0; i++) {
      m.step();
      spotted = m.world.events.filter((e) => e.e === 'spotted' && e.owner === 'p0').length;
    }
    expect(spotted).toBe(1);
    run(m, 3);
    expect(m.world.events.some((e) => e.e === 'spotted')).toBe(false); // une seule fois par colonne
  });
});

describe('fortin (retiré, Paul 2026-12-12)', () => {
  it('une levée vers un emplacement de son territoire est refusée, rien ne part', () => {
    const m = lieuxMatch();
    const c = castleOf(m, 'p0');
    c.garrison = 100;
    levy(m, 'p0', [c], 100, { t: 'site', x: 900, y: 900 });
    m.step();
    expect(m.world.events.find((e) => e.e === 'error' && e.player === 'p0')?.e).toBe('error');
    expect([...m.world.armies.values()].filter((a) => !a.dead && a.owner === 'p0')).toHaveLength(0);
    expect(c.garrison).toBeGreaterThanOrEqual(100);
  });
});
