// Calques d'observation d'une partie personnalisée (client seulement, sans effet sur la partie) : influence de chaque
// lieu, portée des bots, colonnes des bots vers leur cible, rassemblements, villages sur le point de passer, étiquettes
// des bots. Lus directement dans la partie locale (tout ce qu'elle sait, pas la vue d'un joueur).
import { AlphaFilter, Container, Graphics } from 'pixi.js';
import {
  CONFIG, DIFFICULTY_NAMES, NEUTRAL, castleReach, isLieu, lieuxCount, type Building, type PlayerId, type SeigneurBot, type World,
} from '@tdr/shared';
import type { Camera } from './camera';
import { Labels } from './labels';

/** Ce que les calques lisent : la partie elle-même et ses bots. */
export interface ObserveSource {
  world: World;
  bots: SeigneurBot[];
  tally: Map<PlayerId, { won: number; lost: number }>;
}

/** Calques allumés (clés de `OBSERVE_OPTIONS`). */
export type ObserveOn = (key: string) => boolean;

interface Pen { colorOf: (p: PlayerId) => number; nameOf: (p: PlayerId) => string }

const lighten = (c: number, k: number) => {
  const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255, f = (v: number) => Math.round(v + (255 - v) * k);
  return (f(r) << 16) | (f(g) << 8) | f(b);
};

/** Trait en tirets (l'épaisseur et la couleur viennent du `stroke` qui suit). */
function dashed(g: Graphics, x0: number, y0: number, x1: number, y1: number, dash: number, gap: number) {
  const d = Math.hypot(x1 - x0, y1 - y0);
  if (d < 1) return;
  const ux = (x1 - x0) / d, uy = (y1 - y0) / d;
  for (let t = 0; t < d; t += dash + gap) {
    const e = Math.min(d, t + dash);
    g.moveTo(x0 + ux * t, y0 + uy * t).lineTo(x0 + ux * e, y0 + uy * e);
  }
}

/** Pointe de flèche en (x1, y1), venant de (x0, y0) ; `len` en unités du monde. */
function arrowHead(g: Graphics, x0: number, y0: number, x1: number, y1: number, len: number) {
  const a = Math.atan2(y1 - y0, x1 - x0), s = 0.45;
  g.moveTo(x1 - Math.cos(a - s) * len, y1 - Math.sin(a - s) * len).lineTo(x1, y1).lineTo(x1 - Math.cos(a + s) * len, y1 - Math.sin(a + s) * len);
}

export class ObserveLayer {
  /** Dessin dans le repère du monde (sous les étiquettes). */
  readonly root = new Container();
  /** Textes à taille fixe à l'écran. */
  readonly labels = new Labels();
  private g = new Graphics();
  private reach = new Container();
  private reachG = new Map<PlayerId, Graphics>();
  private reachAt = -1e9;
  private reachKey = '';

  constructor() {
    this.root.addChild(this.reach, this.g);
  }

  /** `only` : un royaume choisi (sa fiche est ouverte) : les calques ne montrent que lui. */
  draw(src: ObserveSource, on: ObserveOn, cam: Camera, pen: Pen, only: PlayerId | null, now: number) {
    const O = CONFIG.lieux.observe, z = cam.zoom, lw = O.linePx / z, w = src.world, g = this.g;
    const show = (p: PlayerId) => only === null || p === only;
    const isBot = (p: PlayerId) => !!w.players.get(p)?.isBot;
    const L = this.labels;
    g.clear();
    L.begin();
    const play = w.phase === 'play';
    const lieux = [...w.buildings.values()].filter((b) => isLieu(b));
    const counts = lieuxCount(w);
    const screen = (x: number, y: number) => cam.toScreen(x, y);
    const bots = src.bots.filter((b) => w.players.get(b.id)?.alive);

    // influence : le rayon de chaque lieu d'un royaume (château : selon le nombre de lieux de son maître)
    if (on('influence')) {
      for (const b of lieux) {
        if (b.owner === NEUTRAL || !show(b.owner)) continue;
        const r = b.kind === 'castle' ? castleReach(counts.get(b.owner) ?? 0) : (CONFIG.lieux.kinds as Record<string, { influence: number }>)[b.kind].influence;
        g.circle(b.x, b.y, r).stroke({ width: lw * 0.6, color: pen.colorOf(b.owner), alpha: O.influenceAlpha });
      }
    }

    // portée d'un bot : un lavis autour de chacun de ses lieux (une attaque vise un lieu à moins de `reach` de l'un
    // d'eux), seulement pour le royaume choisi (tous ensemble couvrent la carte) ; redessiné deux fois par seconde
    this.reach.visible = on('reach') && play && only !== null;
    if (this.reach.visible) {
      const key = `${only}`;
      if (now - this.reachAt > O.statsEvery || key !== this.reachKey) {
        this.reachAt = now;
        this.reachKey = key;
        for (const [, gr] of this.reachG) gr.clear();
        for (const bot of bots) {
          if (!show(bot.id)) continue;
          let gr = this.reachG.get(bot.id);
          if (!gr) {
            gr = new Graphics();
            gr.filters = [new AlphaFilter({ alpha: O.reachAlpha })];
            this.reachG.set(bot.id, gr);
            this.reach.addChild(gr);
          }
          const r = bot.observed().reach;
          for (const b of lieux) if (b.owner === bot.id) gr.circle(b.x, b.y, r);
          gr.fill({ color: pen.colorOf(bot.id), alpha: 1 });
        }
      }
    }

    // cibles et décisions : chaque colonne d'un bot vers sa cible, et le royaume que vise chaque bot
    if (on('targets') && play) {
      for (const a of w.armies.values()) {
        if (a.dead || !a.target || !isBot(a.owner) || !show(a.owner)) continue;
        const t = a.target.t === 'point' ? a.target : a.target.t === 'building' ? w.buildings.get(a.target.id) : w.armies.get(a.target.id);
        if (!t) continue;
        const c = pen.colorOf(a.owner);
        g.moveTo(a.x, a.y).lineTo(t.x, t.y);
        arrowHead(g, a.x, a.y, t.x, t.y, 12 / z);
        g.stroke({ width: lw, color: lighten(c, 0.2), alpha: 0.85 });
      }
      for (const bot of bots) {
        if (!show(bot.id)) continue;
        const o = bot.observed(), c = this.castleOf(w, bot.id);
        if (!o.focus || !c) continue;
        const p = screen(c.x, c.y);
        L.add(`⟶ ${pen.nameOf(o.focus.pid)} · ${Math.max(0, Math.round(o.focus.until - o.now))} s`, p.x, p.y + 46, lighten(pen.colorOf(bot.id), 0.35), 11, 40);
      }
    }

    // rassemblements : lieu de rassemblement d'un bot vers le château qu'il vise
    if (on('gather') && play) {
      for (const bot of bots) {
        if (!show(bot.id)) continue;
        const ga = bot.observed().gather;
        const r = ga ? w.buildings.get(ga.rally) : undefined, t = ga ? w.buildings.get(ga.target) : undefined;
        if (!ga || !r || !t) continue;
        const c = pen.colorOf(bot.id);
        dashed(g, r.x, r.y, t.x, t.y, 18 / z, 10 / z);
        arrowHead(g, r.x, r.y, t.x, t.y, 16 / z);
        g.stroke({ width: lw * 1.4, color: c, alpha: 0.95 });
        g.circle(r.x, r.y, 70).stroke({ width: lw * 1.4, color: c, alpha: 0.95 });
        const p = screen(r.x, r.y);
        L.add(`Rassemblement → ${pen.nameOf(t.owner)} · ${Math.max(0, Math.round(ga.until - bot.observed().now))} s`, p.x, p.y - 30, lighten(c, 0.35), 12, 60);
      }
    }

    // villages sur le point de passer, partout sur la carte
    if (on('rally') && play) {
      for (const b of lieux) {
        if (!b.rally || (!show(b.owner) && !show(b.rally.to))) continue;
        g.circle(b.x, b.y, b.r + 26).stroke({ width: lw * 1.2, color: pen.colorOf(b.rally.to), alpha: 0.95 });
        const p = screen(b.x, b.y);
        L.add(`⚑ ${pen.nameOf(b.rally.to)} · ${Math.max(0, Math.ceil(b.rally.left))} s`, p.x, p.y - b.r * z - 22, lighten(pen.colorOf(b.rally.to), 0.35), 11, 50);
      }
    }

    // étiquettes des bots : difficulté et royaume visé, au-dessus de leur château
    if (on('labels')) {
      for (const bot of bots) {
        if (!show(bot.id)) continue;
        const c = this.castleOf(w, bot.id);
        if (!c) continue;
        const o = bot.observed(), p = screen(c.x, c.y);
        L.add(`${DIFFICULTY_NAMES[o.difficulty]}${o.focus ? ` · vise ${pen.nameOf(o.focus.pid)}` : ''}`, p.x, p.y - c.r * 1.75 * z - 46, 0xf0e2c0, 11, 45, 0x3a2e20);
      }
    }
    L.end();
  }

  /** Le premier château achevé d'un royaume (sinon son premier lieu). */
  private castleOf(w: World, pid: PlayerId): Building | null {
    let first: Building | null = null;
    for (const b of w.buildings.values()) {
      if (b.owner !== pid || !isLieu(b)) continue;
      if (b.kind === 'castle' && !(b.buildLeft > 0)) return b;
      first ??= b;
    }
    return first;
  }
}
