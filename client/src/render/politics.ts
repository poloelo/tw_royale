// Carte politique (tache d'encre : lavis, bord plus soutenu, encre qui bave, grain) : le territoire de chaque royaume, un par joueur (calculé par la simulation ; les alliés gardent
// chacun leur zone). Les frontières sont des contours vectoriels continus (marching squares lissés) ; le remplissage
// léger est peint le long de ces mêmes contours. Les sous-frontières séparent les sous-zones de deux châteaux d'un
// même royaume (ce qui partirait avec chacun). Sert aussi à la minimap, au nom des royaumes et à l'infobulle de zone.
import { BufferImageSource, Texture } from 'pixi.js';
import { fillHoles } from './holes';
import { CONFIG, NEUTRAL, makeNoise2D, territoryCell, zoneCastleOfCell, type BuildingView, type EntityId, type PlayerId, type PlayerView, type TerritoryGrid } from '@tdr/shared';
import { lapper } from '../perf';

/** Points de contrôle (en largeur, en hauteur) de la boîte d'un nom de royaume, pour savoir s'il tient dans sa zone. */
const NAME_SAMPLES = [9, 3] as const;
/** Places de repli gardées pour un nom de royaume. */
const NAME_PLACES = 6;

/** Place possible d'un nom de royaume (centre, unités monde) et part de sa boîte dans la zone (0 à 1). */
export interface NamePlace { x: number; y: number; inside: number }

export interface KingdomArea {
  lord: PlayerId;
  /** Centre de la zone (moyenne des cases) et nombre de cases. */
  x: number;
  y: number;
  cells: number;
}

/** Ce qui partirait avec un lieu pris : ses cases et les bâtiments (connus) de son maître posés dessus. */
export interface Takeaway { inside: (c: number) => boolean; buildings: BuildingView[] }

/**
 * Survol d'un château achevé ou d'un village d'un joueur : un château emporte sa sous-zone et les bâtiments qui
 * dépendent de lui (`home`, calculé par la simulation : orphelins compris ; chantiers détruits), un village les
 * bâtiments posés sur ses cases (hors châteaux). Mêmes règles que siege.ts.
 */
export function takeaway(map: PoliticalMap, t: TerritoryGrid, b: BuildingView, buildings: readonly BuildingView[]): Takeaway | null {
  if (b.owner === NEUTRAL) return null;
  const castle = b.kind === 'castle' && !b.build;
  if (!castle && b.kind !== 'village') return null;
  const inside = map.cellsOf(t, castle ? { castle: b.id } : { source: b.id });
  const list = buildings.filter((o) => o.owner === b.owner && o.id !== b.id && (castle ? o.home === b.id : o.kind !== 'castle' && inside(territoryCell(t, o.x, o.y))));
  return { inside, buildings: list };
}

/** Motif n° k au pixel (x, y) de la texture lissée : uni, rayures, points, hachures, damier… */
function patternAt(k: number, x: number, y: number): boolean {
  const P = 9;
  switch (k) {
    case 1: return (x + y) % P < 2;
    case 2: return ((x - y) % P + P) % P < 2;
    case 3: return x % P < 3 && y % P < 3;
    case 4: return (x + y) % (P + 3) < 2 || ((x - y) % (P + 3) + P + 3) % (P + 3) < 2;
    case 5: return (Math.floor(x / (P + 6)) + Math.floor(y / (P + 6))) % 2 === 0 && (x + y) % 3 === 0; // damier pointillé, léger
    case 6: return y % P < 2;
    case 7: return x % P < 2;
    default: return false;
  }
}

/** Tremblé de la plume : chaque point de frontière est déplacé selon sa seule position (un champ de bruit, pas sa
 *  normale), si bien qu'une frontière commune tremble pareil vus des deux royaumes. */
const wobbleNoise = makeNoise2D(CONFIG.politics.wobbleSeed);
export function wobble(loops: BorderLoop[]): BorderLoop[] {
  const { wobbleU: a, wobbleScale: k } = CONFIG.politics;
  return loops.map((l) => {
    const pts = l.pts.slice();
    for (let i = 0; i < pts.length; i += 2) {
      const x = l.pts[i] / k, y = l.pts[i + 1] / k;
      pts[i] += a * wobbleNoise(x, y);
      pts[i + 1] += a * wobbleNoise(x + 31.7, y - 17.3);
    }
    return { pts, hole: l.hole };
  });
}

/** Grain du papier (aquarelle) : une tuile de mouchetures qui retire un peu de pigment, toujours la même. */
let grainTile: HTMLCanvasElement | null = null;
function grain(): HTMLCanvasElement {
  if (grainTile) return grainTile;
  const P = CONFIG.politics, size = P.grainTile, c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!, img = g.createImageData(size, size), noise = makeNoise2D(P.wobbleSeed + 1);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    // bruit lisse (taches) + bruit fin (grain), périodique sur la tuile
    const u = (i / size) * Math.PI * 2, v = (j / size) * Math.PI * 2;
    const blot = noise(Math.cos(u) * 2 + 10, Math.sin(u) * 2 + Math.cos(v) * 2) * 0.5 + 0.5;
    const fine = Math.random();
    img.data[(j * size + i) * 4 + 3] = Math.round(255 * P.grainAlpha * Math.min(1, blot * 0.8 + fine * 0.5));
  }
  g.putImageData(img, 0, 0);
  return (grainTile = c);
}

/** Une frontière fermée (coordonnées du monde, x0 y0 x1 y1…) ; `hole` : enclave dans la zone. */
export interface BorderLoop { pts: number[]; hole: boolean }
export interface KingdomBorder {
  /** Royaume (joueur). */
  id: PlayerId;
  color: number;
  loops: BorderLoop[];
}

/**
 * Contours de la région `inside` (cases de la grille n × n) par marching squares : les sommets sont au milieu
 * des arêtes entre centres de cases, d'où des lignes continues (diagonales comprises) et identiques des deux
 * côtés d'une frontière commune. Les boucles sont ensuite lissées (Chaikin).
 */
export function contours(n: number, cell: number, inside: (c: number) => boolean): BorderLoop[] {
  const W = n + 2;
  const at = (i: number, j: number) => i >= 0 && j >= 0 && i < n && j < n && inside(j * n + i);
  // points sur les arêtes : clé = (sens, i + 1, j + 1)
  const key = (h: number, i: number, j: number) => ((j + 1) * W + (i + 1)) * 2 + h;
  const pos = new Map<number, [number, number]>();
  const adj = new Map<number, number[]>();
  const link = (a: number, b: number) => {
    (adj.get(a) ?? adj.set(a, []).get(a)!).push(b);
    (adj.get(b) ?? adj.set(b, []).get(b)!).push(a);
  };
  for (let j = -1; j < n; j++) {
    for (let i = -1; i < n; i++) {
      const tl = at(i, j), tr = at(i + 1, j), br = at(i + 1, j + 1), bl = at(i, j + 1);
      const m = (tl ? 8 : 0) | (tr ? 4 : 0) | (br ? 2 : 0) | (bl ? 1 : 0);
      if (m === 0 || m === 15) continue;
      const T = key(0, i, j), B = key(0, i, j + 1), L = key(1, i, j), R = key(1, i + 1, j);
      const x0 = (i + 0.5) * cell, y0 = (j + 0.5) * cell;
      pos.set(T, [x0 + cell / 2, y0]); pos.set(B, [x0 + cell / 2, y0 + cell]);
      pos.set(L, [x0, y0 + cell / 2]); pos.set(R, [x0 + cell, y0 + cell / 2]);
      if (m === 10) { link(T, L); link(R, B); continue; } // diagonale tl + br : deux coins séparés
      if (m === 5) { link(T, R); link(B, L); continue; } // diagonale tr + bl
      const e: number[] = [];
      if (tl !== tr) e.push(T);
      if (tr !== br) e.push(R);
      if (br !== bl) e.push(B);
      if (bl !== tl) e.push(L);
      link(e[0], e[1]);
    }
  }
  // champ bilinéaire (≥ 0,5 : dedans), pour savoir de quel côté d'une boucle se trouve la région
  const field = (x: number, y: number) => {
    const u = x / cell - 0.5, v = y / cell - 0.5, i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
    const f = (a: number, b: number) => (at(a, b) ? 1 : 0);
    return f(i, j) * (1 - fu) * (1 - fv) + f(i + 1, j) * fu * (1 - fv) + f(i, j + 1) * (1 - fu) * fv + f(i + 1, j + 1) * fu * fv;
  };
  const seen = new Set<number>();
  const out: BorderLoop[] = [];
  for (const start of adj.keys()) {
    if (seen.has(start)) continue;
    const ring: number[] = [];
    let prev = -1, cur = start;
    while (!seen.has(cur)) {
      seen.add(cur);
      ring.push(cur);
      const nb = adj.get(cur)!;
      const next = nb[0] !== prev ? nb[0] : nb[1];
      prev = cur; cur = next;
    }
    if (ring.length < 3) continue;
    let pts: number[] = [];
    for (const k of ring) pts.push(...pos.get(k)!);
    // enclave ou contour extérieur : le côté intérieur du polygone est-il dans la région ?
    const [ax, ay, bx, by] = pts;
    const mx = (ax + bx) / 2, my = (ay + by) / 2, l = Math.hypot(bx - ax, by - ay) || 1;
    const nx = -(by - ay) / l * cell * 0.15, ny = (bx - ax) / l * cell * 0.15;
    const side = pointInPoly(pts, mx + nx, my + ny) ? 1 : -1;
    const hole = field(mx + nx * side, my + ny * side) < 0.5;
    for (let it = 0; it < 2; it++) pts = chaikin(pts);
    out.push({ pts, hole });
  }
  return out;
}

function pointInPoly(p: number[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const xi = p[i], yi = p[i + 1], xj = p[j], yj = p[j + 1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Lissage de Chaikin d'une boucle fermée. */
function chaikin(p: number[]): number[] {
  const out: number[] = [], m = p.length;
  for (let i = 0; i < m; i += 2) {
    const x0 = p[i], y0 = p[i + 1], x1 = p[(i + 2) % m], y1 = p[(i + 3) % m];
    out.push(0.75 * x0 + 0.25 * x1, 0.75 * y0 + 0.25 * y1, 0.25 * x0 + 0.75 * x1, 0.25 * y0 + 0.75 * y1);
  }
  return out;
}

const tiles = new Map<string, HTMLCanvasElement>();
/** Tuile du motif n° k (assombri dans la couleur du royaume), périodique sur 180 px. */
function patternTile(k: number, col: number): HTMLCanvasElement {
  const id = `${k}:${col}`;
  let c = tiles.get(id);
  if (c) return c;
  const S = 180;
  c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!, im = g.createImageData(S, S), d = im.data;
  const r = ((col >> 16) & 255) * 0.55, gg = ((col >> 8) & 255) * 0.55, b = (col & 255) * 0.55;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    if (!patternAt(k, x, y)) continue;
    const q = (y * S + x) * 4;
    d[q] = r; d[q + 1] = gg; d[q + 2] = b; d[q + 3] = 70;
  }
  g.putImageData(im, 0, 0);
  tiles.set(id, c);
  return c;
}

export class PoliticalMap {
  readonly texture: Texture;
  /** Version unie et non lissée (minimap : pas de moiré). */
  readonly flatTexture: Texture;
  readonly n: number;
  areas: KingdomArea[] = [];
  /** Frontières vectorielles, une par royaume ; `version` change à chaque recalcul. */
  borders: KingdomBorder[] = [];
  /** Sous-frontières (lignes ouvertes, x0 y0 x1 y1…) entre les sous-zones de deux châteaux d'un même royaume. */
  subBorders: number[][] = [];
  version = 0;
  private canvas = document.createElement('canvas');
  private ctx: CanvasRenderingContext2D;
  /** Remplissage agrandi, peint le long des contours lissés. */
  private big = document.createElement('canvas');
  private bctx: CanvasRenderingContext2D;
  static readonly UPSCALE = 8;
  private img: ImageData;
  /** Royaume (index dans `lords`) et château dont dépend chaque case (−1 : personne). */
  private kingdom: Int16Array;
  private zone: Int32Array;
  private lords: PlayerId[] = [];
  /** Encre qui coule (voir `inkFlow.ts`) : l'image affichée avant le dernier changement (les cases que le front n'a
   *  pas encore atteintes y gardent leur état d'avant), et l'état de chaque case en octets : R = heure d'arrivée du
   *  front par rapport au dernier changement (`changedAt`), G = la case vient d'être gagnée (encre humide). */
  private prevBig = document.createElement('canvas');
  private tmpBig = document.createElement('canvas');
  readonly prevTexture: Texture;
  readonly delayTexture: Texture;
  private delayBytes: Uint8Array;
  changedAt = -1e9;
  /** Heure d'arrivée du front sur chaque case (s, horloge de la page) et case gagnée à son dernier changement. */
  private arrive: Float64Array;
  private gained: Uint8Array;
  /** Maître de chaque case au dernier dessin, et maître de chaque lieu (pour savoir d'où part l'encre). */
  private lordOfCell: (PlayerId | null)[] = [];
  private lieuOwner = new Map<number, PlayerId>();
  /** Fin du front (s, horloge de la page) pour chaque royaume qui a gagné ou perdu des cases au dernier changement. */
  private flowEnd = new Map<PlayerId, number>();
  /**
   * Frontières qui s'effacent pendant que l'encre coule : pour chaque royaume dont la frontière vient de changer,
   * l'ancienne frontière, le début et la fin du fondu (l'ancienne s'efface, la nouvelle apparaît au rythme du front).
   */
  fades = new Map<PlayerId, { old: BorderLoop[]; color: number; start: number; end: number }>();

  /** Avancement (0 à 1) du fondu de la frontière d'un royaume ; 1 s'il n'y en a pas. */
  fadeOf(id: PlayerId, now = performance.now() / 1000): number {
    const f = this.fades.get(id);
    if (!f) return 1;
    if (now >= f.end) { this.fades.delete(id); return 1; }
    return Math.max(0, (now - f.start) / (f.end - f.start));
  }

  constructor() {
    this.n = Math.ceil(CONFIG.world.size / CONFIG.territory.cell);
    this.canvas.width = this.canvas.height = this.n;
    this.ctx = this.canvas.getContext('2d')!;
    this.img = this.ctx.createImageData(this.n, this.n);
    this.big.width = this.big.height = this.n * PoliticalMap.UPSCALE;
    this.bctx = this.big.getContext('2d')!;
    this.kingdom = new Int16Array(this.n * this.n);
    this.zone = new Int32Array(this.n * this.n);
    this.texture = Texture.from(this.big);
    this.texture.source.scaleMode = 'linear';
    this.flatTexture = Texture.from(this.canvas);
    this.flatTexture.source.scaleMode = 'linear';
    this.prevBig.width = this.prevBig.height = this.tmpBig.width = this.tmpBig.height = this.big.width;
    this.arrive = new Float64Array(this.n * this.n).fill(-1e9);
    this.gained = new Uint8Array(this.n * this.n);
    this.prevTexture = Texture.from(this.prevBig);
    this.prevTexture.source.scaleMode = 'linear';
    this.delayBytes = new Uint8Array(this.n * this.n * 4);
    this.delayTexture = new Texture({ source: new BufferImageSource({
      resource: this.delayBytes, width: this.n, height: this.n, format: 'rgba8unorm', alphaMode: 'no-premultiply-alpha', scaleMode: 'linear',
    }) });
    this.lordOfCell = new Array(this.n * this.n).fill(null);
  }

  /** Fenêtre codée dans l'octet R de l'état d'une case : de −(séchage + 1) s à +`flow.maxDelay` s. */
  static flowSpan() {
    const F = CONFIG.politics.flow;
    return { past: F.drySeconds + 1, span: F.drySeconds + 1 + F.maxDelay };
  }

  /**
   * Image d'avant : l'image qui vient d'être remplacée, sauf sur les cases que le front n'a pas encore atteintes, qui
   * gardent l'image d'avant précédente (sans cela, un changement ailleurs sur la carte les ferait apparaître d'un coup).
   */
  private snapshotPrev(now: number) {
    const F = CONFIG.politics.flow, n = this.n, U = PoliticalMap.UPSCALE;
    const slack = F.noiseAmpU / 2 / F.speedU;
    const t = this.tmpBig.getContext('2d')!;
    t.clearRect(0, 0, this.tmpBig.width, this.tmpBig.height);
    t.drawImage(this.big, 0, 0);
    let pending = 0;
    t.save();
    t.beginPath();
    for (let c = 0; c < n * n; c++) {
      if (this.arrive[c] + slack <= now) continue;
      pending++;
      t.rect((c % n) * U, Math.floor(c / n) * U, U, U);
    }
    if (pending) {
      t.clip();
      t.clearRect(0, 0, this.tmpBig.width, this.tmpBig.height);
      t.drawImage(this.prevBig, 0, 0);
    }
    t.restore();
    const p = this.prevBig.getContext('2d')!;
    p.clearRect(0, 0, this.prevBig.width, this.prevBig.height);
    p.drawImage(this.tmpBig, 0, 0);
    this.prevTexture.source.update();
  }

  /**
   * Heure d'arrivée de l'encre sur chaque case qui change de maître : distance au lieu qui vient de changer de main le
   * plus proche (à défaut, au lieu le plus proche du nouveau ou de l'ancien maître), divisée par la vitesse du front.
   * Les autres cases gardent la leur. Écrit l'état des cases relativement à `now`.
   */
  private computeDelays(newLord: (PlayerId | null)[], buildings: readonly BuildingView[], now: number) {
    const F = CONFIG.politics.flow, n = this.n, cell = CONFIG.territory.cell, d = this.delayBytes;
    const { past, span } = PoliticalMap.flowSpan();
    const moved = buildings.filter((b) => this.lieuOwner.get(b.id) !== b.owner && b.owner !== NEUTRAL);
    const slack = F.noiseAmpU / 2 / F.speedU;
    this.flowEnd.clear();
    const reach = (id: PlayerId | null, t: number) => { if (id !== null) this.flowEnd.set(id, Math.max(this.flowEnd.get(id) ?? now, t + slack)); };
    for (let c = 0; c < n * n; c++) {
      const old = this.lordOfCell[c], cur = newLord[c];
      if (old !== cur) {
        const x = ((c % n) + 0.5) * cell, y = (Math.floor(c / n) + 0.5) * cell;
        let best = Infinity;
        for (const b of moved) best = Math.min(best, Math.hypot(b.x - x, b.y - y));
        if (best === Infinity) for (const b of buildings) if (b.owner === cur || b.owner === old) best = Math.min(best, Math.hypot(b.x - x, b.y - y));
        this.arrive[c] = now + (best === Infinity ? 0 : Math.min(F.maxDelay, best / F.speedU));
        this.gained[c] = cur !== null ? 1 : 0;
        reach(old, this.arrive[c]);
        reach(cur, this.arrive[c]);
      }
      const off = Math.max(-past, Math.min(F.maxDelay, this.arrive[c] - now));
      d[c * 4] = Math.round((255 * (off + past)) / span);
      d[c * 4 + 1] = this.gained[c] * 255;
      d[c * 4 + 3] = 255;
    }
    for (const b of buildings) this.lieuOwner.set(b.id, b.owner);
    this.lordOfCell = newLord;
    this.delayTexture.source.update();
  }

  /** Version du territoire déjà dessinée (pas de recalcul inutile). */
  private drawn = -1;

  /** Repeint seulement quand la version du territoire change (et au passage du placement à la partie). */
  update(t: TerritoryGrid | null, players: PlayerView[], colorOf: (p: PlayerId) => number, buildings: readonly BuildingView[] = []) {
    const P = CONFIG.politics, n = this.n, cell = CONFIG.territory.cell;
    if ((t?.version ?? -1) === this.drawn) return;
    this.drawn = t?.version ?? -1;
    const lap = lapper();
    // encre qui coule : on garde l'image d'avant et on note d'où part l'encre
    const now = performance.now() / 1000;
    this.snapshotPrev(now);
    lap('carte politique : image d’avant');
    // trous enclavés (pics, lacs, rivières) montrés comme au royaume qui les entoure
    const own = t ? fillHoles(t.owner, n, P.holeMaxCells) : null;
    const newLord: (PlayerId | null)[] = new Array(n * n).fill(null);
    if (t && own) for (let c = 0; c < n * n; c++) if (own[c] >= 0) newLord[c] = t.ids[own[c]];
    lap('carte politique : trous enclavés');
    this.computeDelays(newLord, buildings, now);
    lap('carte politique : front de l’encre');
    this.changedAt = now;
    const byId = new Map(players.map((p) => [p.id, p]));
    this.kingdom.fill(-1);
    this.zone.fill(-1);
    const lordIdx = new Map<PlayerId, number>();
    this.lords = [];
    const kOf = t ? t.ids.map((id) => {
      let i = lordIdx.get(id);
      if (i === undefined) { i = this.lords.length; this.lords.push(id); lordIdx.set(id, i); }
      return i;
    }) : [];
    if (t && own) {
      for (let c = 0; c < n * n; c++) {
        const o = own[c];
        if (o < 0) continue;
        this.kingdom[c] = kOf[o];
        this.zone[c] = zoneCastleOfCell(t, c) ?? -1;
      }
    }
    // couleurs, bordures et centres
    const data = this.img.data;
    const sums = this.lords.map(() => ({ x: 0, y: 0, cells: 0 }));
    const lordCol = this.lords.map((l) => colorOf(l));
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const c = j * n + i, k = this.kingdom[c], q = c * 4;
        if (k < 0) { data[q + 3] = 0; continue; }
        // un royaume se remplit d'une seule couleur
        const col = lordCol[k];
        const edge = (i > 0 && this.kingdom[c - 1] !== k) || (i < n - 1 && this.kingdom[c + 1] !== k) || (j > 0 && this.kingdom[c - n] !== k) || (j < n - 1 && this.kingdom[c + n] !== k);
        data[q] = (col >> 16) & 255; data[q + 1] = (col >> 8) & 255; data[q + 2] = col & 255;
        data[q + 3] = Math.round(255 * (edge ? P.border : P.minimapAlpha));
        const s = sums[k];
        s.x += (i + 0.5) * cell; s.y += (j + 0.5) * cell; s.cells++;
      }
    }
    this.ctx.putImageData(this.img, 0, 0);
    lap('carte politique : cases et couleurs');
    // frontières : un contour par royaume
    const before = new Map(this.borders.map((b) => [b.id, b]));
    this.borders = this.lords.map((lord, k) => ({ id: lord, color: lordCol[k], loops: wobble(contours(n, cell, (c) => this.kingdom[c] === k)) }));
    // fondu des frontières qui changent, au rythme du front de l'encre
    for (const [id, end] of this.flowEnd) {
      const old = before.get(id);
      if (end <= now) continue;
      this.fades.set(id, { old: old?.loops ?? [], color: old?.color ?? 0, start: now, end });
    }
    lap('carte politique : contours et tremblé');
    this.subBorders = this.computeSubBorders();
    lap('carte politique : sous-frontières');
    this.version++;
    // remplissage léger peint le long des mêmes contours (règle pair-impair : les enclaves restent vides)
    const B = this.bctx, size = this.big.width, sc = size / (n * cell);
    B.clearRect(0, 0, size, size);
    const path = (loops: BorderLoop[]) => {
      B.beginPath();
      for (const l of loops) {
        B.moveTo(l.pts[0] * sc, l.pts[1] * sc);
        for (let i = 2; i < l.pts.length; i += 2) B.lineTo(l.pts[i] * sc, l.pts[i + 1] * sc);
        B.closePath();
      }
    };
    const css = (c: number, a: number) => `rgba(${(c >> 16) & 255},${(c >> 8) & 255},${c & 255},${a})`;
    // aquarelle des cartes coloriées à la main : la couleur est posée le long de la frontière, à l'intérieur, et
    // s'estompe vers le cœur du royaume (plusieurs passes de plus en plus étroites) ; le pigment s'accumule au bord
    // (filet plus soutenu) ; le cœur ne garde qu'un lavis très léger.
    const band = (style: string | CanvasPattern, part: number) => {
      B.save();
      B.clip('evenodd');
      B.lineWidth = 2 * P.bandU * part * sc;
      B.lineJoin = 'round';
      B.strokeStyle = style;
      B.stroke();
      B.restore();
    };
    this.lords.forEach((_, k) => {
      path(this.borders[k].loops);
      // l'encre boit le papier : un peu de couleur passe le trait de la frontière, floue
      B.save();
      B.filter = `blur(${P.bleedBlur}px)`;
      B.lineWidth = 2 * P.bleedU * sc;
      B.strokeStyle = css(lordCol[k], P.bleedAlpha);
      B.stroke();
      B.restore();
      B.fillStyle = css(lordCol[k], P.alpha);
      B.fill('evenodd');
      for (let i = P.bandSteps; i >= 1; i--) band(css(lordCol[k], P.bandAlpha / P.bandSteps), i / P.bandSteps);
      band(css(lordCol[k], P.edgeAlpha), P.edgePart);
    });
    // motif propre à chaque royaume (celui de son seigneur) : distingue deux voisins de couleurs proches
    this.lords.forEach((lord, k) => {
      const pat = byId.get(lord)?.pattern ?? 0;
      if (!pat) return;
      const tile = patternTile(pat, lordCol[k]);
      const fill = B.createPattern(tile, 'repeat');
      if (!fill) return;
      path(this.borders[k].loops);
      band(fill, P.patternPart);
    });
    // grain du papier : retire un peu de pigment par endroits, comme une aquarelle qui a séché
    const gp = B.createPattern(grain(), 'repeat');
    if (gp) {
      B.save();
      B.globalCompositeOperation = 'destination-out';
      B.fillStyle = gp;
      B.fillRect(0, 0, size, size);
      B.restore();
    }
    lap('carte politique : aquarelle (canvas 2D)');
    this.texture.source.update();
    this.flatTexture.source.update();
    lap('carte politique : envoi des textures');
    this.areas = this.lords.map((lord, k) => ({ lord, x: sums[k].x / (sums[k].cells || 1), y: sums[k].y / (sums[k].cells || 1), cells: sums[k].cells }));
  }

  /** Royaume (index) et château dont dépend la case qui contient (x, y) ; −1 hors carte ou sans propriétaire. */
  private zoneAt(x: number, y: number): { k: number; z: number } {
    const cell = CONFIG.territory.cell, i = Math.floor(x / cell), j = Math.floor(y / cell);
    if (i < 0 || j < 0 || i >= this.n || j >= this.n) return { k: -1, z: -1 };
    const c = j * this.n + i;
    return { k: this.kingdom[c], z: this.zone[c] };
  }

  /**
   * Sous-frontières : le contour lissé de chaque sous-zone, dont on garde les morceaux qui longent une autre sous-zone
   * du même royaume (pas la frontière du royaume). Chaque limite est tracée une fois, depuis le château de plus petit id.
   */
  private computeSubBorders(): number[][] {
    const n = this.n, cell = CONFIG.territory.cell, out: number[][] = [];
    const ids = [...new Set(this.zone)].filter((z) => z >= 0).sort((a, b) => a - b);
    for (const z of ids) {
      for (const l of contours(n, cell, (c) => this.zone[c] === z)) {
        let cur: number[] = [];
        const flush = () => { if (cur.length >= 4) out.push(cur); cur = []; };
        const m = l.pts.length;
        for (let i = 0; i < m; i += 2) {
          const x0 = l.pts[i], y0 = l.pts[i + 1], x1 = l.pts[(i + 2) % m], y1 = l.pts[(i + 3) % m];
          const len = Math.hypot(x1 - x0, y1 - y0) || 1;
          const nx = (-(y1 - y0) / len) * cell * 0.5, ny = ((x1 - x0) / len) * cell * 0.5;
          const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
          const a = this.zoneAt(mx + nx, my + ny), b = this.zoneAt(mx - nx, my - ny);
          const other = a.z === z ? b.z : b.z === z ? a.z : -1;
          const inner = a.k >= 0 && a.k === b.k && other > z;
          if (inner) { if (cur.length === 0) cur.push(x0, y0); cur.push(x1, y1); } else flush();
        }
        flush();
      }
    }
    return out;
  }

  /** Cases de la sous-zone d'un château (`castle`) ou gagnées par un bâtiment (`source`), pour le survol. */
  cellsOf(t: TerritoryGrid, what: { castle: EntityId } | { source: EntityId }): (c: number) => boolean {
    if ('castle' in what) return (c) => this.zone[c] === what.castle;
    const s = t.srcIds.indexOf(what.source);
    return (c) => s >= 0 && t.src[c] === s;
  }

  /**
   * Où poser le nom d'un royaume, boîte de demi-taille `hw` × `hh` (unités monde) : toujours entièrement dans la carte ;
   * dans sa zone si le nom y tient, au plus près du centre de la zone ; sinon là où il en couvre le plus. Les centres
   * essayés sont ceux des cases du royaume, la boîte est testée en `NAME_SAMPLES` points. Rend les meilleures places,
   * de la meilleure à la moins bonne, assez éloignées l'une de l'autre (repli si une étiquette occupe la première).
   */
  namePlaces(a: KingdomArea, hw: number, hh: number): NamePlace[] {
    const n = this.n, cell = CONFIG.territory.cell, size = CONFIG.world.size;
    const cx = (x: number) => Math.min(size - hw, Math.max(hw, x)), cy = (y: number) => Math.min(size - hh, Math.max(hh, y));
    const fallback = [{ x: cx(a.x), y: cy(a.y), inside: 0 }];
    const k = this.lords.indexOf(a.lord);
    if (k < 0) return fallback;
    const [SX, SY] = NAME_SAMPLES;
    const at = (x: number, y: number) => {
      const i = Math.floor(x / cell), j = Math.floor(y / cell);
      return i >= 0 && j >= 0 && i < n && j < n && this.kingdom[j * n + i] === k;
    };
    const all: { x: number; y: number; inside: number; d: number }[] = [];
    for (let c = 0; c < n * n; c++) {
      if (this.kingdom[c] !== k) continue;
      const i = c % n, x = cx((i + 0.5) * cell), y = cy(((c - i) / n + 0.5) * cell);
      let inside = 0;
      for (let b = 0; b < SY; b++) for (let q = 0; q < SX; q++) if (at(x - hw + (2 * hw * q) / (SX - 1), y - hh + (2 * hh * b) / (SY - 1))) inside++;
      all.push({ x, y, inside: inside / (SX * SY), d: Math.hypot(x - a.x, y - a.y) });
    }
    all.sort((p, q) => q.inside - p.inside || p.d - q.d);
    const out: NamePlace[] = [];
    for (const p of all) {
      if (out.length >= NAME_PLACES) break;
      if (out.some((o) => Math.abs(o.x - p.x) < hw && Math.abs(o.y - p.y) < hh * 2)) continue;
      out.push({ x: p.x, y: p.y, inside: p.inside });
    }
    return out.length ? out : fallback;
  }

  /** Royaume dont la zone couvre ce point (null : aucun). */
  lordAt(x: number, y: number): PlayerId | null {
    const cell = CONFIG.territory.cell, i = Math.floor(x / cell), j = Math.floor(y / cell);
    if (i < 0 || j < 0 || i >= this.n || j >= this.n) return null;
    const k = this.kingdom[j * this.n + i];
    return k < 0 ? null : this.lords[k];
  }
}
