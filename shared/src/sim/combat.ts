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
  let tower = false, wall = false;
  for (const b of world.buildings.values()) {
    if (!allied(world, b.owner, owner)) continue;
    if (!tower && b.kind === 'tower' && Math.hypot(b.x - x, b.y - y) <= CONFIG.tower.range) tower = true;
    if (!wall && b.kind === 'wall' && distToSegment(x, y, b.x, b.y, b.x2, b.y2) <= d.wallProximity) wall = true;
    if (tower && wall) break;
  }
  if (tower) m *= d.nearTower;
  if (wall) m *= d.behindWall;
  return Math.min(m, d.cap);
}
