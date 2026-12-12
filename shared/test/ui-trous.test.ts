// Trous enclavés de la carte politique (affichage seulement) : une poche sans maître entourée par un seul royaume
// est montrée comme à lui ; pas si elle touche le bord, un autre royaume, ou si elle est trop grande.
import { describe, expect, it } from 'vitest';
import { fillHoles } from '../../client/src/render/holes';

const grid = (rows: string[]) => rows.join('').split('').map((ch) => (ch === '.' ? -1 : Number(ch)));

describe('trous enclavés', () => {
  it('remplit un pic entouré par un seul royaume', () => {
    const g = grid(['00000', '0..00', '0..00', '00000', '00000']);
    expect([...fillHoles(g, 5, 80)].every((o) => o === 0)).toBe(true);
  });
  it('laisse une poche qui touche un autre royaume', () => {
    const g = grid(['00011', '0..11', '0..11', '00011', '00011']);
    expect(fillHoles(g, 5, 80)[6]).toBe(-1);
  });
  it('laisse une poche qui touche le bord', () => {
    const g = grid(['.0000', '0..00', '0..00', '00000', '00000']);
    expect(fillHoles(g, 5, 80)[0]).toBe(-1);
  });
  it('laisse une poche trop grande', () => {
    const g = grid(['00000', '0..00', '0..00', '00000', '00000']);
    expect(fillHoles(g, 5, 3)[6]).toBe(-1);
  });
});
