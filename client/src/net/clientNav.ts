// Aperçu du trajet côté client : même pathfinding que le serveur (sur le réseau de routes quand il y en a un, rework
// « routes » ; hors route seulement pour une petite troupe qui vise un point du terrain). Les forts et châteaux des
// autres ne se traversent pas (étape 2), ni les ponts brûlés (étape 3) : `block` les note d'après la vue.
import { NavGrid, netRoute, nodeNear, type BridgeView, type BuildingView, type PlayerId, type RoadNet, type Terrain, type Vec } from '@tdr/shared';

export class ClientNav {
  private nav: NavGrid;
  private blocked = new Set<number>();
  private closed = new Set<number>();
  private nodeOf = new Map<number, number>();

  constructor(terrain: Terrain, readonly net: RoadNet | null = null) {
    this.nav = new NavGrid(terrain);
  }

  /** Nœuds bloqués pour `me` : forts et châteaux qui ne sont pas à lui (à refaire à chaque vue). */
  block(buildings: BuildingView[], me: PlayerId, bridges: BridgeView[] = []) {
    if (!this.net) return;
    this.blocked.clear();
    this.closed.clear();
    for (const b of bridges) if (b.left > 0) this.closed.add(b.edge); // ponts brûlés (étape 3)
    for (const b of buildings) {
      if ((b.kind !== 'fort' && b.kind !== 'castle') || b.owner === me) continue;
      let n = this.nodeOf.get(b.id);
      if (n === undefined) this.nodeOf.set(b.id, (n = nodeNear(this.net, b.x, b.y, 3)));
      if (n >= 0) this.blocked.add(n);
    }
  }

  /** Trajet de `from` à `to` : par les routes s'il y a un réseau (sauf `offroad`), sinon à travers le terrain. */
  path(from: Vec, to: Vec, offroad = false): Vec[] | null {
    if (this.net && !offroad) return netRoute(this.net, from, to, (e) => this.closed.has(e), (n) => this.blocked.has(n));
    return this.nav.findPath(from, to);
  }
}
