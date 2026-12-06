import { describe, expect, it } from 'vitest';
import { NavGrid, T } from '../src';
import { flatTerrain } from './helpers';

const len = (p: { x: number; y: number }[]) => p.slice(1).reduce((s, q, i) => s + Math.hypot(q.x - p[i].x, q.y - p[i].y), 0);

describe('pathfinding', () => {
  it('ligne droite sur terrain libre (lissage complet, aucun escalier)', () => {
    const nav = new NavGrid(flatTerrain());
    const path = nav.findPath({ x: 100, y: 130 }, { x: 1700, y: 913 })!;
    expect(path).toEqual([{ x: 100, y: 130 }, { x: 1700, y: 913 }]);
  });

  it('contourne un lac et reste hors de l’eau', () => {
    // lac carré au milieu
    const t = flatTerrain((i, j) => (i >= 40 && i < 60 && j >= 30 && j < 70 ? T.lake : undefined));
    const nav = new NavGrid(t);
    const path = nav.findPath({ x: 600, y: 1000 }, { x: 1400, y: 1000 })!;
    expect(path.length).toBeGreaterThan(2);
    expect(path.length).toBeLessThan(8); // lissé : quelques points, pas des centaines
    for (let k = 1; k < path.length; k++) {
      expect(nav.lineClear(path[k - 1], path[k], 10)).toBe(true);
    }
    expect(len(path)).toBeLessThan(1400);
  });

  it('traverse une rivière uniquement par le gué', () => {
    const t = flatTerrain((i, j) => (i === 50 || i === 51 ? (j >= 80 && j <= 83 ? T.ford : T.river) : undefined));
    const nav = new NavGrid(t);
    const path = nav.findPath({ x: 600, y: 400 }, { x: 1400, y: 400 })!;
    const crossing = path.find((p, k) => k > 0 && (path[k - 1].x - 1010) * (p.x - 1010) <= 0);
    expect(crossing).toBeDefined();
    // un point du trajet est près du gué (y ≈ 1620-1680)
    expect(path.some((p) => p.y > 1550 && p.y < 1750)).toBe(true);
  });

  it('ne coupe pas par une forêt quand le détour est moins coûteux', () => {
    const t = flatTerrain((i, j) => (i >= 45 && i < 55 && j >= 45 && j < 52 ? T.forest : undefined));
    const nav = new NavGrid(t);
    const path = nav.findPath({ x: 700, y: 980 }, { x: 1300, y: 980 })!;
    expect(path.length).toBeGreaterThan(2);
  });

  it('renvoie null si la destination est sur une île inaccessible', () => {
    const t = flatTerrain((i, j) => {
      const d = Math.hypot(i - 100, j - 100);
      return d < 6 ? T.plain : d < 14 ? T.lake : undefined;
    });
    const nav = new NavGrid(t);
    expect(nav.findPath({ x: 200, y: 200 }, { x: 2010, y: 2010 })).toBeNull();
  });

  it('un coût additionnel infini bloque le passage (murs)', () => {
    const t = flatTerrain();
    const nav = new NavGrid(t);
    const wall = (idx: number) => (idx % t.w === 50 && Math.floor(idx / t.w) < 120 ? Infinity : 0);
    const path = nav.findPath({ x: 600, y: 400 }, { x: 1400, y: 400 }, wall)!;
    expect(path.some((p) => p.y >= 2400)).toBe(true);
  });
});
