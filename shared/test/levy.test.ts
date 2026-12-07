// Étape 2 : levée locale, armées (limite, fusion, effectif minimal), convois par groupe, réseau routier, routes auto.
import { describe, expect, it } from 'vitest';
import {
  CONFIG, cellIndex, createBuilding, drawRoute, guardOf, incomeOf, levyCapOf, levySeconds, noteTraffic, routeCost, spawnArmy, type Match,
} from '../src';
import { playingMatch, run } from './helpers';

const castleOf = (m: Match, pid: string) => m.world.buildings.get(m.world.players.get(pid)!.castleId!)!;

describe('levée locale', () => {
  it('la production remplit la garde fixe, puis la réserve du royaume (hors carte)', () => {
    const m = playingMatch();
    const p = m.world.players.get('p0')!, c = castleOf(m, 'p0');
    c.garrison = 0; p.reserve = 0;
    run(m, 60);
    expect(c.garrison).toBe(guardOf(c));
    expect(p.reserve).toBeGreaterThan(10);
    expect(incomeOf(m.world, 'p0').soldiers).toBe(c.garrison + p.reserve); // la réserve est payée
  });

  it('une levée prend du temps : les soldats apparaissent peu à peu sur place, puis l’armée part', () => {
    const m = playingMatch();
    const p = m.world.players.get('p0')!, c = castleOf(m, 'p0');
    p.reserve = 300; c.garrison = guardOf(c);
    m.queueCommand('p0', { t: 'send', from: c.id, count: 100, x: 1400, y: 600 });
    m.step();
    expect(p.reserve).toBe(200);
    expect(c.garrison).toBe(guardOf(c)); // la garde fixe ne sort jamais
    run(m, levySeconds(100) / 2);
    const a = [...m.world.armies.values()].find((x) => x.owner === 'p0')!;
    expect(a.count).toBeGreaterThan(20);
    expect(a.count).toBeLessThan(80);
    expect(a.musterAt).toBe(c.id);
    expect(Math.hypot(a.x - c.x, a.y - c.y)).toBeLessThan(c.r + 60); // sur place
    run(m, levySeconds(100) / 2 + 0.5);
    expect(a.count).toBe(100);
    expect(a.musterAt).toBeNull();
    expect(a.path.length).toBeGreaterThan(0); // en route
  });

  it('la capacité du lieu borne la levée ; les soldats stationnés repartent en premier', () => {
    const m = playingMatch();
    const p = m.world.players.get('p0')!;
    const v = createBuilding(m.world, 'p0', 'village', 900, 900);
    p.reserve = 500;
    v.garrison = guardOf(v) + 12; // 12 stationnés
    m.queueCommand('p0', { t: 'send', from: v.id, count: 999, x: 1300, y: 900 });
    m.step();
    expect(v.levy?.total).toBe(levyCapOf(v)); // 50 au plus dans un village
    expect(v.garrison).toBe(guardOf(v));
    expect(p.reserve).toBe(500 - (levyCapOf(v) - 12));
  });

  it(`au plus ${CONFIG.army.maxCampaign} armées en campagne`, () => {
    const m = playingMatch();
    for (let i = 0; i < CONFIG.army.maxCampaign; i++) spawnArmy(m.world, 'p0', 30, 1500 + i * 200, 1500);
    const p = m.world.players.get('p0')!, c = castleOf(m, 'p0');
    p.reserve = 200;
    m.queueCommand('p0', { t: 'send', from: c.id, count: 30, x: 1000, y: 600 });
    m.step();
    expect(c.levy).toBeNull();
    expect(m.world.events.some((e) => e.e === 'error' && e.player === 'p0')).toBe(true);
  });
});

describe('armées', () => {
  it('deux armées du même joueur qui se touchent fusionnent', () => {
    const m = playingMatch();
    const a = spawnArmy(m.world, 'p0', 40, 1500, 1500);
    const b = spawnArmy(m.world, 'p0', 20, 1520, 1500);
    m.step();
    expect(a.count).toBe(60);
    expect(b.dead).toBe(true);
  });

  it(`moins de ${CONFIG.army.minAttack} soldats : on repère, on n’attaque ni bâtiment ni champ`, () => {
    const m = playingMatch();
    const c1 = castleOf(m, 'p1');
    const f = createBuilding(m.world, 'p1', 'field', 2800, 3000);
    const scout = spawnArmy(m.world, 'p0', 10, 2800, 3000);
    m.step();
    expect(m.world.buildings.has(f.id)).toBe(true); // pas de pillage
    m.queueCommand('p0', { t: 'move', army: scout.id, x: c1.x, y: c1.y, target: { t: 'building', id: c1.id } });
    m.step();
    expect(m.world.events.some((e) => e.e === 'error' && e.player === 'p0')).toBe(true);
    m.world.armies.delete(scout.id);
    spawnArmy(m.world, 'p0', CONFIG.army.minAttack, 2800, 3000);
    m.step();
    expect(m.world.buildings.has(f.id)).toBe(false); // pillé et détruit
  });
});

describe('convois et routes', () => {
  it('un seul convoi par groupe de champs reliés au même dépôt', () => {
    const m = playingMatch();
    const fs = [[800, 600], [850, 700], [750, 800]].map(([x, y]) => {
      const f = createBuilding(m.world, 'p0', 'field', x, y);
      f.builtTick = -1e6; f.grain = CONFIG.carts.capacity;
      return f;
    });
    m.step();
    expect(m.world.carts.size).toBe(1);
    expect([...m.world.carts.values()][0].load).toBeCloseTo(fs.length * CONFIG.carts.capacity, -1);
    expect(fs.every((f) => f.grain < 1)).toBe(true);
  });

  it('le convoi suit le réseau routier, même avec un détour, quand c’est plus rapide', () => {
    const m = playingMatch();
    const c = castleOf(m, 'p0'); // (600, 600)
    const f = createBuilding(m.world, 'p0', 'field', 1080, 600); // dans sa zone
    const relay = createBuilding(m.world, 'p0', 'market', 840, 840);
    m.world.players.get('p0')!.gold = 10000;
    expect(drawRoute(m.world, 'p0', f.id, relay.id)).toBeNull();
    expect(drawRoute(m.world, 'p0', relay.id, c.id)).toBeNull();
    f.builtTick = -1e6; f.grain = CONFIG.carts.capacity * 2;
    m.step();
    const cart = [...m.world.carts.values()][0];
    // le trajet passe par le relais (détour de ~40 %), pas en ligne droite
    expect(cart.path.some((pt) => Math.hypot(pt.x - relay.x, pt.y - relay.y) < 120)).toBe(true);
    expect(cart.length).toBeGreaterThan(600); // ligne droite : 480
  });

  it('poser un champ trace une route automatique vers le dépôt, prix inclus', () => {
    const m = playingMatch();
    const p = m.world.players.get('p0')!;
    p.gold = 1000;
    m.queueCommand('p0', { t: 'build', kind: 'field', x: 1000, y: 600 });
    m.step();
    const f = [...m.world.buildings.values()].find((b) => b.kind === 'field')!;
    const r = [...m.world.routes.values()].find((x) => x.a === f.id || x.b === f.id);
    expect(r?.kind).toBe('road');
    expect(1000 - p.gold).toBeGreaterThanOrEqual(CONFIG.economy.fieldCost + routeCost(400) - 1);
  });

  it('une route très fréquentée est pavée : plus rapide', () => {
    const m = playingMatch();
    const c = castleOf(m, 'p0');
    const f = createBuilding(m.world, 'p0', 'field', 1200, 600);
    m.world.players.get('p0')!.gold = 10000;
    drawRoute(m.world, 'p0', f.id, c.id);
    const r = [...m.world.routes.values()][0];
    const mid = r.cells[Math.floor(r.cells.length / 2)];
    const before = m.world.nav.road[mid];
    for (let k = 0; k < CONFIG.roads.paveAfter; k++) for (const idx of r.cells) noteTraffic(m.world, idx);
    expect(r.paved).toBe(true);
    expect(m.world.nav.road[mid]).toBeCloseTo(before * CONFIG.roads.pavedSpeed, 5);
    expect(cellIndex(m.world.terrain, 900, 600)).toBeGreaterThan(0);
  });
});
