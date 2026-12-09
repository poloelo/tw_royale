// Types de carte : chaque type se génère, tous les châteaux se placent, tous sont reliés entre eux (pas de joueur bloqué
// sur une île), et les bots y jouent (armées levées, neutres pris).
// Refonte « Lieux, colonnes et châteaux », étape 1 (docs/rework.md) : les tests marqués `it.skip` portent sur des
// systèmes débranchés (or, réserve, sièges à durée, villes libres, zones rattachées, diplomatie, ancien bot…). Gardés, pas supprimés.
import { afterAll, describe, expect, it } from 'vitest';
import { BotRunner, CONFIG, MAP_TYPES, Match, T, botSpecs, generateTerrain, makeBots, resolveMapType, scaleWorld, worldSizeFor } from '../src';

const saved = { size: CONFIG.world.size };
afterAll(() => { CONFIG.world.size = saved.size; });

function start(type: (typeof MAP_TYPES)[number], n: number, seed: number) {
  scaleWorld(n, type);
  const terrain = generateTerrain(seed, type);
  const specs = botSpecs(n, seed);
  const m = new Match(seed, specs, terrain);
  const r = new BotRunner(m, makeBots(specs, terrain, seed));
  while (m.world.phase === 'placement') { r.tick(); m.step(); }
  return { m, r, terrain };
}

describe('types de carte', () => {
  it('la taille de la carte suit le nombre de joueurs (même densité)', () => {
    expect(worldSizeFor(14)).toBe(3800); // 14 joueurs, carte équilibrée : place pour les villes libres entre les royaumes
    expect(worldSizeFor(20)).toBe(4400);
    expect(worldSizeFor(30) / Math.sqrt(30)).toBeCloseTo(4400 / Math.sqrt(20), -2);
    expect(worldSizeFor(4)).toBeLessThan(worldSizeFor(20));
  });

  it('« Aléatoire » donne un type précis, toujours le même pour une graine', () => {
    const seen = new Set(Array.from({ length: 40 }, (_, s) => resolveMapType('random', s)));
    expect(seen.size).toBe(MAP_TYPES.length);
    expect(resolveMapType('random', 7)).toBe(resolveMapType('random', 7));
  });

  for (const type of MAP_TYPES) {
    it(`${type} : tous les châteaux placés et reliés (4 et 30 joueurs)`, () => {
      for (const [n, seed] of [[4, 1], [4, 2], [30, 1], [30, 3]]) {
        const { m, terrain } = start(type, n, seed);
        const castles = [...m.world.buildings.values()].filter((b) => b.kind === 'castle');
        expect(castles.length, `${type} n=${n} graine ${seed}`).toBe(n);
        for (const c of castles) {
          const i = Math.floor(c.x / terrain.cell), j = Math.floor(c.y / terrain.cell);
          expect(terrain.reach[j * terrain.w + i]).toBe(1);
          expect(m.world.nav.findPath({ x: castles[0].x, y: castles[0].y, r: 8 } as never, { x: c.x, y: c.y }), `${type} n=${n} : château isolé`).not.toBeNull();
        }
      }
    });
  }

  it('chaque type a son caractère', () => {
    scaleWorld(20);
    const share = (type: (typeof MAP_TYPES)[number], kinds: number[]) => {
      const t = generateTerrain(1, type);
      return t.types.reduce((a, v) => a + (kinds.includes(v) ? 1 : 0), 0) / t.types.length;
    };
    const water = [T.lake, T.river, T.ford], relief = [T.mountain, T.peak];
    expect(share('archipel', water)).toBeGreaterThan(2 * share('continent', water));
    expect(share('montagnes', relief)).toBeGreaterThan(2 * share('continent', relief));
    expect(share('plaines', [...relief, T.forest])).toBeLessThan(share('continent', [...relief, T.forest]) / 2);
    // grand fleuve : peu de gués sur le fleuve, mais les deux rives communiquent
    const f = generateTerrain(1, 'fleuve');
    expect(f.fords.length).toBeGreaterThanOrEqual(2);
  });

  it.skip('les bots jouent sur chaque type (2 min, 12 joueurs)', () => {
    for (const type of MAP_TYPES) {
      const { m, r } = start(type, 12, 5);
      let levied = 0;
      for (let i = 0; i < 2 * 60 * CONFIG.tickRate; i++) { r.tick(); m.step(); levied += m.world.events.filter((e) => e.e === 'levied').length; }
      const taken = [...m.world.buildings.values()].filter((b) => b.town && b.owner !== 'neutral').length;
      expect(levied, `${type} : aucune armée levée`).toBeGreaterThan(5);
      expect(taken, `${type} : aucune ville libre prise`).toBeGreaterThan(3);
      expect(taken + [...m.world.buildings.values()].filter((b) => b.kind === 'field').length, type).toBeGreaterThan(12);
    }
  });
});
