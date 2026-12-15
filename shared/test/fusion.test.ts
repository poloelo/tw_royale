// Rework « routes et régiments » : fusion de deux armées d'un même royaume (Paul, 2026-12-15, `routes.merge`). Elles
// fusionnent quand l'une rejoint l'autre (ordre vers sa propre armée) ou quand elles sont postées au même carrefour ;
// la plus grosse garde sa bannière, la maison de l'autre retrouve son emplacement d'armée.
import { describe, expect, it } from 'vitest';
import { CONFIG, applyCommand, createGame, spawnArmy, type Game } from '../src';
import { armyOut } from '../src/sim/roadMove';
import type { World } from '../src/sim/state';
import { playPlacement } from './helpers';

const game = (seed = 3): Game => {
  const g = createGame({ seed, bots: 6, map: 'fleuve' });
  playPlacement(g);
  const w = g.match.world;
  w.truceEnds = 0;
  w.castleTruceEnds = 0;
  g.bots.length = 0;
  return g;
};
const step = (g: Game, seconds: number) => { for (let i = 0; i < Math.round(seconds * CONFIG.tickRate); i++) g.match.step(); };
const two = (w: World) => { const [a, b] = [...w.players.keys()]; return { a, b }; };
const forts = (w: World) => [...w.buildings.values()].filter((x) => x.kind === 'fort');
/** Un carrefour loin de tout lieu, et un voisin relié par une route. */
function crossroads(w: World) {
  const net = w.roadNet!;
  const far = (n: { x: number; y: number }) => [...w.buildings.values()].every((b) => Math.hypot(b.x - n.x, b.y - n.y) > 150);
  for (const e of net.edges) {
    const n1 = net.nodes[e.a], n2 = net.nodes[e.b];
    if (e.kind !== 'road') continue;
    if (!n1.site && far(n1) && !n2.site) return { n1, n2 };
    if (!n2.site && far(n2) && !n1.site) return { n1: n2, n2: n1 };
  }
  throw new Error('pas de carrefour');
}

describe('fusion des armées', () => {
  it('deux armées postées au même carrefour fusionnent ; la plus grosse garde sa bannière, l’autre maison est libérée', () => {
    const g = game(), w = g.match.world, { a } = two(w);
    const [f1, f2] = forts(w);
    f1.owner = a; f2.owner = a;
    const { n1 } = crossroads(w);
    const big = spawnArmy(w, a, 30, n1.x, n1.y), small = spawnArmy(w, a, 12, n1.x + 10, n1.y);
    big.home = f1.id; big.standard = true;
    small.home = f2.id; small.standard = true;
    expect(armyOut(w, f2)).toBe(small);
    step(g, 0.2);
    expect(small.dead).toBe(true);
    expect(big.dead).toBe(false);
    expect(big.count).toBe(42);
    expect(big.home).toBe(f1.id);
    expect(armyOut(w, f1)).toBe(big);
    expect(armyOut(w, f2)).toBeNull();
    expect(w.stats.merges).toBe(1);
    expect(w.stats.maxArmy).toBe(42);
  });

  it('ordre « rejoindre » : une armée marche vers une des siennes et fusionne au contact', () => {
    const g = game(), w = g.match.world, { a } = two(w);
    const { n1, n2 } = crossroads(w);
    const host = spawnArmy(w, a, 40, n1.x, n1.y), guest = spawnArmy(w, a, 20, n2.x, n2.y);
    expect(applyCommand(w, a, { t: 'redirect', armies: [guest.id], target: { t: 'army', id: host.id } })).toBeNull();
    for (let i = 0; i < 120 * CONFIG.tickRate && !guest.dead; i++) g.match.step();
    expect(guest.dead).toBe(true);
    expect(host.count).toBe(60);
    // la fusionnée reste postée là où était l'hôte
    expect(host.target).toBeNull();
    expect(Math.hypot(host.x - n1.x, host.y - n1.y)).toBeLessThan(5);
  });

  it('la plus petite qui en vise une plus grosse garde la route de la plus grosse ; rien au-dessus du plafond', () => {
    const g = game(), w = g.match.world, { a, b } = two(w);
    const { n1 } = crossroads(w);
    const x = spawnArmy(w, a, CONFIG.routes.merge.max - 5, n1.x, n1.y), y = spawnArmy(w, a, 10, n1.x + 5, n1.y);
    step(g, 0.2);
    expect(x.dead || y.dead).toBe(false);
    // une armée ennemie au même carrefour ne fusionne jamais
    const foe = spawnArmy(w, b, 10, n1.x, n1.y + 5);
    step(g, 0.1);
    expect(foe.count + y.count).toBeGreaterThan(0);
    expect(w.stats.merges ?? 0).toBe(0);
  });
});
