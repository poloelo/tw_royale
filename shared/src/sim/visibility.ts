// Brouillard de guerre : ce qu'un joueur voit (ses bâtiments, ses armées, et ceux de ses alliés).
import { CONFIG } from '../config';
import type { PlayerId } from '../types';
import { T, typeAt } from '../world/terrain';
import { visionOf } from './buildings';
import { hasTower } from './structures';
import { SpatialHash } from './spatial';
import { allied, type World } from './state';
import { territory, type TerritoryGrid } from './territory';

export interface VisionCircle { x: number; y: number; r: number }

export class Vision {
  private hash = new SpatialHash<VisionCircle>(300);
  readonly circles: VisionCircle[] = [];
  /** Territoire où tout est visible (sa zone et celles de ses alliés). */
  private terr: TerritoryGrid | null = null;
  private mine: Uint8Array | null = null;

  /** Toute sa zone (et celles des alliés) est visible. */
  setTerritory(t: TerritoryGrid, friendly: (p: PlayerId) => boolean) {
    this.terr = t;
    const ok = t.ids.map((p) => (friendly(p) ? 1 : 0));
    this.mine = new Uint8Array(ok);
  }

  private inTerritory(x: number, y: number): boolean {
    const t = this.terr;
    if (!t || !this.mine) return false;
    const i = Math.floor(x / t.cell), j = Math.floor(y / t.cell);
    if (i < 0 || j < 0 || i >= t.n || j >= t.n) return false;
    const o = t.owner[j * t.n + i];
    return o >= 0 && this.mine[o] === 1;
  }

  add(c: VisionCircle) {
    this.circles.push(c);
    this.hash.insert(c, c.x, c.y, c.r);
  }

  /** Un objet de rayon `r` en (x, y) est-il visible ? */
  sees(x: number, y: number, r = 0): boolean {
    if (this.inTerritory(x, y)) return true;
    for (const c of this.hash.query(x, y, r)) if ((c.x - x) ** 2 + (c.y - y) ** 2 <= (c.r + r) ** 2) return true;
    return false;
  }

  /** Une armée en forêt n'est vue que de près. */
  seesWithin(x: number, y: number, maxRange: number): boolean {
    if (this.inTerritory(x, y)) return true;
    for (const c of this.hash.query(x, y, 0)) {
      const range = Math.min(c.r, maxRange);
      if ((c.x - x) ** 2 + (c.y - y) ** 2 <= range * range) return true;
    }
    return false;
  }
}

export function computeVision(world: World, pid: PlayerId): Vision {
  const v = new Vision();
  v.setTerritory(territory(world), (o) => allied(world, o, pid));
  for (const b of world.buildings.values()) {
    if (!allied(world, b.owner, pid)) continue;
    // tour de guet (refonte) : le lieu voit plus loin
    v.add({ x: b.x, y: b.y, r: hasTower(b) ? Math.max(visionOf(b), CONFIG.lieux.structures.tour.vision) : visionOf(b) });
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
