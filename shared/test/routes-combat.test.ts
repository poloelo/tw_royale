// Rework « routes et régiments », étape 2 (docs/rework-routes.md §4) : front limité, contact sur la route, forts et
// châteaux qui bloquent la route, flèches, villages sans garnison (pris s'ils sont neutres, pillés si leur fort tient),
// fort pris (son fief redevient neutre), château pris (le vainqueur hérite de tout et le château devient un fort).
import { describe, expect, it } from 'vitest';
import { CONFIG, NEUTRAL, contactMen, createGame, roadPath, spawnArmy, type Game, type PlayerId } from '../src';
import type { Army, Building, World } from '../src/sim/state';
import { playPlacement } from './helpers';

const game = (seed = 3): Game => {
  const g = createGame({ seed, bots: 6, map: 'fleuve' });
  playPlacement(g);
  const w = g.match.world;
  w.truceEnds = 0;
  w.castleTruceEnds = 0;
  return g;
};
const step = (g: Game, seconds: number) => { for (let i = 0; i < seconds * CONFIG.tickRate; i++) g.match.step(); };
const two = (w: World) => { const [a, b] = [...w.players.keys()]; return { a, b }; };
const castleOf = (w: World, pid: PlayerId) => [...w.buildings.values()].find((x) => x.kind === 'castle' && x.owner === pid)!;
const forts = (w: World) => [...w.buildings.values()].filter((x) => x.kind === 'fort');

/** Une armée de `n` hommes de `pid` posée sur `at`, qui vise le lieu `L` (sans trajet : elle y est). */
function at(w: World, pid: PlayerId, n: number, L: Building, target = true): Army {
  const a = spawnArmy(w, pid, n, L.x + 1, L.y);
  if (target) a.target = { t: 'building', id: L.id };
  return a;
}

describe('villages sans garnison', () => {
  it('neutre : pris à l’arrivée, sans bataille ; l’armée y reste postée', () => {
    const g = game(), w = g.match.world, { a } = two(w);
    const v = [...w.buildings.values()].find((x) => x.kind === 'village' && x.owner === NEUTRAL)!;
    expect(v.garrison).toBe(0);
    const army = at(w, a, 30, v);
    step(g, 0.2);
    expect(v.owner).toBe(a);
    expect(v.garrison).toBe(0);
    expect(army.dead).toBe(false);
    expect(army.count).toBe(30);
    expect(army.target).toBeNull();
  });

  it('ennemi dont le fort tient : pillé, il brûle et ne produit plus', () => {
    const g = game(), w = g.match.world, { a, b } = two(w);
    const f = forts(w)[0];
    f.owner = b;
    const near = [...w.buildings.values()].filter((x) => x.kind === 'village' && Math.hypot(x.x - f.x, x.y - f.y) < 300);
    for (const v of near) v.owner = b;
    step(g, 1.1); // fiefs recalculés
    const v = near.find((x) => x.seat === f.id)!;
    expect(v).toBeDefined();
    const before = f.garrison;
    at(w, a, 30, v);
    step(g, 0.2);
    expect(v.owner).toBe(b);
    expect(v.burnUntil! - w.tick).toBeGreaterThan((CONFIG.routes.combat.pillage - 1) * CONFIG.tickRate);
    // le fort tient : ses autres villages le nourrissent, pas celui qui brûle
    const others = near.filter((x) => x.seat === f.id && x !== v).length;
    step(g, 5);
    const rate = CONFIG.lieux.kinds.village.production * 1.25;
    expect(f.garrison - before).toBeLessThanOrEqual(others * rate * 5.3 + 1e-6);
  });
});

describe('prises', () => {
  it('fort pris : les villages de son fief redeviennent neutres', () => {
    const g = game(), w = g.match.world, { a, b } = two(w);
    const f = forts(w)[0];
    f.owner = b;
    f.garrison = 5;
    const near = [...w.buildings.values()].filter((x) => x.kind === 'village' && Math.hypot(x.x - f.x, x.y - f.y) < 300);
    for (const v of near) v.owner = b;
    step(g, 1.1);
    const fief = near.filter((x) => x.seat === f.id);
    expect(fief.length).toBeGreaterThan(0);
    at(w, a, 200, f);
    step(g, 15);
    expect(f.owner).toBe(a);
    for (const v of fief) { expect(v.owner).toBe(NEUTRAL); expect(v.garrison).toBe(0); }
  });

  it('château pris : le joueur est éliminé, le vainqueur hérite de ses lieux et de ses armées, le château devient un fort', () => {
    const g = game(), w = g.match.world, { a, b } = two(w);
    const cb = castleOf(w, b);
    const f = forts(w)[0];
    f.owner = b;
    f.garrison = 50;
    const theirs = [...w.buildings.values()].filter((x) => x.owner === b);
    const elsewhere = spawnArmy(w, b, 40, f.x + 400, f.y);
    cb.garrison = 3;
    at(w, a, 200, cb);
    step(g, 10);
    expect(w.players.get(b)!.alive).toBe(false);
    expect(cb.kind).toBe('fort');
    for (const x of theirs) expect(x.owner).toBe(a);
    expect(elsewhere.dead).toBe(false);
    expect(elsewhere.owner).toBe(a);
  });
});

describe('forts et châteaux bloquent la route', () => {
  it('un trajet ne traverse aucun fort ni château d’un autre (il peut y aller)', () => {
    const g = game(), w = g.match.world, { a } = two(w);
    const c = castleOf(w, a);
    const blocked = [...w.buildings.values()].filter((x) => (x.kind === 'fort' || x.kind === 'castle') && x.owner !== a);
    let checked = 0;
    for (const L of [...w.buildings.values()].filter((x) => x.kind === 'village' || x.kind === 'fort')) {
      const p = roadPath(w, c, L, a);
      if (!p) continue;
      checked++;
      for (const q of p.slice(0, -1)) for (const f of blocked) expect(Math.hypot(q.x - f.x, q.y - f.y), `vers ${L.kind} ${L.id}`).toBeGreaterThan(1);
    }
    expect(checked).toBeGreaterThan(5);
  });

  it('un fort qui change de maître fait recalculer la route des armées en marche', () => {
    const g = game(), w = g.match.world, { a } = two(w);
    const c = castleOf(w, a);
    // une destination lointaine que l'on n'atteint qu'en passant par un fort neutre une fois ce fort à soi
    let found: { f: Building; L: Building } | null = null;
    for (const f of forts(w)) {
      f.owner = a;
      for (const L of [...w.buildings.values()].filter((x) => x.kind === 'village' && x.owner === NEUTRAL)) {
        const p = roadPath(w, c, L, a);
        if (p && p.slice(0, -1).some((q) => Math.hypot(q.x - f.x, q.y - f.y) < 1)) { found = { f, L }; break; }
      }
      f.owner = NEUTRAL;
      if (found) break;
    }
    expect(found).not.toBeNull();
    const { f, L } = found!;
    f.owner = a;
    w.blockVersion++;
    const army = spawnArmy(w, a, 150, c.x, c.y);
    army.path = roadPath(w, c, L, a)!.slice(1);
    army.target = { t: 'building', id: L.id };
    step(g, 0.2);
    f.owner = NEUTRAL;
    w.blockVersion++;
    step(g, 0.2);
    // nouveau trajet : il ne traverse plus le fort (ou l'armée s'arrête, faute de route)
    for (const q of army.path.slice(0, -1)) expect(Math.hypot(q.x - f.x, q.y - f.y)).toBeGreaterThan(1);
  });
});

describe('combat sur la route', () => {
  /** Une route assez longue : ses deux bouts. */
  const longEdge = (w: World) => {
    const net = w.roadNet!;
    const e = net.edges.filter((x) => x.kind === 'road' && net.adj[x.a].length && net.adj[x.b].length).sort((x, y) => y.len - x.len)[0];
    return { p: net.nodes[e.a], q: net.nodes[e.b] };
  };

  it('deux armées ennemies qui se rencontrent se battent ; le plus nombreux déborde (`contactMen`)', () => {
    const g = game(), w = g.match.world, { a, b } = two(w), { p, q } = longEdge(w);
    const A = spawnArmy(w, a, 400, p.x, p.y), B = spawnArmy(w, b, 100, q.x, q.y);
    A.path = roadPath(w, p, q, a)!.slice(1); A.target = { t: 'point', x: q.x, y: q.y };
    B.path = roadPath(w, q, p, b)!.slice(1); B.target = { t: 'point', x: p.x, y: p.y };
    let s = 0;
    while (A.battle === null && s++ < 60 * CONFIG.tickRate) g.match.step();
    expect(A.battle).not.toBeNull();
    expect(B.battle).toBe(A.battle);
    const nA = A.count, nB = B.count;
    step(g, 1);
    const C = CONFIG.routes.combat;
    // B perd au rythme des hommes de A au contact (front × 4 ^ flank), A au rythme du front de B
    const onB = contactMen(nA, nB) * C.kill, onA = contactMen(nB, nA) * C.kill;
    expect(contactMen(nA, nB)).toBeGreaterThan(C.front * 1.5);
    expect(contactMen(nB, nA)).toBe(C.front);
    expect(nB - B.count).toBeGreaterThanOrEqual(Math.floor(onB * 0.6));
    expect(nB - B.count).toBeLessThanOrEqual(Math.ceil(onB * 1.4) + 2);
    expect(nA - A.count).toBeLessThanOrEqual(Math.ceil(onA * 1.6) + 2);
  });

  it('deux armées ennemies postées côte à côte ne se battent pas (personne ne charge)', () => {
    const g = game(), w = g.match.world, { a, b } = two(w), { p } = longEdge(w);
    const A = spawnArmy(w, a, 100, p.x, p.y), B = spawnArmy(w, b, 100, p.x + 3, p.y);
    step(g, 2);
    expect(A.battle).toBeNull();
    expect(B.battle).toBeNull();
  });
});

describe('flèches', () => {
  it('un fort tenu tire sur une armée ennemie à portée (environ min(4, 1 + garnison / 50) × 0,65 morts par seconde)', () => {
    const g = game(), w = g.match.world, { a, b } = two(w);
    const f = forts(w)[0];
    f.owner = a;
    f.garrison = 100;
    const A = CONFIG.routes.combat.arrows;
    const army = spawnArmy(w, b, 80, f.x + A.range.fort! - 40, f.y);
    step(g, 20);
    const expected = Math.min(A.max, A.base + 100 / A.perMen) * A.hit * 20;
    expect(80 - army.count).toBeGreaterThan(expected * 0.5);
    expect(80 - army.count).toBeLessThan(expected * 1.6);
    expect(w.stats.arrowsShot).toBeGreaterThan(0);
  });

  it('pas de flèche hors de portée, pendant la trêve, ni d’un fort neutre', () => {
    const g = game(), w = g.match.world, { a, b } = two(w);
    const [f, n] = forts(w);
    f.owner = a;
    f.garrison = 100;
    n.garrison = 100; // neutre
    const far = spawnArmy(w, b, 50, f.x + CONFIG.routes.combat.arrows.range.fort! + 60, f.y);
    const byNeutral = spawnArmy(w, b, 50, n.x + 30, n.y);
    step(g, 10);
    expect(far.count).toBe(50);
    expect(byNeutral.count).toBe(50);
    w.truceEnds = w.tick + 1000;
    const near = spawnArmy(w, b, 50, f.x + 30, f.y);
    step(g, 10);
    expect(near.count).toBe(50);
  });
});
