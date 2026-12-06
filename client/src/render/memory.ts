// Bâtiments vus une fois et restés en mémoire dans le brouillard (« fantômes »).
import type { BuildingView, VisionCircle, WorldView } from '@tdr/shared';
import { insideAny } from './vision';

export class BuildingMemory {
  readonly seen = new Map<number, BuildingView>();

  update(view: WorldView, circles: VisionCircle[]) {
    const visible = new Set<number>();
    for (const b of view.buildings) {
      const prev = this.seen.get(b.id);
      // château vu de loin : garder la dernière garnison observée
      this.seen.set(b.id, b.stale && prev ? { ...b, garrison: prev.garrison, hp: prev.hp } : b);
      visible.add(b.id);
    }
    if (view.phase === 'placement') return;
    for (const [id, b] of this.seen) {
      // on regarde l'endroit et le bâtiment n'y est plus : détruit
      if (!visible.has(id) && insideAny(circles, b.x, b.y, 10)) this.seen.delete(id);
    }
  }

  /** Bâtiments mémorisés mais pas visibles en ce moment. */
  ghosts(view: WorldView): BuildingView[] {
    const visible = new Set(view.buildings.map((b) => b.id));
    return [...this.seen.values()].filter((b) => !visible.has(b.id));
  }
}
