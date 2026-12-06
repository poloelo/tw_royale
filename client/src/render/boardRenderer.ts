// Rendu PixiJS du plateau du joueur.
import { Container, Graphics } from 'pixi.js';
import {
  CONFIG, GRID_COLS, GRID_ROWS, MONSTER_DEFS, PATH_LENGTH, PATH_WAYPOINTS, POWER_DEFS, TURRET_DEFS,
  isBuildable, isPathCell, pathPos, type BoardView, type SimEvent, type TurretView,
} from '@tdr/shared';
import type { UiState } from '../ui/state';
import { Effects, type Projector } from './effects';
import type { Frame } from './interp';
import { drawBolt, drawMonster, drawTurret } from './shapes';

/** Marge (en cases) autour de la grille pour l'entrée et la sortie. */
const MARGIN_X = 1.2;
const MARGIN_Y = 0.4;

export class BoardRenderer implements Projector {
  readonly root = new Container();
  private bg = new Graphics();
  private zonesG = new Graphics();
  private turretsG = new Graphics();
  private monstersG = new Graphics();
  private fxG = new Graphics();
  private overlayG = new Graphics();
  private texts = new Container();
  private aims = new Map<number, number>();
  readonly effects: Effects;
  cell = 40;
  ox = 0;
  oy = 0;

  constructor() {
    this.root.addChild(this.bg, this.zonesG, this.turretsG, this.monstersG, this.fxG, this.overlayG, this.texts);
    this.effects = new Effects(this.fxG, this.texts, this);
  }

  get bounds() {
    return { x: this.ox, y: this.oy, w: GRID_COLS * this.cell, h: GRID_ROWS * this.cell };
  }

  px(x: number) { return this.ox + x * this.cell; }
  py(y: number) { return this.oy + y * this.cell; }

  toWorld(sx: number, sy: number): { x: number; y: number } {
    return { x: (sx - this.ox) / this.cell, y: (sy - this.oy) / this.cell };
  }

  /** Place le plateau dans le rectangle donné (pixels). */
  layout(x: number, y: number, w: number, h: number) {
    this.cell = Math.floor(Math.min(w / (GRID_COLS + 2 * MARGIN_X), h / (GRID_ROWS + 2 * MARGIN_Y)));
    this.ox = Math.round(x + (w - GRID_COLS * this.cell) / 2);
    this.oy = Math.round(y + (h - GRID_ROWS * this.cell) / 2);
    this.drawBackground();
  }

  private drawBackground() {
    const g = this.bg;
    const c = this.cell;
    g.clear();
    g.roundRect(this.ox - 6, this.oy - 6, GRID_COLS * c + 12, GRID_ROWS * c + 12, 8).fill(0x12162a).stroke({ width: 2, color: 0x2a3050 });
    for (let x = 0; x < GRID_COLS; x++) {
      for (let y = 0; y < GRID_ROWS; y++) {
        if (isBuildable(x, y)) g.roundRect(this.px(x) + 2, this.py(y) + 2, c - 4, c - 4, 3).fill(0x1a1f37);
      }
    }
    // chemin : bande continue passant par les sommets
    const pts = PATH_WAYPOINTS.flatMap(([wx, wy]) => [this.px(wx + 0.5), this.py(wy + 0.5)]);
    g.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.stroke({ width: c * 0.86, color: 0x2e3558, join: 'round' });
    // chevrons indiquant le sens
    for (let p = 1.5; p < PATH_LENGTH - 0.5; p += 2) {
      const a = pathPos(p - 0.2);
      const b = pathPos(p + 0.2);
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      const cx = this.px((a.x + b.x) / 2);
      const cy = this.py((a.y + b.y) / 2);
      const s = c * 0.16;
      const pt = (dx: number, dy: number) => [cx + Math.cos(ang) * dx - Math.sin(ang) * dy, cy + Math.sin(ang) * dx + Math.cos(ang) * dy];
      g.poly([...pt(-s, -s), ...pt(s * 0.4, 0), ...pt(-s, s)]).stroke({ width: c * 0.05, color: 0x4a5488 });
    }
    // entrée et sortie (la base à défendre)
    const start = pathPos(0);
    g.poly([this.px(start.x) - c * 0.2, this.py(start.y) - c * 0.3, this.px(start.x) + c * 0.25, this.py(start.y), this.px(start.x) - c * 0.2, this.py(start.y) + c * 0.3]).fill(0x5bd17a);
    const end = pathPos(PATH_LENGTH);
    g.roundRect(this.px(end.x) - c * 0.4, this.py(end.y) - c * 0.4, c * 0.8, c * 0.8, c * 0.15).fill(0xff5a6a).stroke({ width: 2, color: 0xffffff });
  }

  /** Traite les événements reçus (effets visuels, orientation des canons). */
  handleEvents(events: SimEvent[], view: BoardView) {
    const fx = this.effects;
    const turretPos = new Map(view.turrets.map((t) => [t.id, t]));
    for (const ev of events) {
      switch (ev.e) {
        case 'shot': {
          const t = turretPos.get(ev.turret);
          if (!t) break;
          const tx = t.x + 0.5, ty = t.y + 0.5;
          this.aims.set(t.id, Math.atan2(ev.y - ty, ev.x - tx));
          const color = TURRET_DEFS[ev.kind].color;
          if (ev.kind === 'mortar') fx.line(tx, ty, ev.x, ev.y, color, 0.04, 150);
          else if (ev.kind === 'laser') fx.line(tx, ty, ev.x, ev.y, color, 0.16, 220);
          else fx.line(tx, ty, ev.x, ev.y, color, 0.06, 110);
          break;
        }
        case 'splash': fx.ring(ev.x, ev.y, 0.2, ev.r, 0xd08a4a, 320, true); break;
        case 'kill':
          fx.ring(ev.x, ev.y, 0.1, 0.45, MONSTER_DEFS[ev.kind].color, 250);
          if (ev.gold >= 9) fx.text(ev.x, ev.y, `+${ev.gold}`, 0xffd23f, 0.32, 700, 0.5);
          break;
        case 'leak':
          fx.flash(0xff2b3d);
          fx.text(ev.x - 0.6, ev.y - 0.4, `-${ev.damage}♥ ${MONSTER_DEFS[ev.kind].name}`, 0xff5a6a, 0.45, 1600, 1.2);
          break;
        case 'sabotage': {
          const t = turretPos.get(ev.turret);
          if (t) fx.bolt(ev.x, ev.y, t.x + 0.5, t.y + 0.5);
          break;
        }
        case 'income': {
          const t = turretPos.get(ev.turret);
          if (t) fx.text(t.x + 0.5, t.y + 0.3, `+${ev.amount}`, 0xffd23f, 0.4, 1100);
          break;
        }
        case 'power':
          if (ev.power === 'bomb') fx.ring(ev.x, ev.y, 0.2, ev.r, POWER_DEFS.bomb.color, 500, true);
          else fx.ring(ev.x, ev.y, ev.r * 1.3, ev.r, POWER_DEFS[ev.power].color, 300);
          break;
      }
    }
  }

  render(frame: Frame, ui: UiState, now: number) {
    const { view } = frame;
    this.drawZones(view);
    this.drawTurrets(view.turrets, ui, now);
    this.drawMonsters(frame);
    this.effects.draw(now);
    this.drawOverlay(view, ui);
  }

  private drawZones(view: BoardView) {
    const g = this.zonesG;
    const c = this.cell;
    g.clear();
    for (const z of view.zones) {
      if (z.kind === 'freeze') {
        g.circle(this.px(z.x), this.py(z.y), z.radius * c).fill({ color: 0xb8ecff, alpha: 0.12 + 0.18 * z.left }).stroke({ width: 2, color: 0xb8ecff, alpha: 0.8 });
      } else {
        const x = this.px(z.x - 0.45), y = this.py(z.y - 0.45);
        g.rect(x, y, c * 0.9, c * 0.9).fill({ color: 0x9a9a9a, alpha: 0.9 }).stroke({ width: 3, color: 0xffffff });
        for (let i = 1; i < 4; i++) g.moveTo(x, y + (c * 0.9 * i) / 4).lineTo(x + c * 0.9, y + (c * 0.9 * i) / 4).stroke({ width: 2, color: 0x555555 });
        g.rect(x, y + c * 0.92, c * 0.9 * z.left, c * 0.06).fill(0xffffff);
      }
    }
  }

  private drawTurrets(turrets: TurretView[], ui: UiState, now: number) {
    const g = this.turretsG;
    const c = this.cell;
    g.clear();
    for (const t of turrets) {
      const cx = this.px(t.x + 0.5), cy = this.py(t.y + 0.5);
      drawTurret(g, t.kind, cx, cy, c, t.level, this.aims.get(t.id));
      const h = c * 0.42;
      if (t.state === 'disabled' || t.state === 'lockout') {
        g.roundRect(cx - h, cy - h, h * 2, h * 2, c * 0.08).fill({ color: 0x000000, alpha: 0.55 });
        g.moveTo(cx, cy - c * 0.32).arc(cx, cy, c * 0.32, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * t.stateLeft).stroke({ width: c * 0.06, color: t.state === 'disabled' ? 0xf5e050 : 0x9aa3c8 });
        if (t.state === 'disabled') drawBolt(g, cx, cy, c * 0.5);
      } else if (t.state === 'overcharge') {
        const pulse = 0.6 + 0.4 * Math.sin(now / 60);
        g.roundRect(cx - h - 3, cy - h - 3, h * 2 + 6, h * 2 + 6, c * 0.1).stroke({ width: c * 0.08, color: 0xffe14d, alpha: pulse });
      }
      if (ui.selected === t.id) {
        g.roundRect(cx - h - 4, cy - h - 4, h * 2 + 8, h * 2 + 8, c * 0.1).stroke({ width: 2, color: 0xffffff });
        this.rangeCircle(g, t.kind, t.level, cx, cy, 0.9);
      }
    }
  }

  private rangeCircle(g: Graphics, kind: TurretView['kind'], level: number, cx: number, cy: number, alpha: number) {
    const range = CONFIG.turrets[kind][level].range;
    if (range <= 0) return;
    g.circle(cx, cy, range * this.cell).fill({ color: 0xffffff, alpha: 0.05 * alpha }).stroke({ width: 1.5, color: 0xffffff, alpha: 0.5 * alpha });
  }

  private drawMonsters(frame: Frame) {
    const g = this.monstersG;
    const c = this.cell;
    g.clear();
    const shieldR = CONFIG.monsters.shield.shieldRadius ?? 0;
    for (const m of frame.monsters) {
      if (m.kind === 'shield') g.circle(this.px(m.x), this.py(m.y), shieldR * c).fill({ color: 0x3fd6b4, alpha: 0.07 }).stroke({ width: 1, color: 0x3fd6b4, alpha: 0.35 });
    }
    for (const m of frame.monsters) {
      const x = this.px(m.x), y = this.py(m.y);
      const r = MONSTER_DEFS[m.kind].size * c;
      drawMonster(g, m.kind, x, y, c);
      if (m.frozen) g.rect(x - r - 2, y - r - 2, r * 2 + 4, r * 2 + 4).fill({ color: 0xdff6ff, alpha: 0.45 });
      else if (m.slowed) g.circle(x, y, r + 3).stroke({ width: 2, color: 0x6fe3ff });
      if (m.hp < m.maxHp) {
        const w = Math.max(c * 0.5, r * 2);
        const by = y - r - c * 0.14;
        g.rect(x - w / 2, by, w, c * 0.07).fill(0x000000);
        g.rect(x - w / 2, by, (w * m.hp) / m.maxHp, c * 0.07).fill(m.hp / m.maxHp > 0.5 ? 0x6be36b : m.hp / m.maxHp > 0.25 ? 0xffc23d : 0xff4d4d);
      }
    }
  }

  private drawOverlay(view: BoardView, ui: UiState) {
    const g = this.overlayG;
    const c = this.cell;
    g.clear();
    if (!ui.hover) return;
    const { x, y } = ui.hover;
    const cx = Math.floor(x), cy = Math.floor(y);
    const inGrid = cx >= 0 && cy >= 0 && cx < GRID_COLS && cy < GRID_ROWS;
    const tool = ui.tool;
    if (tool.type === 'build' && inGrid) {
      const ok = isBuildable(cx, cy) && !view.turrets.some((t) => t.x === cx && t.y === cy) && view.gold >= CONFIG.turrets[tool.kind][0].cost;
      g.alpha = 1;
      const px = this.px(cx + 0.5), py = this.py(cy + 0.5);
      this.rangeCircle(g, tool.kind, 0, px, py, 1);
      drawTurret(g, tool.kind, px, py, c, 0);
      g.rect(this.px(cx), this.py(cy), c, c).fill({ color: ok ? 0x5bd17a : 0xff4d4d, alpha: 0.3 });
    } else if (tool.type === 'power') {
      const color = POWER_DEFS[tool.power].color;
      if (tool.power === 'wall') {
        const ok = isPathCell(cx, cy);
        g.rect(this.px(cx), this.py(cy), c, c).fill({ color: ok ? color : 0xff4d4d, alpha: 0.45 }).stroke({ width: 2, color: 0xffffff });
      } else {
        g.circle(this.px(x), this.py(y), CONFIG.powers[tool.power].radius * c).fill({ color, alpha: 0.18 }).stroke({ width: 2, color });
      }
    } else if (tool.type === 'none' && inGrid) {
      const t = view.turrets.find((o) => o.x === cx && o.y === cy);
      if (t && ui.selected !== t.id) this.rangeCircle(g, t.kind, t.level, this.px(cx + 0.5), this.py(cy + 0.5), 0.6);
    }
  }
}
