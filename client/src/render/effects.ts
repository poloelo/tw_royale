// Effets éphémères en coordonnées monde (combats, tirs, destructions) + textes à l'écran.
import { Container, Graphics, Text } from 'pixi.js';
import type { Camera } from './camera';

type Fx =
  | { k: 'line'; x1: number; y1: number; x2: number; y2: number; color: number }
  | { k: 'ring'; x: number; y: number; r0: number; r1: number; color: number }
  | { k: 'text'; x: number; y: number; obj: Text };

interface Active { fx: Fx; t0: number; dur: number }

export class Effects {
  private list: Active[] = [];

  constructor(private g: Graphics, private texts: Container, private cam: Camera) {}

  line(x1: number, y1: number, x2: number, y2: number, color: number, dur = 200) { this.add({ k: 'line', x1, y1, x2, y2, color }, dur); }
  ring(x: number, y: number, r0: number, r1: number, color: number, dur = 600) { this.add({ k: 'ring', x, y, r0, r1, color }, dur); }

  text(x: number, y: number, text: string, color: number, size = 15, dur = 2200) {
    const obj = new Text({ text, style: { fontFamily: 'system-ui, sans-serif', fontWeight: '800', fontSize: size, fill: color, stroke: { color: 0x000000, width: 4 } } });
    obj.anchor.set(0.5);
    this.texts.addChild(obj);
    this.add({ k: 'text', x, y, obj }, dur);
  }

  private add(fx: Fx, dur: number) { this.list.push({ fx, t0: performance.now(), dur }); }

  draw(now: number) {
    const { g, cam } = this;
    g.clear();
    const z = cam.zoom;
    this.list = this.list.filter((a) => {
      const t = (now - a.t0) / a.dur;
      if (t >= 1) {
        if (a.fx.k === 'text') a.fx.obj.destroy();
        return false;
      }
      const alpha = 1 - t;
      const f = a.fx;
      if (f.k === 'line') g.moveTo(f.x1, f.y1).lineTo(f.x2, f.y2).stroke({ width: 3 / z, color: f.color, alpha });
      else if (f.k === 'ring') g.circle(f.x, f.y, f.r0 + (f.r1 - f.r0) * Math.sqrt(t)).stroke({ width: 4 / z, color: f.color, alpha });
      else {
        const p = cam.toScreen(f.x, f.y);
        f.obj.position.set(p.x, p.y - 30 * t);
        f.obj.alpha = Math.min(1, alpha * 2.5);
      }
      return true;
    });
  }
}
