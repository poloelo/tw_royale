import { CONFIG, type ArmyView, type WagonView, type WorldView } from '@tdr/shared';

interface Snap { view: WorldView; t: number }

/**
 * Garde les derniers états reçus et interpole la position des armées et des charrettes.
 *
 * Les vues arrivent irrégulièrement (une minuterie de 50 ms pour des ticks de 100 ms : tantôt 1 tick, tantôt 2, avec
 * des écarts de 50 à 150 ms). Interpoler sur l'heure d'arrivée faisait varier la vitesse affichée du simple au triple
 * selon le battement de ces deux rythmes : les armées semblaient buter toutes les 2 à 3 s. On interpole donc sur le
 * tick : une horloge lissée (`CONFIG.interp`) avance au rythme mesuré des ticks et l'on affiche l'état à ce tick-là.
 */
export class SnapshotBuffer {
  private list: Snap[] = [];
  /** Tick affiché (fractionnaire) et heure de sa dernière mise à jour. */
  private clock = NaN;
  private clockAt = 0;

  push(view: WorldView, t = performance.now()) {
    // une vue sans tick nouveau (observation changée pendant la pause) remplace la dernière
    const last = this.list[this.list.length - 1];
    if (last && view.tick <= last.view.tick) { this.list[this.list.length - 1] = { view, t: last.t }; return; }
    this.list.push({ view, t });
    if (this.list.length > Math.max(2, CONFIG.interp.rateWindow)) this.list.shift();
  }

  get latest(): WorldView | null {
    return this.list.length ? this.list[this.list.length - 1].view : null;
  }

  /** Ticks par milliseconde, mesurés sur les dernières vues (vitesse ×1, ×4, pause). */
  private rate(): number {
    const a = this.list[0], b = this.list[this.list.length - 1];
    return b.t > a.t ? (b.view.tick - a.view.tick) / (b.t - a.t) : 0;
  }

  /** Tick affiché à l'heure `now` (fractionnaire). Idempotent pour une même heure. */
  tickAt(now = performance.now()): number {
    if (this.list.length === 0) return 0;
    const I = CONFIG.interp, last = this.list[this.list.length - 1], rate = this.rate();
    // là où l'horloge devrait être : la dernière vue, prolongée au rythme mesuré, moins le retard voulu
    const target = Math.min(last.view.tick, last.view.tick - I.delayTicks + (now - last.t) * rate);
    if (!Number.isFinite(this.clock) || Math.abs(target - this.clock) > I.snapTicks) { this.clock = target; this.clockAt = now; return this.clock; }
    const dt = Math.max(0, now - this.clockAt);
    if (dt > 0) {
      // avance au rythme mesuré, puis rattrape une part de l'écart : pas de saut, pas d'à-coup
      this.clock += dt * rate;
      this.clock += (target - this.clock) * Math.min(1, dt / (I.correctSeconds * 1000));
      this.clock = Math.min(this.clock, last.view.tick);
      this.clockAt = now;
    }
    return this.clock;
  }

  /** Les deux vues qui encadrent le tick affiché, et la part de chemin entre elles. */
  private around(now: number): { a: Snap | undefined; b: Snap; k: number } {
    const tick = this.tickAt(now);
    let i = this.list.length - 1;
    while (i > 0 && this.list[i - 1].view.tick >= tick) i--;
    const b = this.list[i], a = this.list[i - 1];
    if (!a || b.view.tick <= a.view.tick) return { a: undefined, b, k: 1 };
    return { a, b, k: Math.max(0, Math.min(1, (tick - a.view.tick) / (b.view.tick - a.view.tick))) };
  }

  armies(now = performance.now()): ArmyView[] {
    if (this.list.length === 0) return [];
    const { a, b, k } = this.around(now);
    if (!a) return b.view.armies;
    const prev = new Map(a.view.armies.map((m) => [m.id, m]));
    return b.view.armies.map((m) => {
      const p = prev.get(m.id);
      return p ? { ...m, x: p.x + (m.x - p.x) * k, y: p.y + (m.y - p.y) * k } : m;
    });
  }

  /** Charrettes de recrues (rework « routes », étape 3), interpolées comme les armées. */
  wagons(now = performance.now()): WagonView[] {
    if (this.list.length === 0) return [];
    const { a, b, k } = this.around(now);
    const cur = b.view.wagons ?? [];
    if (!a) return cur;
    const prev = new Map((a.view.wagons ?? []).map((m) => [m.id, m]));
    return cur.map((m) => {
      const p = prev.get(m.id);
      return p ? { ...m, x: p.x + (m.x - p.x) * k, y: p.y + (m.y - p.y) * k } : m;
    });
  }
}
