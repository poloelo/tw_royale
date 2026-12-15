// Le nombre compte (Paul 2026-12-15, docs/rework-routes.md « Le nombre compte ») : duels construits à la main, sans
// bots (`duels.ts`, `npm run duels -w server`), durée et pertes dans des plages attendues ; renfort posté et tiers.
import { describe, expect, it } from 'vitest';
import { CONFIG, DUEL_KINDS, duelGame, quietEdge, roadPath, runDuel, spawnArmy, type Army } from '../src';
import type { World } from '../src/sim/state';

const step = (w: World, g: ReturnType<typeof duelGame>, s: number) => { for (let i = 0; i < s * CONFIG.tickRate; i++) g.match.step(); void w; };

describe('le nombre compte', () => {
  for (const kind of ['plaine', 'route', 'marche'] as const) {
    it(`${kind} : 50 contre 10 finit en 2 à 4 s, moins de 5 pertes pour les 50`, () => {
      const r = runDuel(kind, 50, 10);
      expect(r.winner).toBe('A');
      expect(r.duration!).toBeGreaterThanOrEqual(1.8);
      expect(r.duration!).toBeLessThanOrEqual(4);
      expect(r.lostA).toBeLessThan(5);
    });
    it(`${kind} : 10 contre 50, le symétrique`, () => {
      const r = runDuel(kind, 10, 50);
      expect(r.winner).toBe('B');
      expect(r.duration!).toBeLessThanOrEqual(4);
      expect(r.lostB).toBeLessThan(5);
    });
    it(`${kind} : 30 contre 15, le plus gros gagne nettement`, () => {
      const r = runDuel(kind, 30, 15);
      expect(r.winner).toBe('A');
      expect(r.leftA).toBeGreaterThanOrEqual(20);
      expect(r.duration!).toBeLessThan(9);
    });
  }

  it('20 contre 20 : 15 à 30 s selon le tirage (≈ 23 s en moyenne), quelques survivants (1 à 5), chacun peut gagner', () => {
    const rs = [1, 2, 3, 4, 5, 6].map((seed) => runDuel('plaine', 20, 20, 180, seed));
    for (const r of rs) {
      expect(r.ended).toBe(true);
      expect(r.duration!).toBeGreaterThan(15);
      expect(r.duration!).toBeLessThan(30);
      expect(r.winner).not.toBeNull();
      expect(Math.max(r.leftA, r.leftB)).toBeGreaterThanOrEqual(1);
      expect(Math.max(r.leftA, r.leftB)).toBeLessThanOrEqual(5);
    }
    expect(new Set(rs.map((r) => r.winner)).size).toBe(2);
    const mean = rs.reduce((t, r) => t + r.duration!, 0) / rs.length;
    expect(mean).toBeGreaterThan(18);
    expect(mean).toBeLessThan(27);
  });

  it('assaut d’un fort : la garnison garde son avantage (20 contre 20 tient), 30 contre 15 le prend', () => {
    expect(runDuel('fort', 20, 20).note).toBe('fort tenu');
    const r = runDuel('fort', 30, 15);
    expect(r.note).toBe('fort pris');
    expect(r.leftA).toBeGreaterThanOrEqual(10);
  });

  it('assaut d’un fort de 20 : front fixe, le surnombre attend (40 et 80 durent autant, 15 à 25 s)', () => {
    const r40 = runDuel('fort', 40, 20), r80 = runDuel('fort', 80, 20);
    for (const r of [r40, r80]) {
      expect(r.note).toBe('fort pris');
      expect(r.duration!).toBeGreaterThanOrEqual(15);
      expect(r.duration!).toBeLessThanOrEqual(25);
      // au contact : `siegeFront` hommes de chaque côté, jamais plus, quel que soit le surnombre
      for (const s of r.samples) { expect(s.frontA).toBeLessThanOrEqual(CONFIG.routes.combat.siegeFront); expect(s.frontB).toBeLessThanOrEqual(CONFIG.routes.combat.siegeFront); }
    }
    // pertes du même ordre : le surnombre ne tue pas plus vite, il remplace les morts
    expect(Math.abs(r40.lostA - r80.lostA)).toBeLessThanOrEqual(5);
    expect(r80.leftA).toBeGreaterThan(r40.leftA + 30);
  });

  it('assaut d’un château plein (50) : 60 ne le prend pas, 100 le prend en 30 à 45 s ; les flèches font 10 à 15 % des morts', () => {
    const cap = CONFIG.lieux.kinds.castle.cap;
    expect(runDuel('chateau', 60, cap).note).toBe('château tenu');
    const r = runDuel('chateau', 100, cap);
    expect(r.note).toBe('château pris');
    expect(r.duration!).toBeGreaterThanOrEqual(30);
    expect(r.duration!).toBeLessThanOrEqual(45);
    const share = r.arrowKills / (r.lostA + r.lostB);
    expect(share).toBeGreaterThanOrEqual(0.08);
    expect(share).toBeLessThanOrEqual(0.17);
  });

  it('aucun duel ne reste sans fin', () => {
    for (const kind of DUEL_KINDS) for (const [a, b] of kind === 'chateau' ? [[60, 50], [100, 50]] : [[50, 10], [20, 20], [10, 50], [30, 15]]) {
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
