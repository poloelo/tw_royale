import { Container, Text } from 'pixi.js';

/** Textes à taille fixe à l'écran (nombres des armées, garnisons, noms), réutilisés d'une image à l'autre. */
export class Labels {
  readonly root = new Container();
  private pool: Text[] = [];
  private used = 0;

  begin() { this.used = 0; }

  add(text: string, x: number, y: number, color = 0xffffff, size = 14) {
    let t = this.pool[this.used];
    if (!t) {
      t = new Text({ text, style: { fontFamily: 'system-ui, sans-serif', fontWeight: '800', fontSize: size, fill: color, stroke: { color: 0x22170d, width: 4, join: "round" } } });
      t.anchor.set(0.5);
      this.pool.push(t);
      this.root.addChild(t);
    }
    if (t.text !== text) t.text = text;
    if (t.style.fill !== color) t.style.fill = color;
    if (t.style.fontSize !== size) t.style.fontSize = size;
    t.position.set(Math.round(x), Math.round(y));
    t.visible = true;
    this.used++;
  }

  end() {
    for (let i = this.used; i < this.pool.length; i++) this.pool[i].visible = false;
  }
}
