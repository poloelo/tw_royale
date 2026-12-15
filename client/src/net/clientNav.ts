// Aperçu du trajet côté client : même pathfinding que le serveur (sur le réseau de routes quand il y en a un, rework
// « routes » ; hors route seulement pour une petite troupe qui vise un point du terrain).
import { NavGrid, netRoute, type RoadNet, type Terrain, type Vec } from '@tdr/shared';

export class ClientNav {
  private nav: NavGrid;

  constructor(terrain: Terrain, readonly net: RoadNet | null = null) {
    this.nav = new NavGrid(terrain);
  }

  /** Trajet de `from` à `to` : par les routes s'il y a un réseau (sauf `offroad`), sinon à travers le terrain. */
  path(from: Vec, to: Vec, offroad = false): Vec[] | null {
    if (this.net && !offroad) return netRoute(this.net, from, to);
    return this.nav.findPath(from, to);
  }
}
