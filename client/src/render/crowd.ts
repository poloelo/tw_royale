// Armées en nuée (rendu seulement) : chaque colonne est une foule de soldats minuscules (quelques pixels à l'écran,
// quel que soit le zoom) qui marchent en balançant les jambes. En marche, ils suivent le chemin parcouru par la
// colonne, en files qui ondulent et s'étirent dans les virages ; à l'arrêt ou en bataille, ils se serrent en une
// foule qui grouille. Les hommes perdus tombent : un petit trait d'encre qui s'efface. Un sprite par soldat, dans un
// `ParticleContainer` (une seule texture, teintée à la couleur du royaume).
import { Container, Graphics, Particle, ParticleContainer, Rectangle, Texture } from 'pixi.js';
import { CONFIG } from '@tdr/shared';
import type { ArmyDisplay } from './shapes';

interface Soldier { back: number; lat: number; phase: number; seed: number; spear: boolean; x: number; y: number; placed: boolean; p: Particle }
interface Host { soldiers: Soldier[]; trail: number[]; seen: number; menPer: number; count: number; width: number }
interface Fall { x: number; y: number; t: number }

const INK = '#3b2d20';
/** Taille d'une image de soldat (pixels de texture) et point d'ancrage (les pieds). */
const FW = 6, FH = 9;

function hash(i: number): number {
  i = (i ^ 61) ^ (i >>> 16); i = i + (i << 3); i = i ^ (i >>> 4); i = Math.imul(i, 0x27d4eb2d); i = i ^ (i >>> 15);
  return (i >>> 0) / 4294967296;
}

/** Quatre images (deux pas × avec ou sans lance), corps blanc (teinté par le royaume), tête, jambes et lance à l'encre. */
function frames(): Texture[] {
  const c = document.createElement('canvas');
  c.width = FW * 4; c.height = FH;
  const g = c.getContext('2d')!;
  for (let f = 0; f < 4; f++) {
    const ox = f * FW, step = f % 2, spear = f >= 2, x = ox + 2;
    g.fillStyle = INK;
    // jambes : écartées ou serrées
    g.fillRect(x - 1 + step, 7, 1, 2);
    g.fillRect(x + 1 - step, 7, 1, 2);
    // tête
    g.fillRect(x, 2, 2, 2);
    // lance
    if (spear) g.fillRect(x + 3, 0, 1, 6);
    // corps (blanc : prend la teinte du royaume)
    g.fillStyle = '#ffffff';
    g.fillRect(x - 1, 4, 3, 3);
  }
  const base = Texture.from(c);
  base.source.scaleMode = 'nearest';
  return [0, 1, 2, 3].map((f) => new Texture({ source: base.source, frame: new Rectangle(f * FW, 0, FW, FH) }));
}

export class Crowds {
  readonly container = new Container();
  private particles = new ParticleContainer({ dynamicProperties: { position: true, vertex: true, color: true, uvs: true }, roundPixels: true });
  private fallsG = new Graphics();
  private tex = frames();
  private hosts = new Map<number, Host>();
  private falls: Fall[] = [];
  private frame = 0;

  constructor() {
    this.container.addChild(this.fallsG, this.particles);
  }

  private makeSoldiers(h: Host, from: number, to: number) {
    const C = CONFIG.crowd;
    for (let i = from; i < to; i++) {
      const row = Math.floor(i / h.width), file = i % h.width;
      // la colonne gonfle et se resserre le long de sa longueur, comme une foule
      const bulge = 0.65 + 0.7 * (0.5 + 0.5 * Math.sin(row * 0.6 + h.width));
      const spear = hash(i * 5 + 9) < C.spearShare;
      h.soldiers.push({
        back: row * C.rowPx + (hash(i * 7 + 1) - 0.5) * C.rowPx + (file % 2) * C.rowPx * 0.4,
        lat: ((file - (h.width - 1) / 2) * C.filePx + (hash(i * 13 + 2) - 0.5) * C.filePx * 0.7) * bulge,
        phase: hash(i * 3 + 5) * Math.PI * 2, seed: hash(i * 11 + 4) * 100, spear, x: 0, y: 0, placed: false,
        p: new Particle({ texture: this.tex[spear ? 2 : 0], anchorX: 0.33, anchorY: 1 }),
      });
    }
  }

  /** Point à la distance `d` (unités) en arrière de la tête sur le chemin parcouru (prolongé tout droit au-delà). */
  private along(tr: number[], cum: number[], d: number, hx: number, hy: number): [number, number, number] {
    const n = tr.length / 2;
    if (n < 2) return [tr[0] - hx * d, tr[1] - hy * d, Math.atan2(hy, hx)];
    if (d >= cum[n - 1]) {
      const k = n - 1, dx = tr[k * 2 - 2] - tr[k * 2], dy = tr[k * 2 - 1] - tr[k * 2 + 1], l = Math.hypot(dx, dy) || 1, over = d - cum[n - 1];
      return [tr[k * 2] - (dx / l) * over, tr[k * 2 + 1] - (dy / l) * over, Math.atan2(dy, dx)];
    }
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] < d) lo = m; else hi = m; }
    const t = (d - cum[lo]) / Math.max(1e-6, cum[hi] - cum[lo]);
    const ax = tr[lo * 2], ay = tr[lo * 2 + 1], bx = tr[hi * 2], by = tr[hi * 2 + 1];
    return [ax + (bx - ax) * t, ay + (by - ay) * t, Math.atan2(ay - by, ax - bx)];
  }

  update(armies: ArmyDisplay[], colorOf: (a: ArmyDisplay) => number, zoom: number, dtMs: number) {
    const C = CONFIG.crowd, now = performance.now() / 1000, dt = Math.min(0.05, dtMs / 1000);
    const z = Math.max(zoom, C.minZoom), u = (zoom >= C.bigZoom ? C.pixelNear : C.pixel) / z; // unités du monde par pixel de soldat
    this.frame++;
    const out: Particle[] = [];
    for (const a of armies) {
      let h = this.hosts.get(a.id);
      const menPer = Math.max(C.menPerSoldier, Math.ceil(a.count / C.maxSoldiers));
      if (!h || h.menPer !== menPer) {
        const n = Math.ceil(a.count / menPer);
        h = { soldiers: [], trail: [a.x, a.y], seen: 0, menPer, count: a.count, width: Math.max(2, Math.round(Math.sqrt(n / C.aspect))) };
        this.makeSoldiers(h, 0, n);
        this.hosts.set(a.id, h);
      }
      h.seen = this.frame;
      // effectif : des renforts s'ajoutent à l'arrière, les pertes tombent au hasard dans la foule
      const want = Math.ceil(a.count / h.menPer);
      if (want > h.soldiers.length) this.makeSoldiers(h, h.soldiers.length, want);
      while (want < h.soldiers.length && h.soldiers.length) {
        const k = Math.floor(hash(h.soldiers.length * 7 + this.frame) * h.soldiers.length), s = h.soldiers[k];
        if (s.placed) this.falls.push({ x: s.x, y: s.y, t: now });
        h.soldiers.splice(k, 1);
      }
      h.count = a.count;
      // chemin parcouru par la tête de la colonne
      const tr = h.trail;
      if (Math.hypot(a.x - tr[0], a.y - tr[1]) >= C.trailStepU) {
        tr.unshift(a.x, a.y);
        if (tr.length > C.trailPoints * 2) tr.length = C.trailPoints * 2;
      } else { tr[0] = a.x; tr[1] = a.y; }
      const cum = [0];
      for (let k = 1; k < tr.length / 2; k++) cum.push(cum[k - 1] + Math.hypot(tr[k * 2] - tr[k * 2 - 2], tr[k * 2 + 1] - tr[k * 2 - 1]));
      const hx = Math.cos(a.heading), hy = Math.sin(a.heading);
      const marching = a.moving > 0.3 && a.battle === undefined && a.sieging === null;
      const fighting = a.battle !== undefined || a.sieging !== null;
      const tint = colorOf(a), alpha = a.approx ? 0.6 : 1;
      const ease = Math.min(1, dt * C.ease);
      h.soldiers.forEach((s, i) => {
        let tx: number, ty: number, dir: number;
        if (marching && C.march.blob) {
          // en marche : un amas arrondi qui avance (goutte un peu allongée, le gros derrière la tête), qui suit la courbe du chemin
          const M = C.march;
          const r = Math.sqrt(i + 0.5) * M.blobPx, th = i * 2.39996 + s.seed * 0.05;
          const rMax = Math.sqrt(h.soldiers.length + 0.5) * M.blobPx;
          const boil = Math.sin(now * 1.3 + s.seed) * M.boilPx;
          const back = (rMax - Math.cos(th) * r) * M.stretch + boil;
          const [px, py, ang] = this.along(tr, cum, back * u, hx, hy);
          const lat = Math.sin(th) * r + Math.cos(now * 1.1 + s.seed * 1.7) * M.boilPx;
          tx = px - Math.sin(ang) * lat * u;
          ty = py + Math.cos(ang) * lat * u;
          dir = Math.cos(ang) >= 0 ? 1 : -1;
        } else if (marching) {
          const straggle = Math.sin(now * 0.7 + s.seed) * C.stragglePx;
          const [px, py, ang] = this.along(tr, cum, (s.back + straggle) * u, hx, hy);
          const wob = Math.sin(now * 1.1 + s.seed * 1.7) * C.wobblePx;
          tx = px - Math.sin(ang) * (s.lat + wob) * u;
          ty = py + Math.cos(ang) * (s.lat + wob) * u;
          dir = Math.cos(ang) >= 0 ? 1 : -1;
        } else {
          // à l'arrêt ou en bataille : une foule serrée qui grouille (spirale de tournesol)
          const r = Math.sqrt(i + 0.5) * C.blobPx, th = i * 2.39996 + s.seed;
          const jit = fighting ? C.fightJitterPx : C.idleJitterPx;
          tx = a.x + (Math.cos(th) * r + Math.sin(now * (fighting ? 5 : 1.2) + s.seed) * jit) * u;
          ty = a.y + (Math.sin(th) * r * 0.75 + Math.cos(now * (fighting ? 4.3 : 1) + s.seed * 1.3) * jit) * u;
          dir = fighting ? (Math.sin(now * 0.8 + s.seed) > 0 ? 1 : -1) : (hx >= 0 ? 1 : -1);
        }
        if (!s.placed) { s.x = tx; s.y = ty; s.placed = true; } else { s.x += (tx - s.x) * ease; s.y += (ty - s.y) * ease; }
        const walking = marching || fighting;
        const step = walking ? (Math.sin(now * C.walkHz * Math.PI * 2 + s.phase) > 0 ? 1 : 0) : 0;
        const p = s.p;
        p.texture = this.tex[(s.spear ? 2 : 0) + step];
        p.x = s.x; p.y = s.y;
        p.scaleX = dir * u; p.scaleY = u;
        p.tint = tint; p.alpha = alpha;
        out.push(p);
      });
    }
    for (const [id, h] of this.hosts) if (h.seen !== this.frame) this.hosts.delete(id);
    // les soldats du haut de l'écran passent derrière ceux du bas
    out.sort((p, q) => p.y - q.y);
    this.particles.particleChildren = out;
    this.particles.update();
    // morts : de petits traits d'encre qui s'effacent
    const fg = this.fallsG.clear();
    this.falls = this.falls.filter((f) => now - f.t < C.fallSeconds);
    for (const f of this.falls) {
      const k = 1 - (now - f.t) / C.fallSeconds;
      fg.rect(f.x - 1.5 * u, f.y - 0.5 * u, 3 * u, u).fill({ color: 0x3b2d20, alpha: 0.7 * k });
    }
  }
}
