import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CONFIG, NEUTRAL, allied, armySpeed, assaultK, createBuilding, fieldCost, garrisonMult, incomeOf, kingdomPowers, cellOf, sizeSpeed, spawnArmy, orderArmy, Match, offerPact, acceptPact, breakPact, colorDistance, routeCost, routeGold } from '../src';
import { flatTerrain, playingMatch, run } from './helpers';

const castleOf = (m: Match, pid: string) => m.world.buildings.get(m.world.players.get(pid)!.castleId!)!;

/** Fait tomber le château de `victim` sous une armée de `by`. */
function takeCastle(m: Match, by: string, victim: string, count = 60) {
  const c = castleOf(m, victim);
  c.garrison = 0;
  c.hp = 10;
  const a = spawnArmy(m.world, by, count, c.x - 100, c.y);
  m.queueCommand(by, { t: 'move', army: a.id, x: c.x, y: c.y, target: { t: 'building', id: c.id } });
  run(m, 6);
  return c;
}

describe('économie', () => {
  it('le prix des champs augmente de 25 % par champ possédé', () => {
    expect(fieldCost(0)).toBe(CONFIG.economy.fieldCost);
    expect(fieldCost(4)).toBe(Math.round(CONFIG.economy.fieldCost * 2));
    const m = playingMatch();
    const p = m.world.players.get('p0')!;
    p.gold = 1000;
    m.queueCommand('p0', { t: 'build', kind: 'field', x: 800, y: 600 });
    m.step();
    // route automatique vers le château incluse dans le prix
    expect(p.gold).toBeCloseTo(1000 - fieldCost(0) - routeCost(200), 0);
    const before = p.gold;
    m.queueCommand('p0', { t: 'build', kind: 'field', x: 600, y: 850 });
    m.step();
    expect(before - p.gold).toBeCloseTo(fieldCost(1) + routeCost(250), 0);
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

  it('l’entretien coûte de l’or ; à court d’or, plus de soldats', () => {
    const m = playingMatch();
    const p = m.world.players.get('p0')!;
    const c = castleOf(m, 'p0');
    c.garrison = 100;
    p.reserve = 50; // la réserve (hors carte) est payée aussi
    spawnArmy(m.world, 'p0', 100, 1000, 1000);
    expect(incomeOf(m.world, 'p0').upkeep).toBeCloseTo(250 * CONFIG.economy.upkeepPerSoldier, 5);
    // entretien > revenu : l'or tombe à 0 et la production s'arrête
    spawnArmy(m.world, 'p0', 400, 1100, 1000);
    p.gold = 1;
    run(m, 5);
    expect(p.gold).toBe(0);
    const g = c.garrison, r = p.reserve;
    run(m, 10);
    expect(c.garrison).toBe(g);
    expect(p.reserve).toBeLessThanOrEqual(r); // plus de production (et la réserve déserte la première)
  });

  it('une armée ennemie pille un champ : son grain et une part du trésor sont volés, il est détruit', () => {
    const m = playingMatch();
    const f = createBuilding(m.world, 'p1', 'field', 2700, 3000);
    f.grain = 30;
    const p0 = m.world.players.get('p0')!, p1 = m.world.players.get('p1')!;
    const a = spawnArmy(m.world, 'p0', CONFIG.army.minAttack, 2600, 3000);
    m.queueCommand('p0', { t: 'move', army: a.id, x: f.x, y: f.y, target: { t: 'building', id: f.id } });
    run(m, 4);
    expect(m.world.buildings.has(f.id)).toBe(false); // feu désactivé : détruit sur le coup
    expect(m.world.fire.active.size).toBe(0);
    expect(p0.gold).toBeCloseTo(10000 + 30 + CONFIG.economy.raidMaxGold, -1);
    expect(p1.gold).toBeLessThan(10000);
  });
});

describe('prise de château : absorption et vassalité', () => {
  it('le vainqueur absorbe or, soldats et bâtiments ; le vaincu devient vassal', () => {
    const m = playingMatch();
    const p1 = m.world.players.get('p1')!;
    p1.gold = 1000;
    const field = createBuilding(m.world, 'p1', 'field', 3000, 3200);
    const village = createBuilding(m.world, 'p1', 'village', 3250, 3000);
    village.garrison = 30;
    const army = spawnArmy(m.world, 'p1', 25, 3600, 3600);
    const gold0 = m.world.players.get('p0')!.gold;
    const c = takeCastle(m, 'p0', 'p1');
    expect(c.kind).toBe('village');
    expect(c.owner).toBe('p0');
    expect(field.owner).toBe('p0');
    expect(village.owner).toBe('p0');
    expect(army.owner).toBe('p0');
    expect(m.world.players.get('p0')!.gold).toBeGreaterThan(gold0 + 1000 * CONFIG.conquest.goldShare - 1);
    expect(p1.alive).toBe(true);
    expect(p1.overlord).toBe('p0');
    expect(p1.castleId).not.toBeNull();
    expect(castleOf(m, 'p1').garrison).toBeGreaterThanOrEqual(CONFIG.conquest.respawnGarrison);
    expect(allied(m.world, 'p0', 'p1')).toBe(true);
    // un seul royaume reste : victoire du seigneur et de son vassal
    expect(m.world.phase).toBe('over');
    expect(m.world.winners.sort()).toEqual(['p0', 'p1']);
  });

  it('le vassal paie un tribut ; la rébellion est encadrée, l’arrête et prévient le seigneur', () => {
    const m = playingMatch(undefined, [[600, 600], [3000, 3000], [600, 3000], [3000, 600], [4200, 1800], [1800, 4200]]);
    takeCastle(m, 'p0', 'p1');
    const inc = incomeOf(m.world, 'p1');
    expect(inc.tributeOut).toBeCloseTo(inc.castle * CONFIG.conquest.tribute, 5);
    expect(incomeOf(m.world, 'p0').tributeIn).toBeCloseTo(inc.tributeOut, 5);
    const rebels = () => m.world.events.some((e) => e.e === 'rebellion' && e.player === 'p1' && e.lord === 'p0');
    // trop tôt : refusé
    m.queueCommand('p1', { t: 'rebel' });
    m.step();
    expect(rebels()).toBe(false);
    expect(m.world.events.some((e) => e.e === 'error' && e.player === 'p1')).toBe(true);
    // délai écoulé mais armée trop faible face au seigneur : refusé
    m.world.players.get('p1')!.vassalSince = m.world.tick - CONFIG.rebellion.lockSeconds * CONFIG.tickRate - 1;
    castleOf(m, 'p0').garrison = 200;
    castleOf(m, 'p1').garrison = 20;
    m.queueCommand('p1', { t: 'rebel' });
    m.step();
    expect(rebels()).toBe(false);
    // armée suffisante : la rébellion passe
    castleOf(m, 'p1').garrison = 200 * CONFIG.rebellion.minArmyShare + 50;
    m.queueCommand('p1', { t: 'rebel' });
    m.step();
    expect(rebels()).toBe(true);
    expect(m.world.players.get('p1')!.overlord).toBeNull();
    expect(m.world.players.get('p1')!.rebelled).toBe(true);
    expect(incomeOf(m.world, 'p1').tributeOut).toBe(0);
    expect(allied(m.world, 'p0', 'p1')).toBe(false);
    // le rebelle repris est éliminé définitivement
    takeCastle(m, 'p2', 'p1', 400);
    expect(m.world.players.get('p1')!.alive).toBe(false);
  });

  it('un vassal ne peut pas attaquer son seigneur ; une seconde chute l’élimine', () => {
    const m = playingMatch(undefined, [[600, 600], [3000, 3000], [600, 3000], [3000, 600], [4200, 1800], [1800, 4200]]);
    takeCastle(m, 'p0', 'p1');
    // l'armée du vassal n'assiège pas le château de son seigneur
    const lordCastle = castleOf(m, 'p0');
    const a = spawnArmy(m.world, 'p1', 50, lordCastle.x + 120, lordCastle.y);
    const hp = lordCastle.hp;
    m.queueCommand('p1', { t: 'move', army: a.id, x: lordCastle.x, y: lordCastle.y, target: { t: 'building', id: lordCastle.id } });
    run(m, 6);
    expect(lordCastle.hp).toBe(hp);
    expect(lordCastle.garrison).toBeGreaterThan(0);
    // le troisième joueur prend le château du vassal : élimination définitive
    takeCastle(m, 'p2', 'p1');
    expect(m.world.players.get('p1')!.alive).toBe(false);
  });

  it('les vassaux d’un seigneur vaincu passent au nouveau seigneur', () => {
    const m = playingMatch(undefined, [[600, 600], [3000, 3000], [600, 3000], [3000, 600], [4200, 1800], [1800, 4200]]);
    takeCastle(m, 'p1', 'p2'); // p2 vassal de p1
    expect(m.world.players.get('p2')!.overlord).toBe('p1');
    takeCastle(m, 'p0', 'p1'); // p1 tombe : p1 et p2 deviennent vassaux de p0
    expect(m.world.players.get('p1')!.overlord).toBe('p0');
    expect(m.world.players.get('p2')!.overlord).toBe('p0');
  });

  it('le bonus défensif du château augmente avec son niveau', () => {
    const d = CONFIG.castle.defense;
    expect(d[0]).toBeLessThan(d[1]);
    expect(d[1]).toBeLessThan(d[2]);
  });
});

describe('armées et sites neutres', () => {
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

  it('lisibilité : châteaux toujours visibles, armées lointaines arrondies, grandes marches signalées', () => {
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
    expect(v2.me.soldiers).toBe(v2.me.garrisoned + v2.me.inArmies + v2.me.reserve);
  });

  it('prendre un camp de bandits rapporte de l’or ; un site rapporte un revenu', () => {
    const m = playingMatch();
    const camp = createBuilding(m.world, NEUTRAL, 'camp', 1200, 600);
    camp.garrison = 10;
    const hamlet = createBuilding(m.world, NEUTRAL, 'site', 600, 1200);
    hamlet.garrison = 8;
    const p0 = m.world.players.get('p0')!;
    const g0 = p0.gold;
    const a = spawnArmy(m.world, 'p0', 40, 1100, 600);
    m.queueCommand('p0', { t: 'move', army: a.id, x: camp.x, y: camp.y, target: { t: 'building', id: camp.id } });
    const b = spawnArmy(m.world, 'p0', 40, 600, 1100);
    m.queueCommand('p0', { t: 'move', army: b.id, x: hamlet.x, y: hamlet.y, target: { t: 'building', id: hamlet.id } });
    run(m, 30);
    expect(m.world.buildings.has(camp.id)).toBe(false);
    expect(hamlet.owner).toBe('p0');
    expect(p0.gold).toBeGreaterThan(g0 + CONFIG.neutrals.camp.reward - 1);
    expect(incomeOf(m.world, 'p0').holdings).toBeCloseTo(CONFIG.neutrals.site.income, 5);
  });

  it('la partie génère des sites neutres, dont la mine et la ville au centre', () => {
    const m = new (playingMatch().constructor as typeof Match)(11, [{ id: 'a', name: 'A', isBot: true }]);
    const kinds = [...m.world.buildings.values()].map((b) => b.kind);
    const rich = [...m.world.buildings.values()].filter((b) => b.kind === 'site' && b.level > 0);
    expect(rich.length).toBe(CONFIG.neutrals.richSites);
    expect(new Set(kinds.filter((k) => k !== 'wall'))).toEqual(new Set(['camp', 'site']));
    expect(kinds.filter((k) => k === 'camp').length).toBeGreaterThan(CONFIG.neutrals.camps / 2);
    for (const b of rich) {
      expect(Math.hypot(b.x - 2400, b.y - 2400)).toBeLessThan(CONFIG.neutrals.centerSpread * 1.6);
    }
  });
});

describe('fin de partie garantie', () => {
  const at = (m: Match, minutes: number) => { m.world.tick = m.world.placementEnds + Math.round(minutes * 60 * CONFIG.tickRate); };

  it('les engins de siège réduisent peu à peu le bonus défensif de la garnison', () => {
    const m = playingMatch();
    const c = castleOf(m, 'p1');
    c.level = 1; // le niveau 1 n'a pas de bonus défensif
    const a = spawnArmy(m.world, 'p0', 10, c.x - 60, c.y);
    a.sieging = c.id;
    a.siegeSince = m.world.tick;
    const full = garrisonMult(m.world, c, a);
    expect(full).toBeGreaterThan(1);
    m.world.tick += (CONFIG.siege.assaultDelay + CONFIG.siege.assaultRamp / 2) * CONFIG.tickRate;
    expect(assaultK(m.world, a)).toBeCloseTo(0.5, 1);
    expect(garrisonMult(m.world, c, a)).toBeLessThan(full);
    m.world.tick += CONFIG.siege.assaultRamp * CONFIG.tickRate;
    expect(garrisonMult(m.world, c, a)).toBeCloseTo(1, 5);
  });

  it('pas de tour offerte au départ, mais des petits camps neutres autour de chaque château', () => {
    const m = new Match(4, [{ id: 'a', name: 'A', isBot: false }, { id: 'b', name: 'B', isBot: false }], flatTerrain());
    run(m, CONFIG.placement.duration + 1);
    const S = CONFIG.neutrals.startCamps;
    for (const pid of ['a', 'b']) {
      const c = m.world.buildings.get(m.world.players.get(pid)!.castleId!)!;
      expect([...m.world.buildings.values()].some((b) => b.owner === pid && b.kind === 'tower')).toBe(false);
      const near = [...m.world.buildings.values()].filter((b) => b.kind === 'camp' && b.reward === S.reward && Math.hypot(b.x - c.x, b.y - c.y) <= S.maxDistance + 1);
      expect(near.length).toBe(S.perPlayer);
      for (const b of near) expect(b.garrison).toBeLessThanOrEqual(S.garrison[1]);
    }
  });

  it('caisse vide : les soldats impayés désertent, le plus gros groupe d’abord', () => {
    const m = playingMatch();
    const p = m.world.players.get('p0')!;
    const big = spawnArmy(m.world, 'p0', 3000, 900, 900);
    p.gold = 0;
    run(m, 10);
    expect(big.count).toBeLessThan(3000);
    expect(m.world.stats.deserted).toBeGreaterThan(0);
    expect(m.viewFor('p0').me.deserting).toBe(true);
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

  it('tours : prix fixe, et elles signalent les troupes ennemies en vue', () => {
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

  it('à la minute du score, le royaume le plus puissant gagne', () => {
    const m = playingMatch(undefined, [[600, 600], [4200, 4200], [600, 4200]]);
    castleOf(m, 'p2').garrison = 300;
    at(m, CONFIG.score.at);
    m.step();
    expect(m.world.phase).toBe('over');
    expect(m.world.victory).toBe('score');
    expect(m.world.winners).toEqual(['p2']);
    expect(kingdomPowers(m.world).size).toBe(3);
    expect([...m.world.players.values()].map((p) => p.rank).sort()).toEqual([1, 2, 3]); // rang final de chacun
  });

  it('la vue indique le nombre de royaumes restants', () => {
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

describe('allégeance et pactes', () => {
  const six: [number, number][] = [[600, 600], [1800, 600], [3000, 600], [4200, 600], [600, 3000], [3000, 3600]];
  it('un royaume très puissant peut toujours recevoir une allégeance', () => {
    const m = playingMatch(flatTerrain(), six);
    for (const v of ['p1', 'p2']) m.world.players.get(v)!.overlord = 'p0';
    castleOf(m, 'p0').garrison = 300;
    m.queueCommand('p4', { t: 'fealty', to: 'p0' });
    m.step();
    expect(m.world.players.get('p4')!.fealtyTo).toBe('p0');
  });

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
    return { m, a1: mk('p0', 750, 600), a2: mk('p0', 600, 800), b: mk('p1', 2250, 600), c: mk('p2', 600, 2450) };
  };

  it('route entre ses marchés : prix selon la longueur, convois qui rapportent, armées plus rapides dessus', () => {
    const { m, a1, a2 } = setup();
    const p = m.world.players.get('p0')!;
    const g0 = p.gold;
    m.queueCommand('p0', { t: 'route', from: a1.id, to: a2.id });
    m.step();
    const r = [...m.world.routes.values()][0];
    expect(r).toBeTruthy();
    expect(g0 - p.gold).toBeCloseTo(routeCost(r.length), 0);
    m.step();
    expect(m.viewFor('p1').routes).toHaveLength(1); // visible de tous
    expect(m.viewFor('p1').caravans.length).toBeGreaterThan(0);
    expect(armySpeed(m.world, r.path[1].x, r.path[1].y, 30)).toBeGreaterThan(armySpeed(m.world, 1500, 1500, 30));
    const g1 = p.gold;
    run(m, r.length / CONFIG.carts.roadSpeed + 2);
    expect(p.gold - g1).toBeGreaterThanOrEqual(r.gold);
  });

  it('lointain : plus cher et bien plus rentable ; vers un non-allié il faut son accord', () => {
    expect(routeCost(2400)).toBeGreaterThan(routeCost(600));
    expect(routeGold(2400) / CONFIG.trade.caravanEvery).toBeGreaterThan((routeGold(600) / CONFIG.trade.caravanEvery) * 3);
    const { m, a1, b } = setup();
    m.queueCommand('p0', { t: 'route', from: a1.id, to: b.id });
    m.step();
    expect(m.world.routes.size).toBe(0);
    expect(m.viewFor('p1').players.find((p) => p.id === 'p0')!.routeOffer?.b).toBe(b.id);
    const g0 = m.world.players.get('p0')!.gold, g1 = m.world.players.get('p1')!.gold;
    m.queueCommand('p1', { t: 'acceptRoute', from: 'p0' });
    m.step();
    const r = [...m.world.routes.values()][0];
    expect(r).toBeTruthy();
    expect(g0 - m.world.players.get('p0')!.gold).toBeCloseTo(routeCost(r.length), 0); // le proposant paie
    // une arrivée paie les deux bouts
    run(m, r.length / CONFIG.carts.roadSpeed + 1);
    expect(m.world.players.get('p1')!.gold - g1).toBeGreaterThanOrEqual(r.gold);
  });

  it('convois de marchandises : mêmes règles que le grain (pillés au contact, sauf escorte)', () => {
    const { m, a1, a2 } = setup();
    m.queueCommand('p0', { t: 'route', from: a1.id, to: a2.id });
    m.step();
    const r = [...m.world.routes.values()][0];
    const mid = r.path[Math.floor(r.path.length / 2)];
    const thief = spawnArmy(m.world, 'p2', 20, mid.x, mid.y);
    const g2 = m.world.players.get('p2')!.gold;
    run(m, r.length / CONFIG.carts.roadSpeed + 2);
    expect(m.world.players.get('p2')!.gold - g2).toBeGreaterThanOrEqual(r.gold);
    // escorte plus nombreuse que le pillard : les convois passent
    spawnArmy(m.world, 'p0', 40, mid.x + 60, mid.y);
    const loot = m.world.players.get('p2')!.stats.lootGold;
    run(m, CONFIG.trade.caravanEvery * 3);
    expect(m.world.players.get('p2')!.stats.lootGold).toBe(loot);
    expect(thief.dead).toBe(false);
  });

  it('un allié commerce sans accord ; la route disparaît avec un marché', () => {
    const { m, a1, c } = setup();
    expect(offerPact(m.world, 'p0', 'p2')).toBeNull();
    expect(acceptPact(m.world, 'p2', 'p0')).toBeNull();
    m.queueCommand('p0', { t: 'route', from: a1.id, to: c.id });
    m.step();
    expect(m.world.routes.size).toBe(1);
    m.world.buildings.delete(c.id);
    m.step();
    expect(m.world.routes.size).toBe(0);
  });
});

describe('conquête et diplomatie', () => {
  const six: [number, number][] = [[600, 600], [3000, 3000], [600, 3000], [3000, 600], [4200, 1800], [1800, 4200]];

  it('allégeance volontaire : proposition, acceptation, les vassaux suivent', () => {
    const m = playingMatch(undefined, six);
    takeCastle(m, 'p2', 'p3'); // p3 vassal de p2
    m.queueCommand('p2', { t: 'fealty', to: 'p0' });
    m.step();
    expect(m.viewFor('p0').players.find((p) => p.id === 'p2')!.fealtyTo).toBe('p0');
    expect(m.viewFor('p1').players.find((p) => p.id === 'p2')!.fealtyTo).toBeNull();
    m.queueCommand('p0', { t: 'acceptFealty', from: 'p2' });
    m.step();
    expect(m.world.players.get('p2')!.overlord).toBe('p0');
    expect(m.world.players.get('p3')!.overlord).toBe('p0');
    expect(m.world.events.some((e) => e.e === 'fealty' && e.vassal === 'p2' && e.lord === 'p0')).toBe(true);
    // sans proposition, pas d'acceptation possible
    m.queueCommand('p0', { t: 'acceptFealty', from: 'p1' });
    m.step();
    expect(m.world.players.get('p1')!.overlord).toBeNull();
  });

  it('le seigneur est prévenu quand son vassal est attaqué', () => {
    const m = playingMatch(undefined, six);
    takeCastle(m, 'p0', 'p1');
    const c = castleOf(m, 'p1');
    const a = spawnArmy(m.world, 'p2', 300, c.x - 80, c.y);
    m.queueCommand('p2', { t: 'move', army: a.id, x: c.x, y: c.y, target: { t: 'building', id: c.id } });
    let seen = false;
    for (let i = 0; i < 40 && !seen; i++) { m.step(); seen = m.world.events.some((e) => e.e === 'vassalAttacked' && e.lord === 'p0' && e.vassal === 'p1'); }
    expect(seen).toBe(true);
  });

  it('chute en cascade : le royaume entier passe au vainqueur', () => {
    const m = playingMatch(undefined, six);
    takeCastle(m, 'p1', 'p2');
    takeCastle(m, 'p1', 'p3'); // p1 seigneur de p2 et p3
    takeCastle(m, 'p0', 'p1');
    for (const id of ['p1', 'p2', 'p3']) expect(m.world.players.get(id)!.overlord).toBe('p0');
  });

  it('domination : un royaume avec 60 % des joueurs en vie gagne', () => {
    const m = playingMatch(undefined, six);
    takeCastle(m, 'p0', 'p1');
    takeCastle(m, 'p0', 'p2');
    expect(m.world.phase).toBe('play'); // 3 / 6 = 50 %
    takeCastle(m, 'p0', 'p3'); // 4 / 6
    expect(m.world.phase).toBe('over');
    expect(m.world.victory).toBe('domination');
    expect(m.world.winners.sort()).toEqual(['p0', 'p1', 'p2', 'p3']);
  });

  it('une grande armée en marche est annoncée à tous', () => {
    const m = playingMatch(undefined, six);
    const c = castleOf(m, 'p1');
    const a = spawnArmy(m.world, 'p0', CONFIG.army.marchAnnounce + 10, 1000, 1000);
    m.queueCommand('p0', { t: 'move', army: a.id, x: c.x, y: c.y, target: { t: 'building', id: c.id } });
    m.step();
    expect(m.world.events.some((e) => e.e === 'march' && e.owner === 'p0')).toBe(true);
    expect(m.viewFor('p4').events.some((e) => e.e === 'march')).toBe(true);
  });
});

describe('mercenaires', () => {
  const at = (m: Match, minutes: number) => { m.world.tick = m.world.placementEnds + Math.round(minutes * 60 * CONFIG.tickRate); };
  const four: [number, number][] = [[600, 600], [3000, 3000], [600, 3000], [3000, 600]];

  it('indisponibles avant leur minute, puis achat, alerte, apparition au bord, recharge', () => {
    const m = playingMatch(undefined, four);
    const c = castleOf(m, 'p1');
    m.queueCommand('p0', { t: 'mercs', target: c.id, gold: 1000 });
    m.step();
    expect(m.world.pendingMercs.length).toBe(0);
    at(m, CONFIG.mercs.fromMinute);
    const gold = m.world.players.get('p0')!.gold;
    m.queueCommand('p0', { t: 'mercs', target: c.id, gold: 1000 });
    m.step();
    const n = Math.floor(1000 / CONFIG.mercs.costPerSoldier);
    expect(m.world.players.get('p0')!.gold).toBeCloseTo(gold - n * CONFIG.mercs.costPerSoldier, 0);
    const alert = m.viewFor('p1').events.find((e) => e.e === 'mercs');
    expect(alert && alert.e === 'mercs' && alert.eta > CONFIG.mercs.muster).toBe(true);
    expect(m.viewFor('p2').events.some((e) => e.e === 'mercs')).toBe(false);
    // recharge
    m.queueCommand('p0', { t: 'mercs', target: c.id, gold: 1000 });
    m.step();
    expect(m.world.pendingMercs.length).toBe(1);
    run(m, CONFIG.mercs.muster + 1);
    const merc = [...m.world.armies.values()].find((a) => a.mercUntil !== null)!;
    expect(merc.count).toBe(n);
    const s = CONFIG.world.size, e = CONFIG.mercs.edgeMargin;
    expect(Math.min(merc.x, merc.y, s - merc.x, s - merc.y)).toBeLessThan(e + 60);
    expect(merc.target).toEqual({ t: 'building', id: c.id });
  });

  it('n’entrent jamais en garnison et disparaissent après leur durée de vie', () => {
    const m = playingMatch(undefined, four);
    const own = castleOf(m, 'p0');
    const a = spawnArmy(m.world, 'p0', 50, own.x + 80, own.y);
    a.mercUntil = m.world.tick + 30 * CONFIG.tickRate;
    const g = own.garrison;
    m.queueCommand('p0', { t: 'move', army: a.id, x: own.x, y: own.y, target: { t: 'building', id: own.id } });
    run(m, 5);
    expect(a.dead).toBe(false);
    expect(own.garrison).toBeLessThan(g + 50);
    run(m, 30);
    expect(a.dead).toBe(true);
  });
});

describe('pillage et feu (feu activé)', () => {
  const fire = CONFIG.fire as { enabled: boolean };
  beforeEach(() => { fire.enabled = true; });
  afterEach(() => { fire.enabled = false; });
  const burning = (m: ReturnType<typeof playingMatch>, b: { x: number; y: number }) => m.world.fire.burning[cellOf(m.world, b.x, b.y)] >= 0;

  it('le pillard emporte une part du trésor, le champ prend feu et gagne ses voisins', () => {
    const m = playingMatch();
    const fs = [[800, 750], [880, 750], [960, 750]].map(([x, y]) => createBuilding(m.world, 'p0', 'field', x, y));
    const p0 = m.world.players.get('p0')!, p1 = m.world.players.get('p1')!;
    p0.gold = 1000; p1.gold = 0;
    const a = spawnArmy(m.world, 'p1', 30, 800, 750);
    m.step();
    const e = CONFIG.economy, taken = Math.min(e.raidMaxGold, Math.max(e.raidMinGold, 1000 * e.raidGoldShare));
    expect(p1.gold).toBeGreaterThanOrEqual(taken - 1);
    expect(burning(m, fs[0])).toBe(true);
    m.world.armies.delete(a.id);
    run(m, 4);
    expect(fs.every((f) => burning(m, f) || !m.world.buildings.has(f.id))).toBe(true);
    run(m, 15);
    expect(fs.some((f) => !m.world.buildings.has(f.id))).toBe(true); // les champs brûlent
  });

  it('le pillard ne souffre pas du feu ; une armée du propriétaire l’éteint en y laissant des soldats', () => {
    const m = playingMatch();
    const f = createBuilding(m.world, 'p0', 'field', 800, 750);
    const a = spawnArmy(m.world, 'p1', 30, 800, 750);
    m.step();
    expect(burning(m, f)).toBe(true);
    run(m, CONFIG.fire.extinguishSeconds + 1);
    expect(a.count).toBe(30);
    expect(burning(m, f)).toBe(true); // le pillard laisse brûler
    m.world.armies.delete(a.id);
    spawnArmy(m.world, 'p0', 10, 800, 750);
    run(m, CONFIG.fire.extinguishSeconds + 1);
    expect(burning(m, f)).toBe(false);
    expect(m.world.stats.fireSoldiersKilled).toBeGreaterThan(0);
  });
});
