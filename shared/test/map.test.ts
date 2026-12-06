import { describe, expect, it } from 'vitest';
import { GRID_COLS, GRID_ROWS, PATH_LENGTH, isBuildable, isPathCell, pathPos, progressOfCell } from '../src';

describe('carte', () => {
  it('a un chemin continu de 50 cases', () => {
    expect(PATH_LENGTH).toBe(50);
    expect(pathPos(0)).toEqual({ x: -0.5, y: 1.5 });
    expect(pathPos(PATH_LENGTH)).toEqual({ x: 16.5, y: 8.5 });
  });

  it('interpole entre les cases', () => {
    expect(pathPos(1.5)).toEqual({ x: 1, y: 1.5 });
    // virage du premier coin (14,1) → descente
    expect(pathPos(16)).toEqual({ x: 14.5, y: 2.5 });
  });

  it('distingue chemin et cases constructibles', () => {
    expect(isPathCell(0, 1)).toBe(true);
    expect(isPathCell(14, 3)).toBe(true);
    expect(isBuildable(0, 0)).toBe(true);
    expect(isBuildable(0, 1)).toBe(false);
    expect(isBuildable(-1, 0)).toBe(false);
    expect(isBuildable(GRID_COLS, GRID_ROWS)).toBe(false);
    expect(progressOfCell(0, 1)).toBe(1);
    expect(progressOfCell(0, 0)).toBeNull();
  });
});
