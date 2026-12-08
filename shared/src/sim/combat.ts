// Bonus défensifs (les batailles elles-mêmes sont dans battles.ts : résultat de la soustraction, progressif).
import { CONFIG } from '../config';
import type { PlayerId } from '../types';
import { T, typeAt } from '../world/terrain';
import type { World } from './state';

/** Multiplicateur défensif d'une force à la position donnée. */
/** `base` : bonus propre à la position (garnison d'un château, d'un village…). */
export function defenseMult(world: World, owner: PlayerId, x: number, y: number, base = 1): number {
  const d = CONFIG.defense;
  let m = base;
  if (typeAt(world.terrain, x, y) === T.mountain) m *= d.mountain;
  return Math.min(m, d.cap);
}

