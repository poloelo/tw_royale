// Scénarios des 10 règles de l'étape 2 bis (réserve, villages, envoi, châteaux, pacification, siège, défense,
// routes émergentes, eau, élimination) et des corrections de l'étape 2 ter.
import { describe, expect, it } from 'vitest';
import {
  CONFIG, Match, NEUTRAL, T, armySpeed, autoPlaceCastles, castleCost, createBuilding, generateTerrain, incomeOf, reachableAt,
  castleSiegeKills, distanceFactor, reserveInfo, spawnArmy, villageFactor, type Army,
} from '../src';
import { flatTerrain, playingMatch, run } from './helpers';

const castleOf = (m: Match, pid: string) => m.world.buildings.get(m.world.players.get(pid)!.castleId!)!;
const player = (m: Match, pid: string) => m.world.players.get(pid)!;
const errors = (m: Match, pid: string) => m.world.events.filter((e) => e.e === 'error' && e.player === pid);

/** Avance jusqu'à ce que l'armée soit arrivée (ou `max` secondes). */
function until(m: Match, cond: () => boolean, max = 120) {
  for (let i = 0; i < max * CONFIG.tickRate && !cond(); i++) m.step();
}

describe('1-2. réserve unique et villages', () => {
  it('un château seul produit une petite base ; chaque village en ajoute moins que le précédent et relève le plafond', () => {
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

  it('au-dessus du plafond, le surplus est gardé mais la production s’arrête', () => {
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
  it('X % de la réserve part d’un château ; jamais d’un village ; au plus 6 armées, mercenaires à part', () => {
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
    // pas de minimum : 1 homme suffit
    m.queueCommand('p0', { t: 'send', from: c.id, count: 1, x: 600, y: 1200 });
    m.step();
    expect(mine()).toHaveLength(2);
    // jamais d'un village
    const v = createBuilding(m.world, 'p0', 'village', 950, 600);
    m.queueCommand('p0', { t: 'send', from: v.id, count: 10, x: 1200, y: 900 });
    m.step();
    expect(errors(m, 'p0').some((e) => e.e === 'error' && /châteaux/.test(e.msg))).toBe(true);
    // limite de 6 armées
    for (let k = 0; k < 6; k++) {
      m.queueCommand('p0', { t: 'send', from: c.id, count: 2, x: 300 + k * 150, y: 1400 });
      m.step();
    }
    expect(mine()).toHaveLength(CONFIG.army.maxCampaign);
    expect(errors(m, 'p0').some((e) => e.e === 'error' && /armées en campagne/.test(e.msg))).toBe(true);
    const me = m.viewFor('p0').me;
    expect(me.campaign).toBe(CONFIG.army.maxCampaign);
  });

  it('fusion seulement entre deux armées du même joueur allant au même endroit', () => {
    const m = playingMatch();
    const target = createBuilding(m.world, NEUTRAL, 'camp', 1500, 1500);
    target.garrison = 500;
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
  it('le prix croît (× growth) et le prochain prix est affiché', () => {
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
    expect(m.viewFor('p0').me.nextCastle).toBe(castleCost(2));
    expect(m.viewFor('p0').me.castles).toBe(2);
    expect(reserveInfo(m.world, 'p0').production).toBeCloseTo(CONFIG.reserve.castleProduction[0] * 2 + CONFIG.villages.production, 5);
  });
});

describe('5-6. pacification, siège et pillage', () => {
  /** Village de p1 assiégé par une armée de p0 ; renvoie le village et l'armée. */
  function siegeVillage(count = 30) {
    const m = playingMatch();
    const village = createBuilding(m.world, 'p1', 'village', 3000, 2620);
    const a = spawnArmy(m.world, 'p0', count, 3000, 2450);
    m.queueCommand('p0', { t: 'move', army: a.id, x: village.x, y: village.y, target: { t: 'building', id: village.id } });
    until(m, () => village.siege !== null, 20);
    return { m, village, a };
  }

  it('siège : durée respectée, barre visible des deux camps, alerte au propriétaire', () => {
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

  it('la barre de siège est visible des deux camps', () => {
    const { m, village } = siegeVillage();
    run(m, 5);
    for (const pid of ['p0', 'p1']) {
      const b = m.viewFor(pid).buildings.find((x) => x.id === village.id)!;
      expect(b.siege?.by).toBe('p0');
      expect(b.siege!.p).toBeGreaterThan(0.1);
      expect(b.siege!.p).toBeLessThan(0.5);
    }
  });

  it('un siège attaqué s’arrête : sa progression redescend lentement, et il est perdu si l’assiégeant est battu', () => {
    const { m, village, a } = siegeVillage();
    run(m, CONFIG.siege.seconds.village * 0.6);
    const t0 = village.siege!.t;
    expect(t0).toBeGreaterThan(5);
    const relief = spawnArmy(m.world, 'p1', 200, a.x + a.r + 20, a.y);
    m.queueCommand('p1', { t: 'move', army: relief.id, x: a.x, y: a.y, target: { t: 'army', id: a.id } });
    run(m, 2);
    expect(village.siege!.t).toBeLessThan(t0);
    expect(village.siege!.t).toBeGreaterThan(t0 - 3 * CONFIG.siege.decayPerSecond * CONFIG.siege.seconds.village);
    run(m, CONFIG.siege.seconds.village);
    expect(village.owner).toBe('p1');
  });

  it('une armée qui repart : la progression redescend (2 %/s), puis reprend où elle en était quand une armée revient', () => {
    const { m, village, a } = siegeVillage();
    run(m, 10);
    const t0 = village.siege!.t;
    m.queueCommand('p0', { t: 'move', army: a.id, x: 3000, y: 2350 });
    run(m, 5);
    const total = CONFIG.siege.seconds.village;
    expect(village.siege!.t).toBeCloseTo(t0 - 5 * CONFIG.siege.decayPerSecond * total, 0);
    expect(village.siege!.by).toBe('p0');
    const left = village.siege!.t;
    m.queueCommand('p0', { t: 'move', army: a.id, x: village.x, y: village.y, target: { t: 'building', id: village.id } });
    const start = m.world.tick;
    until(m, () => village.owner === 'p0', 60);
    const took = (m.world.tick - start) / CONFIG.tickRate;
    expect(village.owner).toBe('p0');
    // il ne restait que total − left secondes de siège (plus le retour et la petite baisse pendant ce temps)
    expect(took).toBeLessThan(total - left + 6);
    // sans retour, elle finit par retomber à zéro
    const { m: m2, village: v2, a: a2 } = siegeVillage();
    run(m2, 5);
    m2.queueCommand('p0', { t: 'move', army: a2.id, x: 3000, y: 2350 });
    run(m2, 5 / (CONFIG.siege.decayPerSecond * total) + 2);
    expect(v2.siege).toBeNull();
  });

  it('pacification : un village pris ne produit rien pendant la durée réglée', () => {
    const { m, village } = siegeVillage();
    until(m, () => village.owner === 'p0', 40);
    expect(village.owner).toBe('p0');
    const info = reserveInfo(m.world, 'p0');
    expect(info.villages).toBe(1);
    expect(info.productive).toBe(0);
    const seen = m.viewFor('p0').buildings.find((b) => b.id === village.id)!;
    expect(seen.pacified).toBeGreaterThan(0.95);
    run(m, CONFIG.pacification.seconds - 2);
    expect(reserveInfo(m.world, 'p0').productive).toBe(0);
    run(m, 3);
    expect(reserveInfo(m.world, 'p0').productive).toBe(1);
    expect(m.viewFor('p0').buildings.find((b) => b.id === village.id)!.pacified).toBeUndefined();
  });

  it('champs : pillés et bloqués tant qu’une armée ennemie est dessus, jamais détruits ; la production reprend ensuite', () => {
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
  it('le château tire sur les armées ennemies à portée : dégâts fixes et faibles', () => {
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
  it('le trafic fait naître une route (plus rapide pour tous), qui s’efface sans passage', () => {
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

  it('une armée ne traverse pas l’eau : elle passe par le gué', () => {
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
  it('perdre son dernier château élimine : villages et champs deviennent neutres', () => {
    const m = playingMatch(undefined, [[600, 600], [3000, 3000], [600, 3000]]);
    const village = createBuilding(m.world, 'p1', 'village', 3300, 3000);
    const field = createBuilding(m.world, 'p1', 'field', 3000, 3250);
    const c = castleOf(m, 'p1');
    const a = spawnArmy(m.world, 'p0', 400, c.x - c.r - 40, c.y);
    m.queueCommand('p0', { t: 'move', army: a.id, x: c.x, y: c.y, target: { t: 'building', id: c.id } });
    until(m, () => !m.world.buildings.has(c.id), CONFIG.siege.seconds.castle + 20);
    expect(m.world.buildings.has(c.id)).toBe(false); // détruit, pas capturé
    expect(player(m, 'p1').alive).toBe(false);
    expect(village.owner).toBe(NEUTRAL);
    expect(field.owner).toBe(NEUTRAL);
    expect(m.world.events.some((e) => e.e === 'eliminated' && e.player === 'p1' && e.by === 'p0')).toBe(true);
  });

  it('avec deux châteaux, en perdre un n’élimine pas', () => {
    const m = playingMatch();
    const extra = createBuilding(m.world, 'p1', 'castle', 3600, 3000);
    const c = castleOf(m, 'p1');
    const a = spawnArmy(m.world, 'p0', 400, c.x - c.r - 40, c.y);
    m.queueCommand('p0', { t: 'move', army: a.id, x: c.x, y: c.y, target: { t: 'building', id: c.id } });
    let fell = false;
    until(m, () => { fell ||= m.world.events.some((e) => e.e === 'castleFell' && e.owner === 'p1' && e.left === 1); return !m.world.buildings.has(c.id); }, CONFIG.siege.seconds.castle + 20);
    expect(fell).toBe(true);
    expect(player(m, 'p1').alive).toBe(true);
    expect(player(m, 'p1').castleId).toBe(extra.id);
  });
});

describe('étape 2 ter', () => {
  it('un château est pris par une armée nettement plus grosse que ce que son tir tue pendant le siège', () => {
    const m = playingMatch();
    const c = castleOf(m, 'p1');
    const kills = castleSiegeKills();
    expect(kills).toBe(CONFIG.castleDefense.perSecond * CONFIG.siege.seconds.castle);
    const n = Math.round(kills * 1.5);
    const a = spawnArmy(m.world, 'p0', n, c.x - c.r - 60, c.y);
    m.queueCommand('p0', { t: 'move', army: a.id, x: c.x, y: c.y, target: { t: 'building', id: c.id } });
    until(m, () => !m.world.buildings.has(c.id), CONFIG.siege.seconds.castle + 20);
    expect(m.world.buildings.has(c.id)).toBe(false);
    expect(player(m, 'p1').alive).toBe(false);
    expect(a.dead).toBe(false);
    // il a perdu à peu près ce que le château tue en un siège (approche comprise)
    expect(n - a.count).toBeGreaterThan(kills * 0.9);
    expect(n - a.count).toBeLessThan(kills * 1.3);
    expect(m.world.stats.castleSieges).toBe(1);
    expect(m.world.stats.castleSiegesWon).toBe(1);
  });

  it('une armée trop petite meurt sous le tir avant la fin du siège', () => {
    const m = playingMatch();
    const c = castleOf(m, 'p1');
    const a = spawnArmy(m.world, 'p0', Math.round(castleSiegeKills() * 0.6), c.x - c.r - 60, c.y);
    m.queueCommand('p0', { t: 'move', army: a.id, x: c.x, y: c.y, target: { t: 'building', id: c.id } });
    run(m, CONFIG.siege.seconds.castle + 5);
    expect(m.world.buildings.has(c.id)).toBe(true);
    expect(a.dead).toBe(true);
  });

  it('un village qui vient d’être pris est protégé pendant sa pacification', () => {
    const m = playingMatch();
    const v = createBuilding(m.world, 'p1', 'village', 3000, 2620);
    const a = spawnArmy(m.world, 'p0', 30, 3000, 2450);
    m.queueCommand('p0', { t: 'move', army: a.id, x: v.x, y: v.y, target: { t: 'building', id: v.id } });
    until(m, () => v.owner === 'p0', 40);
    expect(v.owner).toBe('p0');
    // la vue l'indique (sablier et bouclier côté client)
    expect(m.viewFor('p1').buildings.find((b) => b.id === v.id)!.pacified).toBeGreaterThan(0.9);
    // l'ordre d'attaque est refusé…
    const b = spawnArmy(m.world, 'p1', 200, 3000, 2800);
    m.queueCommand('p1', { t: 'move', army: b.id, x: v.x, y: v.y, target: { t: 'building', id: v.id } });
    m.step();
    expect(errors(m, 'p1').some((e) => e.e === 'error' && /protégé/.test(e.msg))).toBe(true);
    // …et une armée déjà au contact ne peut pas l'assiéger
    b.x = v.x; b.y = v.y + v.r + b.r - 2;
    b.sieging = v.id;
    run(m, 10);
    expect(v.siege).toBeNull();
    expect(v.owner).toBe('p0');
    // après la pacification, il redevient attaquable
    run(m, CONFIG.pacification.seconds);
    m.queueCommand('p1', { t: 'move', army: b.id, x: v.x, y: v.y, target: { t: 'building', id: v.id } });
    until(m, () => v.owner === 'p1', CONFIG.siege.seconds.village + 10);
    expect(v.owner).toBe('p1');
  });

  it('la production d’un village baisse avec sa distance au château le plus proche', () => {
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

  it('les caravanes ne circulent qu’entre deux royaumes qui ont tous les deux ouvert le commerce', () => {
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
