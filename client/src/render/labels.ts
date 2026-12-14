import { Container, Graphics, Text } from 'pixi.js';
import { INK_COLOR, NEUTRAL_COLOR, PARCHMENT_COLOR } from '@tdr/shared';

/** Pointe de l'écusson sous le texte, en part de la hauteur de l'étiquette. */
export const SHIELD_TIP = 0.55;
/** Encre et vélin des cartouches de garnison : ceux de la carte. */
const INK = INK_COLOR;
const VELLUM = PARCHMENT_COLOR;
/** Marque du traître : vélin noirci, chiffre gris. */
const TRAITOR = 0x2b2420;
const TRAITOR_TEXT = 0xa59a8a;

/** Une étiquette demandée pour cette image (coordonnées écran). */
interface Req {
  text: string;
  x: number;
  y: number;
  color: number;
  size: number;
  /** Plus c'est haut, plus elle est prioritaire en cas de chevauchement. */
  priority: number;
  /** Fond (garnisons, armées, repères) : couleur, ou null pour un simple texte détouré. */
  badge: number | null;
  /** Forme du fond : pastille (repères : siège, chantier…), écusson (garnison d'une ville libre) ou bannière (armées). */
  shape: LabelShape;
}

/** `traitor` : phylactère noirci, chiffre gris (garnison d'un royaume qui porte la marque du traître). */
export type LabelShape = 'pill' | 'shield' | 'banner' | 'traitor';

export type Box = { x0: number; y0: number; x1: number; y1: number };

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
  /** Boîtes posées à la dernière image (les noms de royaume les évitent). */
  placed: Box[] = [];

  constructor() {
    this.root.addChild(this.badges, this.texts);
  }

  begin() { this.reqs.length = 0; }

  add(text: string, x: number, y: number, color = 0xffffff, size = 14, priority = 0, badge: number | null = null, shape: LabelShape = 'pill') {
    this.reqs.push({ text, x, y, color, size, priority, badge, shape });
  }

  end() {
    const reqs = this.reqs.sort((a, b) => b.priority - a.priority);
    const placed: Box[] = (this.placed = []);
    const g = this.badges;
    g.clear();
    let used = 0;
    for (const r of reqs) {
      const w = r.text.length * r.size * 0.58 + (r.badge !== null ? (r.shape === 'banner' ? 16 : r.shape === 'shield' ? 12 : 8) : 4);
      const h = r.size + (r.badge !== null ? 4 : 0);
      // écusson : sa pointe descend sous le texte (comptée dans l'anti-chevauchement)
      const tip = r.badge !== null && r.shape === 'shield' ? Math.round(h * SHIELD_TIP) : 0;
      const box = { x0: r.x - w / 2, y0: r.y - h / 2, x1: r.x + w / 2, y1: r.y + h / 2 + tip };
      if (!this.showAll && placed.some((p) => box.x0 < p.x1 && box.x1 > p.x0 && box.y0 < p.y1 && box.y1 > p.y0)) continue;
      placed.push(box);
      if (r.badge !== null && r.shape === 'banner') {
        // bannière : hampe à gauche, drapeau à queue d'aronde
        const { x0, y0, x1, y1 } = box, ym = (y0 + y1) / 2;
        g.moveTo(x0, y0 - 2).lineTo(x0, y1 + 7).stroke({ width: 2, color: 0x22170d, alpha: 0.95 });
        g.poly([x0, y0, x1 + 4, y0, x1 - 3, ym, x1 + 4, y1, x0, y1]).fill({ color: r.badge, alpha: 0.92 }).stroke({ width: 1.5, color: 0x22170d, alpha: 0.9 });
      } else if (r.badge !== null && r.shape === 'shield') {
        // écusson : bord supérieur droit, flancs droits, pointe en bas ; ni hampe ni queue d'aronde
        const { x0, y0, x1 } = box, yb = r.y + h / 2, xm = (x0 + x1) / 2;
        g.moveTo(x0, y0).lineTo(x1, y0).lineTo(x1, yb).quadraticCurveTo(x1, yb + tip * 0.75, xm, yb + tip)
          .quadraticCurveTo(x0, yb + tip * 0.75, x0, yb).closePath()
          .fill({ color: VELLUM, alpha: 0.96 }).stroke({ width: 1, color: INK, alpha: 0.9 });
      } else if (r.badge !== null) {
        // phylactère : banderole de vélin aux bouts fendus, bordée de la couleur du maître, chiffre à l'encre
        const { x0, y0, x1, y1 } = box, ym = (y0 + y1) / 2, k = h * 0.32;
        const ribbon = [x0 - k, y0, x1 + k, y0, x1, ym, x1 + k, y1, x0 - k, y1, x0, ym];
        g.poly(ribbon).fill({ color: r.shape === 'traitor' ? TRAITOR : VELLUM, alpha: 0.97 }).stroke({ width: 2.2, color: r.badge, alpha: 1, join: 'round' });
        g.poly(ribbon).stroke({ width: 0.8, color: INK, alpha: 0.9, join: 'round' });
      }
      let t = this.pool[used];
      if (!t) {
        t = new Text({ text: r.text, style: { fontFamily: 'system-ui, sans-serif', fontWeight: '800', fontSize: r.size, fill: r.color, stroke: { color: 0x22170d, width: 4, join: 'round' } } });
        t.anchor.set(0.5);
        this.pool.push(t);
        this.texts.addChild(t);
      }
      if (t.text !== r.text) t.text = r.text;
      // sur vélin, le chiffre est à l'encre (gris s'il n'est qu'un souvenir)
      const onVellum = r.badge !== null && r.shape !== 'banner';
      const fill = r.shape === 'traitor' && r.badge !== null ? TRAITOR_TEXT : onVellum ? (r.color === 0xffffff ? INK : NEUTRAL_COLOR) : r.color;
      if (t.style.fill !== fill) t.style.fill = fill;
      if (t.style.fontSize !== r.size) t.style.fontSize = r.size;
      const sw = r.badge !== null ? (r.shape === 'banner' ? 2.5 : 0) : 4;
      if ((t.style.stroke as { width: number }).width !== sw) t.style.stroke = { color: 0x22170d, width: sw, join: 'round' };
      t.position.set(Math.round(r.shape === 'banner' && r.badge !== null ? r.x - 2 : r.x), Math.round(r.y));
      t.visible = true;
      used++;
    }
    for (let i = used; i < this.pool.length; i++) this.pool[i].visible = false;
  }
}
