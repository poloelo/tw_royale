// Rework « routes et régiments » : embuscade (Paul, 2026-12-15, `routes.ambush`). Une armée postée en embuscade au
// bord de la route, à un carrefour, laisse passer la tête d'une colonne ennemie, charge quand environ la moitié est
// passée et la coupe là ; une colonne qui la vise la combat normalement.
import { describe, expect, it } from 'vitest';
import { CONFIG, applyCommand, createGame, roadPath, spawnArmy, type Game } from '../src';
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

/** Un carrefour loin des lieux entre deux longues routes, et le trajet d'une colonne qui le traverse. */
function crossing(w: World) {
  const net = w.roadNet!;
  const far = (p: { x: number; y: number }, d: number) => [...w.buildings.values()].every((b) => Math.hypot(b.x - p.x, b.y - p.y) > d);
  for (const nd of net.nodes) {
    if (nd.site || !far(nd, 200)) continue;
    const roads = net.adj[nd.id].map((i) => net.edges[i]).filter((e) => e.kind === 'road' && e.len > 140);
    if (roads.length < 2) continue;
    const ends = roads.slice(0, 2).map((e) => net.nodes[e.a === nd.id ? e.b : e.a]);
    const path = roadPath(w, ends[0], ends[1], w.players.keys().next().value!);
    if (!path || !path.some((p) => Math.hypot(p.x - nd.x, p.y - nd.y) < 2)) continue;
    return { node: nd, from: ends[0], to: ends[1] };
  }
  throw new Error('pas de carrefour traversé');
}

describe('embuscade', () => {
  it('se poste au bord de la route, laisse passer la tête, charge à mi-colonne et la coupe', () => {
    const g = game(), w = g.match.world, { a, b } = two(w);
    const { node, from, to } = crossing(w);
    const amb = spawnArmy(w, a, 40, node.x, node.y);
    expect(applyCommand(w, a, { t: 'redirect', armies: [amb.id], target: { t: 'site', x: node.x, y: node.y }, ambush: true })).toBeNull();
    step(g, 3);
    expect(amb.ambush?.ready).toBe(true);
    const off = Math.hypot(amb.x - node.x, amb.y - node.y);
    expect(off).toBeGreaterThan(CONFIG.routes.ambush.offset - 2);
    expect(w.stats.ambushes).toBe(1);
    const col = spawnArmy(w, b, 60, from.x, from.y);
    col.path = roadPath(w, from, to, b)!.slice(1);
    col.target = { t: 'point', x: to.x, y: to.y };
    let headPassed = -1;
    for (let i = 0; i < 120 * CONFIG.tickRate && !(w.stats.ambushCharges ?? 0); i++) {
      g.match.step();
      if (headPassed < 0 && Math.hypot(col.x - node.x, col.y - node.y) < 4) headPassed = w.tick;
      // tant qu'elle n'a pas chargé, personne ne se bat
      if (!(w.stats.ambushCharges ?? 0)) expect(col.battle).toBeNull();
    }
    expect(headPassed).toBeGreaterThan(0);
    expect(w.stats.ambushCharges).toBe(1);
    expect(w.tick).toBeGreaterThan(headPassed); // la tête est passée avant la charge
    expect(w.stats.ambushCuts).toBe(1);
    const theirs = [...w.armies.values()].filter((x) => !x.dead && x.owner === b);
    expect(theirs.length).toBe(2);
    const rear = theirs.find((x) => x !== col)!;
    // environ la moitié a passé le carrefour
    expect(col.count).toBeGreaterThan(60 * 0.3);
    expect(rear.count).toBeGreaterThan(60 * 0.3);
    expect(amb.battle).not.toBeNull();
    expect(amb.battle).toBe(rear.battle);
    expect(col.battle).toBeNull();
    expect(amb.ambush).toBeNull();
  });

  it('une colonne qui vise l’armée embusquée la combat normalement', () => {
    const g = game(), w = g.match.world, { a, b } = two(w);
    const { node, from } = crossing(w);
    const amb = spawnArmy(w, a, 40, node.x, node.y);
    applyCommand(w, a, { t: 'redirect', armies: [amb.id], target: { t: 'site', x: node.x, y: node.y }, ambush: true });
    step(g, 3);
    const hunter = spawnArmy(w, b, 30, from.x, from.y);
    expect(applyCommand(w, b, { t: 'redirect', armies: [hunter.id], target: { t: 'army', id: amb.id } })).toBeNull();
    for (let i = 0; i < 120 * CONFIG.tickRate && hunter.battle === null && !hunter.dead; i++) g.match.step();
    expect(hunter.battle).not.toBeNull();
    expect(amb.battle).toBe(hunter.battle);
    expect(w.stats.ambushCharges ?? 0).toBe(0);
  });

  it('seulement à un carrefour', () => {
    const g = game(), w = g.match.world, { a } = two(w);
    const { node } = crossing(w);
    const amb = spawnArmy(w, a, 10, node.x, node.y);
    expect(applyCommand(w, a, { t: 'redirect', armies: [amb.id], target: { t: 'site', x: node.x + 60, y: node.y + 60 }, ambush: true })).toMatch(/carrefour/);
  });
});
