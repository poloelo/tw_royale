import { describe, expect, it } from 'vitest';
import { Match, buildWave, Rng } from '../src';

function runScripted(seed: number) {
  const m = new Match(seed, ['a', 'b']);
  m.queueCommand('a', { t: 'place', kind: 'cannon', x: 2, y: 2 });
  m.queueCommand('a', { t: 'place', kind: 'mortar', x: 6, y: 3 });
  m.queueCommand('b', { t: 'place', kind: 'ice', x: 3, y: 2 });
  for (let i = 0; i < 20 * 120; i++) {
    if (i === 600) m.queueCommand('b', { t: 'power', power: 'bomb', x: 7, y: 4.5 });
    m.step();
  }
  return JSON.stringify([...m.boards.values()].map((b) => [b.hp, b.gold, b.gauge, b.monsters.length, b.stats]));
}

describe('déterminisme', () => {
  it('même graine ⇒ même partie', () => {
    expect(runScripted(42)).toBe(runScripted(42));
  });

  it('les vagues sont reproductibles et grossissent', () => {
    const a = buildWave(10, 0, new Rng(1));
    const b = buildWave(10, 0, new Rng(1));
    expect(a).toEqual(b);
    const total = (n: number, fever = 0) => buildWave(n, fever, new Rng(3)).groups.reduce((s, g) => s + g.count, 0);
    expect(total(1)).toBeGreaterThan(0);
    expect(buildWave(20, 0, new Rng(3)).hpMul).toBeGreaterThan(buildWave(2, 0, new Rng(3)).hpMul);
    expect(buildWave(25, 1, new Rng(3)).hpMul).toBeGreaterThan(buildWave(25, 0, new Rng(3)).hpMul);
  });
});
