// Effets visuels éphémères déclenchés par les événements de simulation.
import { Container, Graphics, Text } from 'pixi.js';

type Fx =
  | { k: 'line'; x1: number; y1: number; x2: number; y2: number; color: number; width: number }
  | { k: 'ring'; x: number; y: number; r0: number; r1: number; color: number; fill: boolean }
  | { k: 'bolt'; x1: number; y1: number; x2: number; y2: number }
  | { k: 'flash'; color: number }
  | { k: 'text'; x: number; y: number; obj: Text; rise: number };

interface Active { fx: Fx; t0: number; dur: number }

/** Convertisseur coordonnées monde → pixels, fourni par le renderer. */
export interface Projector {
  px(x: number): number;
  py(y: number): number;
  readonly cell: number;
  readonly bounds: { x: number; y: number; w: number; h: number };
}

export class Effects {
  private list: Active[] = [];

  constructor(private g: Graphics, private texts: Container, private proj: Projector) {}

  line(x1: number, y1: number, x2: number, y2: number, color: number, width: number, dur = 120) {
    this.add({ k: 'line', x1, y1, x2, y2, color, width }, dur);
  }

  ring(x: number, y: number, r0: number, r1: number, color: number, dur = 300, fill = false) {
    this.add({ k: 'ring', x, y, r0, r1, color, fill }, dur);
  }

  bolt(x1: number, y1: number, x2: number, y2: number) {
    this.add({ k: 'bolt', x1, y1, x2, y2 }, 450);
  }

  flash(color: number, dur = 500) {
    this.add({ k: 'flash', color }, dur);
  }

  text(x: number, y: number, text: string, color: number, size = 0.4, dur = 1000, rise = 0.8) {
    const obj = new Text({ text, style: { fontFamily: 'system-ui, sans-serif', fontWeight: '800', fontSize: Math.round(this.proj.cell * size), fill: color, stroke: { color: 0x000000, width: 4 } } });
    obj.anchor.set(0.5);
    this.texts.addChild(obj);
    this.add({ k: 'text', x, y, obj, rise }, dur);
  }

  private add(fx: Fx, dur: number) {
    this.list.push({ fx, t0: performance.now(), dur });
  }

  draw(now: number) {
    const { g, proj } = this;
    const c = proj.cell;
    g.clear();
    this.list = this.list.filter((a) => {
      const t = (now - a.t0) / a.dur;
      if (t >= 1) {
        if (a.fx.k === 'text') a.fx.obj.destroy();
        return false;
      }
      const alpha = 1 - t;
      const f = a.fx;
      switch (f.k) {
        case 'line':
          g.moveTo(proj.px(f.x1), proj.py(f.y1)).lineTo(proj.px(f.x2), proj.py(f.y2)).stroke({ width: f.width * c, color: f.color, alpha, cap: 'round' });
          break;
        case 'ring': {
          const r = (f.r0 + (f.r1 - f.r0) * Math.sqrt(t)) * c;
          if (f.fill) g.circle(proj.px(f.x), proj.py(f.y), r).fill({ color: f.color, alpha: alpha * 0.35 });
          g.circle(proj.px(f.x), proj.py(f.y), r).stroke({ width: c * 0.06, color: f.color, alpha });
          break;
        }
        case 'bolt': {
          const n = 6;
          g.moveTo(proj.px(f.x1), proj.py(f.y1));
          for (let i = 1; i <= n; i++) {
            const k = i / n;
            const j = i < n ? (i % 2 ? 0.18 : -0.18) : 0;
            const dx = f.x2 - f.x1, dy = f.y2 - f.y1;
            const len = Math.hypot(dx, dy) || 1;
            g.lineTo(proj.px(f.x1 + dx * k - (dy / len) * j), proj.py(f.y1 + dy * k + (dx / len) * j));
          }
          g.stroke({ width: c * 0.07, color: 0xf5e050, alpha });
          break;
        }
        case 'flash': {
          const b = proj.bounds;
          g.rect(b.x, b.y, b.w, b.h).stroke({ width: c * 0.25, color: f.color, alpha: alpha * 0.8 });
          break;
        }
        case 'text':
          f.obj.position.set(proj.px(f.x), proj.py(f.y - f.rise * t));
          f.obj.alpha = Math.min(1, alpha * 2);
          break;
      }
      return true;
    });
  }
}
