// Refonte « Lieux, colonnes et châteaux », étape 1 (docs/rework.md) : règles de base, sur des petites situations
// construites à la main (terrain plat, pas de lieux neutres tirés au hasard).
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  CONFIG, Match, NEUTRAL, addLieu, applyCommand, takeLieu, castleReach, createGame, isLieu, lieuSites, markTerritoryDirty, productionRate, startSpots, territory, territoryAt, type Building, type PlayerId, type TargetRef,
} from '../src';
import { flatTerrain, playPlacement, run, legacyScale } from './helpers';

legacyScale();

/** Partie à deux (ou plus) sur terrain plat : un château par joueur, sans neutres, sans trêve. */
function lieuxMatch(castles: [number, number][] = [[600, 600], [3600, 3600]]) {
  const m = new Match(7, castles.map((_, i) => ({ id: `p${i}`, name: `P${i}`, isBot: false })), flatTerrain(), {
    neutrals: false, spots: castles.map(([x, y]) => ({ x, y })),
  });
  m.world.truceEnds = 0;
  m.world.castleTruceEnds = 0;
  return m;
}
// le partage d'un royaume tombé (`lieux.fall.split`) : rétabli après un test qui le coupe
afterEach(() => { CONFIG.lieux.fall.split = true; });
const castleOf = (m: Match, pid: PlayerId) => m.world.buildings.get(m.world.players.get(pid)!.castleId!)!;
const levy = (m: Match, pid: PlayerId, from: Building[], pct: number, target: TargetRef) =>
  m.queueCommand(pid, { t: 'levy', from: from.map((b) => b.id), pct, target });
const at = (b: Building) => ({ t: 'building' as const, id: b.id });
const columns = (m: Match, pid: PlayerId) => [...m.world.armies.values()].filter((a) => !a.dead && a.owner === pid);


// Ces scénarios attaquent des villages tenus par un royaume : la règle des villages qui suivent leur seigneur
// (`lieux.rally`, testée dans lieux-ralliement) est coupée ici pour qu'ils gardent leur sens.
let rallyKinds = CONFIG.lieux.rally.kinds;
beforeAll(() => { rallyKinds = CONFIG.lieux.rally.kinds; CONFIG.lieux.rally.kinds = []; });
afterAll(() => { CONFIG.lieux.rally.kinds = rallyKinds; });

describe('lieux : production et plafond', () => {
  it('un lieu possédé produit selon sa sorte et sa fertilité, jusqu’à son plafond ; un neutre ne produit pas', () => {
    const m = lieuxMatch();
    const v = addLieu(m.world, 'p0', 'village', 900, 600);
    const n = addLieu(m.world, NEUTRAL, 'village', 900, 900);
    v.garrison = 0;
    const rate = productionRate(v);
    expect(rate).toBeCloseTo(CONFIG.lieux.kinds.village.production * v.prodMult);
    const [lo, hi] = CONFIG.lieux.fertilityFactor;
    expect(v.prodMult).toBeGreaterThanOrEqual(lo);
    expect(v.prodMult).toBeLessThanOrEqual(hi);
    run(m, 10);
    expect(v.garrison).toBeCloseTo(rate * 10, 1);
    expect(n.garrison).toBe(CONFIG.lieux.kinds.village.neutral);
    v.garrison = CONFIG.lieux.kinds.village.cap - 0.1;
    run(m, 10);
    expect(v.garrison).toBe(CONFIG.lieux.kinds.village.cap);
  });

  it('un renfort peut dépasser le plafond ; la production s’arrête et les hommes en trop désertent peu à peu', () => {
    const m = lieuxMatch();
    const c = castleOf(m, 'p0');
    const cap = CONFIG.lieux.kinds.village.cap, p = CONFIG.lieux.desertion.perSecond;
    const v = addLieu(m.world, 'p0', 'village', 900, 600);
    v.garrison = cap;
    c.garrison = 100;
    levy(m, 'p0', [c], 50, at(v));
    run(m, 15);
    expect(columns(m, 'p0')).toHaveLength(0);
    expect(v.garrison).toBeGreaterThan(cap + 40);
    expect(v.garrison).toBeLessThan(cap + 50);
    // une minute plus tard : l'excédent a fondu de 1 − (1 − p)^60 environ, jamais sous le plafond
    const before = v.garrison - cap;
    run(m, 60);
    expect(v.garrison - cap).toBeCloseTo(before * Math.pow(1 - p, 60), 0);
    run(m, 1200);
    expect(v.garrison).toBeGreaterThanOrEqual(cap);
    expect(v.garrison).toBeLessThan(cap + 1);
  });

  it('pas de désertion chez un neutre ni pendant une bataille devant le lieu', () => {
    const m = lieuxMatch([[600, 600], [1100, 600]]);
    const cap = CONFIG.lieux.kinds.village.cap;
    const n = addLieu(m.world, NEUTRAL, 'village', 900, 900);
    n.garrison = cap + 40;
    const b = castleOf(m, 'p1'), a = castleOf(m, 'p0');
    b.garrison = 400; // au-dessus du plafond du château
    a.garrison = 400;
    run(m, 5);
    expect(n.garrison).toBe(cap + 40);
    const capC = CONFIG.lieux.kinds.castle.cap;
    expect(b.garrison).toBeLessThan(400);
    expect(b.garrison).toBeGreaterThan(capC);
    // une bataille devant lui : la garnison ne fond plus que par les combats
    levy(m, 'p0', [a], 100, at(b));
    const inBattle = () => [...m.world.battles.values()].some((bt) => bt.sides.some((sd) => sd.garrison === b.id));
    for (let i = 0; i < 300 && !inBattle(); i++) m.step();
    expect(inBattle()).toBe(true);
    const deserted = m.world.stats.deserted ?? 0;
    for (let i = 0; i < 10 && inBattle(); i++) m.step();
    expect(a.garrison).toBeLessThan(capC); // tout est parti : seule la garnison en bataille est au-dessus de son plafond
    expect(m.world.stats.deserted ?? 0).toBeCloseTo(deserted, 5);
  });
});

describe('lieux : prise', () => {
  it('une colonne plus forte que la garnison (défense comprise) prend le lieu avec ses survivants', () => {
    const m = lieuxMatch();
    const c = castleOf(m, 'p0');
    const n = addLieu(m.world, NEUTRAL, 'bourg', 900, 600); // 25 hommes × 1,1
    c.garrison = 160;
    levy(m, 'p0', [c], 50, at(n)); // 80 hommes
    let taken: number | null = null;
    for (let i = 0; i < 40 * CONFIG.tickRate && taken === null; i++) {
      m.step();
      for (const e of m.world.events) if (e.e === 'lieuTaken' && e.id === n.id && e.by === 'p0') taken = e.garrison;
    }
    expect(n.owner).toBe('p0');
    expect(taken).toBeGreaterThan(30);
    expect(taken).toBeLessThan(80);
    expect(Math.floor(n.garrison)).toBe(taken);
  });

  it('une colonne plus faible échoue : le lieu reste au défenseur, avec ce qui reste de sa garnison', () => {
    const m = lieuxMatch();
    const c = castleOf(m, 'p0');
    const n = addLieu(m.world, NEUTRAL, 'ville', 900, 600); // 40 hommes × 1,25
    c.garrison = 70;
    levy(m, 'p0', [c], 50, at(n));
    run(m, 40);
    expect(n.owner).toBe(NEUTRAL);
    expect(n.garrison).toBeGreaterThan(0);
    expect(n.garrison).toBeLessThan(CONFIG.lieux.kinds.ville.neutral);
    expect(columns(m, 'p0')).toHaveLength(0);
  });

  it('prendre le dernier château d’un royaume l’élimine : ses lieux passent au preneur (sans partage), ses colonnes se dispersent', () => {
    CONFIG.lieux.fall.split = false;
    const m = lieuxMatch([[600, 600], [1100, 600], [3000, 600]]);
    const a = castleOf(m, 'p0'), b = castleOf(m, 'p1');
    const v = addLieu(m.world, 'p1', 'village', 3000, 3000);
    v.garrison = 40;
    const far = castleOf(m, 'p2');
    far.garrison = 5;
    a.garrison = 200;
    b.garrison = 30;
    // une colonne de p1 en marche vers p2 : elle se dispersera à la chute
    levy(m, 'p1', [b], 50, at(far));
    levy(m, 'p0', [a], 50, at(b));
    run(m, 30);
    expect(b.owner).toBe('p0');
    expect(m.world.players.get('p1')!.alive).toBe(false);
    expect(v.owner).toBe('p0');
    expect(v.garrison).toBeGreaterThanOrEqual(40); // garnison gardée (elle a produit en attendant)
    expect(columns(m, 'p1').length).toBe(0);
    expect(m.world.events.some((e) => e.e === 'kingdomFell') || m.world.players.get('p1')!.cause?.startsWith('Dernier château')).toBe(true);
  });

  it('un royaume tombé se partage : chacun prend ce qu’il tient sous son influence, le reste redevient neutre (proposition 1)', () => {
    const m = lieuxMatch([[600, 600], [1100, 600], [3000, 600]]);
    const a = castleOf(m, 'p0'), b = castleOf(m, 'p1');
    const nearP2 = addLieu(m.world, 'p1', 'ville', 2700, 600);
    nearP2.garrison = 90;
    const nearB = addLieu(m.world, 'p1', 'village', 1200, 800);
    nearB.garrison = 30;
    const far = addLieu(m.world, 'p1', 'village', 3000, 3000);
    far.garrison = 45;
    a.garrison = 200;
    b.garrison = 30;
    levy(m, 'p0', [a], 50, at(b));
    run(m, 30);
    expect(b.owner).toBe('p0'); // le château pris va à son preneur
    expect(m.world.players.get('p1')!.alive).toBe(false);
    expect(nearP2.owner).toBe('p2'); // sous l'influence du château de p2
    expect(nearP2.garrison).toBeGreaterThanOrEqual(90); // garnison gardée
    expect(nearB.owner).toBe('p0'); // tenu par le château pris, devenu une ville de p0
    expect(far.owner).toBe(NEUTRAL); // personne : neutre, garnison d'un village neutre
    expect(far.garrison).toBe(CONFIG.lieux.kinds.village.neutral);
    const fell = m.world.events.find((e) => e.e === 'kingdomFell');
    if (fell?.e === 'kingdomFell') expect(fell.shares).toEqual({ p0: 1, p2: 1 });
    expect(m.world.players.get('p1')!.cause).toMatch(/se partagent/);
  });

  it('un royaume qui garde un autre château survit à la prise du premier, qui devient une ville', () => {
    const m = lieuxMatch([[600, 600], [1100, 600]]);
    const a = castleOf(m, 'p0'), b = castleOf(m, 'p1');
    const c2 = addLieu(m.world, 'p1', 'castle', 3000, 3000);
    c2.garrison = 20;
    a.garrison = 200;
    b.garrison = 10;
    b.structures = [{ kind: 'caserne', level: 1, next: 0, left: 0 }, { kind: 'remparts', level: 2, next: 0, left: 0 }];
    expect(m.world.players.get('p1')!.castleId).toBe(b.id);
    levy(m, 'p0', [a], 80, at(b));
    run(m, 30);
    expect(b.owner).toBe('p0');
    expect(m.world.players.get('p1')!.alive).toBe(true);
    expect(c2.owner).toBe('p1');
    // le château pris devient une ville : un seul emplacement, il garde son meilleur aménagement (un niveau perdu)
    expect(b.kind).toBe('ville');
    expect(b.structures).toEqual([{ kind: 'remparts', level: 1, next: 0, left: 0 }]);
    expect(m.world.players.get('p1')!.castleId).toBe(c2.id);
    expect(m.world.players.get('p0')!.castleId).toBe(a.id);
  });

  it('une ville devient un château après la trêve, contre des hommes et un chantier', () => {
    const m = lieuxMatch([[600, 600], [1100, 600]]);
    const v = addLieu(m.world, 'p0', 'ville', 2000, 2000);
    const vil = addLieu(m.world, 'p0', 'village', 2400, 2000);
    v.garrison = 150;
    vil.garrison = 150;
    const R = CONFIG.lieux.raise;
    expect(applyCommand(m.world, 'p0', { t: 'raiseCastle', at: vil.id })).toMatch(/Seule une ville/);
    m.world.truceEnds = m.world.tick + 50;
    expect(applyCommand(m.world, 'p0', { t: 'raiseCastle', at: v.id })).toMatch(/trêve/);
    m.world.truceEnds = m.world.tick;
    expect(applyCommand(m.world, 'p0', { t: 'raiseCastle', at: v.id })).toBeNull();
    expect(v.garrison).toBe(150 - R.cost);
    expect(v.kind).toBe('ville');
    run(m, R.buildSeconds + 1);
    expect(v.kind).toBe('castle');
    expect(v.structures.length).toBe(CONFIG.lieux.kinds.castle.slots);
    // le suivant coûte plus cher
    expect(applyCommand(m.world, 'p0', { t: 'raiseCastle', at: addLieu(m.world, 'p0', 'bourg', 2400, 2400).id })).toMatch(/Seule une ville/);
    const v2 = addLieu(m.world, 'p0', 'ville', 2000, 2400);
    v2.garrison = R.cost;
    expect(applyCommand(m.world, 'p0', { t: 'raiseCastle', at: v2.id })).toMatch(new RegExp(String(R.cost + R.perCastle)));
  });

  it('un château perdu bloque un nouveau château 3 min, puis le rend plus cher (D2)', () => {
    const m = lieuxMatch([[600, 600], [1100, 600]]);
    const R = CONFIG.lieux.raise;
    const second = addLieu(m.world, 'p0', 'castle', 2000, 600);
    const v = addLieu(m.world, 'p0', 'ville', 2000, 2000);
    v.garrison = 1000;
    // p1 prend le second château de p0 : il devient une ville, p0 a perdu un château
    takeLieu(m.world, second, 'p1', 50);
    expect(second.kind).toBe(CONFIG.lieux.castleTaken.becomes);
    expect(m.world.players.get('p0')!.castlesLost).toBe(1);
    expect(applyCommand(m.world, 'p0', { t: 'raiseCastle', at: v.id })).toMatch(/Château perdu/);
    expect(m.world.players.get('p1')!.castlesLost ?? 0).toBe(0);
    run(m, R.lostWait - 5);
    expect(applyCommand(m.world, 'p0', { t: 'raiseCastle', at: v.id })).toMatch(/encore/);
    run(m, 6);
    v.garrison = 1000;
    expect(applyCommand(m.world, 'p0', { t: 'raiseCastle', at: v.id })).toBeNull();
    // un seul château tenu : coût de base plus un château perdu
    expect(v.garrison).toBe(1000 - R.cost - R.perLost);
  });
});

describe('colonnes', () => {
  it('deux colonnes ennemies qui se croisent ne se battent pas', () => {
    const m = lieuxMatch([[600, 1000], [2600, 1000]]);
    const a = castleOf(m, 'p0'), b = castleOf(m, 'p1');
    a.garrison = 100;
    b.garrison = 100;
    levy(m, 'p0', [a], 25, at(b));
    levy(m, 'p1', [b], 25, at(a));
    let met = false;
    for (let i = 0; i < 40 * CONFIG.tickRate; i++) {
      m.step();
      const [x] = columns(m, 'p0'), [y] = columns(m, 'p1');
      if (x && y && Math.hypot(x.x - y.x, x.y - y.y) < x.r + y.r) met = true;
      expect(m.world.battles.size === 0 || [...m.world.battles.values()].every((bt) => bt.sides.some((s) => s.garrison !== null))).toBe(true);
    }
    expect(met).toBe(true);
  });

  it('interception volontaire : une colonne qui en vise une autre la rattrape et l’attaque', () => {
    // la proie marche vers l'est ; le chasseur part d'un château au sud de sa route
    const m = lieuxMatch([[600, 600], [2000, 1100]]);
    const a = castleOf(m, 'p0'), b = castleOf(m, 'p1');
    const far = addLieu(m.world, NEUTRAL, 'village', 3600, 600);
    far.garrison = 10;
    a.garrison = 100;
    b.garrison = 200;
    levy(m, 'p0', [a], 25, at(far));
    run(m, 2);
    const prey = columns(m, 'p0')[0];
    levy(m, 'p1', [b], 50, { t: 'army', id: prey.id });
    let intercepted = false;
    for (let i = 0; i < 60 * CONFIG.tickRate && !intercepted; i++) {
      m.step();
      intercepted = m.world.events.some((e) => e.e === 'intercept' && e.by === 'p1' && e.owner === 'p0');
    }
    expect(intercepted).toBe(true);
    run(m, 20);
    expect(prey.dead).toBe(true);
    expect(far.owner).toBe(NEUTRAL);
    expect(m.world.stats.interceptions).toBe(1);
  });

  it('renfort : une colonne qui arrive sur un de ses lieux attaqués rejoint la garnison', () => {
    const m = lieuxMatch([[600, 600], [1300, 600]]);
    const a = castleOf(m, 'p0'), b = castleOf(m, 'p1');
    const v = addLieu(m.world, 'p0', 'village', 900, 900);
    a.garrison = 200;
    v.garrison = 20;
    b.garrison = 100;
    levy(m, 'p1', [b], 50, at(v)); // 50 contre 20
    run(m, 8);
    expect([...m.world.battles.values()].some((bt) => bt.sides.some((s) => s.garrison === v.id))).toBe(true);
    levy(m, 'p0', [a], 50, at(v)); // +100
    run(m, 40);
    expect(v.owner).toBe('p0');
    expect(v.garrison).toBeGreaterThan(60);
    expect(columns(m, 'p1')).toHaveLength(0);
  });

  it('un lieu en bataille ne peut pas lever', () => {
    const m = lieuxMatch([[600, 600], [1300, 600]]);
    const a = castleOf(m, 'p0'), b = castleOf(m, 'p1');
    a.garrison = 100;
    b.garrison = 100;
    levy(m, 'p1', [b], 50, at(a));
    run(m, 15);
    expect(m.world.battles.size).toBe(1);
    levy(m, 'p0', [a], 25, at(b));
    m.step();
    expect(m.world.events.some((e) => e.e === 'error' && e.player === 'p0' && /bataille/.test(e.msg))).toBe(true);
  });

  it('nouvel ordre : une colonne en marche change de cible et part de là où elle est ; pas en bataille', () => {
    const m = lieuxMatch([[600, 600], [3600, 600]]);
    const c = castleOf(m, 'p0');
    const n = addLieu(m.world, NEUTRAL, 'village', 2000, 600);
    const v = addLieu(m.world, NEUTRAL, 'village', 1200, 1400);
    c.garrison = 100;
    levy(m, 'p0', [c], 50, at(n));
    run(m, 3);
    const [col] = columns(m, 'p0');
    const x0 = col.x;
    expect(x0).toBeGreaterThan(c.x);
    m.queueCommand('p0', { t: 'redirect', armies: [col.id], target: at(v) });
    m.step();
    expect(col.target).toEqual(at(v));
    expect(Math.abs(col.x - x0)).toBeLessThan(10);
    run(m, 30);
    expect(v.owner).toBe('p0');
    expect(n.owner).toBe(NEUTRAL);
    // une colonne en bataille ne peut pas changer d'ordre
    n.garrison = 300;
    c.garrison = 100;
    levy(m, 'p0', [c], 50, at(n));
    for (let i = 0; i < 600 && !columns(m, 'p0').some((a) => a.battle !== null); i++) m.step();
    const [fighting] = columns(m, 'p0').filter((a) => a.battle !== null);
    expect(fighting).toBeDefined();
    m.queueCommand('p0', { t: 'redirect', armies: [fighting.id], target: at(v) });
    m.step();
    expect(m.world.events.some((e) => e.e === 'error' && e.player === 'p0' && /bataille/.test(e.msg))).toBe(true);
  });
});

describe('fin de partie', () => {
  it('élimination seulement sans lieu ni colonne ; victoire du dernier royaume', () => {
    const m = lieuxMatch([[600, 600], [1100, 600]]);
    const a = castleOf(m, 'p0'), b = castleOf(m, 'p1');
    a.garrison = 200;
    b.garrison = 4;
    levy(m, 'p0', [a], 50, at(b));
    run(m, 30);
    expect(b.owner).toBe('p0');
    expect(m.world.players.get('p1')!.alive).toBe(false);
    expect(m.world.phase).toBe('over');
    expect(m.world.winners).toEqual(['p0']);
  });

  it('s’il ne reste que des alliés, les alliances tombent : un seul vainqueur', () => {
    const m = lieuxMatch([[600, 600], [3600, 3600]]);
    const w = m.world;
    w.players.get('p0')!.allies.add('p1');
    w.players.get('p1')!.allies.add('p0');
    m.step();
    expect(w.events.some((e) => e.e === 'alliancesEnd')).toBe(true);
    expect(w.players.get('p0')!.allies.size).toBe(0);
    expect(w.phase).toBe('play');
  });
});

describe('trêve', () => {
  it('pendant la trêve, seuls les neutres sont attaquables (lieux et colonnes)', () => {
    const m = lieuxMatch([[600, 600], [1300, 600]]);
    const w = m.world;
    w.truceEnds = w.tick + 60 * CONFIG.tickRate;
    const a = castleOf(m, 'p0'), b = castleOf(m, 'p1');
    const n = addLieu(w, NEUTRAL, 'village', 600, 1000);
    a.garrison = 100;
    levy(m, 'p0', [a], 25, at(b));
    m.step();
    expect(w.events.some((e) => e.e === 'error' && /Trêve/.test(e.msg))).toBe(true);
    expect(columns(m, 'p0')).toHaveLength(0);
    levy(m, 'p0', [a], 25, at(n));
    run(m, 15);
    expect(n.owner).toBe('p0');
  });

  it('la trêve dure lieux.truce secondes au début de la partie', () => {
    const m = new Match(3, [{ id: 'a', name: 'A', isBot: false }, { id: 'b', name: 'B', isBot: false }], flatTerrain(), { neutrals: false, spots: [{ x: 600, y: 600 }, { x: 3600, y: 3600 }] });
    expect(m.world.truceEnds).toBe(CONFIG.lieux.truce * CONFIG.tickRate);
    expect(m.world.phase).toBe('play');
  });

  it('trêve des châteaux : après la trêve, les autres lieux sont attaquables, pas les châteaux avant lieux.castleTruce', () => {
    const m = lieuxMatch([[600, 600], [1300, 600]]);
    const w = m.world;
    w.castleTruceEnds = w.tick + 60 * CONFIG.tickRate;
    const a = castleOf(m, 'p0'), b = castleOf(m, 'p1');
    const v = addLieu(w, 'p1', 'village', 600, 1000);
    v.garrison = 5;
    a.garrison = 200;
    // le château refuse la levée, le village non
    expect(applyCommand(w, 'p0', { t: 'levy', from: [a.id], pct: 25, target: at(b) })).toMatch(/Trêve des châteaux/);
    levy(m, 'p0', [a], 25, at(v));
    run(m, 15);
    expect(v.owner).toBe('p0');
    // une colonne lancée sur un lieu qui devient château en route rentre chez elle
    const t = addLieu(w, 'p1', 'ville', 1300, 1000);
    levy(m, 'p0', [a], 25, at(t));
    m.step();
    t.kind = 'castle';
    run(m, 20);
    expect(t.owner).toBe('p1');
    // la trêve des châteaux finie, le château s'attaque
    run(m, 40);
    expect(applyCommand(w, 'p0', { t: 'levy', from: [a.id], pct: 25, target: at(b) })).toBeNull();
    expect(new Match(3, [{ id: 'a', name: 'A', isBot: false }], flatTerrain(), { neutrals: false, spots: [{ x: 600, y: 600 }] }).world.castleTruceEnds).toBe(CONFIG.lieux.castleTruce * CONFIG.tickRate);
  });
});

describe('influence du château (jouabilité 1b)', () => {
  it('petite au départ, elle grandit avec les lieux de son maître, jusqu’au plafond', () => {
    const C = CONFIG.lieux.castleInfluence, max = CONFIG.lieux.kinds.castle.influence;
    expect(castleReach(1)).toBe(C.base + C.perLieu);
    expect(castleReach(100)).toBe(max);
    const m = new Match(3, [{ id: 'p0', name: 'P0', isBot: false }], flatTerrain(), { neutrals: false, spots: [{ x: 1000, y: 1000 }] });
    const at = { x: 1000 + castleReach(1) + 60, y: 1000 };
    expect(territoryAt(territory(m.world), at.x, at.y)).toBeNull();
    // des villages loin du château (leur propre zone n'atteint pas le point)
    for (let i = 0; i < 5; i++) addLieu(m.world, 'p0', 'village', 3000, 600 + i * 300);
    markTerritoryDirty(m.world);
    expect(castleReach(6)).toBeGreaterThan(at.x - 1000 + 20);
    expect(territoryAt(territory(m.world), at.x, at.y)).toBe('p0');
  });
});

describe('génération des lieux', () => {
  it('lieux espacés, sur terre accessible, avec des villages près de chaque départ', () => {
    const g = createGame({ seed: 2, bots: 14, map: 'archipel' });
    playPlacement(g);
    const w = g.match.world;
    const lieux = [...w.buildings.values()].filter(isLieu);
    // branche routes : les villages d'un fief sont posés à `routes.forts.villageDistance` de leur fort, à la moitié de l'espacement
    const spacing = CONFIG.routes.enabled ? CONFIG.lieux.spacing / 2 : CONFIG.lieux.spacing;
    for (const a of lieux) for (const b of lieux) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(spacing - 1); // positions arrondies
    if (CONFIG.routes.enabled) {
      const forts = lieux.filter((b) => b.kind === 'fort');
      expect(forts.length).toBeGreaterThanOrEqual(Math.round(CONFIG.routes.forts.perPlayer * 14 * 0.8)); // moins s'il manque de place
      for (const f of forts) {
        const fief = lieux.filter((b) => b.kind === 'village' && b.owner === NEUTRAL && Math.hypot(b.x - f.x, b.y - f.y) <= CONFIG.routes.forts.villageDistance[1] + 1);
        expect(fief.length).toBeGreaterThanOrEqual(1);
      }
    }
    const castles = lieux.filter((b) => b.kind === 'castle');
    expect(castles).toHaveLength(14);
    for (const c of castles) {
      const near = lieux.filter((b) => b.owner === NEUTRAL && Math.hypot(b.x - c.x, b.y - c.y) <= CONFIG.lieux.start.distance[1] + 1);
      expect(near.length).toBeGreaterThanOrEqual(CONFIG.lieux.start.villages);
    }
    const neutrals = lieux.filter((b) => b.owner === NEUTRAL);
    expect(neutrals.length).toBeGreaterThan(14 * CONFIG.lieux.perPlayer * 0.8);
  });

  it('même graine, mêmes lieux', () => {
    const t = flatTerrain();
    const spots = startSpots(t, 4, 5);
    expect(lieuSites(t, spots, 5)).toEqual(lieuSites(t, spots, 5));
  });
});

describe('déterminisme', () => {
  it('deux parties de même graine entre bots sont identiques', () => {
    const play = () => {
      const g = createGame({ seed: 3, bots: 6, map: 'archipel' });
      for (let i = 0; i < 4 * 60 * CONFIG.tickRate; i++) { g.runner.tick(); g.match.step(); }
      const w = g.match.world;
      return JSON.stringify({
        lieux: [...w.buildings.values()].filter(isLieu).map((b) => [b.id, b.owner, Math.round(b.garrison * 1000)]),
        armies: [...w.armies.values()].map((a) => [a.id, a.owner, a.count, Math.round(a.x), Math.round(a.y)]),
        stats: w.stats,
      });
    };
    expect(play()).toBe(play());
  });
});
