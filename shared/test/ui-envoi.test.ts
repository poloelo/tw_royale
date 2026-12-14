// Plan d'envoi (point 3, client seulement) : parts par sorte, cibles multiples, répartition ou cible la plus proche.
// Le moteur n'est pas touché : on vérifie que les ordres produits, joués par la levée telle qu'elle est, donnent bien
// les hommes annoncés.
import { describe, expect, it } from 'vitest';
import type { Command, TargetRef } from '../src';
import { kindPctOf, outOf, planSend, setShare, type PlanColumn, type PlanLieu, type PlanTarget } from '../../client/src/ui/sendPlan';

const lieu = (id: number, kind: string, x: number, garrison: number, extra: Partial<PlanLieu> = {}): PlanLieu => ({ id, kind, x, y: 0, garrison, ...extra });
const tgt = (id: number, x: number, t: 'building' | 'army' = 'building'): PlanTarget => ({ ref: { t, id } as TargetRef, x, y: 0 });
const flat = (p: number) => () => p;

/** Joue les levées comme le moteur (`levy` : part bornée à 1–100 %, arrondi en dessous, sur ce qui reste). */
function play(lieux: PlanLieu[], cmds: Command[]) {
  const g = new Map(lieux.map((l) => [l.id, l.garrison]));
  const to = new Map<string, number>();
  for (const c of cmds) {
    if (c.t !== 'levy') continue;
    const share = Math.max(1, Math.min(100, c.pct)) / 100;
    for (const id of c.from) {
      const n = Math.floor(g.get(id)! * share + 1e-9);
      g.set(id, g.get(id)! - n);
      const k = `${c.target.t}${(c.target as { id: number }).id}`;
      to.set(k, (to.get(k) ?? 0) + n);
    }
  }
  return { left: g, to };
}

describe('plan d’envoi', () => {
  it('une cible, une part : une seule levée, comme avant', () => {
    const L = [lieu(1, 'village', 0, 40), lieu(2, 'castle', 10, 101)];
    const p = planSend(L, [], flat(50), [tgt(9, 100)], [100], 'shares');
    expect(p.commands).toEqual([{ t: 'levy', from: [1, 2], pct: 50, target: { t: 'building', id: 9 } }]);
    expect(p.total).toBe(20 + 50);
  });

  it('une part par sorte : une levée par part, et une sorte écartée ne part pas', () => {
    const ui = { kindPct: { Villages: 100, Châteaux: 25 }, kindOff: ['Villes'], sendPercent: 50 };
    const L = [lieu(1, 'village', 0, 40), lieu(2, 'castle', 10, 100), lieu(3, 'ville', 20, 80)];
    const p = planSend(L, [], (k) => kindPctOf(ui, k), [tgt(9, 100)], [100], 'shares');
    expect(p.commands).toHaveLength(2);
    expect(p.total).toBe(40 + 25);
    expect(play(L, p.commands).left.get(3)).toBe(80);
  });

  it('répartition égale entre deux cibles : chaque lieu se partage, au plus juste', () => {
    const L = [lieu(1, 'village', 0, 37), lieu(2, 'castle', 10, 120), lieu(3, 'ville', 20, 9)];
    const p = planSend(L, [], flat(100), [tgt(8, -100), tgt(9, 100)], [50, 50], 'shares');
    expect(p.total).toBe(166);
    expect(Math.abs(p.perTarget[0] - p.perTarget[1])).toBeLessThanOrEqual(1);
    // les ordres, joués par la levée réelle, envoient bien ce qui est annoncé
    const r = play(L, p.commands);
    expect(r.to.get('building8')).toBe(p.perTarget[0]);
    expect(r.to.get('building9')).toBe(p.perTarget[1]);
    for (const l of L) expect(r.left.get(l.id)).toBe(0);
  });

  it('répartition 70/20/10 avec une part de 50 % : les lieux gardent leur moitié', () => {
    const L = [lieu(1, 'castle', 0, 200), lieu(2, 'ville', 10, 100)];
    const p = planSend(L, [], flat(50), [tgt(7, 0), tgt(8, 50), tgt(9, 100)], [70, 20, 10], 'shares');
    expect(p.total).toBe(150);
    expect(p.perTarget).toEqual([105, 30, 15]);
    const r = play(L, p.commands);
    expect(r.left.get(1)! + r.left.get(2)!).toBe(150);
    expect([r.to.get('building7'), r.to.get('building8'), r.to.get('building9')]).toEqual([105, 30, 15]);
  });

  it('au plus proche : chaque lieu entier vers sa cible la plus proche', () => {
    const L = [lieu(1, 'village', -90, 40), lieu(2, 'village', 90, 60)];
    const p = planSend(L, [], flat(100), [tgt(8, -100), tgt(9, 100)], [50, 50], 'nearest');
    expect(p.perTarget).toEqual([40, 60]);
    expect(p.commands).toHaveLength(2);
  });

  it('une colonne ne se coupe pas : elle va à la cible à qui il manque le plus, les lieux complètent', () => {
    const L = [lieu(1, 'village', 0, 100)];
    const C: PlanColumn[] = [{ id: 50, x: 0, y: 0, count: 80 }];
    const p = planSend(L, C, flat(100), [tgt(8, -100), tgt(9, 100)], [50, 50], 'shares');
    expect(p.total).toBe(180);
    expect(p.perTarget).toEqual([90, 90]);
    expect(p.commands.filter((c) => c.t === 'redirect')).toHaveLength(1);
  });

  it('un lieu ne s’envoie rien à lui-même : sa part va aux autres cibles', () => {
    const L = [lieu(1, 'ville', 0, 100), lieu(2, 'village', 50, 40)];
    const p = planSend(L, [], flat(100), [tgt(1, 0), tgt(9, 100)], [50, 50], 'shares');
    const r = play(L, p.commands);
    expect(r.to.get('building1') ?? 0).toBe(40);
    expect(r.to.get('building9')).toBe(100);
  });

  it('l’engin part une seule fois, avec la première levée de son château vers un lieu', () => {
    const L = [lieu(1, 'castle', 0, 100, { engine: 0 })];
    const p = planSend(L, [], flat(100), [tgt(8, -100), tgt(9, 100)], [50, 50], 'shares', true);
    expect(p.commands.filter((c) => c.t === 'levy' && c.engine)).toHaveLength(1);
  });

  it('parts : une cible réglée, les autres complètent à 100 en gardant leurs proportions', () => {
    expect(setShare([50, 30, 20], 0, 80)).toEqual([80, 12, 8]);
    expect(setShare([100, 0], 0, 60)).toEqual([60, 40]);
    expect(outOf(37, 50)).toBe(18);
  });
});
