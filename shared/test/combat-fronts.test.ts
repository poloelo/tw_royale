// Bataille à plusieurs fronts (Paul, 2026-12-15, `routes.combat.fronts`) : trois armées qui convergent par trois routes
// encerclent l'ennemi et gagnent nettement plus vite et avec moins de pertes que par une seule route ; le bouchon d'un
// village tenu par une armée ennemie (personne ne se battait) ne se produit plus.
import { describe, expect, it } from 'vitest';
import { runConverge, runDuel } from '../src';

describe('bataille à plusieurs fronts', () => {
  it('1 contre 1 par une route : un seul front, inchangé', () => {
    const r = runDuel('route', 30, 15);
    expect(r.winner).toBe('A');
  });

  it('3 petits contre 1 gros par 3 routes : 3 fronts, encerclé, plus vite et moins de pertes que par une route', () => {
    const three = runConverge(30, 60), one = runConverge(30, 60, { same: true });
    expect(three.fronts).toBe(3);
    expect(three.encircled).toBe(true);
    expect(one.fronts).toBeLessThanOrEqual(1);
    for (const r of [three, one]) { expect(r.winner).toBe('A'); expect(r.ended).toBe(true); }
    expect(three.duration!).toBeLessThan(one.duration! * 0.6);
    expect(three.lostA).toBeLessThan(one.lostA * 0.75);
  });

  it('3 petits par la même route : un seul front, ils se cumulent', () => {
    const r = runConverge(15, 35, { same: true });
    expect(r.fronts).toBeLessThanOrEqual(1);
    expect(r.encircled).toBe(false);
    expect(r.winner).toBe('A');
  });

  it('chacun plus petit que l’ennemi, à trois ils gagnent (ils visent l’armée ou marchent sur le carrefour)', () => {
    for (const aim of ['army', 'point'] as const) {
      const r = runConverge(15, 35, { aim });
      expect(r.winner).toBe('A');
      expect(r.duration!).toBeLessThan(15);
    }
  });

  it('bouchon : des armées qui visent le village où l’ennemi est posté se battent contre lui', () => {
    const r = runConverge(15, 35, { aim: 'village' });
    expect(r.duration).not.toBeNull();
    expect(r.ended).toBe(true);
    expect(r.winner).toBe('A');
  });
});

describe('siège à plusieurs fronts (Paul, 2026-12-16)', () => {
  it('deux routes : deux fronts devant les murs, mais la garnison frappe sans malus', async () => {
    const { CONFIG } = await import('../src/config');
    const { runSiegeFronts } = await import('../src/duels');
    const F = CONFIG.routes.combat.fronts;
    expect(F.siegeEncircled).toBe(1);
    const full = runSiegeFronts(25, 25);
    expect(full.fronts).toBe(2);
    const keep = F.siegeEncircled;
    F.siegeEncircled = F.encircled;
    const weak = runSiegeFronts(25, 25);
    F.siegeEncircled = keep;
    expect(full.lostA).toBeGreaterThan(weak.lostA);
  });
});
