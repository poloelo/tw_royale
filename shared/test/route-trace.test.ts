// Tracé des routes pour l'affichage (roadLines) et trace laissée par une marche (noteMove).
import { describe, expect, it } from 'vitest';
import { roadLines } from '../src/world/roadLines';
import { noteMove } from '../src/sim/roads';
import type { World } from '../src/sim/state';

const W = 20, H = 20, CELL = 20;
const list = (cells: [number, number][], level = 2) => cells.map(([i, j]) => (j * W + i) * 4 + level);

describe('tracé des routes', () => {
  it('une bande de trois cellules de large devient une seule ligne', () => {
    const cells: [number, number][] = [];
    for (let i = 2; i < 16; i++) for (let j = 8; j <= 10; j++) cells.push([i, j]);
    const lines = roadLines(list(cells), W, H, CELL);
    expect(lines.length).toBe(1);
    const ys = lines[0].pts.map((p) => p.y);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(8 * CELL);
    expect(Math.max(...ys)).toBeLessThanOrEqual(11 * CELL);
  });

  it('un escalier en biais devient une ligne droite continue, sans marches', () => {
    const cells: [number, number][] = [];
    for (let k = 0; k < 12; k++) { cells.push([k, Math.floor(k / 2)]); }
    const lines = roadLines(list(cells), W, H, CELL);
    expect(lines.length).toBe(1);
    // chaque point reste à moins d'une demi-cellule de la pente 1/2 qui passe par les centres
    for (const p of lines[0].pts) {
      const d = Math.abs((p.x - CELL / 2) / 2 - (p.y - CELL / 2)) / Math.hypot(1, 0.5);
      expect(d).toBeLessThan(CELL / 2);
    }
  });

  it('une cellule seule ou un bout trop court ne se dessine pas', () => {
    expect(roadLines(list([[5, 5]]), W, H, CELL)).toEqual([]);
    expect(roadLines(list([[5, 5], [6, 5]]), W, H, CELL, 2, 3)).toEqual([]);
  });

  it('un carrefour en croix donne quatre branches', () => {
    const cells: [number, number][] = [];
    for (let k = 2; k <= 16; k++) { cells.push([k, 9]); if (k !== 9) cells.push([9, k]); }
    expect(roadLines(list(cells), W, H, CELL).length).toBe(4);
  });

  it('l’intensité de la ligne est la plus forte de la bande', () => {
    const cells = [...list([[2, 5], [3, 5], [4, 5], [5, 5]], 1), ...list([[3, 6]], 3)];
    expect(roadLines(cells, W, H, CELL).every((l) => l.level === 3)).toBe(true);
  });
});

describe('trace d’une marche', () => {
  const world = () => ({ terrain: { cell: CELL, w: W, h: H }, traffic: new Float32Array(W * H) }) as unknown as World;

  it('compte un passage par cellule où l’on entre, même en ne frôlant qu’un coin', () => {
    const w = world();
    // marche en biais à pas de 3 u : de (10, 10) à (190, 75), 9 bords verticaux et 3 horizontaux franchis
    let x = 10, y = 10;
    const dx = 180, dy = 65, n = Math.ceil(Math.hypot(dx, dy) / 3);
    for (let k = 1; k <= n; k++) { const nx = 10 + (dx * k) / n, ny = 10 + (dy * k) / n; noteMove(w, x, y, nx, ny); x = nx; y = ny; }
    const marked = [...w.traffic].filter((v) => v > 0);
    expect(marked.every((v) => v === 1)).toBe(true);
    // chaque cellule où l'on entre (12 ; une de moins si un pas passe d'un coup en diagonale)
    expect(marked.length).toBeGreaterThanOrEqual(11);
  });

  it('rester dans la même cellule ne laisse pas de trace', () => {
    const w = world();
    noteMove(w, 5, 5, 15, 15);
    expect([...w.traffic].some((v) => v > 0)).toBe(false);
  });
});
