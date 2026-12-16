// Armées en « nuée de chevaliers » (rendu seulement, 2026-12-14 ; remplace l'amas de gélules couchées) : chaque
// colonne est une nuée de petites gélules toujours debout, à la couleur de son seigneur (`crowd.look.shades`
// nuances), cernées d'un filet d'encre, avec un casque et sa visière (style « chevalier »), une lance (« lancier »)
// ou un fanion de temps en temps (« bannière »). Une gélule pour `menPerPill` hommes, au plus `maxPills` ; au-delà,
// la nuée s'élargit (son rayon reste proportionnel à √hommes). Les places sont sur une spirale d'angle d'or, aplatie
// en perspective ; chaque gélule rejoint la sienne avec son propre retard (ressort), si bien que l'avant part et
// l'arrière suit. Elles flottent, sautillent en marche et en bataille, penchent dans le sens de la marche. Une ombre
// d'encre sous chacune, dessinée avant toutes les gélules ; celles du bas de l'écran passent devant (tri en
// profondeur, mêlé pour les colonnes d'une même bataille). Très dézoomé, un disque plein. Les morts laissent un trait
// d'encre. Tout est dans un seul ParticleContainer et un seul atlas dessiné une fois (une rangée par couleur).
import { Container, Graphics, Particle, ParticleContainer, Rectangle, Texture, type TextureSource } from 'pixi.js';
import { CONFIG, bodyHalfWidth, bodyLength, contactMen, type BattleView } from '@tdr/shared';
import { darken, type ArmyDisplay } from './shapes';

interface Pill {
  /** Place dans la nuée, en pixels d'écran (avant `grow`). */
  px: number; py: number;
  /** Position actuelle (monde), qui suit sa place avec retard. */
  x: number; y: number;
  /** Tirage du retard (0-1), graine (0-1), case dans la rangée de sa couleur. */
  lag: number; seed: number; variant: number;
  p: Particle; shadow: Particle;
}
interface Host {
  pills: Pill[]; order: Pill[]; seen: number; u: number; stale: boolean;
  clock: number; amp: number; step: number; lean: number;
  /** Demi-largeur, haut et bas de la nuée (monde, depuis le centre de la colonne). */
  rx: number; top: number; bottom: number;
}
interface Fall { x: number; y: number; t: number }
/** Mêlée d'une armée en bataille (`crowd.regiment.melee`) : gélules au contact, centre et rayon de l'arc autour de
 *  l'ennemi, écarts resserrés (camp le moins nombreux). */
interface Melee { contact: number; fx: number; fy: number; r: number; squeeze: number; /** Assaut : angle du premier rang (radians), sinon tout le tour. */ arc?: number }

/** Atlas : texels par pixel d'écran, marge autour d'une case, rangées de couleurs au plus, côté du disque. */
const RES = 2, PAD = 3, MAX_ROWS = 48, DISK = 64;
const GOLD = 2.39996, TAU = Math.PI * 2;

function hash(i: number): number {
  i = (i ^ 61) ^ (i >>> 16); i = i + (i << 3); i = i ^ (i >>> 4); i = Math.imul(i, 0x27d4eb2d); i = i ^ (i >>> 15);
  return (i >>> 0) / 4294967296;
}

/** Nuances d'une couleur : clarté et saturation réparties dans ± `jitter` (en part de leur valeur). */
export function shades(color: number, n: number, jitter: number): number[] {
  const r = ((color >> 16) & 255) / 255, g = ((color >> 8) & 255) / 255, b = (color & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  const out: number[] = [];
  for (let k = 0; k < n; k++) {
    const t = n === 1 ? 0 : (k / (n - 1)) * 2 - 1; // de −1 à 1
    const L = Math.min(1, Math.max(0, l * (1 + t * jitter)));
    const S = Math.min(1, Math.max(0, s * (1 + (k % 2 ? -1 : 1) * Math.abs(t) * jitter)));
    const C = (1 - Math.abs(2 * L - 1)) * S, X = C * (1 - Math.abs(((h / 60) % 2) - 1)), m = L - C / 2;
    const [r1, g1, b1] = h < 60 ? [C, X, 0] : h < 120 ? [X, C, 0] : h < 180 ? [0, C, X] : h < 240 ? [0, X, C] : h < 300 ? [X, 0, C] : [C, 0, X];
    out.push((Math.round((r1 + m) * 255) << 16) | (Math.round((g1 + m) * 255) << 8) | Math.round((b1 + m) * 255));
  }
  return out;
}

const css = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

/** Atlas des gélules : une rangée par couleur (nuances, puis les mêmes avec un fanion en style « bannière »), plus
 *  un disque et une ombre. Dessiné pour un palier de zoom (`scale`) et un style ; refait si l'un des deux change. */
class Atlas {
  readonly source: TextureSource;
  readonly cw: number; readonly ch: number;
  /** Point d'ancrage (pieds de la gélule) dans la case, en part de sa taille. */
  readonly ax: number; readonly ay: number;
  readonly shadow: Texture; readonly disk: Texture;
  private readonly canvas = document.createElement('canvas');
  private readonly g: CanvasRenderingContext2D;
  private rows = new Map<number, Texture[]>();
  private dirty = true;

  constructor(readonly scale: number, readonly style: string) {
    const C = CONFIG.crowd, L = C.look, k = scale * RES;
    const w = C.widthPx * k, h = C.heightPx * k;
    const above = Math.max(style === 'lancier' ? L.lancePx : 0, style === 'banniere' ? L.pennantPx : 0) * k;
    const half = Math.max(w / 2 + (style === 'lancier' ? 1.5 * k : 0), style === 'banniere' ? L.pennantPx * 0.85 * k : 0);
    this.cw = Math.ceil(2 * half + 2 * PAD);
    this.ch = Math.ceil(h + above + 2 * PAD + k);
    this.ax = 0.5; this.ay = (this.ch - PAD) / this.ch;
    const per = L.shades * (style === 'banniere' ? 2 : 1);
    const shW = Math.ceil(C.shadow.widthPx * k + 2 * PAD), shH = Math.ceil(C.shadow.heightPx * k + 2 * PAD);
    this.canvas.width = Math.max(per * this.cw, DISK + shW + PAD);
    this.canvas.height = MAX_ROWS * this.ch + DISK;
    this.g = this.canvas.getContext('2d')!;
    this.source = Texture.from(this.canvas).source;
    // réduite de moitié ou plus : mipmaps, sinon le filet d'encre scintille
    this.source.autoGenerateMipmaps = true;
    const g = this.g, y0 = MAX_ROWS * this.ch;
    // disque blanc (prend la teinte du royaume) et ombre d'encre, sous les rangées
    g.beginPath(); g.arc(DISK / 2, y0 + DISK / 2, DISK / 2 - 3, 0, TAU);
    g.fillStyle = '#ffffff'; g.fill();
    g.lineWidth = 3; g.strokeStyle = L.outline; g.stroke();
    this.disk = new Texture({ source: this.source, frame: new Rectangle(0, y0, DISK, DISK) });
    g.beginPath(); g.ellipse(DISK + PAD + shW / 2, y0 + shH / 2, shW / 2 - PAD, shH / 2 - PAD, 0, 0, TAU);
    g.fillStyle = L.outline; g.fill();
    this.shadow = new Texture({ source: this.source, frame: new Rectangle(DISK + PAD, y0, shW, shH) });
  }

  /** Cases d'une couleur, dessinées à la première demande. */
  row(color: number): Texture[] {
    let r = this.rows.get(color);
    if (r) return r;
    if (this.rows.size >= MAX_ROWS) this.rows.clear(); // très rare : on réécrit les rangées depuis le haut
    const L = CONFIG.crowd.look, y = this.rows.size * this.ch;
    const pal = shades(color, L.shades, L.tintJitter), nv = this.style === 'banniere' ? 2 : 1;
    this.g.clearRect(0, y, this.canvas.width, this.ch);
    r = [];
    for (let v = 0; v < nv; v++) {
      for (let s = 0; s < pal.length; s++) {
        const x = (v * pal.length + s) * this.cw;
        this.drawPill(x, y, pal[s], v === 1, color);
        r.push(new Texture({ source: this.source, frame: new Rectangle(x, y, this.cw, this.ch) }));
      }
    }
    this.rows.set(color, r);
    this.dirty = true;
    return r;
  }

  private drawPill(cx: number, cy: number, fill: number, pennant: boolean, color: number) {
    const C = CONFIG.crowd, L = C.look, k = this.scale * RES, g = this.g, ink = L.outline;
    const w = C.widthPx * k, h = C.heightPx * k;
    const x0 = cx + this.cw / 2 - w / 2, y0 = cy + this.ch - PAD - h;
    g.lineCap = 'round';
    // lance (derrière la gélule) : hampe d'encre fine qui dépasse au-dessus, pointe en losange
    if (this.style === 'lancier') {
      const lx = x0 + w * 0.95, top = y0 - L.lancePx * k;
      g.beginPath(); g.moveTo(lx, y0 + h * 0.7); g.lineTo(lx, top + 1.5 * k);
      g.lineWidth = Math.max(1, 0.8 * k); g.strokeStyle = ink; g.stroke();
      g.beginPath(); g.moveTo(lx, top); g.lineTo(lx - 1.1 * k, top + 2.2 * k); g.lineTo(lx, top + 3 * k); g.lineTo(lx + 1.1 * k, top + 2.2 * k); g.closePath();
      g.fillStyle = ink; g.fill();
    }
    // fanion : hampe et petit triangle à la couleur du royaume
    if (pennant) {
      const px = x0 + w * 0.5, top = y0 - L.pennantPx * k;
      g.beginPath(); g.moveTo(px, y0 + h * 0.3); g.lineTo(px, top);
      g.lineWidth = Math.max(1, 0.7 * k); g.strokeStyle = ink; g.stroke();
      g.beginPath(); g.moveTo(px, top); g.lineTo(px + L.pennantPx * 0.8 * k, top + L.pennantPx * 0.22 * k); g.lineTo(px, top + L.pennantPx * 0.45 * k); g.closePath();
      g.fillStyle = css(color); g.fill();
      g.lineWidth = Math.max(0.8, 0.5 * k); g.stroke();
    }
    const body = () => { g.beginPath(); g.roundRect(x0, y0, w, h, w / 2); };
    body(); g.fillStyle = css(fill); g.fill();
    g.save(); body(); g.clip();
    const knight = this.style !== 'gelule';
    if (knight) {
      // casque : le tiers du haut à l'encre, une fente de visière claire
      g.fillStyle = `rgba(59,45,32,${L.helmet})`;
      g.fillRect(x0, y0, w, h / 3);
      g.fillStyle = `rgba(255,244,220,${L.visor})`;
      g.fillRect(x0 + w * 0.2, y0 + h * 0.18, w * 0.62, Math.max(1, 0.75 * k));
    }
    // reflet vertical clair à gauche
    g.beginPath();
    g.roundRect(x0 + w * 0.16, y0 + h * (knight ? 0.4 : 0.16), w * 0.17, h * (knight ? 0.42 : 0.6), w * 0.085);
    g.fillStyle = `rgba(255,255,255,${L.highlight})`; g.fill();
    g.restore();
    body(); g.lineWidth = L.outlinePx * k; g.strokeStyle = ink; g.stroke();
  }

  /** Envoie l'atlas au GPU s'il a changé. */
  flush() {
    if (!this.dirty) return;
    this.dirty = false;
    this.source.update();
    this.source.updateMipmaps();
  }

  destroy() { this.source.destroy(); }
}

export class Crowds {
  readonly container = new Container();
  private particles = new ParticleContainer({ dynamicProperties: { position: true, rotation: true, vertex: true, color: true } });
  private fallsG = new Graphics();
  private flagsG = new Graphics();
  private atlas: Atlas | null = null;
  private hosts = new Map<number, Host>();
  private disks = new Map<number, Particle>();
  /** Fusion (rework « routes », `routes.merge`) : places des gélules d'une armée absorbée, reprises par celles qui
   *  naissent dans l'armée qui la reçoit : les deux régiments se rejoignent et se reforment en un seul. */
  private absorbed = new Map<number, { x: number; y: number }[]>();

  /** L'armée `from` vient de fusionner dans `into`. */
  absorb(from: number, into: number) {
    const h = this.hosts.get(from);
    if (!h || !h.pills.length) return;
    const l = this.absorbed.get(into) ?? [];
    for (const q of h.pills) l.push({ x: q.x, y: q.y });
    this.absorbed.set(into, l);
  }
  private falls: Fall[] = [];
  private flags: { x: number; y: number; color: number; u: number; alpha: number; torn?: boolean }[] = [];
  private frame = 0;
  /** Durée du dernier tri en profondeur (ms), pour la mesure. */
  sortMs = 0;

  constructor() {
    this.container.addChild(this.fallsG, this.particles, this.flagsG);
  }

  /** Demi-largeur, haut et bas de la nuée d'une colonne (unités du monde, depuis son centre), si elle est dessinée. */
  extent(id: number): { rx: number; top: number; bottom: number } | undefined {
    const h = this.hosts.get(id);
    return h && h.seen === this.frame ? h : undefined;
  }

  /** Atlas du palier de zoom et du style en cours (refait si l'un change ; les gélules reprennent leurs cases). */
  private atlasFor(zoom: number): Atlas {
    const C = CONFIG.crowd, scale = zoom >= C.bigZoom ? C.nearScale : 1;
    if (this.atlas && this.atlas.scale === scale && this.atlas.style === C.style) return this.atlas;
    const old = this.atlas, a = new Atlas(scale, C.style);
    this.atlas = a;
    for (const h of this.hosts.values()) {
      for (const q of h.pills) {
        q.variant = this.variantOf(q.seed);
        q.p.texture = a.disk; q.p.anchorX = a.ax; q.p.anchorY = a.ay;
        q.shadow.texture = a.shadow;
      }
    }
    for (const d of this.disks.values()) d.texture = a.disk;
    // le conteneur lie la texture de sa première particule : on lui donne le nouvel atlas
    this.particles.texture = a.disk;
    old?.destroy();
    return a;
  }

  /** Case d'une gélule d'après sa graine : sa nuance, et le fanion une fois sur `pennantEvery` (style « bannière »). */
  private variantOf(seed: number): number {
    const L = CONFIG.crowd.look, s = Math.floor(seed * 1e6);
    const shade = Math.floor(hash(s + 3) * L.shades);
    return (CONFIG.crowd.style === 'banniere' && hash(s + 11) < 1 / L.pennantEvery ? L.shades : 0) + shade;
  }

  /** Gélules `from` à `to` : place sur la spirale (pixels d'écran), retard, graine. Elles partent de leur place. */
  private addPills(h: Host, a: ArmyDisplay, from: number, to: number, grow: number, atlas: Atlas) {
    const C = CONFIG.crowd;
    for (let i = from; i < to; i++) {
      const r = Math.sqrt(i + 0.5) * C.spacingPx, th = i * GOLD;
      const px = Math.cos(th) * r * C.flatX + (hash(i * 5 + 2) - 0.5) * C.spacingPx * 0.3;
      const py = Math.sin(th) * r * C.flatY + (hash(i * 11 + 4) - 0.5) * C.spacingPx * 0.2;
      const seed = hash(a.id * 977 + i * 17 + 5);
      const from = this.absorbed.get(a.id)?.pop();
      h.pills.push({
        px, py, x: from ? from.x : a.x + px * grow * h.u, y: from ? from.y : a.y + py * grow * h.u, lag: hash(i * 3 + 7), seed, variant: this.variantOf(seed),
        p: new Particle({ texture: atlas.disk, anchorX: atlas.ax, anchorY: atlas.ay }),
        shadow: new Particle({ texture: atlas.shadow, anchorX: 0.5, anchorY: 0.5 }),
      });
    }
  }

  /** Régiment (rework « routes », docs/prototypes/regiments.html) : les gélules en rangs de `width` le long du
   *  chemin parcouru (tête, puis `a.trail` à rebours), chacune rejoint sa place par un ressort ; pas cadencé (chaque
   *  rang un peu après le précédent), penchées dans le sens de la marche, agitées en bataille ; bannière au milieu du
   *  premier rang. */
  private regiment(h: Host, a: ArmyDisplay, n: number, row: Texture[], scale: number, u: number, alpha: number, tint: number,
    now: number, frames: number, shadowsOut: Particle[], melee: Melee | null = null) {
    const C = CONFIG.crowd, G = C.regiment, B = CONFIG.routes.body;
    const width = Math.min(n, Math.max(B.width[0], Math.min(B.width[1], Math.round(Math.sqrt(a.count) / B.widthDiv))));
    // mêlée : les `contact` premières gélules entourent l'ennemi, les autres gardent le rang derrière
    const inRing = melee ? Math.min(n, melee.contact) : 0, lurk = a.ambush === true && !melee;
    const squeeze = melee?.squeeze ?? (lurk ? G.ambush.squeeze : 1);
    const rows = Math.max(1, Math.ceil((n - inRing) / width));
    // écarts du prototype (unités du monde), élargis quand on dézoome pour que les gélules ne se recouvrent pas
    const colGap = Math.max(B.colGap, G.colPx * u) * squeeze;
    const slowSqueeze = a.slow && a.moving > 0.3 && !melee ? G.slowSqueeze : 1;
    const rowGap = Math.max(G.rowPx * u, bodyLength(a.count) / Math.max(1, Math.ceil(n / width))) * squeeze * slowSqueeze;
    // arc autour de l'ennemi : de face (côté de l'armée) d'abord, puis de part et d'autre, en cercles successifs
    const ring = (j: number) => {
      const sp = Math.max(G.melee.spacing, G.colPx * u) * squeeze, face = Math.atan2(a.y - melee!.fy, a.x - melee!.fx);
      let R = melee!.r, k = j;
      for (;;) {
        // assaut : un rang de face seulement (`melee.arc`), les rangs suivants derrière lui
        const cap = Math.max(1, Math.floor(((melee!.arc ?? TAU) * R) / sp));
        if (k < cap) {
          const off = k === 0 ? 0 : Math.ceil(k / 2) * (k % 2 ? 1 : -1);
          const ang = face + (off * sp) / R;
          return { x: melee!.fx + Math.cos(ang) * R, y: melee!.fy + Math.sin(ang) * R };
        }
        k -= cap; R += Math.max(G.rowPx * u, sp) * 0.9;
      }
    };
    // polyligne du corps, de la tête vers l'arrière
    const pts: { x: number; y: number }[] = [{ x: a.x, y: a.y }];
    // embuscade : en rangs le long de la route, à côté d'elle (perpendiculaires au pas qui l'en a écartée)
    if (lurk) { const hd = a.heading + Math.PI / 2, L = bodyLength(a.count) / 2; pts[0] = { x: a.x + Math.cos(hd) * L, y: a.y + Math.sin(hd) * L }; pts.push({ x: a.x - Math.cos(hd) * L, y: a.y - Math.sin(hd) * L }); }
    else for (let i = a.trail!.length - 1; i >= 0; i--) {
      const q = a.trail![i], l = pts[pts.length - 1];
      if (Math.hypot(q.x - l.x, q.y - l.y) > 0.5) pts.push(q);
    }
    const fighting = a.battle !== undefined || a.sieging !== null;
    const marching = a.moving > 0.3 && !fighting;
    // gué ou hors route (`ArmyView.slow`) : pas plus court et plus lent, rangs un peu tassés
    const pace = marching && a.slow ? CONFIG.routes.speed[a.slow] : 1;
    // point à la distance d derrière la tête, et la direction de la marche (de l'arrière vers l'avant)
    let seg = 0, segStart = 0;
    const at = (d: number) => {
      while (seg < pts.length - 2 && segStart + Math.hypot(pts[seg + 1].x - pts[seg].x, pts[seg + 1].y - pts[seg].y) < d) {
        segStart += Math.hypot(pts[seg + 1].x - pts[seg].x, pts[seg + 1].y - pts[seg].y); seg++;
      }
      if (pts.length < 2) return { x: a.x - Math.cos(a.heading) * d, y: a.y - Math.sin(a.heading) * d, tx: Math.cos(a.heading), ty: Math.sin(a.heading) };
      const p = pts[seg], q = pts[seg + 1], L = Math.hypot(q.x - p.x, q.y - p.y) || 1, t = (d - segStart) / L;
      return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, tx: (p.x - q.x) / L, ty: (p.y - q.y) / L };
    };
    const snap = h.stale || Math.hypot(h.pills[0].x - a.x, h.pills[0].y - a.y) > (rows * rowGap + 40 * u) * 3;
    h.stale = false;
    const kf = 1 - Math.pow(1 - G.spring, frames);
    let minX = a.x, maxX = a.x, minY = a.y, maxY = a.y;
    for (let i = 0; i < h.pills.length; i++) {
      const q = h.pills[i], f = i < inRing ? -1 : i - inRing, r = f < 0 ? 0 : Math.floor(f / width), c = f < 0 ? 0 : f % width;
      const p = at(r * rowGap), off = (c - (width - 1) / 2) * colGap;
      let tx = p.x - p.ty * off, ty = p.y + p.tx * off;
      if (f < 0) ({ x: tx, y: ty } = ring(i));
      if (snap) { q.x = tx; q.y = ty; }
      else { const k = kf * (0.75 + 0.5 * q.lag); q.x += (tx - q.x) * k; q.y += (ty - q.y) * k; }
      const ph = q.seed * TAU;
      const bob = marching ? Math.abs(Math.sin(now * G.cadence * pace - r * G.rowPhase)) * G.bobPx * pace
        : fighting ? Math.abs(Math.sin(now * G.fightHz + ph)) * G.fightBobPx : 0;
      const lean = marching ? p.tx * G.lean : fighting ? Math.sin(now * G.fightLeanHz + ph) * G.fightLean : 0;
      const sp = q.p, sh = q.shadow;
      sp.texture = row[q.variant] ?? row[0];
      sp.x = q.x; sp.y = q.y - bob * u;
      sp.rotation = lean;
      sp.scaleX = scale; sp.scaleY = lurk ? scale * G.ambush.squash : scale;
      sp.alpha = alpha;
      sh.x = q.x; sh.y = q.y;
      sh.scaleX = sh.scaleY = scale;
      sh.alpha = C.shadow.alpha * alpha;
      shadowsOut.push(sh);
      // bannière de sa maison (une armée par fort ou château) : seulement le porte-drapeau ; déchirée et grise si sa
      // maison est tombée (sans bannière : l'arrière d'une colonne coupée)
      if (r === 0 && c === Math.floor(width / 2) && (a.standard || a.home === undefined)) this.flags.push({ x: sp.x, y: sp.y, color: a.torn ? 0x8d877c : tint, u: a.supply !== undefined ? u * CONFIG.routes.look.supplyFlag : u, alpha, torn: !!a.torn });
      if (q.x < minX) minX = q.x; if (q.x > maxX) maxX = q.x; if (q.y < minY) minY = q.y; if (q.y > maxY) maxY = q.y;
    }
    h.rx = Math.max(a.x - minX, maxX - a.x) + C.widthPx * u;
    h.top = a.y - minY + (C.heightPx + G.bobPx) * u;
    h.bottom = maxY - a.y;
  }

  update(armies: ArmyDisplay[], colorOf: (a: ArmyDisplay) => number, zoom: number, dtMs: number, battles: BattleView[] = []) {
    const C = CONFIG.crowd, now = performance.now() / 1000, dt = Math.min(0.1, Math.max(0, dtMs / 1000));
    const atlas = this.atlasFor(zoom);
    const u = 1 / Math.max(zoom, C.minZoom); // unités du monde par pixel d'écran
    const asDisk = zoom < C.diskZoom;
    const ease = Math.min(1, dt * C.ease), frames = dt * 60;
    this.frame++;
    const shadowsOut: Particle[] = [], disksOut: Particle[] = [];
    // nuées triées ensemble : une par colonne, sauf les colonnes d'une même bataille, mêlées
    const groups = new Map<string, { y: number; hosts: Host[] }>();
    // mêlée : les batailles et les armées de chacune (le nombre compte, `routes.combat`)
    const byId = new Map(battles.map((b) => [b.id, b]));
    const inBattle = new Map<number, ArmyDisplay[]>();
    for (const a of armies) if (a.battle !== undefined) { const l = inBattle.get(a.battle); if (l) l.push(a); else inBattle.set(a.battle, [a]); }
    const meleeOf = (a: ArmyDisplay, n: number): Melee | null => {
      const b = a.battle !== undefined ? byId.get(a.battle) : undefined;
      if (!b) return null;
      const [me, foe] = b.b.owner === a.owner ? [b.b, b.a] : [b.a, b.b];
      const M = C.regiment.melee, siege = b.a.lieu !== undefined || b.b.lieu !== undefined;
      const contact = contactMen(me.count, foe.count, siege);
      // assaut d'un fort ou d'un château : le premier rang au pied des murs, les autres attendent en rangs serrés
      if (siege) {
        return {
          contact: Math.round(n * Math.min(1, contact / Math.max(1, me.count))),
          fx: b.x, fy: b.y, r: M.siegeRing, squeeze: M.siegeSqueeze, arc: M.siegeArc,
        };
      }
      // bataille à plusieurs fronts (Paul, 2026-12-15) : le camp attaqué se resserre en cercle sur lui-même ; chaque
      // attaquant engage depuis son côté, contre la part du camp attaqué qui lui fait face
      if (b.fronts && b.fronts.length > 1) {
        const core = b.core === 'a' ? b.a : b.b;
        if (core === me) return { contact: n, fx: a.x, fy: a.y, r: M.circleR, squeeze: b.encircled ? M.circleSqueeze : 1 };
        const share = (foe.count * a.count) / Math.max(1, me.count);
        const c = contactMen(a.count, share, siege);
        let best: ArmyDisplay | null = null, bd = Infinity;
        for (const o of inBattle.get(b.id) ?? []) {
          if (o.owner === a.owner) continue;
          const d = Math.hypot(o.x - a.x, o.y - a.y);
          if (d < bd) { bd = d; best = o; }
        }
        return {
          contact: Math.round(n * Math.min(1, c / Math.max(1, a.count))), fx: best ? best.x : b.x, fy: best ? best.y : b.y,
          r: (best ? Math.sqrt(best.count) * M.circleStep : 0) + M.circleR + M.ringGap, squeeze: 1, arc: M.frontArc,
        };
      }
      // l'ennemi au contact le plus proche, sinon le lieu défendu (centre de la bataille)
      let best: ArmyDisplay | null = null, bd = Infinity;
      for (const o of inBattle.get(b.id) ?? []) {
        if (o.owner === a.owner) continue;
        const d = Math.hypot(o.x - a.x, o.y - a.y);
        if (d < bd) { bd = d; best = o; }
      }
      return {
        contact: Math.round(n * Math.min(1, contact / Math.max(1, me.count))),
        fx: best ? best.x : b.x, fy: best ? best.y : b.y,
        r: best ? bodyHalfWidth(best.count) + M.ringGap : M.lieuRing,
        squeeze: me.count < foe.count ? M.squeeze : 1,
      };
    };
    for (const a of armies) {
      let h = this.hosts.get(a.id);
      if (!h) {
        h = { pills: [], order: [], seen: 0, u, stale: true, clock: hash(a.id), amp: 0, step: 0, lean: 0, rx: 0, top: 0, bottom: 0 };
        this.hosts.set(a.id, h);
      }
      h.seen = this.frame;
      // régiment (rework « routes ») : une gélule par homme jusqu'à `regiment.maxPills`, puis chacune en vaut plusieurs
      const n = a.trail?.length ? Math.max(1, Math.min(C.regiment.maxPills, a.count))
        : Math.max(1, Math.min(C.maxPills, Math.ceil(a.count / C.menPerPill)));
      const grow = Math.sqrt(Math.max(1, a.count / (n * C.menPerPill)));
      // embuscade : plus sombres (`regiment.ambush.shade`)
      const tint = a.ambush ? darken(colorOf(a), C.regiment.ambush.shade) : colorOf(a), alpha = a.approx ? C.fogAlpha : 1;
      if (asDisk) {
        let d = this.disks.get(a.id);
        if (!d) { d = new Particle({ texture: atlas.disk, anchorX: 0.5, anchorY: 0.5 }); this.disks.set(a.id, d); }
        const rad = Math.max(C.diskMinPx, C.diskPxPer100 * Math.sqrt(a.count / 100)) / Math.max(zoom, 0.01);
        d.x = a.x; d.y = a.y;
        d.scaleX = d.scaleY = (2 * rad) / DISK;
        d.tint = tint; d.alpha = alpha;
        disksOut.push(d);
        h.stale = true; // de retour en nuée, les gélules reprennent leur place d'un coup
        h.rx = h.top = h.bottom = rad;
        continue;
      }
      // changement de zoom : la nuée garde sa taille à l'écran, autour du centre de la colonne
      if (h.u !== u) {
        const f = u / h.u;
        for (const q of h.pills) { q.x = a.x + (q.x - a.x) * f; q.y = a.y + (q.y - a.y) * f; }
        h.u = u;
      }
      if (n > h.pills.length) { this.addPills(h, a, h.pills.length, n, grow, atlas); h.order = []; }
      // pertes : les gélules du bord tombent (trait d'encre)
      while (h.pills.length > n) {
        const q = h.pills.pop()!;
        this.falls.push({ x: q.x, y: q.y, t: now });
        h.order = [];
      }
      const marching = a.moving > 0.3 && a.battle === undefined && a.sieging === null;
      const fighting = a.battle !== undefined || a.sieging !== null;
      h.amp += ((fighting ? C.floatPx.fight : marching ? C.floatPx.march : C.floatPx.idle) - h.amp) * ease;
      h.step += ((marching || fighting ? 1 : 0) - h.step) * ease;
      h.lean += ((marching ? C.tilt * Math.cos(a.heading) : 0) - h.lean) * ease;
      h.clock += dt * (fighting ? C.floatHz.fight : marching ? C.floatHz.march : C.floatHz.idle);
      const cosH = Math.cos(a.heading), sinH = Math.sin(a.heading);
      const R = Math.sqrt(n + 0.5) * C.spacingPx; // rayon de la spirale (pixels, avant `grow`)
      h.rx = (R * C.flatX * grow + C.widthPx) * u;
      h.top = (R * C.flatY * grow + C.heightPx + C.bounce.px) * u;
      h.bottom = R * C.flatY * grow * u;
      const row = atlas.row(tint), gu = grow * u, scale = u / RES;
      if (a.trail && a.trail.length > 0) {
        this.regiment(h, a, n, row, scale, u, alpha, tint, now, frames, shadowsOut, meleeOf(a, n));
        const key = a.battle !== undefined ? `b${a.battle}` : `a${a.id}`;
        const gr = groups.get(key);
        if (gr) { gr.hosts.push(h); gr.y = Math.min(gr.y, a.y); }
        else groups.set(key, { y: a.y, hosts: [h] });
        continue;
      }
      const snap = h.stale || Math.hypot(h.pills[0].x - a.x, h.pills[0].y - a.y) > 6 * (R * grow + 10) * u;
      h.stale = false;
      for (const q of h.pills) {
        const tx = a.x + q.px * gu, ty = a.y + q.py * gu;
        if (snap) { q.x = tx; q.y = ty; }
        else {
          // ressort : l'avant de la nuée (dans le sens de la marche) répond plus vite que l'arrière
          const front = ((q.px * cosH + q.py * sinH) / R + 1) / 2;
          const mix = Math.min(1, Math.max(0, (1 - C.lagFront) * q.lag + C.lagFront * front));
          const k = C.lagMin + (C.lagMax - C.lagMin) * mix;
          const f = 1 - Math.pow(1 - k, frames);
          q.x += (tx - q.x) * f; q.y += (ty - q.y) * f;
        }
        const ph = q.seed * TAU;
        const fx = Math.sin(h.clock * TAU + ph) * h.amp, fy = Math.cos(h.clock * TAU * 0.83 + ph * 1.3) * h.amp;
        const hop = Math.abs(Math.sin(now * C.bounce.speed + ph)) * C.bounce.px * h.step;
        const p = q.p, sh = q.shadow;
        p.texture = row[q.variant] ?? row[0];
        p.x = q.x + fx * u; p.y = q.y + (fy - hop) * u;
        p.rotation = h.lean;
        p.scaleX = p.scaleY = scale;
        p.alpha = alpha;
        sh.x = p.x; sh.y = q.y + fy * u;
        sh.scaleX = sh.scaleY = scale;
        sh.alpha = C.shadow.alpha * alpha;
        shadowsOut.push(sh);
      }
      const key = a.battle !== undefined ? `b${a.battle}` : `a${a.id}`;
      const gr = groups.get(key);
      if (gr) { gr.hosts.push(h); gr.y = Math.min(gr.y, a.y); }
      else groups.set(key, { y: a.y, hosts: [h] });
    }
    for (const [id, h] of this.hosts) if (h.seen !== this.frame) { this.hosts.delete(id); this.disks.delete(id); }
    this.absorbed.clear();
    // tri en profondeur : les gélules plus bas à l'écran passent devant. L'ordre est gardé d'une image à l'autre
    // (presque trié : le tri par insertion est quasi linéaire) ; les colonnes d'une même bataille sont fusionnées.
    const t0 = performance.now();
    let out: Particle[];
    if (disksOut.length) out = disksOut;
    else {
      out = shadowsOut;
      const resort = this.frame % Math.max(1, C.sortEvery) === 0;
      for (const gr of [...groups.values()].sort((x, y) => x.y - y.y)) {
        for (const h of gr.hosts) {
          if (h.order.length !== h.pills.length) h.order = h.pills.slice().sort((p, q) => p.y - q.y);
          else if (resort) insertionSort(h.order);
        }
        const list = gr.hosts.length === 1 ? gr.hosts[0].order : mergeSorted(gr.hosts.map((h) => h.order));
        for (const q of list) out.push(q.p);
      }
    }
    this.sortMs = performance.now() - t0;
    atlas.flush();
    this.particles.particleChildren = out;
    this.particles.update();
    // morts : de petits traits d'encre qui s'effacent
    this.flagsG.clear();
    for (const f of this.flags) drawFlag(this.flagsG, f.x, f.y, f.color, f.u, now, f.alpha, f.torn);
    this.flags.length = 0;
    const fg = this.fallsG.clear();
    this.falls = this.falls.filter((f) => now - f.t < C.fallSeconds);
    for (const f of this.falls) {
      const k = 1 - (now - f.t) / C.fallSeconds;
      fg.rect(f.x - 2.5 * u, f.y - 0.6 * u, 5 * u, 1.2 * u).fill({ color: 0x3b2d20, alpha: 0.7 * k });
    }
  }
}

/** Tri par insertion selon y (rapide sur un tableau presque trié). */
function insertionSort(a: Pill[]) {
  for (let i = 1; i < a.length; i++) {
    const v = a[i], y = v.y;
    let j = i - 1;
    if (a[j].y <= y) continue;
    while (j >= 0 && a[j].y > y) { a[j + 1] = a[j]; j--; }
    a[j + 1] = v;
  }
}

/** Fusion de listes triées selon y. */
function mergeSorted(lists: Pill[][]): Pill[] {
  let acc = lists[0];
  for (let l = 1; l < lists.length; l++) {
    const b = lists[l], out: Pill[] = [];
    let i = 0, j = 0;
    while (i < acc.length && j < b.length) out.push(acc[i].y <= b[j].y ? acc[i++] : b[j++]);
    while (i < acc.length) out.push(acc[i++]);
    while (j < b.length) out.push(b[j++]);
    acc = out;
  }
  return acc;
}

/** Bannière d'un régiment : hampe d'encre et fanion à la couleur du seigneur, qui flotte (pixels d'écran × `u`) ;
 *  déchirée (bord en dents, grise) quand sa maison est tombée. La même que sur le mât de son fort ou de son château. */
export function drawFlag(g: Graphics, x: number, y: number, color: number, u: number, now: number, alpha: number, torn = false) {
  const F = CONFIG.crowd.regiment.flag, wave = Math.sin(now * F.waveHz + x * 0.01) * F.wavePx * u;
  const px = x + F.offsetPx * u, top = y - F.polePx * u;
  g.moveTo(px, y - F.footPx * u).lineTo(px, top).stroke({ width: Math.max(0.5, u), color: 0x4a3a26, alpha });
  const w = F.widthPx * u, h = F.heightPx * u;
  const pts = torn
    ? [px, top, px + w * 0.8, top + h * 0.2 + wave, px + w * 0.45, top + h * 0.38, px + w * 0.7, top + h * 0.55 + wave, px + w * 0.3, top + h * 0.7, px, top + h * 0.85]
    : [px, top, px + w, top + h * 0.3 + wave, px, top + h];
  g.poly(pts).fill({ color, alpha }).stroke({ width: 0.6 * u, color: 0x3b2d20, alpha: 0.7 * alpha });
}
