import { CONFIG, type ArmyView, type WagonView, type WorldView } from '@tdr/shared';

const DELAY_MS = (1000 / CONFIG.tickRate) * 1.2;

/** Garde les derniers états reçus et interpole la position des armées. */
export class SnapshotBuffer {
  private list: { view: WorldView; t: number }[] = [];

  push(view: WorldView, t = performance.now()) {
    this.list.push({ view, t });
    if (this.list.length > 8) this.list.shift();
  }

  get latest(): WorldView | null {
    return this.list.length ? this.list[this.list.length - 1].view : null;
  }

  /** Tick affiché (fractionnaire, interpolé comme les armées). */
  tickAt(now = performance.now()): number {
    if (this.list.length === 0) return 0;
    const rt = now - DELAY_MS;
    let i = this.list.length - 1;
    while (i > 0 && this.list[i - 1].t > rt) i--;
    const b = this.list[i], a = this.list[i - 1];
    if (!a || b.t <= a.t) return b.view.tick;
    const k = Math.max(0, Math.min(1, (rt - a.t) / (b.t - a.t)));
    return a.view.tick + (b.view.tick - a.view.tick) * k;
  }

  armies(now = performance.now()): ArmyView[] {
    if (this.list.length === 0) return [];
    const rt = now - DELAY_MS;
    let i = this.list.length - 1;
    while (i > 0 && this.list[i - 1].t > rt) i--;
    const b = this.list[i], a = this.list[i - 1];
    if (!a || b.t <= a.t) return b.view.armies;
    const k = Math.max(0, Math.min(1, (rt - a.t) / (b.t - a.t)));
    const prev = new Map(a.view.armies.map((m) => [m.id, m]));
    return b.view.armies.map((m) => {
      const p = prev.get(m.id);
      return p ? { ...m, x: p.x + (m.x - p.x) * k, y: p.y + (m.y - p.y) * k } : m;
    });
  }

  /** Charrettes de recrues (rework « routes », étape 3), interpolées comme les armées. */
  wagons(now = performance.now()): WagonView[] {
    if (this.list.length === 0) return [];
    const rt = now - DELAY_MS;
    let i = this.list.length - 1;
    while (i > 0 && this.list[i - 1].t > rt) i--;
    const b = this.list[i], a = this.list[i - 1];
    const cur = b.view.wagons ?? [];
    if (!a || b.t <= a.t) return cur;
    const k = Math.max(0, Math.min(1, (rt - a.t) / (b.t - a.t)));
    const prev = new Map((a.view.wagons ?? []).map((m) => [m.id, m]));
    return cur.map((m) => {
      const p = prev.get(m.id);
      return p ? { ...m, x: p.x + (m.x - p.x) * k, y: p.y + (m.y - p.y) * k } : m;
    });
  }
}
