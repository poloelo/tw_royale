// Combat par soustraction et bonus défensifs.
import { CONFIG } from '../config';
import type { PlayerId } from '../types';
import { distToSegment, T, typeAt } from '../world/terrain';
import { allied, type World } from './state';

export interface FightResult { aLeft: number; bLeft: number }

/**
 * La plus petite force (effectif × bonus) est détruite ; la plus grande perd l'équivalent.
 * Ex. sans bonus : 40 contre 25 → il reste 15.
 */
export function fight(a: number, aMult: number, b: number, bMult: number): FightResult {
  const ea = a * aMult, eb = b * bMult;
  if (ea > eb) return { aLeft: Math.round((ea - eb) / aMult), bLeft: 0 };
  if (eb > ea) return { aLeft: 0, bLeft: Math.round((eb - ea) / bMult) };
  return { aLeft: 0, bLeft: 0 };
}

/** Multiplicateur défensif d'une force à la position donnée. */
/** `base` : bonus propre à la position (garnison d'un château, d'un village…). */
export function defenseMult(world: World, owner: PlayerId, x: number, y: number, base = 1): number {
  const d = CONFIG.defense;
  let m = base;
  if (typeAt(world.terrain, x, y) === T.mountain) m *= d.mountain;
  if (behindWall(world, owner, x, y)) m *= d.behindWall;
  return Math.min(m, d.cap);
}

/** Une force alliée à ce mur se trouve-t-elle juste derrière (bonus défensif) ? */
export function behindWall(world: World, owner: PlayerId, x: number, y: number): boolean {
  for (const b of world.buildings.values()) {
    if (b.kind === 'wall' && allied(world, b.owner, owner) && distToSegment(x, y, b.x, b.y, b.x2, b.y2) <= CONFIG.defense.wallProximity) return true;
  }
  return false;
}
