// Bonus défensifs (les batailles elles-mêmes sont dans battles.ts : résultat de la soustraction, progressif).
import { CONFIG } from '../config';
import type { PlayerId } from '../types';
import { T, typeAt, type Terrain } from '../world/terrain';
import type { World } from './state';

/** Effet de position : montagne (on s'y défend mieux), gué (on s'y bat mal). */
export type PositionModKind = 'mountain' | 'ford';
export interface PositionMod { kind: PositionModKind; mult: number }

/** Effets de position à un endroit (terrain sous le point). C'est le moment de l'entrée en bataille qui compte. */
export function positionMods(terrain: Terrain, x: number, y: number): PositionMod[] {
  const t = typeAt(terrain, x, y);
  if (t === T.mountain) return [{ kind: 'mountain', mult: CONFIG.defense.mountain }];
  if (t === T.ford) return [{ kind: 'ford', mult: CONFIG.battle.fordMult }];
  return [];
}

/** Multiplicateur de force : bonus propre (`base`) × effets de position, plafonné à `defense.cap`. */
export function positionMult(base: number, mods: readonly PositionMod[]): number {
  let m = base;
  for (const q of mods) m *= q.mult;
  return Math.min(m, CONFIG.defense.cap);
}

/** Multiplicateur défensif d'une force à la position donnée. */
/** `base` : bonus propre à la position (garnison d'un château, d'un village…). */
export function defenseMult(world: World, _owner: PlayerId, x: number, y: number, base = 1): number {
  return positionMult(base, positionMods(world.terrain, x, y));
}
