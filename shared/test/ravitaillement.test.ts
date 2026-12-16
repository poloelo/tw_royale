// Rework « routes » : ravitaillement (retour de partie de Paul, 2026-12-15, A2, `routes.supply`). Un fort ou le château
// envoie des renforts à une de ses armées, même si sa propre armée est dehors ; la colonne ne compte pas comme une
// armée, suit l'armée, la rejoint même en bataille et fusionne ; si l'armée meurt, elle rentre.
import { describe, expect, it } from 'vitest';
import { CONFIG, applyCommand, createGame, spawnArmy, type Game } from '../src';
import { armyOut, roadArmyCount } from '../src/sim/roadMove';
import type { World } from '../src/sim/state';
import type { PlayerId } from '../src/types';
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
const two = (w: World) => { const [a, b] = [...w.players.keys()]; return { a, b }; };
/** Un fort donné à `a`, et un carrefour (sans lieu) à moins de 900 u de lui. */
function setup(w: World, a: PlayerId) {
  const net = w.roadNet!;
  const fort = [...w.buildings.values()].find((x) => x.kind === 'fort')!;
  fort.owner = a;
  fort.garrison = 40;
  const far = (n: { x: number; y: number }) => [...w.buildings.values()].every((b) => Math.hypot(b.x - n.x, b.y - n.y) > 150);
  const node = net.nodes.filter((n) => !n.site && far(n)).sort((p, q) => Math.hypot(p.x - fort.x, p.y - fort.y) - Math.hypot(q.x - fort.x, q.y - fort.y))[0];
  return { fort, node };
}

describe('ravitaillement', () => {
  it('un fort dont l’armée est dehors envoie un renfort, qui ne prend pas de place d’armée et fusionne', () => {
    const g = game(), w = g.match.world, { a } = two(w);
    const { fort, node } = setup(w, a);
    const host = spawnArmy(w, a, 20, node.x, node.y);
    host.home = fort.id; host.standard = true;
    const slots = roadArmyCount(w, a);
    expect(applyCommand(w, a, { t: 'levy', from: [fort.id], pct: 50, target: { t: 'army', id: host.id } })).toBeNull();
    const sup = [...w.armies.values()].find((x) => x.supply && !x.dead)!;
    expect(sup.count).toBe(20);
    expect(armyOut(w, fort)).toBe(host);
    expect(roadArmyCount(w, a)).toBe(slots);
    for (let i = 0; i < 300 * CONFIG.tickRate && !sup.dead; i++) g.match.step();
    expect(sup.dead).toBe(true);
    expect(host.count).toBe(40);
    expect(host.home).toBe(fort.id);
    expect(w.stats.supplies).toBe(1);
    expect(w.stats.supplyJoined).toBe(1);
  });

  it('le renfort rejoint son armée en pleine bataille et fusionne', () => {
    const g = game(), w = g.match.world, { a, b } = two(w);
    const { fort, node } = setup(w, a);
    const host = spawnArmy(w, a, 60, node.x, node.y);
    host.home = fort.id; host.standard = true;
    applyCommand(w, a, { t: 'levy', from: [fort.id], pct: 75, target: { t: 'army', id: host.id } });
    const sup = [...w.armies.values()].find((x) => x.supply && !x.dead)!;
    // une grosse armée ennemie attaque l'hôte pendant que le renfort marche
    const foe = spawnArmy(w, b, 90, node.x + 30, node.y);
    foe.target = { t: 'army', id: host.id };
    let merged = false;
    for (let i = 0; i < 300 * CONFIG.tickRate && !sup.dead && !host.dead; i++) {
      g.match.step();
      if (sup.dead && host.battle !== null) merged = true;
    }
    expect(sup.dead).toBe(true);
    expect(merged).toBe(true);
  });

  it('si l’armée meurt, le renfort rentre à son fort', () => {
    const g = game(), w = g.match.world, { a } = two(w);
    const { fort, node } = setup(w, a);
    const host = spawnArmy(w, a, 20, node.x, node.y);
    applyCommand(w, a, { t: 'levy', from: [fort.id], pct: 50, target: { t: 'army', id: host.id } });
    const sup = [...w.armies.values()].find((x) => x.supply && !x.dead)!;
    g.match.step();
    host.dead = true;
    w.armies.delete(host.id);
    g.match.step();
    expect(sup.supply).toBeFalsy();
    expect(sup.target).toEqual({ t: 'building', id: fort.id });
    expect(w.stats.supplyLost).toBe(1);
  });

  it('un renfort trop petit est refusé', () => {
    const g = game(), w = g.match.world, { a } = two(w);
    const { fort, node } = setup(w, a);
    fort.garrison = CONFIG.routes.supply.min - 1;
    const host = spawnArmy(w, a, 20, node.x, node.y);
    expect(applyCommand(w, a, { t: 'levy', from: [fort.id], pct: 100, target: { t: 'army', id: host.id } })).toMatch(/au moins/);
  });
});
