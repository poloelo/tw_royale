// Minimap : terrain, brouillard, points des bâtiments/armées connus, rectangle de caméra.
import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import { CONFIG, type ArmyView, type BuildingView, type PlayerId } from '@tdr/shared';
import type { Camera } from './camera';

export class Minimap {
  readonly root = new Container();
  private dots = new Graphics();
  private frame = new Graphics();
  private fogSprite: Sprite;
  private scale: number;

  constructor(terrain: Texture, fog: Texture, private cam: Camera, politics: Texture, readonly size = 190) {
    this.scale = size / CONFIG.world.size;
    const bg = new Graphics().rect(-3, -3, size + 6, size + 6).fill(0x0d1020).stroke({ width: 1, color: 0x3a4270 });
    const t = new Sprite(terrain);
    t.width = t.height = size;
    this.fogSprite = new Sprite(fog);
    this.fogSprite.width = this.fogSprite.height = size;
    // carte politique aux couleurs des royaumes, plus soutenue que sur la carte principale
    const pol = new Sprite(politics);
    pol.width = pol.height = size * (Math.ceil(CONFIG.world.size / CONFIG.territory.cell) * CONFIG.territory.cell) / CONFIG.world.size;
    // la version unie a une opacité faible (carte principale) : on la renforce pour la minimap
    pol.alpha = 1;
    const polBoost = new Sprite(politics);
    polBoost.width = polBoost.height = pol.width;
    this.root.addChild(bg, t, this.fogSprite, pol, polBoost, this.dots, this.frame);
    this.root.eventMode = 'static';
    this.root.cursor = 'pointer';
    let dragging = false;
    const go = (e: { global: { x: number; y: number } }) => {
      const local = this.root.toLocal(e.global);
      this.cam.centerOn(local.x / this.scale, local.y / this.scale);
    };
    this.root.on('pointerdown', (e) => { dragging = true; go(e); });
    this.root.on('globalpointermove', (e) => { if (dragging) go(e); });
    this.root.on('pointerup', () => (dragging = false));
    this.root.on('pointerupoutside', () => (dragging = false));
  }

  place(x: number, y: number) { this.root.position.set(x, y); }

  contains(sx: number, sy: number) {
    const p = this.root.position;
    return sx >= p.x - 3 && sy >= p.y - 3 && sx <= p.x + this.size + 3 && sy <= p.y + this.size + 3;
  }

  draw(buildings: BuildingView[], armies: ArmyView[], colorOf: (p: PlayerId) => number, showFog: boolean) {
    const s = this.scale;
    this.fogSprite.visible = showFog;
    const g = this.dots;
    g.clear();
    for (const b of buildings) {
      const size = b.kind === 'castle' ? 5 : b.kind === 'village' ? 3.5 : 2;
      g.rect(b.x * s - size / 2, b.y * s - size / 2, size, size).fill(colorOf(b.owner));
    }
    for (const a of armies) g.circle(a.x * s, a.y * s, 2).fill(0xffffff).circle(a.x * s, a.y * s, 1.3).fill(colorOf(a.owner));
    const v = this.cam.view;
    // rectangle de la vue, coupé aux bords de la minimap (la vue peut sortir de la carte)
    const x0 = Math.max(0, v.x * s), y0 = Math.max(0, v.y * s);
    const x1 = Math.min(this.size, (v.x + v.w) * s), y1 = Math.min(this.size, (v.y + v.h) * s);
    this.frame.clear();
    if (x1 > x0 && y1 > y0) this.frame.rect(x0, y0, x1 - x0, y1 - y0).stroke({ width: 1.5, color: 0xffffff });
  }
}
