import { describe, expect, it } from 'vitest';
import { CONFIG, NEUTRAL, allied, armySpeed, assaultK, createBuilding, endgameK, fieldCost, garrisonMult, incomeOf, kingdomScores, productionMult, sizeSpeed, spawnArmy, type Match } from '../src';
import { playingMatch, run } from './helpers';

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
    expect(p.gold).toBeCloseTo(1000 - fieldCost(0), 0);
    const before = p.gold;
    m.queueCommand('p0', { t: 'build', kind: 'field', x: 600, y: 850 });
    m.step();
    expect(before - p.gold).toBeCloseTo(fieldCost(1), 0);
    expect(m.viewFor('p0').me.fieldCost).toBe(fieldCost(2));
  });

  it('un champ pousse avant de produire, et les champs proches se partagent le rendement', () => {
    const m = playingMatch();
    const lone = createBuilding(m.world, 'p0', 'field', 900, 900);
    expect(incomeOf(m.world, 'p0').fields).toBe(0); // pas encore poussé
    run(m, CONFIG.economy.fieldGrowTime + 1);
    const alone = incomeOf(m.world, 'p0').fields;
    expect(alone).toBeCloseTo(CONFIG.economy.fieldIncome * (1 + lone.waterBonus), 5);
    createBuilding(m.world, 'p1', 'field', 1000, 900); // voisin (même adverse) à 100 unités
    run(m, CONFIG.economy.fieldGrowTime + 1);
    expect(lone.competitors).toBe(1);
    expect(incomeOf(m.world, 'p0').fields).toBeCloseTo(alone / (1 + CONFIG.economy.fieldCompetition), 5);
  });

  it('l’entretien coûte de l’or ; à court d’or, plus de soldats', () => {
    const m = playingMatch();
    const p = m.world.players.get('p0')!;
    const c = castleOf(m, 'p0');
    c.garrison = 100;
    spawnArmy(m.world, 'p0', 100, 1000, 1000);
    expect(incomeOf(m.world, 'p0').upkeep).toBeCloseTo(200 * CONFIG.economy.upkeepPerSoldier, 5);
    // entretien > revenu : l'or tombe à 0 et la production s'arrête
    spawnArmy(m.world, 'p0', 400, 1100, 1000);
    p.gold = 1;
    run(m, 5);
    expect(p.gold).toBe(0);
    const g = c.garrison;
    run(m, 10);
    expect(c.garrison).toBe(g);
  });

  it('une armée ennemie pille un champ : il est détruit et une partie de l’or est volée', () => {
    const m = playingMatch();
    const f = createBuilding(m.world, 'p1', 'field', 2700, 3000);
    f.recent = 100;
    const p0 = m.world.players.get('p0')!, p1 = m.world.players.get('p1')!;
    const a = spawnArmy(m.world, 'p0', 5, 2600, 3000);
    m.queueCommand('p0', { t: 'move', army: a.id, x: f.x, y: f.y, target: { t: 'building', id: f.id } });
    run(m, 4);
    expect(m.world.buildings.has(f.id)).toBe(false);
    expect(p0.gold).toBeCloseTo(10000 + 100 * CONFIG.economy.raidStealShare, -1);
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
    const m = playingMatch(undefined, [[600, 600], [3000, 3000], [600, 3000]]);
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

  it('le tribut allège l’entretien du seigneur', () => {
    const m = playingMatch(undefined, [[600, 600], [3000, 3000], [600, 3000]]);
    castleOf(m, 'p0').garrison = 100;
    const before = incomeOf(m.world, 'p0').upkeep;
    takeCastle(m, 'p0', 'p1');
    castleOf(m, 'p0').garrison = 100;
    const after = incomeOf(m.world, 'p0');
    const soldiers = after.soldiers * CONFIG.economy.upkeepPerSoldier;
    expect(after.upkeep).toBeCloseTo(soldiers * (1 - CONFIG.conquest.upkeepReliefPerVassal), 5);
    expect(before).toBeGreaterThan(0);
  });

  it('un vassal ne peut pas attaquer son seigneur ; une seconde chute l’élimine', () => {
    const m = playingMatch(undefined, [[600, 600], [3000, 3000], [600, 3000]]);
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
    const m = playingMatch(undefined, [[600, 600], [3000, 3000], [600, 3000]]);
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
    const ids = m.viewFor('p0').armies.map((a) => a.id);
    expect(ids).toContain(big.id);
    expect(ids).not.toContain(small.id);
  });

  it('prendre un camp de bandits rapporte de l’or ; un hameau rapporte un revenu', () => {
    const m = playingMatch();
    const camp = createBuilding(m.world, NEUTRAL, 'camp', 1200, 600);
    camp.garrison = 10;
    const hamlet = createBuilding(m.world, NEUTRAL, 'hamlet', 600, 1200);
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
    expect(p0.gold).toBeGreaterThan(g0 + CONFIG.neutrals.camp.reward + CONFIG.neutrals.hamlet.reward - 1);
    expect(incomeOf(m.world, 'p0').holdings).toBeCloseTo(CONFIG.neutrals.hamlet.income, 5);
  });

  it('la partie génère des sites neutres, dont la mine et la ville au centre', () => {
    const m = new (playingMatch().constructor as typeof Match)(11, [{ id: 'a', name: 'A', isBot: true }]);
    const kinds = [...m.world.buildings.values()].map((b) => b.kind);
    expect(kinds).toContain('mine');
    expect(kinds).toContain('city');
    expect(kinds.filter((k) => k === 'camp').length).toBeGreaterThan(CONFIG.neutrals.camps / 2);
    for (const b of m.world.buildings.values()) if (b.kind === 'mine' || b.kind === 'city') {
      expect(Math.hypot(b.x - 2400, b.y - 2400)).toBeLessThan(CONFIG.neutrals.centerSpread * 1.6);
    }
  });
});

describe('fin de partie garantie', () => {
  const at = (m: Match, minutes: number) => { m.world.tick = m.world.placementEnds + Math.round(minutes * 60 * CONFIG.tickRate); };

  it('les engins de siège réduisent peu à peu le bonus défensif de la garnison', () => {
    const m = playingMatch();
    const c = castleOf(m, 'p1');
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

  it('la pression de fin de partie baisse les défenses et augmente la production', () => {
    const m = playingMatch();
    const c = castleOf(m, 'p1');
    at(m, CONFIG.endgame.from - 1);
    expect(endgameK(m.world)).toBe(0);
    const base = garrisonMult(m.world, c);
    at(m, CONFIG.endgame.full);
    expect(endgameK(m.world)).toBe(1);
    expect(garrisonMult(m.world, c)).toBeCloseTo(1 + (base - 1) * (1 - CONFIG.endgame.defenseLoss), 5);
    expect(productionMult(m.world)).toBeCloseTo(1 + CONFIG.endgame.productionBoost, 5);
  });

  it('Couronne : tenir le centre assez longtemps donne la victoire ; disputé il se fige, un rival dominant le remet à zéro', () => {
    const m = playingMatch(undefined, [[600, 600], [4200, 4200], [600, 4200]]);
    const mid = CONFIG.world.size / 2;
    at(m, CONFIG.crown.from);
    const a = spawnArmy(m.world, 'p0', 100, mid, mid);
    run(m, 30);
    expect(m.world.crown?.holder).toBe('p0');
    const held = m.world.crown!.held;
    expect(held).toBeGreaterThan(25);
    // un rival presque aussi fort : le centre est disputé, le compteur se fige
    const b = spawnArmy(m.world, 'p1', 80, mid + 200, mid);
    run(m, 5);
    expect(m.world.crown?.contested).toBe(true);
    expect(m.world.crown!.held).toBeCloseTo(held, 0);
    // le rival devient dominant : interruption, il prend la main à zéro
    b.count = 400;
    run(m, 1);
    expect(m.world.crown?.holder).toBe('p1');
    expect(m.world.crown!.held).toBeLessThan(2);
    b.dead = true;
    run(m, 1);
    expect(m.world.crown?.holder).toBe('p0');
    run(m, CONFIG.crown.hold + 2);
    expect(a.dead).toBe(false);
    expect(m.world.phase).toBe('over');
    expect(m.world.victory).toBe('crown');
    expect(m.world.winners).toEqual(['p0']);
  });

  it('à la minute du score, le royaume le plus puissant gagne', () => {
    const m = playingMatch(undefined, [[600, 600], [4200, 4200], [600, 4200]]);
    castleOf(m, 'p2').garrison = 300;
    at(m, CONFIG.score.at);
    m.step();
    expect(m.world.phase).toBe('over');
    expect(m.world.victory).toBe('score');
    expect(m.world.winners).toEqual(['p2']);
    expect(kingdomScores(m.world).size).toBe(3);
  });

  it('la vue indique le nombre de royaumes restants', () => {
    const m = playingMatch(undefined, [[600, 600], [3000, 3000], [600, 3000]]);
    expect(m.viewFor('p0').kingdoms).toBe(3);
    takeCastle(m, 'p0', 'p1');
    expect(m.viewFor('p0').kingdoms).toBe(2);
  });
});
