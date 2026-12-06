// Brouillard de guerre : ce qu'un joueur voit (ses bâtiments, ses armées, et ceux de ses alliés).
import { CONFIG } from '../config';
import type { PlayerId } from '../types';
import { T, typeAt } from '../world/terrain';
import { visionOf } from './buildings';
import { SpatialHash } from './spatial';
import { allied, type World } from './state';

export interface VisionCircle { x: number; y: number; r: number }

export class Vision {
  private hash = new SpatialHash<VisionCircle>(300);
  readonly circles: VisionCircle[] = [];

  add(c: VisionCircle) {
    this.circles.push(c);
    this.hash.insert(c, c.x, c.y, c.r);
  }

  /** Un objet de rayon `r` en (x, y) est-il visible ? */
  sees(x: number, y: number, r = 0): boolean {
    for (const c of this.hash.query(x, y, r)) if ((c.x - x) ** 2 + (c.y - y) ** 2 <= (c.r + r) ** 2) return true;
    return false;
  }

  /** Une armée en forêt n'est vue que de près. */
  seesWithin(x: number, y: number, maxRange: number): boolean {
    for (const c of this.hash.query(x, y, 0)) {
      const range = Math.min(c.r, maxRange);
      if ((c.x - x) ** 2 + (c.y - y) ** 2 <= range * range) return true;
    }
    return false;
  }
}

export function computeVision(world: World, pid: PlayerId): Vision {
  const v = new Vision();
  for (const b of world.buildings.values()) {
    if (!allied(world, b.owner, pid)) continue;
    if (b.kind === 'wall') v.add({ x: (b.x + b.x2) / 2, y: (b.y + b.y2) / 2, r: CONFIG.wall.vision + Math.hypot(b.x2 - b.x, b.y2 - b.y) / 2 });
    else v.add({ x: b.x, y: b.y, r: visionOf(b) });
  }
  for (const a of world.armies.values()) {
    if (!a.dead && allied(world, a.owner, pid)) v.add({ x: a.x, y: a.y, r: CONFIG.army.vision });
  }
  return v;
}

/** Les grosses armées se voient de plus loin (soulèvent de la poussière). */
export function armyVisibilityBonus(count: number): number {
  return Math.min(CONFIG.army.visibilityMax, count * CONFIG.army.visibilityPerSoldier);
}

export function armyVisible(world: World, vision: Vision, x: number, y: number, r: number, count = 0): boolean {
  const extra = armyVisibilityBonus(count);
  if (typeAt(world.terrain, x, y) === T.forest) return vision.seesWithin(x, y, CONFIG.army.forestRevealRange + extra * 0.5);
  return vision.sees(x, y, r + extra);
}
