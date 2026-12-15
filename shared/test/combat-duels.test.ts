// Le nombre compte (Paul 2026-12-15, docs/rework-routes.md « Le nombre compte ») : duels construits à la main, sans
// bots (`duels.ts`, `npm run duels -w server`), durée et pertes dans des plages attendues ; renfort posté et tiers.
import { describe, expect, it } from 'vitest';
import { CONFIG, DUEL_KINDS, duelGame, quietEdge, roadPath, runDuel, spawnArmy, type Army } from '../src';
import type { World } from '../src/sim/state';

const step = (w: World, g: ReturnType<typeof duelGame>, s: number) => { for (let i = 0; i < s * CONFIG.tickRate; i++) g.match.step(); void w; };

describe('le nombre compte', () => {
  for (const kind of ['plaine', 'route', 'marche'] as const) {
    it(`${kind} : 50 contre 10 finit en moins de 5 s, moins de 5 pertes pour les 50`, () => {
      const r = runDuel(kind, 50, 10);
      expect(r.winner).toBe('A');
      expect(r.duration!).toBeLessThan(5);
      expect(r.lostA).toBeLessThan(5);
    });
    it(`${kind} : 10 contre 50, le symétrique`, () => {
      const r = runDuel(kind, 10, 50);
      expect(r.winner).toBe('B');
      expect(r.duration!).toBeLessThan(5);
      expect(r.lostB).toBeLessThan(5);
    });
    it(`${kind} : 30 contre 15, le plus gros gagne nettement`, () => {
      const r = runDuel(kind, 30, 15);
      expect(r.winner).toBe('A');
      expect(r.leftA).toBeGreaterThanOrEqual(20);
      expect(r.duration!).toBeLessThan(6);
    });
  }

  it('20 contre 20 : 7 à 18 s selon le tirage, quelques survivants (1 à 5), chacun peut gagner', () => {
    const rs = [1, 2, 3, 4, 5, 6].map((seed) => runDuel('plaine', 20, 20, 180, seed));
    for (const r of rs) {
      expect(r.ended).toBe(true);
      expect(r.duration!).toBeGreaterThan(7);
      expect(r.duration!).toBeLessThan(18);
      expect(r.winner).not.toBeNull();
      expect(Math.max(r.leftA, r.leftB)).toBeGreaterThanOrEqual(1);
      expect(Math.max(r.leftA, r.leftB)).toBeLessThanOrEqual(5);
    }
    expect(new Set(rs.map((r) => r.winner)).size).toBe(2);
  });

  it('assaut d’un fort : la garnison garde son avantage (20 contre 20 tient), 30 contre 15 le prend', () => {
    expect(runDuel('fort', 20, 20).note).toBe('fort tenu');
    const r = runDuel('fort', 30, 15);
    expect(r.note).toBe('fort pris');
    expect(r.leftA).toBeGreaterThanOrEqual(15);
  });

  it('aucun duel ne reste sans fin', () => {
    for (const kind of DUEL_KINDS) for (const [a, b] of [[50, 10], [20, 20], [10, 50], [30, 15]]) {
      const r = runDuel(kind, a, b, 120);
      expect(r.duration, `${kind} ${a}/${b}`).not.toBeNull();
      expect(r.ended, `${kind} ${a}/${b}`).toBe(true);
    }
  });
});

describe('arrivées pendant une bataille', () => {
  const fight = () => {
    const g = duelGame(), w = g.match.world, [a, b, c] = [...w.players.keys()], { p, q } = quietEdge(w);
    const A = spawnArmy(w, a, 30, p.x, p.y), B = spawnArmy(w, b, 30, q.x, q.y);
    const go = (x: Army, from: { x: number; y: number }, to: { x: number; y: number }) => { x.path = roadPath(w, from, to, x.owner)!.slice(1); x.target = { t: 'point', x: to.x, y: to.y }; };
    go(A, p, q); go(B, q, p);
    let i = 0; while (A.battle === null && i++ < 90 * CONFIG.tickRate) g.match.step();
    expect(A.battle).not.toBeNull();
    return { g, w, a, b, c, p, q, A, B, go };
  };

  it('un renfort envoyé sur le lieu de la bataille, posté au contact, rejoint son camp', () => {
    const { g, w, a, p, A, B } = fight();
    const R = spawnArmy(w, a, 20, p.x, p.y);
    R.path = roadPath(w, p, { x: A.x, y: A.y }, a)!.slice(1);
    R.target = { t: 'point', x: A.x, y: A.y };
    let joined = false;
    for (let i = 0; i < 20 * CONFIG.tickRate && !joined; i++) { g.match.step(); joined = R.battle !== null && R.battle === B.battle; }
    expect(joined).toBe(true);
  });

  it('un tiers (ennemi des deux camps) attend la fin de la bataille, sans se ranger dans un camp', () => {
    const { g, w, c, p, q, A, go } = fight();
    const C = spawnArmy(w, c, 20, p.x, p.y);
    go(C, p, q);
    const bt = A.battle!;
    for (let i = 0; i < 40 * CONFIG.tickRate && w.battles.has(bt); i++) {
      g.match.step();
      const b = w.battles.get(bt);
      if (b) expect(b.sides.some((s) => s.armies.includes(C.id))).toBe(false);
    }
    expect(w.battles.has(bt)).toBe(false);
    expect(C.count).toBe(20);
    step(w, g, 1);
    // la bataille finie, il reprend sa route
    expect(C.waitUntil === undefined || C.waitUntil < w.tick).toBe(true);
  });
});
