// Refonte « Lieux, colonnes et châteaux », étape 1 (docs/rework.md) : les tests marqués `it.skip` portent sur des
// systèmes débranchés (or, réserve, sièges à durée, villes libres, zones rattachées, diplomatie, ancien bot…). Gardés, pas supprimés.
import { describe, expect, it } from 'vitest';
import { CONFIG, NEUTRAL, allied, armySpeed, createBuilding, fieldCost, incomeOf, kingdomPowers, sizeSpeed, spawnArmy, orderArmy, Match, offerPact, acceptPact, breakPact, colorDistance, routeGold } from '../src';
import { fixedCastleInfluence, flatTerrain, playingMatch, run, freeEconomy } from './helpers';

freeEconomy();
fixedCastleInfluence();

const castleOf = (m: Match, pid: string) => m.world.buildings.get(m.world.players.get(pid)!.castleId!)!;

/** Détruit le château de `victim` par un siège complet d'une armée de `by`. */
function takeCastle(m: Match, by: string, victim: string, count = 400) {
  const c = castleOf(m, victim);
  const a = spawnArmy(m.world, by, count, c.x - c.r - 40, c.y);
  m.queueCommand(by, { t: 'move', army: a.id, x: c.x, y: c.y, target: { t: 'building', id: c.id } });
  run(m, CONFIG.siege.seconds.castle + 8);
  return c;
}

describe('économie', () => {
  it.skip('le prix des champs augmente de 25 % par champ possédé', () => {
    expect(fieldCost(0)).toBe(CONFIG.economy.fieldCost);
    expect(fieldCost(4)).toBe(Math.round(CONFIG.economy.fieldCost * 2));
    const m = playingMatch();
    const p = m.world.players.get('p0')!;
    p.gold = 1000;
    m.queueCommand('p0', { t: 'build', kind: 'field', x: 800, y: 600 });
    m.step();
    expect(p.gold).toBeCloseTo(1000 - fieldCost(0), 0);
    const before = p.gold;
    m.queueCommand('p0', { t: 'build', kind: 'field', x: 600, y: 850 });
    m.step();
    expect(before - p.gold).toBeCloseTo(fieldCost(1), 0);
    expect(m.viewFor('p0').me.fieldCost).toBe(fieldCost(2));
  });

  it('un champ pousse avant de produire ; deux champs voisins ne se gênent pas', () => {
    const m = playingMatch();
    const lone = createBuilding(m.world, 'p0', 'field', 900, 900);
    expect(incomeOf(m.world, 'p0').fields).toBe(0); // pas encore poussé
    run(m, CONFIG.economy.fieldGrowTime + 1);
    const alone = incomeOf(m.world, 'p0').fields;
    expect(alone).toBeCloseTo(CONFIG.economy.fieldIncome * lone.fertility, 5);
    createBuilding(m.world, 'p1', 'field', 1000, 900); // voisin à 100 unités
    run(m, CONFIG.economy.fieldGrowTime + 1);
    expect(incomeOf(m.world, 'p0').fields).toBeCloseTo(alone, 5);
  });

});

describe('armées', () => {
  it('les grosses armées sont plus lentes', () => {
    expect(sizeSpeed(5)).toBeGreaterThan(sizeSpeed(50));
    expect(sizeSpeed(50)).toBeGreaterThan(sizeSpeed(300));
    const m = playingMatch();
    expect(armySpeed(m.world, 1000, 1000, 10)).toBeGreaterThan(armySpeed(m.world, 1000, 1000, 200));
  });

  it('les grosses armées se voient de plus loin', () => {
    const m = playingMatch();
    const c = castleOf(m, 'p0');
    const d = CONFIG.castle.vision[0] + 120;
    const small = spawnArmy(m.world, 'p1', 5, c.x + d, c.y);
    const big = spawnArmy(m.world, 'p1', 200, c.x, c.y + d);
    const ids = m.viewFor('p0').armies.filter((a) => !a.approx).map((a) => a.id);
    expect(ids).toContain(big.id);
    expect(ids).not.toContain(small.id);
  });

  it.skip('lisibilité : châteaux toujours visibles, armées lointaines arrondies, grandes marches signalées', () => {
    const m = playingMatch();
    const c0 = castleOf(m, 'p0'), c1 = castleOf(m, 'p1');
    c1.garrison = 37;
    const v = m.viewFor('p0');
    const seen = v.buildings.find((b) => b.id === c1.id)!;
    expect(seen.stale).toBe(true);
    expect(seen.garrison).toBe(-1);
    // dans le rayon élargi : effectif arrondi par tranche
    const d = CONFIG.castle.vision[c0.level] + CONFIG.army.visibilityMax + 300;
    const far = spawnArmy(m.world, 'p1', 43, c0.x + d, c0.y);
    const away = spawnArmy(m.world, 'p1', 43, c0.x + d + CONFIG.fog.farExtra + 400, c0.y);
    const big = spawnArmy(m.world, 'p1', 230, c0.x + d + CONFIG.fog.farExtra + 400, c0.y + 300);
    orderArmy(m.world, big, c0.x, c0.y + 300);
    const v2 = m.viewFor('p0');
    const fa = v2.armies.find((a) => a.id === far.id)!;
    expect(fa.approx).toBe(true);
    expect(fa.count).toBe(50);
    expect(v2.armies.some((a) => a.id === away.id)).toBe(false);
    const march = v2.marches.find((a) => a.id === big.id)!;
    expect(march.count).toBe(200);
    // puissance : exacte pour soi, arrondie pour les autres
    const p1 = v2.players.find((p) => p.id === 'p1')!;
    expect(p1.power < 100 || p1.power % 10 === 0).toBe(true);
    expect(v2.me.soldiers).toBe(v2.me.inArmies + v2.me.reserve);
  });

  it.skip('la partie génère des villes libres des quatre sortes, deux bourgs près de chaque emplacement de départ', () => {
    const m = new (playingMatch().constructor as typeof Match)(11, [{ id: 'a', name: 'A', isBot: true }, { id: 'b', name: 'B', isBot: true }, { id: 'c', name: 'C', isBot: true }, { id: 'd', name: 'D', isBot: true }]);
    const towns = [...m.world.buildings.values()].filter((b) => b.kind === 'town');
    expect(towns.every((t) => t.owner === NEUTRAL && t.garrison >= 1)).toBe(true);
    expect(new Set(towns.map((t) => t.town))).toEqual(new Set(['bourg', 'fertile', 'passage', 'riche']));
    for (const p of m.world.players.values()) {
      const c = m.world.buildings.get(p.castleId!)!;
      const near = towns.filter((t) => t.town === 'bourg' && Math.hypot(t.x - c.x, t.y - c.y) <= CONFIG.towns.start.distance[1] + 1);
      expect(near.length).toBeGreaterThanOrEqual(CONFIG.towns.start.perPlayer);
    }
  });
});

describe('fin de partie garantie', () => {
  const at = (m: Match, minutes: number) => { m.world.tick = m.world.placementEnds + Math.round(minutes * 60 * CONFIG.tickRate); };

  it.skip('pas de tour offerte au départ, mais des bourgs faiblement défendus autour de chaque château', () => {
    const m = new Match(4, [{ id: 'a', name: 'A', isBot: false }, { id: 'b', name: 'B', isBot: false }], flatTerrain());
    run(m, CONFIG.placement.duration + 1);
    const S = CONFIG.towns.start;
    for (const pid of ['a', 'b']) {
      const c = m.world.buildings.get(m.world.players.get(pid)!.castleId!)!;
      expect([...m.world.buildings.values()].some((b) => b.owner === pid && b.kind === 'tower')).toBe(false);
      const near = [...m.world.buildings.values()].filter((b) => b.town === 'bourg' && Math.hypot(b.x - c.x, b.y - c.y) <= S.distance[1] + 1);
      expect(near.length).toBe(S.perPlayer);
      for (const b of near) expect(b.garrison).toBeLessThanOrEqual(CONFIG.towns.kinds.bourg.garrison[1] * 1.05);
    }
  });

  it('trêve du début : les châteaux des joueurs sont inattaquables, les camps neutres non', () => {
    const m = playingMatch();
    m.world.truceEnds = m.world.tick + 60 * CONFIG.tickRate;
    const a = spawnArmy(m.world, 'p0', 200, 2900, 2900);
    const enemy = castleOf(m, 'p1');
    expect(orderArmy(m.world, a, enemy.x, enemy.y, { t: 'building', id: enemy.id })).toMatch(/Trêve/);
    a.x = enemy.x + enemy.r + a.r; a.y = enemy.y; // collée au château : pas de siège pendant la trêve
    run(m, 5);
    expect(castleOf(m, 'p1').owner).toBe('p1');
    expect(m.viewFor('p0').truce).toBeGreaterThan(0);
  });

  it.skip('tours : prix fixe, et elles signalent les troupes ennemies en vue', () => {
    const m = playingMatch();
    const p = m.world.players.get('p0')!;
    m.queueCommand('p0', { t: 'build', kind: 'tower', x: 800, y: 600 });
    m.step();
    expect(10000 - p.gold).toBeCloseTo(CONFIG.buildings.tower.cost, 0);
    const before = p.gold;
    m.queueCommand('p0', { t: 'build', kind: 'tower', x: 600, y: 850 });
    m.step();
    expect(before - p.gold).toBeCloseTo(CONFIG.buildings.tower.cost, 0);
    // une troupe ennemie passe en vue (hors de portée de tir) : alerte au propriétaire, pas à l'ennemi
    spawnArmy(m.world, 'p1', 40, 800 + CONFIG.buildings.tower.vision - 60, 600);
    m.step();
    const alert = m.world.events.find((e) => e.e === 'towerAlert');
    expect(alert).toBeTruthy();
    expect(m.viewFor('p0', m.world.events).events.some((e) => e.e === 'towerAlert')).toBe(true);
    expect(m.viewFor('p1', m.world.events).events.some((e) => e.e === 'towerAlert')).toBe(false);
  });

  it.skip('à la minute du score, le royaume le plus puissant gagne', () => {
    const m = playingMatch(undefined, [[600, 600], [4200, 4200], [600, 4200]]);
    m.world.players.get('p2')!.reserve = 300;
    at(m, CONFIG.score.at);
    m.step();
    expect(m.world.phase).toBe('over');
    expect(m.world.victory).toBe('score');
    expect(m.world.winners).toEqual(['p2']);
    expect(kingdomPowers(m.world).size).toBe(3);
    expect([...m.world.players.values()].map((p) => p.rank).sort()).toEqual([1, 2, 3]); // rang final de chacun
  });

  it.skip('la vue indique le nombre de royaumes restants', () => {
    const m = playingMatch(undefined, [[600, 600], [3000, 3000], [600, 3000]]);
    expect(m.viewFor('p0').kingdoms).toBe(3);
    takeCastle(m, 'p0', 'p1');
    expect(m.viewFor('p0').kingdoms).toBe(2);
  });
});

describe('couleurs', () => {
  it('49 joueurs : voisins proches de couleurs bien distinctes, jamais même couleur et même motif', () => {
    const specs = [...Array(49).keys()].map((i) => ({ id: `p${i}`, name: `P${i}`, isBot: i > 0 }));
    const m = new Match(11, specs, flatTerrain());
    const humanColor = m.world.players.get('p0')!.color;
    run(m, CONFIG.placement.duration + 1);
    // l'humain garde sa couleur d'arrivée, et aucun bot ne la porte
    expect(m.world.players.get('p0')!.color).toBe(humanColor);
    expect([...m.world.players.values()].filter((p) => p.color === humanColor)).toHaveLength(1);
    const ps = [...m.world.players.values()].map((p) => ({ p, c: m.world.buildings.get(p.castleId!)! }));
    let minClose = Infinity;
    for (const a of ps) for (const b of ps) {
      if (a === b) continue;
      const d = Math.hypot(a.c.x - b.c.x, a.c.y - b.c.y);
      if (d < 700) minClose = Math.min(minClose, colorDistance(a.p.color, b.p.color));
      if (d < CONFIG.colors.neighborRadius / 2) expect(a.p.color === b.p.color && a.p.pattern === b.p.pattern).toBe(false);
    }
    expect(minClose).toBeGreaterThan(0.08);
  });
});

describe('pactes', () => {
  const six: [number, number][] = [[600, 600], [1800, 600], [3000, 600], [4200, 600], [600, 3000], [3000, 3600]];

  it('pacte : pas d’attaque entre alliés, portes et vision partagées, 3 seigneurs au plus, rupture = Traître', () => {
    const m = playingMatch(flatTerrain(), six);
    expect(offerPact(m.world, 'p4', 'p5')).toBeNull();
    expect(m.viewFor('p5').players.find((p) => p.id === 'p4')!.pactTo).toBe('p5');
    expect(acceptPact(m.world, 'p5', 'p4')).toBeNull();
    expect(allied(m.world, 'p4', 'p5')).toBe(true);
    // vision partagée : p4 voit le château de p5 en détail
    expect(m.viewFor('p4').buildings.find((b) => b.id === castleOf(m, 'p5').id)?.stale).toBeFalsy();
    // un troisième rejoint l'alliance : allié de tous
    expect(offerPact(m.world, 'p0', 'p4')).toBeNull();
    expect(acceptPact(m.world, 'p4', 'p0')).toBeNull();
    expect(allied(m.world, 'p0', 'p5')).toBe(true);
    // pas de quatrième
    expect(offerPact(m.world, 'p1', 'p4')).not.toBeNull();
    // rupture : l'alliance continue sans lui, étiquette Traître
    expect(breakPact(m.world, 'p0')).toBeNull();
    expect(allied(m.world, 'p0', 'p4')).toBe(false);
    expect(allied(m.world, 'p4', 'p5')).toBe(true);
    expect(m.viewFor('p4').players.find((p) => p.id === 'p0')!.traitor).toBe(true);
    m.world.tick += CONFIG.pacts.traitorSeconds * CONFIG.tickRate + 1;
    expect(m.viewFor('p4').players.find((p) => p.id === 'p0')!.traitor).toBe(false);
  });
});

describe('commerce', () => {
  const setup = () => {
    const m = playingMatch(flatTerrain(), [[600, 600], [2400, 600], [600, 2600]]);
    const mk = (pid: string, x: number, y: number) => createBuilding(m.world, pid, 'market', x, y);
    for (const a of ['p0', 'p1', 'p2']) for (const b of ['p0', 'p1', 'p2']) if (a !== b) m.world.players.get(a)!.tradeOpen.add(b);
    return { m, a1: mk('p0', 750, 600), b: mk('p1', 2250, 600), c: mk('p2', 600, 2450) };
  };

  it.skip('commerce ouvert : les marchés voisins commercent, caravanes visibles de tous, l’arrivée paie les deux bouts', () => {
    const { m, a1, b } = setup();
    m.step();
    const r = [...m.world.routes.values()].find((x) => (x.a === a1.id && x.b === b.id) || (x.a === b.id && x.b === a1.id))!;
    expect(r).toBeTruthy();
    // selon la taille des deux économies (bornée), maturité ×1 au départ
    expect(r.gold).toBeGreaterThanOrEqual(routeGold(r.length, CONFIG.trade.econMin) - 1);
    expect(r.gold).toBeLessThanOrEqual(routeGold(r.length, CONFIG.trade.econMax) + 1);
    m.step();
    expect(m.viewFor('p2').routes.length).toBeGreaterThan(0);
    expect(m.viewFor('p1').caravans.length).toBeGreaterThan(0);
    const g0 = m.world.players.get('p0')!.gold, g1 = m.world.players.get('p1')!.gold;
    run(m, r.length / CONFIG.carts.speed + 3);
    expect(m.world.players.get('p0')!.gold - g0).toBeGreaterThanOrEqual(r.gold);
    expect(m.world.players.get('p1')!.gold - g1).toBeGreaterThanOrEqual(r.gold);
  });

  it.skip('une armée ennemie, même petite, pille les caravanes qui la croisent', () => {
    const { m, a1, b } = setup();
    m.step();
    const r = [...m.world.routes.values()].find((x) => x.a === a1.id || x.b === a1.id)!;
    const mid = r.path[Math.floor(r.path.length / 2)];
    spawnArmy(m.world, 'p2', 5, mid.x, mid.y);
    const g2 = m.world.players.get('p2')!.gold;
    run(m, r.length / CONFIG.carts.speed + 3);
    expect(m.world.players.get('p2')!.gold - g2).toBeGreaterThanOrEqual(r.gold);
    void b;
  });

  it.skip('le lien disparaît avec un marché', () => {
    const { m, c } = setup();
    m.step();
    const n = m.world.routes.size;
    expect(n).toBeGreaterThan(0);
    m.world.buildings.delete(c.id);
    m.step();
    expect([...m.world.routes.values()].some((r) => r.a === c.id || r.b === c.id)).toBe(false);
  });
});

describe('conquête et diplomatie', () => {
  const six: [number, number][] = [[600, 600], [3000, 3000], [600, 3000], [3000, 600], [4200, 1800], [1800, 4200]];

  /** Place la partie juste avant `min` minutes de jeu (sur une seconde pleine, la domination se vérifie chaque seconde). */
  const at = (m: Match, min: number) => { m.world.tick = m.world.placementEnds + min * 60 * CONFIG.tickRate - 1; };

  it.skip('domination par la puissance : un camp qui pèse 50 % gagne, mais pas avant 12 min', () => {
    const m = playingMatch(undefined, six);
    for (const p of m.world.players.values()) p.reserve = 50;
    m.world.players.get('p0')!.reserve = 2000;
    at(m, CONFIG.domination.powerFrom - 1);
    m.step();
    expect(m.world.phase).toBe('play'); // trop tôt
    at(m, CONFIG.domination.powerFrom);
    m.step();
    expect(m.world.phase).toBe('over');
    expect(m.world.victory).toBe('domination');
    expect(m.world.winners).toEqual(['p0']);
  });

  it.skip('domination par la puissance : une alliance additionne la puissance de ses membres', () => {
    const m = playingMatch(undefined, six);
    expect(offerPact(m.world, 'p0', 'p1')).toBeNull();
    expect(acceptPact(m.world, 'p1', 'p0')).toBeNull();
    for (const p of m.world.players.values()) p.reserve = 100;
    at(m, CONFIG.domination.powerFrom);
    m.step();
    expect(m.world.phase).toBe('play'); // alliance de 2 sur 6 à puissances égales : un tiers
    // chacun seul resterait sous 50 % (400 contre 400 + 400 + 4 × 100), ensemble ils dépassent
    for (const id of ['p0', 'p1']) m.world.players.get(id)!.reserve = 400;
    at(m, CONFIG.domination.powerFrom + 1);
    m.step();
    expect(m.world.victory).toBe('domination');
    expect(m.world.winners.sort()).toEqual(['p0', 'p1']);
  });

  it.skip('une grande armée en marche est annoncée à tous', () => {
    const m = playingMatch(undefined, six);
    const c = castleOf(m, 'p1');
    const a = spawnArmy(m.world, 'p0', CONFIG.army.marchAnnounce + 10, 1000, 1000);
    m.queueCommand('p0', { t: 'move', army: a.id, x: c.x, y: c.y, target: { t: 'building', id: c.id } });
    m.step();
    expect(m.world.events.some((e) => e.e === 'march' && e.owner === 'p0')).toBe(true);
    expect(m.viewFor('p4').events.some((e) => e.e === 'march')).toBe(true);
  });
});
