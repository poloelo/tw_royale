// Brouillard de guerre côté affichage : voile léger d'encre sépia hors de la vision (le terrain reste lisible),
// clair là où l'on voit. Bords doux (dégradés + lissage à l'affichage).
import { Sprite, Texture } from 'pixi.js';
import { CONFIG, type PlayerId, type TerritoryGrid, type VisionCircle } from '@tdr/shared';

/** Résolution du brouillard (pixels de côté). */
const PX = 720;

/** Lavis d'encre irrégulier (bruit de valeur multi-échelle), calculé une fois. */
function inkWash(px: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = px;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(px, px);
  const grid = (n: number) => {
    const g = new Float32Array((n + 1) * (n + 1));
    for (let i = 0; i < g.length; i++) g[i] = Math.random();
    return (x: number, y: number) => {
      const fx = (x / px) * n, fy = (y / px) * n;
      const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
      const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
      const k = j * (n + 1) + i;
      return (g[k] * (1 - su) + g[k + 1] * su) * (1 - sv) + (g[k + n + 1] * (1 - su) + g[k + n + 2] * su) * sv;
    };
  };
  const octaves = [grid(6), grid(17), grid(48), grid(140)];
  for (let y = 0; y < px; y++) {
    for (let x = 0; x < px; x++) {
      const n = octaves[0](x, y) * 0.45 + octaves[1](x, y) * 0.3 + octaves[2](x, y) * 0.17 + octaves[3](x, y) * 0.08;
      const k = (y * px + x) * 4;
      img.data[k] = 46 + n * 26;
      img.data[k + 1] = 36 + n * 20;
      img.data[k + 2] = 28 + n * 14;
      img.data[k + 3] = Math.round((0.8 + n * 0.17) * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export class Fog {
  readonly sprite: Sprite;
  readonly texture: Texture;
  private canvas = document.createElement('canvas');
  private explored = document.createElement('canvas');
  private wash: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private ectx: CanvasRenderingContext2D;
  private scale: number;

  constructor() {
    const px = PX;
    this.scale = px / CONFIG.world.size;
    for (const c of [this.canvas, this.explored]) c.width = c.height = px;
    this.ctx = this.canvas.getContext('2d')!;
    this.ectx = this.explored.getContext('2d')!;
    this.wash = inkWash(px);
    this.texture = Texture.from(this.canvas);
    this.texture.source.scaleMode = 'linear';
    this.sprite = new Sprite(this.texture);
    this.sprite.width = this.sprite.height = CONFIG.world.size;
  }

  /** Masque de son territoire (et de ceux des alliés), tout y est visible. */
  private terrCanvas = document.createElement('canvas');

  private territoryMask(t: TerritoryGrid | null, friend: (p: PlayerId) => boolean): HTMLCanvasElement | null {
    if (!t) return null;
    const c = this.terrCanvas;
    if (c.width !== t.n) { c.width = c.height = t.n; }
    const cx = c.getContext('2d')!, img = cx.createImageData(t.n, t.n);
    const ok = t.ids.map(friend);
    let any = false;
    for (let k = 0; k < t.n * t.n; k++) {
      const o = t.owner[k];
      if (o >= 0 && ok[o]) { img.data[k * 4 + 3] = 255; any = true; }
    }
    cx.putImageData(img, 0, 0);
    return any ? c : null;
  }

  update(circles: VisionCircle[], territory: TerritoryGrid | null = null, friend: (p: PlayerId) => boolean = () => false) {
    const { ctx, ectx, scale } = this;
    const px = this.canvas.width;
    const mask = this.territoryMask(territory, friend);
    const drawMask = (c: CanvasRenderingContext2D) => {
      if (!mask || !territory) return;
      const size = territory.n * territory.cell * scale;
      c.imageSmoothingEnabled = true;
      c.filter = `blur(${Math.max(2, territory.cell * scale * 0.5)}px)`;
      c.drawImage(mask, 0, 0, size, size);
      c.filter = 'none';
    };
    ectx.globalCompositeOperation = 'source-over';
    drawMask(ectx);
    // mémoire de l'exploré : disques aux bords doux
    for (const c of circles) {
      const x = c.x * scale, y = c.y * scale, r = c.r * scale;
      const g = ectx.createRadialGradient(x, y, r * 0.6, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ectx.fillStyle = g;
      ectx.beginPath();
      ectx.arc(x, y, r, 0, Math.PI * 2);
      ectx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, px, px);
    // voile léger : le terrain reste lisible partout, seules les zones vues sont claires
    ctx.globalAlpha = CONFIG.fog.shade / 0.9;
    ctx.drawImage(this.wash, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'destination-out';
    for (const c of circles) {
      const x = c.x * scale, y = c.y * scale, r = c.r * scale;
      const g = ctx.createRadialGradient(x, y, r * 0.62, x, y, r);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(0.7, 'rgba(0,0,0,0.75)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    drawMask(ctx);
    ctx.globalCompositeOperation = 'source-over';
    this.texture.source.update();
  }

  /** Zone déjà explorée ? (pour l'infobulle) */
  explored01(x: number, y: number): boolean {
    const d = this.ectx.getImageData(Math.floor(x * this.scale), Math.floor(y * this.scale), 1, 1).data;
    return d[3] > 40;
  }
}
