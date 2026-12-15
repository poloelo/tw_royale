// Effets éphémères en coordonnées monde (combats, tirs, destructions) + textes à l'écran.
import { Container, Graphics, Text } from 'pixi.js';
import type { Camera } from './camera';

type Fx =
  | { k: 'line'; x1: number; y1: number; x2: number; y2: number; color: number }
  | { k: 'ring'; x: number; y: number; r0: number; r1: number; color: number }
  | { k: 'text'; x: number; y: number; obj: Text; minZoom: number }
  | { k: 'file'; x1: number; y1: number; to: () => { x: number; y: number } | null; n: number; color: number }
  | { k: 'banner'; x1: number; y1: number; x2: number; y2: number; color: number };

interface Active { fx: Fx; t0: number; dur: number }

export class Effects {
  private list: Active[] = [];

  constructor(private g: Graphics, private texts: Container, private cam: Camera) {}

  line(x1: number, y1: number, x2: number, y2: number, color: number, dur = 200) { this.add({ k: 'line', x1, y1, x2, y2, color }, dur); }
  ring(x: number, y: number, r0: number, r1: number, color: number, dur = 600) { this.add({ k: 'ring', x, y, r0, r1, color }, dur); }
  /** Hommes qui sortent en file du château (x1, y1) jusqu'à l'armée (position suivie) : effet visuel seulement. */
  file(x1: number, y1: number, to: () => { x: number; y: number } | null, n: number, color: number, dur = 2200) { this.add({ k: 'file', x1, y1, to, n, color }, dur); }

  /** Bannière qui rentre à son fort ou château après une fusion (rework « routes », `routes.merge`) : elle vole en arc
   *  de l'armée fusionnée jusqu'à son mât. */
  banner(x1: number, y1: number, x2: number, y2: number, color: number, dur = 1600) { this.add({ k: 'banner', x1, y1, x2, y2, color }, dur); }

  /** `minZoom` : caché tant que la carte est vue de plus loin. */
  text(x: number, y: number, text: string, color: number, size = 15, dur = 2200, minZoom = 0) {
    const obj = new Text({ text, style: { fontFamily: 'system-ui, sans-serif', fontWeight: '800', fontSize: size, fill: color, stroke: { color: 0x000000, width: 4 } } });
    obj.anchor.set(0.5);
    this.texts.addChild(obj);
    this.add({ k: 'text', x, y, obj, minZoom }, dur);
  }

  private add(fx: Fx, dur: number) { this.list.push({ fx, t0: performance.now(), dur }); }

  draw(now: number) {
    const { g, cam } = this;
    g.clear();
    const z = cam.zoom;
    // textes déjà posés à cette image (écran) : un nouveau qui en chevaucherait un remonte d'une ligne
    const placed: { x0: number; x1: number; y0: number; y1: number }[] = [];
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
      else if (f.k === 'file') {
        const p = f.to();
        if (p) {
          // la file relie le château à l'armée et se vide depuis le château : les derniers hommes la rejoignent
          const dots = Math.min(16, Math.max(4, Math.round(Math.sqrt(f.n) * 1.6)));
          for (let q = 0; q < dots; q++) {
            const s = (q + 0.5) / dots;
            if (s < t) continue;
            g.circle(f.x1 + (p.x - f.x1) * s, f.y1 + (p.y - f.y1) * s, Math.max(4, 3 / z)).fill({ color: f.color }).stroke({ width: Math.max(1, 1 / z), color: 0x1a140e, alpha: 0.8 });
          }
        }
      } else if (f.k === 'banner') {
        // ease in-out, arc au-dessus du trajet ; la bannière ne s'efface qu'à la fin
        const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
        const d = Math.hypot(f.x2 - f.x1, f.y2 - f.y1);
        const x = f.x1 + (f.x2 - f.x1) * e, y = f.y1 + (f.y2 - f.y1) * e - Math.sin(Math.PI * e) * Math.min(120, d * 0.25);
        const u = 1 / z, a2 = Math.min(1, (1 - t) * 4), h = 22 * u, wv = Math.sin(now / 90) * 2 * u;
        g.moveTo(x, y).lineTo(x, y - h).stroke({ width: 2 * u, color: 0x1a140e, alpha: a2 });
        g.poly([x, y - h, x + 14 * u, y - h + 4 * u + wv, x, y - h + 9 * u]).fill({ color: f.color, alpha: a2 }).stroke({ width: 1 * u, color: 0x1a140e, alpha: a2 });
      } else {
        const p = cam.toScreen(f.x, f.y);
        f.obj.visible = z >= f.minZoom;
        let y = p.y - 30 * t;
        if (f.obj.visible) {
          const hw = f.obj.width / 2, hh = f.obj.height / 2;
          for (let k = 0; k < 8 && placed.some((o) => p.x - hw < o.x1 && p.x + hw > o.x0 && y - hh < o.y1 && y + hh > o.y0); k++) y -= 2 * hh + 2;
          placed.push({ x0: p.x - hw, x1: p.x + hw, y0: y - hh, y1: y + hh });
        }
        f.obj.position.set(p.x, y);
        f.obj.alpha = Math.min(1, alpha * 2.5);
      }
      return true;
    });
  }
}
