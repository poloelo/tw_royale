// Limites humaines des bots : rythme des ordres, temps de réaction, attention, engagement, menace grave.
import { describe, expect, it } from 'vitest';
import { BotRunner, CONFIG, DIFFICULTIES, Match, botSpecs, generateTerrain, makeBots, type Command, type WorldView } from '../src';
import { HumanLayer } from '../src/bots/human';
import { Rng } from '../src/rng';

const ME = 'bot1';
const castle = { id: 1, kind: 'castle', owner: ME, x: 1000, y: 1000, r: 40, level: 0 };
function view(sec: number, extra: Partial<WorldView> = {}): WorldView {
  return {
    tick: Math.round(sec * CONFIG.tickRate), phase: 'play', truce: 0,
    me: { id: ME, alive: true, castleId: 1, reserve: 50, offers: [], offersSent: [] },
    buildings: [castle], armies: [], events: [], players: [], routes: [], resources: [],
    ...extra,
  } as unknown as WorldView;
}
const foe = (id: number, x: number, y: number, count = 30, more = {}) => ({ id, owner: 'bot2', x, y, r: 10, count, holding: false, sieging: null, ...more });
const layer = (d: 'easy' | 'normal' | 'hard', seed = 1) => new HumanLayer(ME, new Rng(seed), d, (p) => p === ME);

/** Secondes avant que l'armée apparue à `sec0` soit prise en compte. */
function delayFor(h: HumanLayer, x: number, y: number) {
  for (let s = 0; s < 120; s += 0.5) {
    const v = h.perceive(view(10 + s, { armies: [foe(99, x, y)] as any }));
    if (v.armies.some((a) => a.id === 99)) return s;
  }
  return Infinity;
}

describe('limites humaines des bots', () => {
  it('temps de réaction dans la fourchette du niveau (armée près du château, dans le champ de vision)', () => {
    for (const d of DIFFICULTIES) {
      const [lo, hi] = CONFIG.bots.human[d].reaction;
      for (let seed = 1; seed <= 10; seed++) {
        const h = layer(d, seed);
        h.perceive(view(9)); // la caméra se pose sur le château
        const t = delayFor(h, 1100, 1000);
        expect(t, `${d} graine ${seed}`).toBeGreaterThanOrEqual(lo - 0.5);
        expect(t, `${d} graine ${seed}`).toBeLessThanOrEqual(hi + 0.5);
      }
    }
  });

  it('attention limitée : un événement loin de la caméra est remarqué plus tard', () => {
    let near = 0, far = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const a = layer('normal', seed); a.perceive(view(9)); near += delayFor(a, 1100, 1000);
      const b = layer('normal', seed); b.perceive(view(9)); far += delayFor(b, 2900, 2900);
    }
    expect(far / 20).toBeGreaterThan(near / 20 + CONFIG.bots.human.normal.discovery[0] * 0.8);
  });

  it('rythme : au plus un ordre par actionGap, file bornée, défense en premier', () => {
    const h = layer('normal');
    const v = view(10, { armies: [{ ...foe(5, 0, 0), owner: ME, holding: true }] as any });
    h.perceive(v);
    const cmds: Command[] = [
      { t: 'build', kind: 'field', x: 1, y: 1 }, { t: 'build', kind: 'field', x: 2, y: 2 }, { t: 'upgrade', id: 1 },
      { t: 'build', kind: 'tower', x: 3, y: 3 }, { t: 'build', kind: 'field', x: 4, y: 4 },
      { t: 'move', army: 5, x: 1100, y: 1000, target: { t: 'army', id: 99 } },
    ];
    h.plan(cmds, v);
    const out: { t: number; c: Command }[] = [];
    for (let s = 10; s < 60; s += 0.5) for (const c of h.release(view(s, { armies: v.armies }), s)) out.push({ t: s, c });
    expect(out.length).toBe(CONFIG.bots.human.normal.outbox);
    expect(out[0].c.t).toBe('move');
    for (let i = 1; i < out.length; i++) expect(out[i].t - out[i - 1].t).toBeGreaterThanOrEqual(CONFIG.bots.human.normal.actionGap * 0.75 - 0.01);
  });

  it('engagement : une armée en marche garde son ordre, sauf menace grave sur un château', () => {
    const mine = { id: 7, owner: ME, x: 500, y: 500, r: 10, count: 30, holding: false, sieging: null };
    const h = layer('normal');
    let v = view(10, { armies: [mine] as any });
    h.perceive(v);
    h.plan([{ t: 'move', army: 7, x: 200, y: 200 }], v);
    expect(h.release(v, 10)).toHaveLength(1);
    // 10 s plus tard, contre-ordre : refusé (plan tenu)
    v = view(20, { armies: [mine] as any });
    h.plan([{ t: 'recall', army: 7 }], v);
    expect(h.release(v, 20)).toHaveLength(0);
    expect(h.stats.kept).toBe(1);
    // menace grave : grosse armée ennemie perçue au pied du château → le contre-ordre passe
    const g = view(25, { armies: [mine, foe(99, 1050, 1000, 40)] as any });
    h.plan([{ t: 'recall', army: 7 }], g);
    expect(h.release(g, 25)).toHaveLength(1);
    // après le délai d'engagement, un contre-ordre ordinaire passe aussi
    const h2 = layer('normal');
    v = view(10, { armies: [mine] as any }); h2.perceive(v);
    h2.plan([{ t: 'move', army: 7, x: 200, y: 200 }], v); h2.release(v, 10);
    const late = 10 + CONFIG.bots.human.normal.commit + 1;
    v = view(late, { armies: [mine] as any });
    h2.plan([{ t: 'recall', army: 7 }], v);
    expect(h2.release(v, late)).toHaveLength(1);
  });

  it('en partie : cadence d\'ordres plafonnée pour chaque niveau', () => {
    for (const d of DIFFICULTIES) {
      const terrain = generateTerrain(3);
      const specs = botSpecs(6, 3);
      const m = new Match(3, specs, terrain);
      const r = new BotRunner(m, makeBots(specs, terrain, 3, d));
      const times = new Map<string, number[]>();
      r.onCommand = (b) => { if (m.world.phase === 'play') (times.get(b) ?? times.set(b, []).get(b)!).push(m.world.tick / CONFIG.tickRate); };
      for (let i = 0; i < 4 * 60 * CONFIG.tickRate; i++) { r.tick(); m.step(); }
      const gap = CONFIG.bots.human[d].actionGap * 0.75 - CONFIG.bots.perceiveInterval;
      let total = 0;
      for (const ts of times.values()) {
        total += ts.length;
        for (let i = 1; i < ts.length; i++) expect(ts[i] - ts[i - 1], d).toBeGreaterThanOrEqual(gap);
      }
      expect(total, d).toBeGreaterThan(20); // ils jouent quand même
    }
  });
});
