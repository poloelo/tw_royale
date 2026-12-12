// Diplomatie accessible (propositions, droit de passage, intrusion) et commerce mûrissant.
// Refonte « Lieux, colonnes et châteaux », étape 1 (docs/rework.md) : les tests marqués `it.skip` portent sur des
// systèmes débranchés (or, réserve, sièges à durée, villes libres, zones rattachées, diplomatie, ancien bot…). Gardés, pas supprimés.
import { describe, expect, it } from 'vitest';
import { CONFIG, createBuilding, maturity, spawnArmy, armySpeed, econFactor, routeGold } from '../src';
import { freeEconomy, playingMatch, run } from './helpers';

freeEconomy();

const events = (m: ReturnType<typeof playingMatch>) => m.world.events;
/** Fait tourner la partie et rend tous les événements émis. */
const collect = (m: ReturnType<typeof playingMatch>, seconds: number) => {
  const out: typeof m.world.events = [];
  for (let i = 0; i < seconds * CONFIG.tickRate; i++) { m.step(); out.push(...m.world.events); }
  return out;
};
const FIVE: [number, number][] = [[600, 600], [3000, 3000], [600, 3000], [3000, 600], [1800, 1800]];
const three = () => playingMatch(undefined, FIVE); // assez de royaumes pour qu'un pacte ne vaille pas domination

describe('propositions', () => {
  it.skip('pacte proposé puis refusé ; proposé puis accepté : alliés et terres ouvertes', () => {
    const m = three(); 
    m.queueCommand('p0', { t: 'pact', to: 'p1' });
    m.step();
    expect(m.viewFor('p1').me.offers).toEqual([expect.objectContaining({ kind: 'pact', from: 'p0' })]);
    m.queueCommand('p1', { t: 'answer', kind: 'pact', from: 'p0', accept: false });
    m.step();
    expect(m.viewFor('p1').me.offers).toHaveLength(0);
    expect(events(m).some((e) => e.e === 'offerAnswer' && !e.accept)).toBe(true);
    m.queueCommand('p0', { t: 'pact', to: 'p1' });
    m.step();
    m.queueCommand('p1', { t: 'answer', kind: 'pact', from: 'p0', accept: true });
    m.step();
    const p0 = m.world.players.get('p0')!, p1 = m.world.players.get('p1')!;
    expect(p0.allies.has('p1')).toBe(true);
    expect(p0.passage.has('p1') && p1.passage.has('p0')).toBe(true);
    // rupture : « Traître », terres refermées
    m.queueCommand('p0', { t: 'breakPact' });
    m.step();
    expect(m.viewFor('p1').players.find((p) => p.id === 'p0')!.traitor).toBe(true);
    expect(p0.passage.has('p1') || p1.passage.has('p0')).toBe(false);
  });

  it.skip('échange commercial proposé : l’autre accepte, le lien se crée', () => {
    const m = playingMatch(undefined, [[600, 600], [1500, 600]]);
    createBuilding(m.world, 'p0', 'market', 750, 600);
    createBuilding(m.world, 'p1', 'market', 1350, 600);
    m.queueCommand('p0', { t: 'offer', kind: 'trade', to: 'p1' });
    m.step();
    expect(m.viewFor('p1').me.offers).toEqual([expect.objectContaining({ kind: 'trade', from: 'p0' })]);
    expect(m.viewFor('p0').me.offersSent).toEqual([{ kind: 'trade', to: 'p1' }]);
    expect(m.world.routes.size).toBe(0);
    m.queueCommand('p1', { t: 'answer', kind: 'trade', from: 'p0', accept: true });
    m.step();
    m.step();
    expect(m.world.routes.size).toBe(1);
    expect(m.world.offers).toHaveLength(0);
  });

  it.skip('une proposition expire', () => {
    const m = playingMatch();
    m.queueCommand('p0', { t: 'offer', kind: 'passage', to: 'p1' });
    m.step();
    expect(m.viewFor('p1').me.offers).toHaveLength(1);
    run(m, CONFIG.diplomacy.offerSeconds + 1);
    expect(m.viewFor('p1').me.offers).toHaveLength(0);
  });
});

describe('droit de passage', () => {
  it.skip('fermé par défaut : l’intrusion est annoncée au propriétaire, et les routes ne servent pas', () => {
    const m = playingMatch();
    const a = spawnArmy(m.world, 'p1', 20, 700, 700); // dans la zone de p0
    a.path = [{ x: 900, y: 700 }];
    const ev = collect(m, 1.1).find((e) => e.e === 'trespass');
    expect(ev).toMatchObject({ owner: 'p0', by: 'p1' });
    // routes : sur une route de p0, sans passage, pas de bonus
    const cell = m.world.terrain.cell, w = m.world.terrain.w;
    const k = Math.floor(700 / cell) * w + Math.floor(700 / cell);
    m.world.nav.road[k] = 1.5;
    const with_ = armySpeed(m.world, 700, 700, 20), without = armySpeed(m.world, 700, 700, 20, false);
    expect(with_).toBeGreaterThan(without);
    a.x = 700; a.y = 700; a.path = [{ x: 1000, y: 700 }];
    const x0 = a.x;
    m.step();
    expect(a.x - x0).toBeLessThan((without + with_) / 2 / CONFIG.tickRate);
    // passage ouvert : plus d'annonce, la route sert
    m.queueCommand('p0', { t: 'passage', with: 'p1', open: true });
    m.step();
    a.x = 700; a.y = 700; a.path = [{ x: 1000, y: 700 }];
    m.step();
    expect(a.x - 700).toBeGreaterThan((without + with_) / 2 / CONFIG.tickRate);
    m.world.trespassAt.clear();
    expect(collect(m, 1.1).some((e) => e.e === 'trespass')).toBe(false);
  });

  it.skip('demande de passage acceptée', () => {
    const m = playingMatch();
    m.queueCommand('p1', { t: 'offer', kind: 'passage', to: 'p0' });
    m.step();
    m.queueCommand('p0', { t: 'answer', kind: 'passage', from: 'p1', accept: true });
    m.step();
    expect(m.world.players.get('p0')!.passage.has('p1')).toBe(true);
    expect(m.viewFor('p1').players.find((p) => p.id === 'p0')!.passageForMe).toBe(true);
  });
});

describe('commerce mûrissant', () => {
  const setup = (third = false) => {
    const m = playingMatch(undefined, third ? [[600, 600], [1500, 600], [600, 3000], [3000, 3000], [3000, 1800]] : [[600, 600], [1500, 600]]);
    createBuilding(m.world, 'p0', 'market', 750, 600);
    createBuilding(m.world, 'p1', 'market', 1350, 600);
    m.queueCommand('p0', { t: 'trade', with: 'p1', open: true });
    m.queueCommand('p1', { t: 'trade', with: 'p0', open: true });
    m.step(); m.step();
    return { m, r: [...m.world.routes.values()][0] };
  };

  it.skip('×1 au départ, ×maxMult après matureSeconds ; l’or suit la taille des économies', () => {
    const { m, r } = setup();
    expect(maturity(m.world, r)).toBeCloseTo(1, 2);
    m.world.tick += CONFIG.trade.matureSeconds * CONFIG.tickRate / 2;
    expect(maturity(m.world, r)).toBeCloseTo((1 + CONFIG.trade.maxMult) / 2, 2);
    m.world.tick += CONFIG.trade.matureSeconds * CONFIG.tickRate;
    expect(maturity(m.world, r)).toBeCloseTo(CONFIG.trade.maxMult, 5);
    expect(m.viewFor('p0').routes[0].mature).toBe(1);
    // économies : deux royaumes riches gagnent plus que deux pauvres (bornes)
    expect(econFactor(40, 40)).toBeGreaterThan(econFactor(4, 4));
    expect(econFactor(1000, 1000)).toBe(CONFIG.trade.econMax);
    expect(routeGold(1000, 2, 3)).toBe(Math.round(CONFIG.trade.goldPer1000 * 6));
  });

  it.skip('remise à zéro : caravane pillée, guerre entre les deux, rupture de pacte', () => {
    const { m, r } = setup();
    const ripe = () => { r.since = m.world.tick - CONFIG.trade.matureSeconds * CONFIG.tickRate; };
    // pillage : un tiers pille une caravane mûre
    const m3 = playingMatch(undefined, [[600, 600], [1500, 600], [1000, 1400]]);
    createBuilding(m3.world, 'p0', 'market', 750, 600);
    createBuilding(m3.world, 'p1', 'market', 1350, 600);
    m3.queueCommand('p0', { t: 'trade', with: 'p1', open: true });
    m3.queueCommand('p1', { t: 'trade', with: 'p0', open: true });
    m3.step(); m3.step();
    const r3 = [...m3.world.routes.values()][0];
    r3.since = m3.world.tick - CONFIG.trade.matureSeconds * CONFIG.tickRate;
    run(m3, 1);
    const c3 = [...m3.world.caravans.values()][0];
    spawnArmy(m3.world, 'p2', 5, c3.x + 20, c3.y);
    expect(collect(m3, 2).some((e) => e.e === 'convoyLooted')).toBe(true);
    expect(m3.world.stats.matureRoutesLost).toBeGreaterThan(0);
    expect(maturity(m3.world, r3)).toBeLessThan(1.1);
    // guerre : siège de p1 sur un bâtiment de p0
    ripe();
    const f = createBuilding(m.world, 'p0', 'village', 800, 800);
    const att = spawnArmy(m.world, 'p1', 30, f.x + f.r + 5, f.y);
    att.target = { t: 'building', id: f.id };
    run(m, 2);
    expect(maturity(m.world, r)).toBeLessThan(1.1);
    // rupture de pacte
    const m2 = setup(true);
    m2.m.queueCommand('p0', { t: 'pact', to: 'p1' });
    m2.m.step();
    m2.m.queueCommand('p1', { t: 'answer', kind: 'pact', from: 'p0', accept: true });
    m2.m.step();
    m2.r.since = m2.m.world.tick - CONFIG.trade.matureSeconds * CONFIG.tickRate;
    m2.m.queueCommand('p1', { t: 'breakPact' });
    m2.m.step();
    expect(maturity(m2.m.world, m2.r)).toBeLessThan(1.1);
  });
});
