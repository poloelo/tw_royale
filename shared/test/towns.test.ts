// Villes libres : génération (bourgs de départ, villes entre les royaumes), prise, croissance de la garnison, limite
// de villages par château, et bots qui s'étendent d'abord sur les villes proches.
// Refonte « Lieux, colonnes et châteaux », étape 1 (docs/rework.md) : les tests marqués `it.skip` portent sur des
// systèmes débranchés (or, réserve, sièges à durée, villes libres, zones rattachées, diplomatie, ancien bot…). Gardés, pas supprimés.
import { describe, expect, it } from 'vitest';
import {
  BotRunner, CONFIG, Match, NEUTRAL, StrategicBot, armyLimit, createBuilding, crossings, eliminate, generateTerrain, incomeOf, scaleWorld, spawnArmy, startSpots,
  territory, territoryAt, townSites, villageRoom, type Personality,
} from '../src';
import { flatTerrain, freeEconomy, playingMatch, run, testTown } from './helpers';

freeEconomy();

const attack = (m: Match, pid: string, n: number, t: { id: number; x: number; y: number }) => {
  const a = spawnArmy(m.world, pid, n, t.x - 80, t.y);
  m.queueCommand(pid, { t: 'move', army: a.id, x: t.x, y: t.y, target: { t: 'building', id: t.id } });
  return a;
};

describe('villes libres', () => {
  it.skip('générées d’après la carte et les emplacements : mêmes villes que l’aperçu du menu, bourgs près de chacun, autres villes entre les royaumes', () => {
    scaleWorld(10, 'continent');
    try {
      const terrain = generateTerrain(3, 'continent');
      const spots = startSpots(terrain, 10, 3);
      const preview = townSites(terrain, spots, 3);
      const m = new Match(3, spots.map((_, i) => ({ id: `p${i}`, name: `P${i}`, isBot: true })), terrain);
      const towns = [...m.world.buildings.values()].filter((b) => b.kind === 'town');
      // la partie montre exactement les villes de l'aperçu
      expect(towns.map((t) => [t.x, t.y, t.town, t.garrison])).toEqual(preview.map((t) => [t.x, t.y, t.kind, t.garrison]));
      expect(new Set(towns.map((t) => t.town))).toEqual(new Set(['bourg', 'fertile', 'passage', 'riche']));
      // visibles de tous pendant le placement, avec leur sorte et leur garnison
      const seen = m.viewFor('p0').buildings.filter((b) => b.kind === 'town');
      expect(seen).toHaveLength(towns.length);
      expect(seen.every((b) => b.town && b.garrison > 0)).toBe(true);
      const W = CONFIG.towns;
      for (const s of spots) {
        const near = towns.filter((t) => t.town === 'bourg' && Math.hypot(t.x - s.x, t.y - s.y) <= W.start.distance[1] + 1);
        expect(near.length).toBeGreaterThanOrEqual(W.start.perPlayer);
      }
      // riches, fertiles et de passage : entre deux royaumes (les deux plus proches emplacements presque à égale distance)
      const pass = crossings(terrain);
      for (const t of towns.filter((x) => x.town !== 'bourg')) {
        const d = spots.map((s) => Math.hypot(s.x - t.x, s.y - t.y)).sort((a, b) => a - b);
        expect(d[0] / d[1]).toBeGreaterThanOrEqual(W.betweenRatio * 0.7 - 1e-9);
        expect(d[0]).toBeGreaterThanOrEqual(W.fromCastle);
        if (t.town === 'passage') expect(pass.some((c) => Math.hypot(c.x - t.x, c.y - t.y) <= W.passage.reach + 1)).toBe(true);
        const [lo, hi] = W.kinds[t.town!].garrison;
        expect(t.garrison).toBeGreaterThanOrEqual(lo);
        expect(t.garrison).toBeLessThanOrEqual(hi);
      }
    } finally { scaleWorld(20, 'continent'); CONFIG.world.size = 4800; }
  });

  it.skip('prise d’un bourg : garnison battue puis siège ; il devient un village du joueur avec sa zone et son revenu, petit butin, plus de garnison', () => {
    const m = playingMatch();
    const town = testTown(m, 'bourg', 1200, 600, 25);
    const a = attack(m, 'p0', 70, town);
    run(m, 3);
    expect(a.battle).not.toBeNull(); // d'abord la garnison
    let gold = -1;
    for (let i = 0; i < 60 * CONFIG.tickRate && gold < 0; i++) {
      m.step();
      for (const e of m.world.events) if (e.e === 'neutralTaken' && e.id === town.id) gold = e.gold;
    }
    expect(town.owner).toBe('p0');
    expect(town.kind).toBe('village');
    expect(town.town).toBe('bourg');
    expect(town.garrison).toBe(0);
    expect(territoryAt(territory(m.world), town.x, town.y)).toBe('p0');
    expect(incomeOf(m.world, 'p0').holdings).toBeCloseTo(CONFIG.towns.kinds.bourg.income, 5);
    // butin : petit (la valeur est dans le revenu et la position)
    expect(gold).toBe(CONFIG.towns.kinds.bourg.loot);
    expect(gold).toBeLessThanOrEqual(60);
    // prise, la ville ne reprend jamais de garnison
    run(m, 300);
    expect(town.garrison).toBe(0);
    expect(villageRoom(m.world, 'p0').villages).toBe(1);
  });

  it.skip('une ville riche prise devient un château : une armée de plus, cinq villages de plus', () => {
    const m = playingMatch();
    const town = testTown(m, 'riche', 1500, 900, 40);
    expect(armyLimit(m.world, 'p0')).toBe(1);
    attack(m, 'p0', 150, town);
    run(m, 90);
    expect(town.owner).toBe('p0');
    expect(town.kind).toBe('castle');
    expect(armyLimit(m.world, 'p0')).toBe(2);
    expect(villageRoom(m.world, 'p0').max).toBe(2 * CONFIG.villages.perCastle);
    expect(incomeOf(m.world, 'p0').holdings).toBeCloseTo(CONFIG.towns.kinds.riche.income, 5);
  });

  it.skip('une ville libre non prise voit sa garnison grossir lentement, jusqu’à un plafond', () => {
    const m = playingMatch();
    const town = testTown(m, 'fertile', 1500, 1500, 60);
    const G = CONFIG.towns.growth;
    run(m, 5 * 60);
    expect(town.garrison).toBeCloseTo(60 * (1 + 5 * G.perMinute), 0);
    run(m, 30 * 60);
    expect(town.garrison).toBeCloseTo(60 * G.max, 5);
  });

  it.skip('limite de villages par château : au-delà, ni ville libre ni village bâti (sauf une ville riche, qui devient un château)', () => {
    const m = playingMatch();
    const max = CONFIG.villages.perCastle;
    for (let i = 0; i < max; i++) {
      const v = testTown(m, 'bourg', 900 + i * 120, 300, 0);
      v.owner = 'p0'; v.kind = 'village';
    }
    expect(villageRoom(m.world, 'p0')).toEqual({ villages: max, max });
    const bourg = testTown(m, 'bourg', 1200, 1100, 20);
    const a = spawnArmy(m.world, 'p0', 60, 1100, 1100);
    m.queueCommand('p0', { t: 'move', army: a.id, x: bourg.x, y: bourg.y, target: { t: 'building', id: bourg.id } });
    m.step();
    const err = m.world.events.find((e) => e.e === 'error' && e.player === 'p0');
    expect(err && err.e === 'error' && err.msg).toMatch(/villages/);
    m.queueCommand('p0', { t: 'build', kind: 'village', x: 700, y: 900 });
    m.step();
    expect(m.world.events.some((e) => e.e === 'error' && e.player === 'p0' && /villages/.test(e.msg))).toBe(true);
    // une ville riche reste permise
    const rich = testTown(m, 'riche', 1600, 600, 20);
    attack(m, 'p0', 120, rich);
    run(m, 80);
    expect(rich.owner).toBe('p0');
    expect(bourg.owner).toBe(NEUTRAL);
  });

  it.skip('limite de villages : elle vaut aussi pour un village devenu neutre à l’élimination de son maître', () => {
    const m = playingMatch(undefined, [[600, 600], [3000, 3000], [3000, 600]]);
    const max = CONFIG.villages.perCastle;
    for (let i = 0; i < max; i++) createBuilding(m.world, 'p0', 'village', 900 + i * 120, 300);
    const v = createBuilding(m.world, 'p1', 'village', 2700, 2700);
    eliminate(m.world, 'p1', 'p2', 'test');
    expect(v.owner).toBe(NEUTRAL);
    // p0 est à sa limite : l'ordre est refusé
    attack(m, 'p0', 60, v);
    m.step();
    const err = m.world.events.find((e) => e.e === 'error' && e.player === 'p0');
    expect(err && err.e === 'error' && err.msg).toMatch(/villages/);
    // limite atteinte en route : l'ordre partait avant, le siège ne prend pas le village
    const p0v = [...m.world.buildings.values()].filter((b) => b.owner === 'p0' && b.kind === 'village');
    p0v[0].owner = NEUTRAL;
    const a = attack(m, 'p0', 60, v);
    m.step();
    expect(m.world.events.some((e) => e.e === 'error' && e.player === 'p0')).toBe(false);
    p0v[0].owner = 'p0';
    run(m, CONFIG.siege.seconds.village * 3);
    expect(v.owner).toBe(NEUTRAL);
    expect(a.sieging).toBeNull();
    // p2 a de la place : il le prend
    for (const x of [...m.world.armies.values()]) if (x.owner === 'p0') m.world.armies.delete(x.id); // p0 se retire
    attack(m, 'p2', 120, v);
    run(m, CONFIG.siege.seconds.village * 3);
    expect(v.owner).toBe('p2');
  });

  it.skip('pendant le placement, le château se déplace autour de son emplacement de départ, pas plus loin', () => {
    const m = new Match(5, [{ id: 'a', name: 'A', isBot: false }, { id: 'b', name: 'B', isBot: false }], flatTerrain(), { neutrals: false, spots: [{ x: 1000, y: 1000 }, { x: 3000, y: 3000 }] });
    const c = () => m.world.buildings.get(m.world.players.get('a')!.castleId!)!;
    m.queueCommand('a', { t: 'placeCastle', x: 1000 + CONFIG.placement.moveRadius - 20, y: 1000 });
    m.step();
    expect(c().x).toBe(1000 + CONFIG.placement.moveRadius - 20);
    m.queueCommand('a', { t: 'placeCastle', x: 1000 + CONFIG.placement.moveRadius + 50, y: 1000 });
    m.step();
    expect(m.world.events.some((e) => e.e === 'error' && /emplacement de départ/.test(e.msg))).toBe(true);
    expect(c().x).toBe(1000 + CONFIG.placement.moveRadius - 20);
  });
});

describe('bots et villes libres', () => {
  /** Un bot seul en coin (et un voisin), quelques villes libres autour ; on suit ses premières prises. */
  function scene(personality: Personality) {
    const t = flatTerrain();
    const m = new Match(9, [{ id: 'b', name: 'Bot', isBot: true, personality }, { id: 'n', name: 'Voisin', isBot: false }], t,
      { neutrals: false, spots: [{ x: 600, y: 600 }, { x: 1700, y: 1500 }] });
    m.world.resources = [];
    const near = testTown(m, 'bourg', 950, 650, 22);
    const fertile = testTown(m, 'fertile', 1250, 1150, 70);
    const rich = testTown(m, 'riche', 1150, 1500, 220);
    const bot = new StrategicBot('b', t, 4, personality, 'normal');
    const r = new BotRunner(m, [bot]);
    const taken: { id: number; at: number }[] = [];
    const castleSieged: number[] = [];
    const go = (sec: number) => {
      for (let i = 0; i < sec * CONFIG.tickRate; i++) {
        r.tick(); m.step();
        for (const e of m.world.events) {
          if (e.e === 'neutralTaken' && e.by === 'b' && e.id !== undefined) taken.push({ id: e.id, at: m.world.tick / CONFIG.tickRate });
          if (e.e === 'siegeAlert' && e.by === 'b' && e.kind === 'castle') castleSieged.push(m.world.tick / CONFIG.tickRate);
        }
      }
    };
    m.world.truceEnds = 0;
    m.world.castleTruceEnds = 0;
    return { m, bot, near, fertile, rich, taken, castleSieged, go };
  }

  it.skip('un bot prend d’abord le bourg proche, puis les villes plus lointaines, avant d’attaquer son voisin', () => {
    for (const personality of ['seigneur', 'rusher'] as Personality[]) {
      const s = scene(personality);
      s.go(CONFIG.placement.duration + 6 * 60);
      expect(s.taken.length, personality).toBeGreaterThanOrEqual(2);
      expect(s.taken[0].id, personality).toBe(s.near.id);
      expect(s.taken.some((t) => t.id === s.fertile.id), personality).toBe(true);
      // pas de siège du château voisin avant d'avoir pris les villes accessibles
      const lastTake = s.taken[s.taken.length - 1].at;
      expect(s.castleSieged.filter((t) => t < Math.min(lastTake, s.taken[1].at)), personality).toHaveLength(0);
      expect(s.bot.journal.find((j) => j.text.startsWith('prend'))?.text, personality).toMatch(/^prend bourg \(proche/);
    }
  });

  it.skip('pendant le placement, un bot déplace son château vers les villes libres qu’il vise', () => {
    const t = flatTerrain();
    const m = new Match(9, [{ id: 'b', name: 'Bot', isBot: true, personality: 'seigneur' }, { id: 'n', name: 'Voisin', isBot: false }], t,
      { neutrals: false, spots: [{ x: 1000, y: 1000 }, { x: 3500, y: 3500 }] });
    m.world.resources = [];
    // trois villes au sud-est, rien ailleurs
    testTown(m, 'bourg', 1500, 1450, 20);
    testTown(m, 'fertile', 1750, 1500, 60);
    testTown(m, 'bourg', 1450, 1750, 25);
    const bot = new StrategicBot('b', t, 4, 'seigneur', 'normal');
    const r = new BotRunner(m, [bot]);
    while (m.world.phase === 'placement') { r.tick(); m.step(); }
    const c = m.world.buildings.get(m.world.players.get('b')!.castleId!)!;
    const d0 = Math.hypot(1000 - 1550, 1000 - 1550), d1 = Math.hypot(c.x - 1550, c.y - 1550);
    expect(d1).toBeLessThan(d0 - 150);
    expect(Math.hypot(c.x - 1000, c.y - 1000)).toBeLessThanOrEqual(CONFIG.placement.moveRadius);
    expect(bot.journal.some((j) => j.text.startsWith('déplace son château'))).toBe(true);
  });
});
