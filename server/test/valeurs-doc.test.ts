// docs/valeurs.md est généré depuis CONFIG (`npm run doc`) : ce test échoue s'il n'est plus à jour.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildValeurs, configComments, VALEURS_PATH } from '../src/valeurs';

describe('docs/valeurs.md', () => {
  it('est à jour (sinon : npm run doc)', () => {
    expect(readFileSync(VALEURS_PATH, 'utf8') === buildValeurs(), 'docs/valeurs.md n’est plus à jour : lancer npm run doc').toBe(true);
  });

  it('lit les commentaires de config.ts, types après « as » compris', () => {
    const src = `export const CONFIG = {
  /** Bloc A. */
  a: {
    x: 1, // fin de ligne
    /** Clé y. */
    y: [1, 2],
    m: { p: 1 } as Record<string, { q: number }>,
    /** Après le type. */
    z: 'b',
  },
};`;
    const c = configComments(src);
    expect(c.get('a')).toBe('Bloc A.');
    expect(c.get('a.x')).toBe('fin de ligne');
    expect(c.get('a.y')).toBe('Clé y.');
    expect(c.get('a.z')).toBe('Après le type.');
    expect(c.has('a.m.q')).toBe(false);
  });
});
