// Armées en amas de gélules (rendu seulement, point 2 du 2026-12-14 ; remplace la foule de soldats) : chaque colonne
// est un amas de petites gélules à la couleur de son seigneur, chacune un peu plus claire ou plus sombre, cernée d'un
// filet d'encre. Les places des gélules sont calculées une fois dans le repère de la colonne (spirale serrée) ;
// chaque image, l'amas est seulement tourné vers sa marche et posé d'un bloc. Une gélule pour `menPerPill` hommes,
// au plus `maxPills` : au-delà, chaque gélule grossit, et le rayon de l'amas reste proportionnel à √hommes. Les
// hommes perdus retirent les gélules du bord (un petit trait d'encre qui s'efface). Très dézoomé, un disque plein dont
// le rayon à l'écran suit aussi √hommes (le nombre est donné par l'étiquette de la colonne). Une seule texture (gélule et disque), teintée par gélule.
import { Container, Graphics, Particle, ParticleContainer, Rectangle, Texture } from 'pixi.js';
import { CONFIG } from '@tdr/shared';
import type { ArmyDisplay } from './shapes';

interface Pill { fx: number; ly: number; turn: number; phase: number; shade: number; p: Particle }
interface Host { pills: Pill[]; seen: number; stretch: number; back: number; jitter: number }
interface Fall { x: number; y: number; t: number }

/** Texture : une gélule couchée (PW × PH) et un disque (DS × DS), côte à côte sur le même canevas. */
const PW = 48, PH = 24, DS = 64;

function hash(i: number): number {
  i = (i ^ 61) ^ (i >>> 16); i = i + (i << 3); i = i ^ (i >>> 4); i = Math.imul(i, 0x27d4eb2d); i = i ^ (i >>> 15);
  return (i >>> 0) / 4294967296;
}

/** Corps blanc (prend la teinte du royaume), ombré vers le bas, reflet en haut, filet d'encre (assombri par la teinte). */
function textures(): { pill: Texture; disk: Texture } {
  const C = CONFIG.crowd.look;
  const c = document.createElement('canvas');
  c.width = PW + DS; c.height = DS;
  const g = c.getContext('2d')!;
  const line = C.outlinePx * 2;
  // gélule
  const r = PH / 2 - line / 2;
  g.beginPath();
  g.roundRect(line / 2, PH / 2 - r, PW - line, 2 * r, r);
  const grad = g.createLinearGradient(0, 0, 0, PH);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.55, '#ffffff');
  grad.addColorStop(1, `rgb(${C.shade},${C.shade},${C.shade})`);
  g.fillStyle = grad;
  g.fill();
  g.lineWidth = line;
  g.strokeStyle = C.outline;
  g.stroke();
  // reflet
  g.beginPath();
  g.roundRect(PW * 0.22, PH / 2 - r * 0.62, PW * 0.42, r * 0.36, r * 0.18);
  g.fillStyle = `rgba(255,255,255,${C.highlight})`;
  g.fill();
  // disque
  g.beginPath();
  g.arc(PW + DS / 2, DS / 2, DS / 2 - line, 0, Math.PI * 2);
  g.fillStyle = '#ffffff';
  g.fill();
  g.lineWidth = line;
  g.strokeStyle = C.outline;
  g.stroke();
  const base = Texture.from(c);
  // réduite à quelques pixels : mipmaps, sinon le filet d'encre scintille
  base.source.autoGenerateMipmaps = true;
  base.source.updateMipmaps();
  return {
    pill: new Texture({ source: base.source, frame: new Rectangle(0, 0, PW, PH) }),
    disk: new Texture({ source: base.source, frame: new Rectangle(PW, 0, DS, DS) }),
  };
}

/** Nuances d'une couleur : clarté et saturation tirées dans ± `jitter` (en part de leur valeur). */
function shades(color: number, n: number, jitter: number): number[] {
  const r = ((color >> 16) & 255) / 255, g = ((color >> 8) & 255) / 255, b = (color & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  const out: number[] = [];
  for (let k = 0; k < n; k++) {
    const t = n === 1 ? 0 : (k / (n - 1)) * 2 - 1; // de −1 à 1
    const L = Math.min(1, Math.max(0, l * (1 + t * jitter)));
    const S = Math.min(1, Math.max(0, s * (1 - t * jitter * 0.8 * (k % 2 ? 1 : -1))));
    const C = (1 - Math.abs(2 * L - 1)) * S, X = C * (1 - Math.abs(((h / 60) % 2) - 1)), m = L - C / 2;
    const [r1, g1, b1] = h < 60 ? [C, X, 0] : h < 120 ? [X, C, 0] : h < 180 ? [0, C, X] : h < 240 ? [0, X, C] : h < 300 ? [X, 0, C] : [C, 0, X];
    out.push((Math.round((r1 + m) * 255) << 16) | (Math.round((g1 + m) * 255) << 8) | Math.round((b1 + m) * 255));
  }
  return out;
}

export class Crowds {
  readonly container = new Container();
  private particles = new ParticleContainer({ dynamicProperties: { position: true, rotation: true, vertex: true, color: true } });
  private fallsG = new Graphics();
  private tex = textures();
  private hosts = new Map<number, Host>();
  private disks = new Map<number, Particle>();
  private palette = new Map<number, number[]>();
  private falls: Fall[] = [];
  private frame = 0;

  constructor() {
    this.container.addChild(this.fallsG, this.particles);
  }

  private shadesOf(color: number): number[] {
    let s = this.palette.get(color);
    if (!s) { const C = CONFIG.crowd; s = shades(color, C.look.shades, C.look.tintJitter); this.palette.set(color, s); }
    return s;
  }

  /** Places des gélules `from` à `to` dans le repère de la colonne (x vers l'avant, y sur le côté), en unités de
   *  « pixel de gélule » : spirale de tournesol, un peu de désordre et d'angle propre à chacune. */
  private addPills(h: Host, from: number, to: number) {
    const C = CONFIG.crowd;
    for (let i = from; i < to; i++) {
      const r = Math.sqrt(i + 0.5) * C.spacingPx, th = i * 2.39996 + (hash(i * 7 + 3) - 0.5) * 0.5;
      const k = Math.floor(hash(i * 13 + 1) * C.look.shades);
      h.pills.push({
        fx: Math.cos(th) * r + (hash(i * 5 + 2) - 0.5) * C.spacingPx * 0.5,
        ly: Math.sin(th) * r + (hash(i * 11 + 4) - 0.5) * C.spacingPx * 0.5,
        turn: (hash(i * 3 + 7) - 0.5) * 2 * C.turnJitter, phase: hash(i * 17 + 5) * Math.PI * 2, shade: k,
        p: new Particle({ texture: this.tex.pill, anchorX: 0.5, anchorY: 0.5 }),
      });
    }
  }

  update(armies: ArmyDisplay[], colorOf: (a: ArmyDisplay) => number, zoom: number, dtMs: number) {
    const C = CONFIG.crowd, now = performance.now() / 1000, dt = Math.min(0.05, dtMs / 1000);
    const u = (zoom >= C.bigZoom ? C.pixelNear : C.pixel) / Math.max(zoom, C.minZoom); // unités du monde par pixel de gélule
    const asDisk = zoom < C.diskZoom;
    this.frame++;
    const out: Particle[] = [];
    const ease = Math.min(1, dt * C.ease);
    for (const a of armies) {
      let h = this.hosts.get(a.id);
      if (!h) { h = { pills: [], seen: 0, stretch: 1, back: 0, jitter: 0 }; this.hosts.set(a.id, h); }
      h.seen = this.frame;
      // gélules : une pour `menPerPill` hommes, au plus `maxPills` ; au-delà, elles grossissent (aire ∝ hommes)
      const n = Math.max(1, Math.min(C.maxPills, Math.ceil(a.count / C.menPerPill)));
      const grow = Math.sqrt(Math.max(1, a.count / (n * C.menPerPill)));
      if (n > h.pills.length) this.addPills(h, h.pills.length, n);
      const cosH = Math.cos(a.heading), sinH = Math.sin(a.heading);
      const marching = a.moving > 0.3 && a.battle === undefined && a.sieging === null;
      const fighting = a.battle !== undefined || a.sieging !== null;
      // forme de l'amas : allongé et tiré derrière la tête en marche, rond à l'arrêt ; grouillement en bataille
      const R = Math.sqrt(n + 0.5) * C.spacingPx * grow;
      h.stretch += ((marching ? C.march.stretch : 1) - h.stretch) * ease;
      h.back += ((marching ? C.march.backPart * R : 0) - h.back) * ease;
      h.jitter += ((fighting ? C.fightJitterPx : C.idleJitterPx) - h.jitter) * ease;
      // pertes : les gélules du bord tombent (trait d'encre)
      while (h.pills.length > n) {
        const q = h.pills.pop()!;
        const fx = (q.fx * h.stretch - h.back) * grow * u, ly = q.ly * grow * u;
        this.falls.push({ x: a.x + cosH * fx - sinH * ly, y: a.y + sinH * fx + cosH * ly, t: now });
      }
      const tint = colorOf(a), alpha = a.approx ? 0.6 : 1;
      if (asDisk) {
        let d = this.disks.get(a.id);
        if (!d) { d = new Particle({ texture: this.tex.disk, anchorX: 0.5, anchorY: 0.5 }); this.disks.set(a.id, d); }
        const rad = Math.max(C.diskMinPx, C.diskPxPer100 * Math.sqrt(a.count / 100)) / Math.max(zoom, 0.01);
        d.x = a.x; d.y = a.y;
        d.scaleX = d.scaleY = (2 * rad) / DS;
        d.tint = tint; d.alpha = alpha;
        out.push(d);
        continue;
      }
      const pal = this.shadesOf(tint);
      const sx = (C.pillLenPx * grow * u) / PW, sy = (C.pillWidPx * grow * u) / PH;
      const freq = fighting ? C.fightHz : C.idleHz;
      for (const q of h.pills) {
        const wob = Math.sin(now * freq + q.phase) * h.jitter, wob2 = Math.cos(now * freq * 0.83 + q.phase * 1.3) * h.jitter;
        const fx = (q.fx * h.stretch - h.back + wob) * grow * u, ly = (q.ly + wob2) * grow * u;
        const p = q.p;
        p.x = a.x + cosH * fx - sinH * ly;
        p.y = a.y + sinH * fx + cosH * ly;
        p.rotation = a.heading + q.turn * (fighting ? C.fightTurn : 1);
        p.scaleX = sx; p.scaleY = sy;
        p.tint = pal[q.shade]; p.alpha = alpha;
        out.push(p);
      }
    }
    for (const [id, h] of this.hosts) if (h.seen !== this.frame) { this.hosts.delete(id); this.disks.delete(id); }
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
