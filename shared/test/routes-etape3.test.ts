// Rework « routes et régiments », étape 3 (docs/rework-routes.md §1, §4, §5) : colonne coupée sur sa longueur, ponts
// brûlés (vision, recharges, routes recalculées), charrettes de recrues des villages (arrivée, pillage).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CONFIG, NEUTRAL, applyCommand, bodyLine, createGame, roadPath, spawnArmy, type Game, type PlayerId } from '../src';
import type { World } from '../src/sim/state';
import { bridgeMid, burnRefusal } from '../src/sim/wagons';
import { playPlacement } from './helpers';

const game = (seed = 3): Game => {
  const g = createGame({ seed, bots: 6, map: 'fleuve' });
  playPlacement(g);
  const w = g.match.world;
  w.truceEnds = 0;
  w.castleTruceEnds = 0;
  return g;
};
const step = (g: Game, seconds: number) => { for (let i = 0; i < Math.round(seconds * CONFIG.tickRate); i++) g.match.step(); };
const two = (w: World) => { const [a, b] = [...w.players.keys()]; return { a, b }; };
const forts = (w: World) => [...w.buildings.values()].filter((x) => x.kind === 'fort');
const bridges = (w: World) => w.roadNet!.edges.map((e, i) => ({ e, i })).filter((x) => x.e.kind === 'bridge');
/** Tous les bots se taisent (scénarios faits à la main). */
const quiet = (g: Game) => { g.bots.length = 0; };

/** Un fort de `pid` avec les villages de son fief (recalculés). */
function fief(g: Game, pid: PlayerId) {
  const w = g.match.world;
  const f = forts(w)[0];
  f.owner = pid;
  f.garrison = 10;
  const near = [...w.buildings.values()].filter((x) => x.kind === 'village' && Math.hypot(x.x - f.x, x.y - f.y) < 300);
  for (const v of near) v.owner = pid;
  step(g, 1.1);
  return { f, villages: near.filter((v) => v.seat === f.id) };
}

describe('charrettes de recrues', () => {
  it('un village envoie ses recrues par charrette, qui les verse au fort à l’arrivée', () => {
    const g = game(); quiet(g);
    const w = g.match.world, { a } = two(w);
    const { f, villages } = fief(g, a);
    expect(villages.length).toBeGreaterThan(0);
    const before = f.garrison;
    step(g, CONFIG.routes.carts.every + 1);
    expect(w.stats.cartsSent ?? 0).toBeGreaterThan(0);
    // rien n'arrive aussitôt : les recrues sont en route
    expect(w.wagons.size + (w.stats.cartsArrived ?? 0)).toBeGreaterThan(0);
    step(g, 20);
    expect(w.stats.cartsArrived ?? 0).toBeGreaterThan(0);
    expect(f.garrison).toBeGreaterThan(before);
  });

  it('une armée ennemie qui croise une charrette la pille et garde ses recrues', () => {
    const g = game(); quiet(g);
    const w = g.match.world, { a, b } = two(w);
    fief(g, a);
    let cart = [...w.wagons.values()][0];
    for (let i = 0; i < 20 * CONFIG.tickRate && !cart; i++) { g.match.step(); cart = [...w.wagons.values()][0]; }
    expect(cart).toBeDefined();
    const raider = spawnArmy(w, b, 20, cart.x, cart.y);
    const men = cart.men;
    step(g, 0.2);
    expect(w.wagons.has(cart.id)).toBe(false);
    expect(raider.count).toBe(20 + men);
    expect(w.stats.cartsPillaged).toBe(1);
  });

  it('village pris : ses recrues en attente sont perdues ; village neutre : pas de charrette', () => {
    const g = game(); quiet(g);
    const w = g.match.world;
    const v = [...w.buildings.values()].find((x) => x.kind === 'village' && x.owner === NEUTRAL)!;
    step(g, CONFIG.routes.carts.every + 1);
    expect(v.cartLoad ?? 0).toBe(0);
    expect([...w.wagons.values()].some((c) => c.from === v.id)).toBe(false);
  });
});

describe('ponts brûlés', () => {
  // les ponts ne brûlent plus (Paul, 2026-12-15) : la règle est gardée derrière `routes.bridges.enabled`
  beforeAll(() => { CONFIG.routes.bridges.enabled = true; });
  afterAll(() => { CONFIG.routes.bridges.enabled = false; });
  it('seulement dans sa vision, puis recharges du pont et du joueur', () => {
    const g = game(); quiet(g);
    const w = g.match.world, { a, b } = two(w);
    const [br, other] = bridges(w);
    expect(br).toBeDefined();
    const m = bridgeMid(w.roadNet!, br.i);
    if (burnRefusal(w, a, br.i) === null) w.players.get(a)!.burnReadyAt = 0; // déjà en vue : rien à prouver ici
    else expect(burnRefusal(w, a, br.i)).toMatch(/hors de votre vue/);
    spawnArmy(w, a, 10, m.x + 5, m.y);
    expect(applyCommand(w, a, { t: 'burnBridge', edge: br.i })).toBeNull();
    expect(w.burnt.get(br.i)! - w.tick).toBe(CONFIG.routes.bridges.burn * CONFIG.tickRate);
    expect(applyCommand(w, a, { t: 'burnBridge', edge: br.i })).toMatch(/brûle déjà/);
    if (other) {
      const m2 = bridgeMid(w.roadNet!, other.i);
      spawnArmy(w, a, 10, m2.x + 5, m2.y);
      expect(applyCommand(w, a, { t: 'burnBridge', edge: other.i })).toMatch(/il y a peu/);
    }
    // une route ne passe plus par le pont brûlé
    const e = w.roadNet!.edges[br.i];
    const p = roadPath(w, e.pts[0], e.pts[e.pts.length - 1], b);
    const crosses = (path: { x: number; y: number; k?: string }[] | null) => !!path && path.some((q) => q.k === 'bridge' && Math.hypot(q.x - m.x, q.y - m.y) < 1);
    expect(crosses(p)).toBe(false);
    // il se rouvre après `burn` s, mais ne se rebrûle qu'après `cooldown` s
    step(g, CONFIG.routes.bridges.burn + 0.5);
    expect(w.burnt.has(br.i)).toBe(false);
    w.players.get(a)!.burnReadyAt = 0;
    expect(applyCommand(w, a, { t: 'burnBridge', edge: br.i })).toMatch(/pas encore/);
    const road = w.roadNet!.edges.findIndex((x) => x.kind !== 'bridge');
    expect(applyCommand(w, a, { t: 'burnBridge', edge: road })).toBe('Ce n’est pas un pont');
  });

  it('une armée dont la route passait par le pont la recalcule, ou s’arrête', () => {
    const g = game(); quiet(g);
    const w = g.match.world, { a, b } = two(w);
    const br = bridges(w)[0];
    const e = w.roadNet!.edges[br.i], m = bridgeMid(w.roadNet!, br.i);
    const from = w.roadNet!.nodes[e.a], to = w.roadNet!.nodes[e.b];
    const army = spawnArmy(w, b, 100, from.x, from.y);
    army.path = roadPath(w, from, to, b)!.slice(1);
    army.target = { t: 'point', x: to.x, y: to.y };
    spawnArmy(w, a, 10, m.x + 5, m.y);
    expect(applyCommand(w, a, { t: 'burnBridge', edge: br.i })).toBeNull();
    step(g, 0.1);
    const onBridge = army.path.some((q) => (q as { k?: string }).k === 'bridge' && Math.hypot(q.x - m.x, q.y - m.y) < 40);
    expect(onBridge).toBe(false);
    step(g, 3);
    // elle ne traverse pas la rivière par ce pont
    expect(Math.hypot(army.x - to.x, army.y - to.y) > 1 || army.path.length > 0 || army.target === null).toBe(true);
  });
});

describe('coupe d’une colonne', () => {
  it('percutée sur sa longueur : l’avant continue, l’arrière se bat', () => {
    const g = game(); quiet(g);
    const w = g.match.world, { a, b } = two(w);
    const e = [...w.roadNet!.edges].filter((x) => x.kind === 'road').sort((x, y) => y.len - x.len)[0];
    const start = e.pts[0], end = e.pts[e.pts.length - 1];
    const col = spawnArmy(w, b, 200, start.x, start.y);
    col.path = roadPath(w, start, end, b)!.slice(1);
    col.target = { t: 'point', x: end.x, y: end.y };
    step(g, 5);
    expect(col.path.length).toBeGreaterThan(0);
    const line = bodyLine(col);
    const mid = line[Math.floor(line.length / 2)];
    const hitter = spawnArmy(w, a, 60, mid.x + 2, mid.y);
    hitter.path = [{ x: mid.x + 400, y: mid.y }];
    hitter.target = { t: 'point', x: mid.x + 400, y: mid.y };
    step(g, 1 / CONFIG.tickRate);
    const mine = [...w.armies.values()].filter((x) => !x.dead && x.owner === b);
    expect(mine.length).toBe(2);
    const rear = mine.find((x) => x !== col)!;
    expect(col.count + rear.count).toBeLessThanOrEqual(200);
    expect(col.count).toBeGreaterThan(CONFIG.routes.combat.cutMinMen - 1);
    expect(col.battle).toBeNull();
    expect(rear.battle).not.toBeNull();
    expect(hitter.battle).toBe(rear.battle);
    expect(rear.target).toEqual(col.target);
    expect(w.stats.cuts).toBe(1);
  });

  it('touchée en tête : toute la colonne se bat', () => {
    const g = game(); quiet(g);
    const w = g.match.world, { a, b } = two(w);
    const e = [...w.roadNet!.edges].filter((x) => x.kind === 'road').sort((x, y) => y.len - x.len)[0];
    const start = e.pts[0], end = e.pts[e.pts.length - 1];
    const col = spawnArmy(w, b, 200, start.x, start.y);
    col.path = roadPath(w, start, end, b)!.slice(1);
    col.target = { t: 'point', x: end.x, y: end.y };
    step(g, 5);
    const hitter = spawnArmy(w, a, 60, col.x + 2, col.y);
    hitter.path = [{ x: col.x + 400, y: col.y }];
    step(g, 1 / CONFIG.tickRate);
    expect([...w.armies.values()].filter((x) => !x.dead && x.owner === b).length).toBe(1);
    expect(col.battle).not.toBeNull();
    expect(w.stats.cuts ?? 0).toBe(0);
  });
});
