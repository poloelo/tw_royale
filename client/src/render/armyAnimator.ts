// Mouvement des armées purement visuel (la simulation n'est pas modifiée) : ressort amorti vers la position
// interpolée (départs et arrêts en douceur, virages arrondis), cap lissé pour orienter la formation.
import type { ArmyView } from '@tdr/shared';
import type { ArmyDisplay } from './shapes';

interface State { x: number; y: number; vx: number; vy: number; heading: number; moving: number; seen: number }

const STIFFNESS = 38;
const DAMPING = 2 * Math.sqrt(STIFFNESS);
const SNAP = 140;

export class ArmyAnimator {
  private states = new Map<number, State>();
  private frame = 0;

  update(armies: ArmyView[], dtMs: number): ArmyDisplay[] {
    const dt = Math.min(0.05, dtMs / 1000);
    this.frame++;
    const out: ArmyDisplay[] = [];
    for (const a of armies) {
      let s = this.states.get(a.id);
      if (!s || Math.hypot(a.x - s.x, a.y - s.y) > SNAP) {
        s = { x: a.x, y: a.y, vx: 0, vy: 0, heading: s?.heading ?? 0, moving: 0, seen: this.frame };
        this.states.set(a.id, s);
      }
      s.seen = this.frame;
      // ressort critique : rattrape la position réelle sans à-coups
      const ax = STIFFNESS * (a.x - s.x) - DAMPING * s.vx;
      const ay = STIFFNESS * (a.y - s.y) - DAMPING * s.vy;
      s.vx += ax * dt;
      s.vy += ay * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      const speed = Math.hypot(s.vx, s.vy);
      const target = speed > 3 ? 1 : 0;
      s.moving += (target - s.moving) * Math.min(1, dt * 4);
      if (speed > 3) {
        const want = Math.atan2(s.vy, s.vx);
        let d = want - s.heading;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        s.heading += d * Math.min(1, dt * 5);
      }
      out.push({ ...a, x: s.x, y: s.y, heading: s.heading, moving: s.moving });
    }
    for (const [id, s] of this.states) if (s.seen !== this.frame) this.states.delete(id);
    return out;
  }
}
