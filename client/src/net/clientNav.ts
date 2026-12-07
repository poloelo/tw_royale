// Aperçu du trajet côté client : même pathfinding que le serveur.
import { NavGrid, type Terrain, type Vec } from '@tdr/shared';

export class ClientNav {
  private nav: NavGrid;

  constructor(terrain: Terrain) {
    this.nav = new NavGrid(terrain);
  }

  path(from: Vec, to: Vec): Vec[] | null {
    return this.nav.findPath(from, to);
  }
}
