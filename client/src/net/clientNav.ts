// Aperçu du trajet côté client : même pathfinding que le serveur, avec les murs connus.
import { CONFIG, NavGrid, forCellsNearSegment, type BuildingView, type ExtraCost, type PlayerId, type Terrain, type Vec } from '@tdr/shared';

export class ClientNav {
  private nav: NavGrid;
  private walls = new Map<number, BuildingView[]>();
  private key = '';

  constructor(private terrain: Terrain) {
    this.nav = new NavGrid(terrain);
  }

  setWalls(walls: BuildingView[]) {
    const key = walls.map((w) => `${w.id}${w.gate}`).join();
    if (key === this.key) return;
    this.key = key;
    this.walls.clear();
    const r = CONFIG.wall.thickness / 2 + this.terrain.cell * 0.7;
    for (const w of walls) {
      forCellsNearSegment(this.terrain, w.x, w.y, w.x2, w.y2, r, (idx) => {
        const list = this.walls.get(idx) ?? [];
        list.push(w);
        this.walls.set(idx, list);
      });
    }
  }

  /** Trajet sans tenir compte des murs (tracé d'une route commerciale, comme côté serveur). */
  rawPath(from: Vec, to: Vec): Vec[] | null {
    return this.nav.findPath(from, to);
  }

  path(from: Vec, to: Vec, me: PlayerId, isFriend: (p: PlayerId) => boolean): Vec[] | null {
    const extra: ExtraCost = (idx) => {
      const ws = this.walls.get(idx);
      if (!ws) return 0;
      let c = 0;
      for (const w of ws) {
        if (isFriend(w.owner)) { if (!w.gate) return Infinity; } else c = CONFIG.wall.siegePathCost;
      }
      return c;
    };
    void me;
    return this.nav.findPath(from, to, extra);
  }
}
