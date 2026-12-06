import { describe, expect, it } from 'vitest';
import {
  CONFIG, armySpeed, generateResources, buildCheck, cartLoad, createBuilding, fieldGroup, generateTerrain, incomeOf, isBuildableTerrain,
  spawnArmy, territory, territoryAt, typeAt, T,
} from '../src';
import { flatTerrain, playingMatch, run } from './helpers';

const ctxOf = (m: ReturnType<typeof playingMatch>) => ({ terrain: m.world.terrain, buildings: m.world.buildings.values(), territory: territory(m.world), resources: m.world.resources });

describe('territoire de ravitaillement', () => {
  it('on ne construit que dans sa zone ; le voisin plus proche gagne la frontière', () => {
    const m = playingMatch(flatTerrain(), [[600, 600], [1300, 600]]);
    expect(territoryAt(territory(m.world), 650, 600)).toBe('p0');
    expect(territoryAt(territory(m.world), 1250, 600)).toBe('p1');
    expect(buildCheck(ctxOf(m), 'p0', 'field', 800, 600)).toBeNull();
    expect(buildCheck(ctxOf(m), 'p0', 'field', 1100, 600)).toBe('Hors de votre zone constructible');
  });

  it('hors de sa zone et hors route, une armée s’use ; chez elle, non', () => {
    const m = playingMatch();
    const home = spawnArmy(m.world, 'p0', 100, 700, 700);
    const out = spawnArmy(m.world, 'p0', 100, 1800, 1800);
    run(m, 20);
    expect(home.count).toBe(100);
    expect(out.count).toBeLessThan(100);
    expect(out.count).toBeGreaterThan(100 * (1 - CONFIG.territory.attrition * 25));
  });

  it('avantage du terrain : plus vite chez soi, plus lent chez l’ennemi', () => {
    const m = playingMatch();
    const neutral = armySpeed(m.world, 1800, 1800, 30, 'p0');
    expect(armySpeed(m.world, 700, 700, 30, 'p0')).toBeCloseTo(neutral * CONFIG.territory.homeSpeed, 5);
    expect(armySpeed(m.world, 3000, 3100, 30, 'p0')).toBeCloseTo(neutral * CONFIG.territory.enemySpeed, 5);
  });

  it('toute sa zone est visible', () => {
    const m = playingMatch();
    spawnArmy(m.world, 'p1', 20, 600, 1050); // dans la zone de p0, loin de la vue du château
    const v = m.viewFor('p0');
    expect(v.armies.some((a) => a.owner === 'p1' && !a.approx)).toBe(true);
  });

  it('les tours d’un même joueur sont espacées', () => {
    const m = playingMatch();
    m.queueCommand('p0', { t: 'build', kind: 'tower', x: 800, y: 600 });
    m.step();
    expect(buildCheck(ctxOf(m), 'p0', 'tower', 800 + CONFIG.tower.minSpacing - 20, 600)).toBe('Trop près d’une autre de vos tours');
    expect(buildCheck(ctxOf(m), 'p0', 'tower', 800, 600 + CONFIG.tower.minSpacing + 10)).toBeNull();
  });
});

describe('fertilité', () => {
  it('fort écart entre sols pauvres et riches, riches près de l’eau', () => {
    const t = generateTerrain(3);
    let min = 9, max = 0;
    for (const f of t.fertility) { min = Math.min(min, f); max = Math.max(max, f); }
    expect(min).toBeLessThan(0.5);
    expect(max).toBeGreaterThan(1.8);
  });

  it('un champ rapporte selon la fertilité du sol', () => {
    const m = playingMatch();
    const f = createBuilding(m.world, 'p0', 'field', 800, 700);
    run(m, CONFIG.economy.fieldGrowTime + 1);
    expect(incomeOf(m.world, 'p0').fields).toBeCloseTo(CONFIG.economy.fieldIncome * f.fertility, 5);
  });
});

describe('charrettes et routes', () => {
  it('le grain arrive en or au château par charrette', () => {
    const m = playingMatch();
    const f = createBuilding(m.world, 'p0', 'field', 900, 600);
    f.builtTick = -1e6;
    f.grain = cartLoad(f);
    const p = m.world.players.get('p0')!;
    p.gold = 0;
    m.step();
    expect(m.world.carts.size).toBe(1);
    run(m, 30);
    expect(p.stats.grainGold).toBeGreaterThanOrEqual(cartLoad(f));
  });

  it('une armée ennemie intercepte une charrette (sauf escorte)', () => {
    const m = playingMatch();
    const f = createBuilding(m.world, 'p0', 'field', 1000, 600);
    f.builtTick = -1e6;
    f.grain = cartLoad(f);
    m.step();
    const cart = [...m.world.carts.values()][0];
    const thief = spawnArmy(m.world, "p1", 10, cart.x - 90, cart.y);
    const p1 = m.world.players.get('p1')!, before = p1.gold;
    run(m, 3);
    expect(m.world.carts.size).toBe(0);
    expect(p1.gold).toBeGreaterThan(before);
    m.world.armies.delete(thief.id);
    // avec une escorte plus nombreuse, la charrette passe
    f.grain = cartLoad(f); f.cartReady = 0;
    m.step();
    const c2 = [...m.world.carts.values()][0];
    spawnArmy(m.world, 'p0', 40, c2.x + 60, c2.y + 60);
    spawnArmy(m.world, 'p1', 10, c2.x + 40, c2.y - 10);
    run(m, 2);
    expect(m.world.carts.size).toBe(1);
  });

  it('une route simple relie deux bâtiments et accélère les charrettes', () => {
    const m = playingMatch();
    const f = createBuilding(m.world, 'p0', 'field', 1000, 700);
    const castle = m.world.buildings.get(m.world.players.get('p0')!.castleId!)!;
    m.queueCommand('p0', { t: 'route', from: f.id, to: castle.id });
    m.step();
    const r = [...m.world.routes.values()][0];
    expect(r.kind).toBe('road');
    expect(m.world.caravans.size).toBe(0);
  });
});

describe('ressources spéciales et feu', () => {
  it('ressources générées : une pour trois joueurs au moins, espacées', () => {
    const terrain = generateTerrain(2);
    const m = playingMatch(terrain, [[600, 600], [3000, 3000]]);
    m.world.resources = [];
    // régénère avec 12 joueurs
    generateResources(m.world, 12);
    expect(m.world.resources.length).toBeGreaterThanOrEqual(4);
    for (const a of m.world.resources) {
      expect(isBuildableTerrain(typeAt(terrain, a.x, a.y))).toBe(true);
      for (const b of m.world.resources) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(CONFIG.resources.spacing);
    }
  });

  it('pêcherie : revenu continu ; pâturage : production accrue ; filon : gros grain', () => {
    const m = playingMatch();
    m.world.resources = [{ id: 9001, kind: 'fish', x: 800, y: 800 }, { id: 9002, kind: 'pasture', x: 400, y: 800 }, { id: 9003, kind: 'gold', x: 850, y: 450 }];
    const fish = createBuilding(m.world, 'p0', 'field', 800, 800);
    const past = createBuilding(m.world, 'p0', 'field', 400, 800);
    const gold = createBuilding(m.world, 'p0', 'field', 850, 450);
    expect([fish.resource, past.resource, gold.resource]).toEqual(['fish', 'pasture', 'gold']);
    run(m, CONFIG.economy.fieldGrowTime + 1);
    const inc = incomeOf(m.world, 'p0');
    expect(inc.holdings).toBeCloseTo(CONFIG.resources.fish.income, 5);
    expect(inc.fields).toBeCloseTo(CONFIG.resources.gold.yield, 5);
    expect(cartLoad(gold)).toBe(CONFIG.carts.capacity * CONFIG.resources.gold.cartLoad);
  });

  it('le feu passe vite d’un champ à ses voisins, quel que soit le vent', () => {
    const m = playingMatch();
    const fs = [[800, 750], [880, 750], [960, 750]].map(([x, y]) => createBuilding(m.world, 'p0', 'field', x, y));
    expect(fieldGroup(fs, 800, 750).length).toBe(3);
    const a = spawnArmy(m.world, 'p0', 3, 800, 750);
    m.queueCommand('p0', { t: 'ignite', army: a.id });
    m.step();
    m.world.armies.delete(a.id); // elle ne reste pas éteindre le feu
    run(m, 5);
    const burning = fs.filter((f) => m.world.fire.burning[Math.floor(f.y / CONFIG.fire.cell) * m.world.fire.n + Math.floor(f.x / CONFIG.fire.cell)] >= 0 || !m.world.buildings.has(f.id));
    expect(burning.length).toBe(3);
  });
});

describe('batailles progressives', () => {
  it('les renforts rejoignent leur camp et font basculer la bataille', () => {
    const m = playingMatch();
    const a = spawnArmy(m.world, 'p0', 30, 1500, 1500);
    const b = spawnArmy(m.world, 'p1', 40, 1530, 1500);
    m.step();
    run(m, 1);
    const r = spawnArmy(m.world, 'p0', 30, 1480, 1500);
    run(m, 0.3);
    expect(r.battle).toBe(a.battle);
    run(m, 8);
    expect(m.world.armies.has(b.id)).toBe(false);
    expect(a.count + r.count).toBeGreaterThan(15);
    expect(a.count + r.count).toBeLessThan(25);
  });

  it('une retraite coûte des soldats et libère l’armée', () => {
    const m = playingMatch();
    const a = spawnArmy(m.world, 'p0', 100, 1500, 1500);
    spawnArmy(m.world, 'p1', 100, 1530, 1500);
    m.step();
    const before = a.count;
    m.queueCommand('p0', { t: 'move', army: a.id, x: 1000, y: 1500 });
    m.step();
    expect(a.battle).toBeNull();
    expect(a.count).toBeLessThanOrEqual(Math.round(before * (1 - CONFIG.battle.retreatLoss)) + 1);
  });

  it('un siège affronte la garnison progressivement', () => {
    const m = playingMatch();
    const c = m.world.buildings.get(m.world.players.get('p1')!.castleId!)!;
    c.garrison = 30;
    const a = spawnArmy(m.world, 'p0', 80, c.x - 70, c.y);
    m.queueCommand('p0', { t: 'move', army: a.id, x: c.x, y: c.y, target: { t: 'building', id: c.id } });
    run(m, 2);
    expect(a.battle).not.toBeNull();
    expect(c.garrison).toBeGreaterThan(0);
    run(m, 8);
    expect(c.owner === 'p0' || c.garrison < 1).toBe(true);
  });
});

void T;
