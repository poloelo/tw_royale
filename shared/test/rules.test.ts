// Scénarios des 10 règles de l'étape 2 bis (réserve, villages, envoi, châteaux, siège, défense,
// routes émergentes, eau, élimination) et des corrections de l'étape 2 ter.
// Refonte « Lieux, colonnes et châteaux », étape 1 (docs/rework.md) : les tests marqués `it.skip` portent sur des
// systèmes débranchés (or, réserve, sièges à durée, villes libres, zones rattachées, diplomatie, ancien bot…). Gardés, pas supprimés.
import { describe, expect, it } from 'vitest';
import {
  CONFIG, Match, T, armySpeed, autoPlaceCastles, castleCost, createBuilding, generateTerrain, incomeOf, reachableAt,
  castleSiegeKills, distanceFactor, reserveInfo, spawnArmy, villageFactor, type Army,
} from '../src';
import { flatTerrain, playingMatch, run, freeEconomy, testTown } from './helpers';

freeEconomy();

const castleOf = (m: Match, pid: string) => m.world.buildings.get(m.world.players.get(pid)!.castleId!)!;
const player = (m: Match, pid: string) => m.world.players.get(pid)!;
const errors = (m: Match, pid: string) => m.world.events.filter((e) => e.e === 'error' && e.player === pid);

/** Avance jusqu'à ce que l'armée soit arrivée (ou `max` secondes). */
function until(m: Match, cond: () => boolean, max = 120) {
  for (let i = 0; i < max * CONFIG.tickRate && !cond(); i++) m.step();
}

describe('1-2. réserve unique et villages', () => {
  it.skip('un château seul produit une petite base ; chaque village en ajoute moins que le précédent et relève le plafond', () => {
    const m = playingMatch();
    const p = player(m, 'p0');
    const R = CONFIG.reserve, V = CONFIG.villages;
    const alone = reserveInfo(m.world, 'p0');
    expect(alone.production).toBeCloseTo(R.castleProduction[0], 5);
    expect(alone.cap).toBe(R.castleCap[0]);
    p.reserve = 0;
    run(m, 10);
    expect(p.reserve).toBeCloseTo(R.castleProduction[0] * 10, 0);

    createBuilding(m.world, 'p0', 'village', 950, 600);
    const one = reserveInfo(m.world, 'p0');
    createBuilding(m.world, 'p0', 'village', 600, 950);
    const two = reserveInfo(m.world, 'p0');
    createBuilding(m.world, 'p0', 'village', 350, 350);
    const three = reserveInfo(m.world, 'p0');
    expect(one.production - alone.production).toBeCloseTo(V.production, 5);
    expect(two.production - one.production).toBeCloseTo(V.production * V.decay, 5);
    expect(three.production - two.production).toBeLessThan(two.production - one.production);
    expect(three.cap).toBe(Math.round(R.castleCap[0] + V.cap * villageFactor(3)));
    expect(three.cap - two.cap).toBeLessThan(two.cap - one.cap + 1);
    // la vue « Mon royaume » expose réserve, plafond et production
    const me = m.viewFor('p0').me;
    expect(me.reserveCap).toBe(three.cap);
    expect(me.production).toBeCloseTo(three.production, 2);
  });

  it.skip('au-dessus du plafond, le surplus est gardé mais la production s’arrête', () => {
    const m = playingMatch();
    const p = player(m, 'p0');
    const cap = reserveInfo(m.world, 'p0').cap;
    p.reserve = cap + 50;
    run(m, 10);
    expect(p.reserve).toBe(cap + 50);
    p.reserve = cap - 1;
    run(m, 10);
    expect(p.reserve).toBe(cap); // remonte jusqu'au plafond, pas au-delà
  });

  it('sans château, plus de production (même avec des villages)', () => {
    const m = playingMatch();
    createBuilding(m.world, 'p0', 'village', 950, 600);
    m.world.buildings.delete(castleOf(m, 'p0').id);
    expect(reserveInfo(m.world, 'p0').production).toBe(0);
  });
});

describe('3. envoi d’une armée', () => {
  it.skip('X % de la réserve part d’un château ; jamais d’un village ; une armée par château, renforts hors limite', () => {
    const m = playingMatch();
    const p = player(m, 'p0');
    const c = castleOf(m, 'p0');
    p.reserve = 100;
    const pct = 30;
    m.queueCommand('p0', { t: 'send', from: c.id, count: Math.floor((p.reserve * pct) / 100), x: 1200, y: 600 });
    m.step();
    const mine = () => [...m.world.armies.values()].filter((a) => a.owner === 'p0' && !a.dead);
    expect(mine()).toHaveLength(1);
    expect(mine()[0].count).toBe(30);
    expect(Math.floor(p.reserve)).toBe(70);
    expect(m.world.events.some((e) => e.e === 'levied' && e.owner === 'p0' && e.count === 30)).toBe(true);
    // un seul château : une seule armée en campagne
    expect(m.viewFor('p0').me.maxArmies).toBe(1);
    m.queueCommand('p0', { t: 'send', from: c.id, count: 1, x: 600, y: 1200 });
    m.step();
    expect(mine()).toHaveLength(1);
    expect(errors(m, 'p0').some((e) => e.e === 'error' && /1\/1 armées/.test(e.msg))).toBe(true);
    // envoyer vers sa propre armée la renforce : hors limite, et le renfort s'y fond
    const main = mine()[0];
    for (let i = 0; i < 60; i++) m.step(); // elle s'éloigne du château
    m.queueCommand('p0', { t: 'send', from: c.id, count: 10, x: Math.round(main.x), y: Math.round(main.y), target: { t: 'army', id: main.id } });
    m.step();
    expect(mine()).toHaveLength(2);
    expect(m.viewFor('p0').me.campaign).toBe(1);
    m.queueCommand('p0', { t: 'hold', army: main.id });
    for (let i = 0; i < 400 && mine().length > 1; i++) m.step();
    expect(mine()).toHaveLength(1);
    expect(mine()[0].count).toBe(40);
    // jamais d'un village
    const v = createBuilding(m.world, 'p0', 'village', 950, 600);
    m.queueCommand('p0', { t: 'send', from: v.id, count: 10, x: 1200, y: 900 });
    m.step();
    expect(errors(m, 'p0').some((e) => e.e === 'error' && /châteaux/.test(e.msg))).toBe(true);
    // chaque château achevé ajoute une armée, jusqu'à army.maxCampaign
    for (let k = 0; k < 6; k++) createBuilding(m.world, 'p0', 'castle', 400 + k * 300, 2200);
    expect(m.viewFor('p0').me.maxArmies).toBe(CONFIG.army.maxCampaign);
    p.reserve = 100;
    for (let k = 0; k < 6; k++) {
      m.queueCommand('p0', { t: 'send', from: c.id, count: 2, x: 300 + k * 150, y: 1400 });
      m.step();
    }
    expect(mine()).toHaveLength(CONFIG.army.maxCampaign);
    expect(m.viewFor('p0').me.campaign).toBe(CONFIG.army.maxCampaign);
  });

  it.skip('fusion seulement entre deux armées du même joueur allant au même endroit', () => {
    const m = playingMatch();
    const target = testTown(m, 'riche', 1500, 1500, 500);
    const a = spawnArmy(m.world, 'p0', 20, 1100, 1100);
    const b = spawnArmy(m.world, 'p0', 20, 1110, 1105);
    const other = spawnArmy(m.world, 'p0', 20, 1105, 1095);
    const ref = { t: 'building' as const, id: target.id };
    m.queueCommand('p0', { t: 'move', army: a.id, x: target.x, y: target.y, target: ref });
    m.queueCommand('p0', { t: 'move', army: b.id, x: target.x, y: target.y, target: ref });
    m.queueCommand('p0', { t: 'move', army: other.id, x: 300, y: 1800 });
    run(m, 1);
    const alive = [a, b].filter((x) => !x.dead);
    expect(alive).toHaveLength(1);
    expect(alive[0].count).toBe(40);
    expect(other.dead).toBe(false);
    expect(other.count).toBe(20);
  });
});

describe('4. châteaux supplémentaires', () => {
  it.skip('le prix croît (× growth) et le prochain prix est affiché', () => {
    expect(castleCost(0)).toBe(0);
    expect(castleCost(1)).toBe(CONFIG.castles.extraCost);
    expect(castleCost(2)).toBeCloseTo(CONFIG.castles.extraCost * CONFIG.castles.growth, 0);
    const m = playingMatch();
    const p = player(m, 'p0');
    expect(m.viewFor('p0').me.nextCastle).toBe(castleCost(1));
    createBuilding(m.world, 'p0', 'village', 1000, 600); // agrandit la zone
    m.step();
    p.gold = 1000;
    m.queueCommand('p0', { t: 'build', kind: 'castle', x: 1150, y: 600 });
    m.step();
    expect(errors(m, 'p0')).toHaveLength(0);
    expect(p.gold).toBeCloseTo(1000 - castleCost(1), 0);
    expect([...m.world.buildings.values()].filter((b) => b.owner === 'p0' && b.kind === 'castle')).toHaveLength(2);
    expect(m.viewFor('p0').me.nextCastle).toBe(castleCost(2)); // le chantier compte déjà dans le prix
    expect(m.viewFor('p0').me.castles).toBe(1); // mais pas encore comme château
    run(m, CONFIG.castles.buildSeconds + 1);
    expect(m.viewFor('p0').me.castles).toBe(2);
    expect(reserveInfo(m.world, 'p0').production).toBeCloseTo(CONFIG.reserve.castleProduction[0] * 2 + CONFIG.villages.production, 5);
  });
});

describe('5-6. siège et pillage', () => {
  /** Village de p1 assiégé par une armée de p0 ; renvoie le village et l'armée. */
  function siegeVillage(count = CONFIG.siege.fullArmy.village) {
    const m = playingMatch();
    const village = createBuilding(m.world, 'p1', 'village', 3000, 2620);
    const a = spawnArmy(m.world, 'p0', count, 3000, 2450);
    m.queueCommand('p0', { t: 'move', army: a.id, x: village.x, y: village.y, target: { t: 'building', id: village.id } });
    until(m, () => village.siege !== null, 20);
    return { m, village, a };
  }

  it.skip('siège : durée respectée, barre visible des deux camps, alerte au propriétaire', () => {
    const { m, village } = siegeVillage();
    expect(village.siege).not.toBeNull();
    const start = m.world.tick;
    let alert = false;
    until(m, () => {
      alert ||= m.world.events.some((e) => e.e === 'siegeAlert' && e.owner === 'p1' && e.id === village.id);
      return village.owner === 'p0';
    }, 60);
    const took = (m.world.tick - start) / CONFIG.tickRate;
    expect(took).toBeGreaterThan(CONFIG.siege.seconds.village - 1);
    expect(took).toBeLessThan(CONFIG.siege.seconds.village + 1);
    expect(alert).toBe(true);
  });

  it.skip('la barre de siège est visible des deux camps', () => {
    const { m, village } = siegeVillage();
    run(m, 5);
    for (const pid of ['p0', 'p1']) {
      const b = m.viewFor(pid).buildings.find((x) => x.id === village.id)!;
      expect(b.siege?.by).toBe('p0');
      expect(b.siege!.p).toBeGreaterThan(0.1);
      expect(b.siege!.p).toBeLessThan(0.5);
    }
  });

  it.skip('un assiégeant attaqué continue d’assiéger tant qu’il est là ; battu, son siège redescend puis est perdu', () => {
    const { m, village, a } = siegeVillage();
    run(m, CONFIG.siege.seconds.village * 0.3);
    const t0 = village.siege!.t;
    expect(t0).toBeGreaterThan(5);
    const relief = spawnArmy(m.world, 'p1', 400, a.x + a.r + 20, a.y);
    m.queueCommand('p1', { t: 'move', army: relief.id, x: a.x, y: a.y, target: { t: 'army', id: a.id } });
    let prev = t0, engagedSeen = false;
    while (!a.dead) {
      m.step();
      engagedSeen ||= a.battle !== null;
      expect(village.siege!.t).toBeGreaterThanOrEqual(prev); // en bataille, toujours sur place : ne baisse pas
      prev = village.siege!.t;
    }
    expect(engagedSeen).toBe(true);
    expect(village.owner).toBe('p1');
    run(m, 3);
    expect(village.siege!.t).toBeLessThan(prev); // plus personne : elle redescend
    run(m, prev / (CONFIG.siege.decayPerSecond * CONFIG.siege.seconds.village) + 2);
    expect(village.siege).toBeNull();
    expect(village.owner).toBe('p1');
  });

  it.skip('une armée qui repart : la progression redescend (2 %/s), puis reprend où elle en était quand une armée revient', () => {
    const { m, village, a } = siegeVillage();
    run(m, 10);
    const t0 = village.siege!.t;
    m.queueCommand('p0', { t: 'move', army: a.id, x: 3000, y: 2350 });
    run(m, 5);
    const total = CONFIG.siege.seconds.village;
    expect(village.siege!.t).toBeCloseTo(t0 - (5 - CONFIG.siege.decayGrace) * CONFIG.siege.decayPerSecond * total, 0);
    expect(village.siege!.by).toBe('p0');
    const left = village.siege!.t;
    m.queueCommand('p0', { t: 'move', army: a.id, x: village.x, y: village.y, target: { t: 'building', id: village.id } });
    const start = m.world.tick;
    until(m, () => village.owner === 'p0', 60);
    const took = (m.world.tick - start) / CONFIG.tickRate;
    expect(village.owner).toBe('p0');
    // il ne restait que total − left secondes de siège (plus le retour et la petite baisse pendant ce temps)
    expect(took).toBeLessThan(total - left + 9); // une armée de 100 marche moins vite qu’une de 30
    // sans retour, elle finit par retomber à zéro
    const { m: m2, village: v2, a: a2 } = siegeVillage();
    run(m2, 5);
    m2.queueCommand('p0', { t: 'move', army: a2.id, x: 3000, y: 2350 });
    run(m2, 5 / (CONFIG.siege.decayPerSecond * total) + CONFIG.siege.decayGrace + 2);
    expect(v2.siege).toBeNull();
  });

  it.skip('un village pris produit tout de suite pour son nouveau maître', () => {
    const { m, village } = siegeVillage();
    expect(reserveInfo(m.world, 'p0').productive).toBe(0);
    until(m, () => village.owner === 'p0', 40);
    expect(village.owner).toBe('p0');
    const info = reserveInfo(m.world, 'p0');
    expect(info.villages).toBe(1);
    expect(info.productive).toBe(1);
  });

  it.skip('champs : pillés et bloqués tant qu’une armée ennemie est dessus, jamais détruits ; la production reprend ensuite', () => {
    const m = playingMatch();
    const f = createBuilding(m.world, 'p1', 'field', 2700, 3000);
    f.builtTick = -1e6;
    f.grain = 20;
    const base = incomeOf(m.world, 'p1').fields;
    expect(base).toBeGreaterThan(0);
    const p0 = player(m, 'p0'), g0 = p0.gold;
    const a = spawnArmy(m.world, 'p0', 10, 2600, 3000);
    m.queueCommand('p0', { t: 'move', army: a.id, x: f.x, y: f.y, target: { t: 'building', id: f.id } });
    let alert = false;
    until(m, () => { alert ||= m.world.events.some((e) => e.e === 'raided' && e.owner === 'p1'); return f.raidedBy !== null; }, 20);
    run(m, CONFIG.siege.seconds.other + 5);
    expect(m.world.buildings.has(f.id)).toBe(true);
    expect(f.raidedBy).toBe('p0');
    expect(f.grain).toBe(0);
    expect(p0.gold).toBeGreaterThan(g0 + 19);
    expect(incomeOf(m.world, 'p1').fields).toBe(0);
    expect(m.viewFor('p1').buildings.find((b) => b.id === f.id)!.raided).toBe(true);
    expect(alert).toBe(true);
    m.queueCommand('p0', { t: 'move', army: a.id, x: 2300, y: 3000 });
    run(m, 6);
    expect(f.raidedBy).toBeNull();
    expect(incomeOf(m.world, 'p1').fields).toBeCloseTo(base, 5);
  });
});

describe('7. défense du château', () => {
  it.skip('le château tire sur les armées ennemies à portée : dégâts fixes et faibles', () => {
    const m = playingMatch();
    const c = castleOf(m, 'p1');
    const near = spawnArmy(m.world, 'p0', 50, c.x - CONFIG.castleDefense.range + 40, c.y);
    const far = spawnArmy(m.world, 'p0', 50, c.x, c.y - CONFIG.castleDefense.range - 150);
    let shots = 0;
    for (let i = 0; i < 5 * CONFIG.tickRate; i++) {
      m.step();
      shots += m.world.events.filter((e) => e.e === 'shot').length;
    }
    expect(50 - near.count).toBeCloseTo(CONFIG.castleDefense.perSecond * 5, -0.5);
    expect(far.count).toBe(50);
    expect(shots).toBeGreaterThan(0);
  });
});

describe('8. routes émergentes', () => {
  it.skip('le trafic fait naître une route (plus rapide pour tous), qui s’efface sans passage', () => {
    const m = playingMatch();
    const probe = { x: 1510, y: 1510 };
    const speed0 = armySpeed(m.world, probe.x, probe.y, 20);
    // des armées successives (ennemies comprises) font le même trajet
    for (let k = 0; k < CONFIG.roads.on + 2; k++) {
      const pid = k % 2 ? 'p1' : 'p0';
      const a: Army = spawnArmy(m.world, pid, 10, 1100, 1510);
      m.queueCommand(pid, { t: 'move', army: a.id, x: 1900, y: 1510 });
      m.step();
      until(m, () => a.path.length === 0, 60);
      m.world.armies.delete(a.id);
    }
    run(m, 2);
    const t = m.world.terrain, cellIdx = Math.floor(probe.y / t.cell) * t.w + Math.floor(probe.x / t.cell);
    expect(m.world.roadOn[cellIdx]).toBe(1);
    expect(m.viewFor('p1').roads.some((r) => Math.floor(r / 4) === cellIdx)).toBe(true);
    expect(armySpeed(m.world, probe.x, probe.y, 20)).toBeCloseTo(speed0 * CONFIG.roads.speed, 3);
    // sans passage, la route pâlit puis disparaît
    run(m, CONFIG.roads.halfLife * 2.2);
    expect(m.world.roadOn[cellIdx]).toBe(0);
    expect(armySpeed(m.world, probe.x, probe.y, 20)).toBeCloseTo(speed0, 5);
  });
});

describe('9. eau et gués', () => {
  // lac vertical de x = 1600 à 1700 sur toute la hauteur, avec un gué de 3 cellules vers y = 2400
  const lake = (ford: boolean) => flatTerrain((i, j) => (i >= 80 && i < 85 ? (ford && j >= 119 && j <= 121 ? T.ford : T.lake) : undefined));

  it.skip('une armée ne traverse pas l’eau : elle passe par le gué', () => {
    const m = playingMatch(lake(true), [[600, 600], [3000, 3000]]);
    const a = spawnArmy(m.world, 'p0', 20, 1300, 800);
    m.queueCommand('p0', { t: 'move', army: a.id, x: 2000, y: 800 });
    m.step();
    expect(a.path.length).toBeGreaterThan(1);
    // le trajet descend jusqu'au gué
    expect(Math.max(...a.path.map((p) => p.y))).toBeGreaterThan(2300);
    let maxY = 0;
    until(m, () => { maxY = Math.max(maxY, a.y); return a.path.length === 0; }, 200);
    expect(a.x).toBeGreaterThan(1900);
    expect(maxY).toBeGreaterThan(2300);
  });

  it('sans gué, la rive d’en face est inaccessible', () => {
    const m = playingMatch(lake(false), [[600, 600], [3000, 3000]]);
    const a = spawnArmy(m.world, 'p0', 20, 1300, 800);
    m.queueCommand('p0', { t: 'move', army: a.id, x: 2000, y: 800 });
    m.step();
    expect(a.x).toBeLessThan(1600);
    run(m, 20);
    expect(a.x).toBeLessThan(1600);
  });

  it('cartes générées : aucun château de départ sur une île sans gué, les gués existent', () => {
    for (const seed of [1, 2, 3]) {
      const terrain = generateTerrain(seed);
      expect(terrain.fords.length).toBeGreaterThan(0);
      const specs = [...Array(24).keys()].map((i) => ({ id: `b${i}`, name: `B${i}`, isBot: true }));
      const m = new Match(seed, specs, terrain);
      autoPlaceCastles(m.world);
      const castles = [...m.world.buildings.values()].filter((b) => b.kind === 'castle');
      expect(castles.length).toBe(24);
      for (const c of castles) expect(reachableAt(terrain, c.x, c.y)).toBe(true);
      // et une armée d'un château peut rejoindre chacun des autres
      const c0 = castles[0];
      for (const c of castles.slice(1)) expect(m.world.nav.findPath(c0, c)).not.toBeNull();
    }
  });
});

describe('10. élimination', () => {
  it.skip('perdre son dernier château élimine : le château, ses villages et ses champs passent au vainqueur', () => {
    const m = playingMatch(undefined, [[600, 600], [3000, 3000], [600, 3000]]);
    const village = createBuilding(m.world, 'p1', 'village', 3300, 3000);
    const field = createBuilding(m.world, 'p1', 'field', 3000, 3250);
    const c = castleOf(m, 'p1');
    const a = spawnArmy(m.world, 'p0', 400, c.x - c.r - 40, c.y);
    m.queueCommand('p0', { t: 'move', army: a.id, x: c.x, y: c.y, target: { t: 'building', id: c.id } });
    until(m, () => c.owner === 'p0', CONFIG.siege.seconds.castle + 20);
    expect(c.owner).toBe('p0'); // capturé, pas détruit
    expect(player(m, 'p1').alive).toBe(false);
    expect(village.owner).toBe('p0');
    expect(field.owner).toBe('p0');
    expect(m.world.events.some((e) => e.e === 'eliminated' && e.player === 'p1' && e.by === 'p0')).toBe(true);
  });

  it.skip('avec deux châteaux, en perdre un n’élimine pas', () => {
    const m = playingMatch();
    const extra = createBuilding(m.world, 'p1', 'castle', 3600, 3000);
    const c = castleOf(m, 'p1');
    const a = spawnArmy(m.world, 'p0', 400, c.x - c.r - 40, c.y);
    m.queueCommand('p0', { t: 'move', army: a.id, x: c.x, y: c.y, target: { t: 'building', id: c.id } });
    let fell = false;
    until(m, () => { fell ||= m.world.events.some((e) => e.e === 'castleFell' && e.owner === 'p1' && e.left === 1); return c.owner === 'p0'; }, CONFIG.siege.seconds.castle + 20);
    expect(fell).toBe(true);
    expect(player(m, 'p1').alive).toBe(true);
    expect(player(m, 'p1').castleId).toBe(extra.id);
  });
});

describe('étape 2 ter', () => {
  it.skip('un château est pris par une armée nettement plus grosse que ce que son tir tue pendant le siège', () => {
    const m = playingMatch();
    const c = castleOf(m, 'p1');
    const kills = castleSiegeKills();
    expect(kills).toBe(CONFIG.castleDefense.perSecond * CONFIG.siege.seconds.castle);
    const n = kills + CONFIG.siege.fullArmy.castle; // assez pour rester à pleine vitesse jusqu'au bout
    const a = spawnArmy(m.world, 'p0', n, c.x - c.r - 60, c.y);
    m.queueCommand('p0', { t: 'move', army: a.id, x: c.x, y: c.y, target: { t: 'building', id: c.id } });
    until(m, () => c.owner === 'p0', CONFIG.siege.seconds.castle + 20);
    expect(c.owner).toBe('p0');
    expect(player(m, 'p1').alive).toBe(false);
    expect(a.dead).toBe(false);
    // il a perdu à peu près ce que le château tue en un siège (approche comprise)
    expect(n - a.count).toBeGreaterThan(kills * 0.9);
    expect(n - a.count).toBeLessThan(kills * 1.3);
    expect(m.world.stats.castleSieges).toBe(1);
    expect(m.world.stats.castleSiegesWon).toBe(1);
  });

  it.skip('une armée trop petite meurt sous le tir avant la fin du siège', () => {
    const m = playingMatch();
    const c = castleOf(m, 'p1');
    const a = spawnArmy(m.world, 'p0', Math.round(castleSiegeKills() * 0.6), c.x - c.r - 60, c.y);
    m.queueCommand('p0', { t: 'move', army: a.id, x: c.x, y: c.y, target: { t: 'building', id: c.id } });
    run(m, CONFIG.siege.seconds.castle + 5);
    expect(m.world.buildings.has(c.id)).toBe(true);
    expect(a.dead).toBe(true);
  });

  it.skip('un village qui vient d’être pris peut être repris aussitôt (pas de protection)', () => {
    const m = playingMatch();
    const v = createBuilding(m.world, 'p1', 'village', 3000, 2620);
    const a = spawnArmy(m.world, 'p0', CONFIG.siege.fullArmy.village, 3000, 2450);
    m.queueCommand('p0', { t: 'move', army: a.id, x: v.x, y: v.y, target: { t: 'building', id: v.id } });
    until(m, () => v.owner === 'p0', 40);
    expect(v.owner).toBe('p0');
    a.dead = true;
    m.world.armies.delete(a.id);
    const b = spawnArmy(m.world, 'p1', CONFIG.siege.fullArmy.village, 3000, 2800);
    m.queueCommand('p1', { t: 'move', army: b.id, x: v.x, y: v.y, target: { t: 'building', id: v.id } });
    until(m, () => v.owner === 'p1', CONFIG.siege.seconds.village + 15);
    expect(v.owner).toBe('p1');
  });

  it.skip('la production d’un village baisse avec sa distance au château le plus proche', () => {
    const D = CONFIG.villages.distance, V = CONFIG.villages;
    expect(distanceFactor(D.full - 1)).toBe(1);
    expect(distanceFactor((D.full + D.far) / 2)).toBeCloseTo((1 + D.min) / 2, 5);
    expect(distanceFactor(D.far + 500)).toBe(D.min);
    const m = playingMatch();
    const base = reserveInfo(m.world, 'p0').production;
    const near = createBuilding(m.world, 'p0', 'village', 900, 600); // 300 du château
    const withNear = reserveInfo(m.world, 'p0').production;
    expect(withNear - base).toBeCloseTo(V.production, 5);
    m.world.buildings.delete(near.id);
    const far = createBuilding(m.world, 'p0', 'village', 600 + D.far, 600);
    const withFar = reserveInfo(m.world, 'p0').production;
    expect(withFar - base).toBeCloseTo(V.production * D.min, 5);
    // la vue donne la production réelle au survol
    const seen = m.viewFor('p0').buildings.find((b) => b.id === far.id)!;
    expect(seen.production).toBeCloseTo(V.production * D.min, 2);
    expect(seen.distanceFactor).toBeCloseTo(D.min, 2);
  });

  it.skip('les caravanes ne circulent qu’entre deux royaumes qui ont tous les deux ouvert le commerce', () => {
    const m = playingMatch(flatTerrain(), [[600, 600], [2400, 600]]);
    const a = createBuilding(m.world, 'p0', 'market', 750, 600);
    const b = createBuilding(m.world, 'p1', 'market', 2250, 600);
    const linked = () => [...m.world.routes.values()].some((r) => (r.a === a.id && r.b === b.id) || (r.a === b.id && r.b === a.id));
    m.step();
    expect(linked()).toBe(false); // fermé par défaut
    m.queueCommand('p0', { t: 'trade', with: 'p1', open: true });
    run(m, 1);
    expect(linked()).toBe(false); // ouvert d'un seul côté
    expect(m.viewFor('p1').players.find((p) => p.id === 'p0')!.tradeWithMe).toBe(true);
    m.queueCommand('p1', { t: 'trade', with: 'p0', open: true });
    run(m, 1);
    expect(linked()).toBe(true);
    expect(m.viewFor('p1').me.tradeOpen).toEqual(['p0']);
    run(m, 3);
    expect(m.world.caravans.size).toBeGreaterThan(0);
    m.queueCommand('p1', { t: 'trade', with: 'p0', open: false });
    m.step();
    expect(linked()).toBe(false);
    expect(m.world.caravans.size).toBe(0);
  });
});
