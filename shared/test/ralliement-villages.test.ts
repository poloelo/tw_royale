// Rework « routes » : ralliement des villages (retour de partie de Paul, 2026-12-15, A4, `routes.villageJoin`). Un
// village neutre se rallie peu à peu au maître du fort de son fief (le plus proche par la route), sauf pendant qu'une
// armée d'un autre royaume y est postée ; fort pris : ses villages redeviennent neutres puis se rallient au preneur.
import { describe, expect, it } from 'vitest';
import { CONFIG, NEUTRAL, createGame, spawnArmy, type Game } from '../src';
import { takeLieu } from '../src/sim/lieux';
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

/** Un fort neutre et un village neutre dont il est le fief. */
function fortWithVillage(g: Game) {
  const w = g.match.world;
  step(g, 1.1);
  for (const v of w.buildings.values()) {
    if (v.kind !== 'village' || v.owner !== NEUTRAL || v.fief === undefined) continue;
    const f = w.buildings.get(v.fief)!;
    if (f.kind === 'fort' && f.owner === NEUTRAL) return { f, v };
  }
  throw new Error('pas de fief neutre');
}

describe('ralliement des villages', () => {
  it('un village neutre se rallie au maître de son fief en `seconds` s, sa part visible dans la vue', () => {
    const g = game(), w = g.match.world, [a] = [...w.players.keys()];
    const { f, v } = fortWithVillage(g);
    f.owner = a;
    step(g, CONFIG.routes.villageJoin.seconds / 2);
    expect(v.owner).toBe(NEUTRAL);
    const jv = g.match.viewFor(a, []).buildings.find((x) => x.id === v.id)!.join!;
    expect(jv.to).toBe(a);
    expect(jv.f).toBeGreaterThan(0.3);
    expect(jv.f).toBeLessThan(0.7);
    step(g, CONFIG.routes.villageJoin.seconds / 2 + 1.1);
    expect(v.owner).toBe(a);
    expect(v.join).toBeUndefined();
  });

  it('une armée d’un autre royaume postée dessus arrête le compte', () => {
    const g = game(), w = g.match.world, [a, b] = [...w.players.keys()];
    const { f, v } = fortWithVillage(g);
    f.owner = a;
    spawnArmy(w, b, 12, v.x, v.y);
    step(g, CONFIG.routes.villageJoin.seconds + 3);
    // l'armée de b a pu prendre le village (neutre pris à l'arrivée) ; en tout cas, il n'est pas passé à a
    expect(v.owner).not.toBe(a);
  });

  it('fort pris : ses villages redeviennent neutres puis se rallient au preneur', () => {
    const g = game(), w = g.match.world, [a, b] = [...w.players.keys()];
    const { f, v } = fortWithVillage(g);
    f.owner = a;
    v.owner = a;
    step(g, 1.1);
    expect(v.seat).toBe(f.id);
    takeLieu(w, f, b, 10);
    expect(v.owner).toBe(NEUTRAL);
    step(g, CONFIG.routes.villageJoin.seconds + 2.2);
    expect(v.owner).toBe(b);
  });
});
