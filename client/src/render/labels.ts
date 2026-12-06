import { Container, Graphics, Text } from 'pixi.js';

/** Une étiquette demandée pour cette image (coordonnées écran). */
interface Req {
  text: string;
  x: number;
  y: number;
  color: number;
  size: number;
  /** Plus c'est haut, plus elle est prioritaire en cas de chevauchement. */
  priority: number;
  /** Pastille de fond (garnisons) : couleur, ou null pour un simple texte détouré. */
  badge: number | null;
}

/**
 * Textes à taille fixe à l'écran (nombres des armées, garnisons, noms), réutilisés d'une image à l'autre.
 * Anti-chevauchement : les étiquettes sont placées par priorité décroissante, celles qui recouvriraient
 * une étiquette déjà posée sont masquées (sauf `showAll`).
 */
export class Labels {
  readonly root = new Container();
  private badges = new Graphics();
  private texts = new Container();
  private pool: Text[] = [];
  private reqs: Req[] = [];
  showAll = false;

  constructor() {
    this.root.addChild(this.badges, this.texts);
  }

  begin() { this.reqs.length = 0; }

  add(text: string, x: number, y: number, color = 0xffffff, size = 14, priority = 0, badge: number | null = null) {
    this.reqs.push({ text, x, y, color, size, priority, badge });
  }

  end() {
    const reqs = this.reqs.sort((a, b) => b.priority - a.priority);
    const placed: { x0: number; y0: number; x1: number; y1: number }[] = [];
    const g = this.badges;
    g.clear();
    let used = 0;
    for (const r of reqs) {
      const w = r.text.length * r.size * 0.58 + (r.badge !== null ? 10 : 4);
      const h = r.size + (r.badge !== null ? 4 : 0);
      const box = { x0: r.x - w / 2, y0: r.y - h / 2, x1: r.x + w / 2, y1: r.y + h / 2 };
      if (!this.showAll && placed.some((p) => box.x0 < p.x1 && box.x1 > p.x0 && box.y0 < p.y1 && box.y1 > p.y0)) continue;
      placed.push(box);
      if (r.badge !== null) {
        g.roundRect(box.x0, box.y0, w, h, h / 2).fill({ color: r.badge, alpha: 0.88 }).stroke({ width: 1.5, color: 0x22170d, alpha: 0.9 });
      }
      let t = this.pool[used];
      if (!t) {
        t = new Text({ text: r.text, style: { fontFamily: 'system-ui, sans-serif', fontWeight: '800', fontSize: r.size, fill: r.color, stroke: { color: 0x22170d, width: 4, join: 'round' } } });
        t.anchor.set(0.5);
        this.pool.push(t);
        this.texts.addChild(t);
      }
      if (t.text !== r.text) t.text = r.text;
      if (t.style.fill !== r.color) t.style.fill = r.color;
      if (t.style.fontSize !== r.size) t.style.fontSize = r.size;
      const sw = r.badge !== null ? 2.5 : 4;
      if ((t.style.stroke as { width: number }).width !== sw) t.style.stroke = { color: 0x22170d, width: sw, join: 'round' };
      t.position.set(Math.round(r.x), Math.round(r.y));
      t.visible = true;
      used++;
    }
    for (let i = used; i < this.pool.length; i++) this.pool[i].visible = false;
  }
}
