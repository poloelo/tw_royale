// Rendu de la carte : terrain, bâtiments, armées, trajets, brouillard, aperçu de construction.
import { AlphaFilter, Container, Graphics, Sprite, Texture } from 'pixi.js';
import {
  CONFIG, type ArmyView, type BuildingView, type PlayerId, type Vec, type WorldView,
} from '@tdr/shared';
import type { UiState } from '../ui/state';
import type { Camera } from './camera';
import { Effects } from './effects';
import { Fog } from './fog';
import { Labels } from './labels';
import { darken, drawArmy, drawBuilding, hpBar } from './shapes';

export interface Scene {
  view: WorldView;
  armies: ArmyView[];
  ghosts: BuildingView[];
  me: PlayerId;
  colorOf(p: PlayerId): number;
  nameOf(p: PlayerId): string;
  /** Résultat de la vérification de l'aperçu de construction (null = ok). */
  previewError: string | null;
  previewPos: Vec | null;
}

export class WorldRenderer {
  readonly world = new Container();
  readonly labels = new Labels();
  readonly fog = new Fog();
  readonly effects: Effects;
  readonly terrainTexture: Texture;
  private zone = new Graphics();
  private ghostsG = new Graphics();
  private buildingsG = new Graphics();
  private armiesG = new Graphics();
  private pathsG = new Graphics();
  private fxG = new Graphics();
  private previewG = new Graphics();
  private fxTexts = new Container();

  constructor(terrainCanvas: HTMLCanvasElement, private cam: Camera) {
    this.terrainTexture = Texture.from(terrainCanvas);
    this.terrainTexture.source.scaleMode = 'linear';
    const terrain = new Sprite(this.terrainTexture);
    terrain.width = terrain.height = CONFIG.world.size;
    this.zone.filters = [new AlphaFilter({ alpha: 0.16 })];
    this.world.addChild(terrain, this.zone, this.ghostsG, this.buildingsG, this.pathsG, this.armiesG, this.fxG, this.fog.sprite, this.previewG);
    this.effects = new Effects(this.fxG, this.fxTexts, cam);
    this.labels.root.addChild(this.fxTexts);
  }

  render(s: Scene, ui: UiState, now: number) {
    const z = this.cam.zoom;
    const { view } = s;
    this.fog.sprite.visible = view.phase !== 'placement' && view.me.alive;
    this.drawZone(s, ui);

    this.ghostsG.clear();
    for (const b of s.ghosts) drawBuilding(this.ghostsG, b, darken(s.colorOf(b.owner), 0.75), 0.45);

    const g = this.buildingsG;
    g.clear();
    const sel = ui.selected;
    for (const b of view.buildings) {
      drawBuilding(g, b, s.colorOf(b.owner));
      if (b.kind !== 'wall' && b.hp < b.maxHp) hpBar(g, b.x, b.y - b.r - 12 / z, Math.max(b.r * 1.6, 30), b.hp / b.maxHp, z);
      const selected = sel?.t === 'building' && sel.id === b.id;
      if (selected) {
        if (b.kind === 'wall') g.moveTo(b.x, b.y).lineTo(b.x2, b.y2).stroke({ width: CONFIG.wall.thickness + 10, color: 0xffffff, alpha: 0.35, cap: 'round' });
        else g.circle(b.x, b.y, b.r + 8).stroke({ width: 3 / z, color: 0xffffff });
      }
      if (b.kind === 'tower' && (selected || this.hovered(ui, b))) {
        g.circle(b.x, b.y, CONFIG.tower.range).fill({ color: 0xff5050, alpha: 0.06 }).stroke({ width: 2 / z, color: 0xff7070, alpha: 0.7 });
      }
    }

    const ag = this.armiesG;
    ag.clear();
    for (const a of s.armies) {
      drawArmy(ag, a, s.colorOf(a.owner));
      if (sel?.t === 'army' && sel.id === a.id) ag.circle(a.x, a.y, a.r + 6).stroke({ width: 3 / z, color: 0xffffff });
      if (a.sieging !== null) ag.circle(a.x, a.y, a.r + 4 + 3 * Math.sin(now / 90)).stroke({ width: 3 / z, color: 0xff3030, alpha: 0.9 });
    }

    this.drawPaths(s, ui);
    this.effects.draw(now);
    this.drawPreview(s, ui);
    this.drawLabels(s);
  }

  private hovered(ui: UiState, b: BuildingView) {
    return !!ui.hover && Math.hypot(ui.hover.x - b.x, ui.hover.y - b.y) <= b.r + 6;
  }

  private drawZone(s: Scene, ui: UiState) {
    const g = this.zone;
    g.clear();
    if (ui.tool.type !== 'build') return;
    if (ui.tool.kind === 'castle') {
      // pendant le placement : les zones interdites autour des autres châteaux
      for (const b of s.view.buildings) {
        if (b.kind === 'castle' && b.owner !== s.me) g.circle(b.x, b.y, CONFIG.placement.minCastleDistance).fill(0xff3030);
      }
      return;
    }
    for (const b of s.view.buildings) {
      const r = CONFIG.buildings[b.kind].buildRadius;
      if (b.owner === s.me && r > 0) g.circle(b.x, b.y, r).fill(0xffffff);
    }
  }

  private drawPaths(s: Scene, ui: UiState) {
    const g = this.pathsG;
    const z = this.cam.zoom;
    g.clear();
    const polyline = (pts: Vec[], color: number, alpha: number, dashed: boolean) => {
      if (pts.length < 2) return;
      if (!dashed) {
        g.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
        g.stroke({ width: 3 / z, color, alpha, join: 'round' });
      } else {
        const dash = 14 / z;
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1], b = pts[i];
          const len = Math.hypot(b.x - a.x, b.y - a.y);
          for (let d = 0; d < len; d += dash * 2) {
            const e = Math.min(len, d + dash);
            g.moveTo(a.x + ((b.x - a.x) * d) / len, a.y + ((b.y - a.y) * d) / len).lineTo(a.x + ((b.x - a.x) * e) / len, a.y + ((b.y - a.y) * e) / len);
          }
        }
        g.stroke({ width: 3 / z, color, alpha });
      }
      const end = pts[pts.length - 1];
      g.circle(end.x, end.y, 6 / z).fill({ color, alpha });
    };
    // trajets en cours de mes armées (fins), celui de l'armée sélectionnée en évidence
    for (const a of s.armies) {
      if (a.owner !== s.me || !a.path || a.path.length === 0) continue;
      const selected = ui.selected?.t === 'army' && ui.selected.id === a.id;
      polyline([{ x: a.x, y: a.y }, ...a.path], 0xffffff, selected ? 0.8 : 0.25, false);
    }
    if (ui.plannedPath) polyline(ui.plannedPath, 0xfff2a0, 0.9, true);
  }

  private drawPreview(s: Scene, ui: UiState) {
    const g = this.previewG;
    const z = this.cam.zoom;
    g.clear();
    if (ui.tool.type !== 'build' || !s.previewPos) return;
    const kind = ui.tool.kind;
    const ok = s.previewError === null;
    const color = ok ? 0x5bd17a : 0xff4d4d;
    const p = s.previewPos;
    if (kind === 'wall') {
      if (!ui.wallStart) {
        g.circle(p.x, p.y, 8).fill({ color, alpha: 0.8 });
        return;
      }
      const fake: BuildingView = { id: -1, owner: s.me, kind, x: ui.wallStart.x, y: ui.wallStart.y, x2: p.x, y2: p.y, r: 0, hp: 1, maxHp: 1, level: 0, garrison: 0, gate: false, income: 0 };
      drawBuilding(g, fake, s.colorOf(s.me), 0.6);
      g.moveTo(fake.x, fake.y).lineTo(p.x, p.y).stroke({ width: 4 / z, color, alpha: 0.9 });
      return;
    }
    const fake: BuildingView = { id: -1, owner: s.me, kind, x: p.x, y: p.y, x2: p.x, y2: p.y, r: CONFIG.buildings[kind].radius, hp: 1, maxHp: 1, level: 0, garrison: 0, gate: false, income: 0 };
    drawBuilding(g, fake, s.colorOf(s.me), 0.65);
    g.circle(p.x, p.y, fake.r + 6).stroke({ width: 3 / z, color });
    const br = CONFIG.buildings[kind].buildRadius;
    if (br > 0) g.circle(p.x, p.y, br).stroke({ width: 2 / z, color: 0xffffff, alpha: 0.5 });
    if (kind === 'tower') g.circle(p.x, p.y, CONFIG.tower.range).stroke({ width: 2 / z, color: 0xff7070, alpha: 0.6 });
  }

  private drawLabels(s: Scene) {
    const L = this.labels;
    const cam = this.cam;
    const v = cam.view;
    const inView = (x: number, y: number) => x > v.x - 50 && y > v.y - 50 && x < v.x + v.w + 50 && y < v.y + v.h + 50;
    L.begin();
    for (const b of s.view.buildings) {
      if ((b.kind !== 'castle' && b.kind !== 'village') || !inView(b.x, b.y)) continue;
      const p = cam.toScreen(b.x, b.y);
      L.add(String(b.garrison), p.x, p.y + b.r * cam.zoom + 12, 0xffffff, 14);
      if (b.kind === 'castle' && cam.zoom > 0.25) L.add(s.nameOf(b.owner), p.x, p.y - b.r * cam.zoom - 22, s.colorOf(b.owner), 13);
    }
    for (const a of s.armies) {
      if (!inView(a.x, a.y)) continue;
      const p = cam.toScreen(a.x, a.y);
      L.add(String(a.count), p.x, p.y - a.r * cam.zoom - 10, a.owner === s.me ? 0xffffff : s.colorOf(a.owner), 15);
    }
    L.end();
  }
}
