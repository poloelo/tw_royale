import type { Container } from 'pixi.js';
import { CONFIG, type Vec } from '@tdr/shared';

/** Caméra : déplacement (glisser, clavier), zoom centré sur la souris. On peut dézoomer jusqu'à voir toute la carte
 *  entourée de hors-carte, et le centre de la vue peut aller jusqu'aux bords de la carte (plus une petite marge). */
export class Camera {
  x = CONFIG.world.size / 2;
  y = CONFIG.world.size / 2;
  zoom = 0.2;
  minZoom = 0.12;
  maxZoom = CONFIG.camera.maxZoom;
  w = 800;
  h = 600;

  constructor(private world: Container) {}

  resize(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.minZoom = Math.min(w, h) / CONFIG.world.size * CONFIG.camera.minFit;
    this.apply();
  }

  apply() {
    const size = CONFIG.world.size;
    this.zoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.zoom));
    const pad = CONFIG.camera.edgePadPx / this.zoom;
    this.x = Math.max(-pad, Math.min(size + pad, this.x));
    this.y = Math.max(-pad, Math.min(size + pad, this.y));
    this.world.scale.set(this.zoom);
    this.world.position.set(this.w / 2 - this.x * this.zoom, this.h / 2 - this.y * this.zoom);
  }

  toWorld(sx: number, sy: number): Vec {
    return { x: (sx - this.w / 2) / this.zoom + this.x, y: (sy - this.h / 2) / this.zoom + this.y };
  }

  toScreen(x: number, y: number): Vec {
    return { x: (x - this.x) * this.zoom + this.w / 2, y: (y - this.y) * this.zoom + this.h / 2 };
  }

  /** Le point (coordonnées monde) est-il sur la carte ? */
  onMap(p: Vec) {
    const size = CONFIG.world.size;
    return p.x >= 0 && p.y >= 0 && p.x <= size && p.y <= size;
  }

  panBy(dxScreen: number, dyScreen: number) {
    this.x -= dxScreen / this.zoom;
    this.y -= dyScreen / this.zoom;
    this.apply();
  }

  zoomAt(sx: number, sy: number, factor: number) {
    const before = this.toWorld(sx, sy);
    this.zoom *= factor;
    this.apply();
    const after = this.toWorld(sx, sy);
    this.x += before.x - after.x;
    this.y += before.y - after.y;
    this.apply();
  }

  centerOn(x: number, y: number, zoom?: number) {
    this.x = x;
    this.y = y;
    if (zoom) this.zoom = zoom;
    this.apply();
  }

  /** Rectangle visible en coordonnées monde. */
  get view() {
    const tl = this.toWorld(0, 0), br = this.toWorld(this.w, this.h);
    return { x: tl.x, y: tl.y, w: br.x - tl.x, h: br.y - tl.y };
  }
}
