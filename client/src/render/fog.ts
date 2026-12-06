// Brouillard de guerre côté affichage : sombre partout, atténué là où l'on a déjà vu, clair là où l'on voit.
import { Sprite, Texture } from 'pixi.js';
import { CONFIG, type VisionCircle } from '@tdr/shared';

/** Résolution du brouillard (pixels de côté) ; lissé à l'affichage, donc bords doux. */
const PX = 600;

export class Fog {
  readonly sprite: Sprite;
  readonly texture: Texture;
  private canvas = document.createElement('canvas');
  private explored = document.createElement('canvas');
  private ctx: CanvasRenderingContext2D;
  private ectx: CanvasRenderingContext2D;
  private scale: number;

  constructor() {
    const px = PX;
    this.scale = px / CONFIG.world.size;
    for (const c of [this.canvas, this.explored]) c.width = c.height = px;
    this.ctx = this.canvas.getContext('2d')!;
    this.ectx = this.explored.getContext('2d')!;
    this.texture = Texture.from(this.canvas);
    this.texture.source.scaleMode = 'linear';
    this.sprite = new Sprite(this.texture);
    this.sprite.width = this.sprite.height = CONFIG.world.size;
  }

  update(circles: VisionCircle[]) {
    const { ctx, ectx, scale } = this;
    const px = this.canvas.width;
    ectx.fillStyle = '#fff';
    for (const c of circles) {
      ectx.beginPath();
      ectx.arc(c.x * scale, c.y * scale, c.r * scale, 0, Math.PI * 2);
      ectx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, px, px);
    ctx.fillStyle = 'rgba(6,8,16,0.93)';
    ctx.fillRect(0, 0, px, px);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.globalAlpha = 0.5;
    ctx.drawImage(this.explored, 0, 0);
    ctx.globalAlpha = 1;
    for (const c of circles) {
      const x = c.x * scale, y = c.y * scale, r = c.r * scale;
      const g = ctx.createRadialGradient(x, y, r * 0.75, x, y, r);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    this.texture.source.update();
  }

  /** Zone déjà explorée ? (pour l'infobulle) */
  explored01(x: number, y: number): boolean {
    const d = this.ectx.getImageData(Math.floor(x * this.scale), Math.floor(y * this.scale), 1, 1).data;
    return d[3] > 0;
  }
}
