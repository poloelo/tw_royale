// Jouabilité, point 2b : le ban (lieux.ban).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CONFIG, Match, addLieu, buildView, type Army } from '../src';
import { flatTerrain, run, legacySystems } from './helpers';

legacySystems();

/** p0 et p1 loin l'un de l'autre, trêve finie ; un village de p1 à 400 u du château de p0. */
function banMatch() {
  const m = new Match(7, [{ id: 'p0', name: 'P0', isBot: false }, { id: 'p1', name: 'P1', isBot: false }], flatTerrain(), {
    neutrals: false, spots: [{ x: 600, y: 600 }, { x: 3600, y: 3600 }],
  });
  m.world.truceEnds = 0;
  m.world.castleTruceEnds = 0;
  const castle = m.world.buildings.get(m.world.players.get('p0')!.castleId!)!;
  const v = addLieu(m.world, 'p1', 'village', 1000, 600);
  return { m, castle, v };
}
const bans = (m: Match): Army[] => [...m.world.armies.values()].filter((a) => !a.dead && a.ban);
const errors = (m: Match) => m.world.events.filter((e) => e.e === 'error').map((e) => (e.e === 'error' ? e.msg : ''));
const B = CONFIG.lieux.ban;


// Ces scénarios attaquent des villages tenus par un royaume : la règle des villages qui suivent leur seigneur
// (`lieux.rally`, testée dans lieux-ralliement) est coupée ici pour qu'ils gardent leur sens.
let rallyKinds = CONFIG.lieux.rally.kinds;
beforeAll(() => { rallyKinds = CONFIG.lieux.rally.kinds; CONFIG.lieux.rally.kinds = []; });
afterAll(() => { CONFIG.lieux.rally.kinds = rallyKinds; });

describe('ban', () => {
  it('prêt à la fin de la trêve, puis toutes les `every` s ; ses hommes ne sortent d’aucune garnison', () => {
    const { m, castle, v } = banMatch();
    m.world.truceEnds = m.world.tick + 5 * CONFIG.tickRate;
    m.queueCommand('p0', { t: 'ban', from: castle.id, target: { t: 'building', id: v.id } });
    m.step();
    expect(errors(m).some((e) => e.startsWith('Ban prêt dans'))).toBe(true);
    expect(buildView(m.world, 'p0').me.banIn).toBeGreaterThan(0);
    run(m, 5);
    expect(buildView(m.world, 'p0').me.banIn).toBe(0);
    const g = castle.garrison;
    m.queueCommand('p0', { t: 'ban', from: castle.id, target: { t: 'building', id: v.id } });
    m.step();
    expect(bans(m)).toHaveLength(1);
    expect(bans(m)[0].count).toBe(B.men);
    expect(castle.garrison).toBeGreaterThanOrEqual(g); // rien n'est pris à la garnison
    expect(m.world.events.some((e) => e.e === 'banOut' && e.owner === 'p0' && e.target === v.id)).toBe(true);
    expect(buildView(m.world, 'p0').me.banIn).toBe(B.every);
    // le suivant attend `every` s
    m.queueCommand('p0', { t: 'ban', from: castle.id, target: { t: 'building', id: v.id } });
    m.step();
    expect(errors(m).some((e) => e.startsWith('Ban prêt dans'))).toBe(true);
  });

  it('il ne vise qu’un lieu neutre ou ennemi, depuis un château', () => {
    const { m, castle, v } = banMatch();
    m.queueCommand('p0', { t: 'ban', from: castle.id, target: { t: 'building', id: castle.id } });
    m.step();
    expect(errors(m)).toContain('Le ban ne renforce pas : visez un lieu neutre ou ennemi');
    const mine = addLieu(m.world, 'p0', 'village', 700, 900);
    m.queueCommand('p0', { t: 'ban', from: mine.id, target: { t: 'building', id: v.id } });
    m.step();
    expect(errors(m)).toContain('Le ban part d’un de vos châteaux');
    m.queueCommand('p0', { t: 'ban', from: castle.id, target: { t: 'site', x: 900, y: 900 } });
    m.step();
    expect(errors(m)).toContain('Le ban ne vise qu’un lieu');
    expect(bans(m)).toHaveLength(0);
  });

  it('s’il prend le lieu, ses survivants y restent en garnison', () => {
    const { m, castle, v } = banMatch();
    v.garrison = 10;
    m.queueCommand('p0', { t: 'ban', from: castle.id, target: { t: 'building', id: v.id } });
    run(m, 40);
    expect(v.owner).toBe('p0');
    expect(v.garrison).toBeGreaterThan(B.men - 40);
    expect(bans(m)).toHaveLength(0);
    expect(m.world.stats.banTaken).toBe(1);
  });

  it('il se disperse `afterArrival` s après son arrivée devant le lieu, même en pleine bataille', () => {
    const { m, castle, v } = banMatch();
    v.garrison = 5000;
    m.queueCommand('p0', { t: 'ban', from: castle.id, target: { t: 'building', id: v.id } });
    m.step();
    const a = bans(m)[0];
    for (let i = 0; i < B.lifeMax * CONFIG.tickRate && a.battle === null; i++) m.step();
    expect(a.battle).not.toBeNull();
    // l'échéance passe à l'arrivée + afterArrival (avant le départ + lifeMax)
    expect(a.ban!.until).toBeLessThanOrEqual(m.world.tick + B.afterArrival * CONFIG.tickRate);
    expect(a.ban!.until).toBeGreaterThanOrEqual(m.world.tick - 1 + B.afterArrival * CONFIG.tickRate);
    // à l'échéance, il quitte la bataille : le lieu reste à son maître, personne ne rentre au château
    a.ban!.until = m.world.tick + 1;
    const g = castle.garrison;
    m.step();
    expect(a.dead).toBe(true);
    expect(m.world.events.some((e) => e.e === 'banEnd' && e.owner === 'p0')).toBe(true);
    run(m, 1);
    expect(v.owner).toBe('p1');
    expect(m.world.battles.size).toBe(0);
    expect(castle.garrison).toBeLessThan(g + B.men);
  });

  it('vu de tous, à travers le brouillard ; il se disperse `lifeMax` s après son départ', () => {
    const { m, castle } = banMatch();
    const far = addLieu(m.world, 'p1', 'village', 3300, 3600);
    m.queueCommand('p0', { t: 'ban', from: castle.id, target: { t: 'building', id: far.id } });
    m.step();
    const a = bans(m)[0];
    const seen = buildView(m.world, 'p1').armies.find((x) => x.id === a.id);
    expect(seen?.ban).toBeDefined();
    expect(seen?.ban?.tx).toBe(Math.round(far.x));
    run(m, B.lifeMax + 1);
    expect(a.dead).toBe(true);
  });
});
