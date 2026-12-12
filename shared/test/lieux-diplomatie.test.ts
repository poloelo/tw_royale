// Refonte « Lieux, colonnes et châteaux », étape 4 (docs/rework.md, règle 7) : pactes de non-agression, marque du traître et
// compteur de trahisons (alliances supprimées le 2026-12-12), sur des petites situations construites à la main (terrain plat, trois royaumes).
import { describe, expect, it } from 'vitest';
import { CONFIG, Match, addLieu, allied, buildView, napLeft, productionRate, type Command, type PlayerId } from '../src';
import { flatTerrain, run } from './helpers';

function match3() {
  const spots = [{ x: 600, y: 600 }, { x: 3600, y: 600 }, { x: 2100, y: 3600 }];
  const m = new Match(7, spots.map((_, i) => ({ id: `p${i}`, name: `P${i}`, isBot: false })), flatTerrain(), { neutrals: false, spots });
  m.world.truceEnds = 0;
  m.world.castleTruceEnds = 0;
  return m;
}
const cmd = (m: Match, pid: PlayerId, c: Command) => {
  m.queueCommand(pid, c);
  m.step();
  return m.world.events.find((e) => e.e === 'error' && e.player === pid);
};
const castleOf = (m: Match, pid: PlayerId) => m.world.buildings.get(m.world.players.get(pid)!.castleId!)!;
const betrayals = (m: Match, pid: PlayerId) => m.world.players.get(pid)!.betrayals;

describe('diplomatie', () => {
  it('pacte de non-agression : pas d’attaque entre les deux ; il expire seul, sans trahison', () => {
    const m = match3();
    expect(cmd(m, 'p0', { t: 'nap', to: 'p1' })).toBeUndefined();
    expect(cmd(m, 'p1', { t: 'answer', kind: 'nap', from: 'p0', accept: true })).toBeUndefined();
    expect(napLeft(m.world, 'p0', 'p1')).toBeGreaterThan(0);
    expect(buildView(m.world, 'p0').players.find((p) => p.id === 'p1')?.nap).toBeGreaterThan(0);
    const c0 = castleOf(m, 'p0'), c1 = castleOf(m, 'p1');
    c0.garrison = 100;
    expect(cmd(m, 'p0', { t: 'levy', from: [c0.id], pct: 50, target: { t: 'building', id: c1.id } })?.e).toBe('error');
    // le troisième, lui, reste attaquable
    expect(cmd(m, 'p0', { t: 'levy', from: [c0.id], pct: 25, target: { t: 'building', id: castleOf(m, 'p2').id } })).toBeUndefined();
    run(m, CONFIG.lieux.diplomacy.napSeconds + 1);
    expect(napLeft(m.world, 'p0', 'p1')).toBe(0);
    expect(betrayals(m, 'p0')).toBe(0);
    expect(betrayals(m, 'p1')).toBe(0);
    c0.garrison = 100;
    expect(cmd(m, 'p0', { t: 'levy', from: [c0.id], pct: 25, target: { t: 'building', id: c1.id } })).toBeUndefined();
  });

  it('rompre un pacte de non-agression : +1 trahison, visible de tous', () => {
    const m = match3();
    cmd(m, 'p0', { t: 'nap', to: 'p1' });
    cmd(m, 'p1', { t: 'answer', kind: 'nap', from: 'p0', accept: true });
    expect(cmd(m, 'p1', { t: 'breakNap', with: 'p0' })).toBeUndefined();
    expect(m.world.events.some((e) => e.e === 'betrayal' && e.player === 'p1')).toBe(true);
    expect(betrayals(m, 'p1')).toBe(1);
    expect(betrayals(m, 'p0')).toBe(0);
    expect(buildView(m.world, 'p2').players.find((p) => p.id === 'p1')?.betrayals).toBe(1);
    expect(napLeft(m.world, 'p0', 'p1')).toBe(0);
  });

  it('rompre un pacte : marque du traître, recrutement réduit pendant un temps, visible de tous', () => {
    const m = match3();
    cmd(m, 'p0', { t: 'nap', to: 'p1' });
    cmd(m, 'p1', { t: 'answer', kind: 'nap', from: 'p0', accept: true });
    const c1 = castleOf(m, 'p1'), c0 = castleOf(m, 'p0');
    c1.garrison = 10; c0.garrison = 10;
    expect(cmd(m, 'p1', { t: 'breakNap', with: 'p0' })).toBeUndefined();
    const B = CONFIG.lieux.betrayal;
    const v = buildView(m.world, 'p2').players.find((p) => p.id === 'p1')!;
    expect(v.traitor).toBe(true);
    expect(v.traitorLeft).toBeGreaterThan(B.seconds - 2);
    const g1 = c1.garrison;
    run(m, 10);
    expect(c1.garrison - g1).toBeCloseTo(productionRate(c1) * B.recruitMult * 10, 0);
    run(m, B.seconds);
    expect(buildView(m.world, 'p2').players.find((p) => p.id === 'p1')!.traitorLeft).toBeUndefined();
  });

  it('les alliances n’existent plus : leurs ordres sont refusés', () => {
    const m = match3();
    expect((cmd(m, 'p0', { t: 'pact', to: 'p2' }) as { msg: string } | undefined)?.msg).toContain('alliances n’existent plus');
    expect(allied(m.world, 'p0', 'p2')).toBe(false);
    expect(cmd(m, 'p0', { t: 'leaveAlliance' })?.e).toBe('error');
  });

  it('une colonne en route rentre si la non-agression est conclue', () => {
    const m = match3();
    const c0 = castleOf(m, 'p0');
    const v = addLieu(m.world, 'p1', 'village', 1400, 600);
    c0.garrison = 100;
    cmd(m, 'p0', { t: 'levy', from: [c0.id], pct: 50, target: { t: 'building', id: v.id } });
    cmd(m, 'p1', { t: 'nap', to: 'p0' });
    cmd(m, 'p0', { t: 'answer', kind: 'nap', from: 'p1', accept: true });
    run(m, 30);
    expect(v.owner).toBe('p1');
  });

  it('quand plus personne ne peut attaquer personne, les pactes tombent sans trahison', () => {
    const m = match3();
    for (const [a, b] of [['p0', 'p1'], ['p2', 'p0']] as const) {
      cmd(m, a, { t: 'nap', to: b });
      cmd(m, b, { t: 'answer', kind: 'nap', from: a, accept: true });
    }
    expect(napLeft(m.world, 'p0', 'p2')).toBeGreaterThan(0);
    cmd(m, 'p2', { t: 'nap', to: 'p1' });
    cmd(m, 'p1', { t: 'answer', kind: 'nap', from: 'p2', accept: true });
    expect(napLeft(m.world, 'p0', 'p2')).toBe(0);
    expect(m.world.events.some((e) => e.e === 'alliancesEnd')).toBe(true);
    for (const p of ['p0', 'p1', 'p2']) expect(betrayals(m, p)).toBe(0);
  });
});
