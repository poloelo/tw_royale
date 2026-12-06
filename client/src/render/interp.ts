import { CONFIG, type BoardView, type MonsterView } from '@tdr/shared';

/** Retard de rendu : on affiche le passé récent pour toujours avoir deux états à interpoler. */
const DELAY_MS = (1000 / CONFIG.tickRate) * 1.5;

export interface Frame {
  view: BoardView;
  monsters: MonsterView[];
}

/** Garde les derniers états reçus et produit un état interpolé pour l'instant de rendu. */
export class SnapshotBuffer {
  private list: { view: BoardView; t: number }[] = [];

  push(view: BoardView, t = performance.now()): void {
    this.list.push({ view, t });
    if (this.list.length > 12) this.list.shift();
  }

  get latest(): BoardView | null {
    return this.list.length ? this.list[this.list.length - 1].view : null;
  }

  frame(now = performance.now()): Frame | null {
    if (this.list.length === 0) return null;
    const rt = now - DELAY_MS;
    let i = this.list.length - 1;
    while (i > 0 && this.list[i - 1].t > rt) i--;
    const b = this.list[i];
    const a = this.list[i - 1];
    if (!a || b.t <= a.t) return { view: b.view, monsters: b.view.monsters };
    const alpha = Math.max(0, Math.min(1, (rt - a.t) / (b.t - a.t)));
    const prev = new Map(a.view.monsters.map((m) => [m.id, m]));
    const monsters = b.view.monsters.map((m) => {
      const p = prev.get(m.id);
      if (!p) return m;
      return { ...m, x: p.x + (m.x - p.x) * alpha, y: p.y + (m.y - p.y) * alpha };
    });
    return { view: b.view, monsters };
  }
}
