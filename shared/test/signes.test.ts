// Signes visuels du rework « routes » (Paul, 2026-12-15) : village grisé et sans charrette quand son fort est plein,
// armée lente (gué, hors route) signalée dans la vue, désertion visible de tous.
import { describe, expect, it } from 'vitest';
import { CONFIG, createGame, spawnArmy, type Game } from '../src';
import { lieuCap } from '../src/sim/lieux';
import { playPlacement } from './helpers';

const game = (): Game => {
  const g = createGame({ seed: 3, bots: 6, map: 'fleuve' });
  playPlacement(g);
  const w = g.match.world;
  w.truceEnds = 0;
  w.castleTruceEnds = 0;
  g.bots.length = 0;
  return g;
};
const step = (g: Game, seconds: number) => { for (let i = 0; i < Math.round(seconds * CONFIG.tickRate); i++) g.match.step(); };

describe('signes visuels des routes', () => {
  it('un village dont le fort est plein garde sa couleur, sa charrette attend (vu de son maître seul)', () => {
    const g = game(), w = g.match.world, [a, b] = [...w.players.keys()];
    const f = [...w.buildings.values()].find((x) => x.kind === 'fort')!;
    f.owner = a;
    const near = [...w.buildings.values()].filter((x) => x.kind === 'village' && Math.hypot(x.x - f.x, x.y - f.y) < 300);
    for (const v of near) v.owner = a;
    step(g, 1.1);
    const vil = near.find((v) => v.seat === f.id)!;
    expect(vil).toBeDefined();
    // plein (au plafond, pas au-dessus : pas de désertion)
    f.garrison = lieuCap(f);
    vil.cartLoad = 3;
    const sent = w.stats.cartsSent ?? 0;
    step(g, CONFIG.routes.carts.every + 1);
    f.garrison = lieuCap(f);
    expect(w.stats.cartsSent ?? 0).toBe(sent);
    const view = g.match.viewFor(a, []);
    expect(view.buildings.find((x) => x.id === vil.id)!.waiting).toBe(true);
    expect(g.match.viewFor(b, []).buildings.find((x) => x.id === vil.id)!.waiting).toBeUndefined();
    // de la place : la charrette part
    f.garrison = 1;
    step(g, CONFIG.routes.carts.every + 1);
    expect(g.match.viewFor(a, []).buildings.find((x) => x.id === vil.id)!.waiting).toBeUndefined();
    expect(w.stats.cartsSent ?? 0).toBeGreaterThan(sent);
    // la désertion d'un fort trop plein se voit de tous, même hors de vue
    f.garrison = lieuCap(f) + 30;
    expect(g.match.viewFor(b, []).buildings.find((x) => x.id === f.id)!.deserting).toBeGreaterThan(0);
  });

  it('une petite armée hors route est notée lente dans la vue', () => {
    const g = game(), w = g.match.world, [a] = [...w.players.keys()];
    const c = [...w.buildings.values()].find((x) => x.kind === 'castle' && x.owner === a)!;
    const army = spawnArmy(w, a, 8, c.x + 60, c.y + 60);
    army.path = [{ x: c.x + 260, y: c.y + 60, k: 'off' } as never];
    army.target = { t: 'point', x: c.x + 260, y: c.y + 60 } as never;
    const v = g.match.viewFor(a, []).armies.find((x) => x.id === army.id)!;
    expect(v.slow).toBe('off');
  });
});
