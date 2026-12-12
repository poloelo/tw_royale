// Blasons des royaumes (refonte, étape 5) : un écu de la couleur du royaume, chargé du motif de sa zone sur la carte
// (`PlayerView.pattern`, 0 = plein). Couleur et motif ensemble sont propres à chaque royaume (`assignColors`). La
// géométrie est calculée une fois par motif, en unités de l'écu (largeur 1, hauteur 1,2), puis tracée par PixiJS
// (château, colonnes) ou en SVG (classement, diplomatie, fin de partie).
import type { Graphics } from 'pixi.js';
import { INK_COLOR } from '@tdr/shared';

type P = [number, number];

/** Contour de l'écu (convexe) : chef droit, flancs, pointe arrondie. */
const SHIELD: P[] = (() => {
  const pts: P[] = [[0, 0], [1, 0], [1, 0.55]];
  const q = (a: P, c: P, b: P, t: number): P => [(1 - t) ** 2 * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1]];
  for (let i = 1; i <= 6; i++) pts.push(q([1, 0.55], [1, 1.0], [0.5, 1.2], i / 6));
  for (let i = 1; i <= 5; i++) pts.push(q([0.5, 1.2], [0, 1.0], [0, 0.55], i / 6));
  pts.push([0, 0.55]);
  return pts;
})();

/** Segment coupé à l'écu (Cyrus–Beck sur le polygone convexe), ou null s'il est dehors. */
function clipSegment(a: P, b: P): [P, P] | null {
  let t0 = 0, t1 = 1;
  const dx = b[0] - a[0], dy = b[1] - a[1];
  for (let i = 0; i < SHIELD.length; i++) {
    const p = SHIELD[i], q = SHIELD[(i + 1) % SHIELD.length];
    // normale intérieure (contour dans le sens horaire à l'écran, y vers le bas)
    const nx = -(q[1] - p[1]), ny = q[0] - p[0];
    const num = nx * (a[0] - p[0]) + ny * (a[1] - p[1]), den = nx * dx + ny * dy;
    if (Math.abs(den) < 1e-12) { if (num < 0) return null; continue; }
    const t = -num / den;
    if (den > 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
    if (t0 > t1) return null;
  }
  return [[a[0] + dx * t0, a[1] + dy * t0], [a[0] + dx * t1, a[1] + dy * t1]];
}

/** Polygone coupé à l'écu (Sutherland–Hodgman). */
function clipPoly(poly: P[]): P[] {
  let out = poly;
  for (let i = 0; i < SHIELD.length && out.length; i++) {
    const p = SHIELD[i], q = SHIELD[(i + 1) % SHIELD.length];
    const side = (v: P) => -(q[1] - p[1]) * (v[0] - p[0]) + (q[0] - p[0]) * (v[1] - p[1]);
    const input = out;
    out = [];
    for (let k = 0; k < input.length; k++) {
      const c = input[k], d = input[(k + 1) % input.length], sc = side(c), sd = side(d);
      if (sc >= 0) out.push(c);
      if ((sc >= 0) !== (sd >= 0)) { const t = sc / (sc - sd); out.push([c[0] + (d[0] - c[0]) * t, c[1] + (d[1] - c[1]) * t]); }
    }
  }
  return out;
}

const inside = (v: P) => SHIELD.every((p, i) => {
  const q = SHIELD[(i + 1) % SHIELD.length];
  return -(q[1] - p[1]) * (v[0] - p[0]) + (q[0] - p[0]) * (v[1] - p[1]) >= 0;
});

export interface BlasonShapes { lines: [P, P][]; width: number; dots: P[]; polys: P[][] }

const cache = new Map<number, BlasonShapes>();

/** Pièces du motif n° k sur l'écu : rayures (traits), semé (points), échiqueté (carreaux). */
export function blasonShapes(k: number): BlasonShapes {
  const hit = cache.get(k);
  if (hit) return hit;
  const s: BlasonShapes = { lines: [], width: 0.09, dots: [], polys: [] };
  const add = (a: P, b: P) => { const c = clipSegment(a, b); if (c) s.lines.push(c); };
  const step = 0.27;
  switch (k) {
    case 1: for (let c = step / 2; c < 2.3; c += step) add([c + 0.1, -0.1], [c - 1.4, 1.4]); break; // barré
    case 2: for (let c = step / 2 - 1.3; c < 1.1; c += step) add([c - 0.1, -0.1], [c + 1.4, 1.4]); break; // bandé
    case 3: for (let r = 0; r < 6; r++) for (let q = 0; q < 5; q++) { const v: P = [0.16 + q * 0.23 + (r % 2) * 0.115, 0.14 + r * 0.2]; if (inside(v)) s.dots.push(v); } break; // semé
    case 4: s.width = 0.06; for (let c = step / 2; c < 2.3; c += step * 1.2) { add([c + 0.1, -0.1], [c - 1.4, 1.4]); add([c - 1.4, -0.1], [c + 0.1, 1.4]); } break; // fretté
    case 5: for (let r = 0; r < 5; r++) for (let q = 0; q < 4; q++) if ((r + q) % 2 === 0) { const x = q * 0.25, y = r * 0.25; const p = clipPoly([[x, y], [x + 0.25, y], [x + 0.25, y + 0.25], [x, y + 0.25]]); if (p.length >= 3) s.polys.push(p); } break; // échiqueté
    case 6: for (let y = 0.15; y < 1.2; y += 0.22) add([-0.1, y], [1.1, y]); break; // fascé
    case 7: for (let x = 0.125; x < 1; x += 0.25) add([x, -0.1], [x, 1.3]); break; // palé
  }
  cache.set(k, s);
  return s;
}

/** Couleur des pièces : la couleur du royaume assombrie, comme le motif de sa zone sur la carte. */
const charge = (c: number) => (Math.round(((c >> 16) & 255) * 0.5) << 16) | (Math.round(((c >> 8) & 255) * 0.5) << 8) | Math.round((c & 255) * 0.5);

/** Contour de l'écu (PixiJS), largeur `w`, centré en (x, y) : liste plate de coordonnées. */
export function shieldPoly(x: number, y: number, w: number): number[] {
  const ox = x - w / 2, oy = y - (w * 1.2) / 2;
  return SHIELD.flatMap(([u, v]) => [ox + u * w, oy + v * w]);
}

/** Écu (PixiJS) de largeur `w`, centré en (x, y). */
export function drawBlason(g: Graphics, x: number, y: number, w: number, color: number, pattern: number, alpha = 1) {
  const h = w * 1.2, ox = x - w / 2, oy = y - h / 2;
  const pts = SHIELD.flatMap(([u, v]) => [ox + u * w, oy + v * w]);
  g.poly(pts).fill({ color, alpha });
  const s = blasonShapes(pattern), dark = charge(color);
  for (const p of s.polys) g.poly(p.flatMap(([u, v]) => [ox + u * w, oy + v * w])).fill({ color: dark, alpha });
  for (const [a, b] of s.lines) g.moveTo(ox + a[0] * w, oy + a[1] * w).lineTo(ox + b[0] * w, oy + b[1] * w);
  if (s.lines.length) g.stroke({ width: s.width * w, color: dark, alpha });
  for (const [u, v] of s.dots) g.circle(ox + u * w, oy + v * w, 0.055 * w).fill({ color: dark, alpha });
  g.poly(pts).stroke({ width: Math.max(1, w * 0.08), color: INK_COLOR, alpha });
}

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const f = (n: number) => n.toFixed(3);

/** Écu en SVG (HTML), `size` px de large. */
export function blasonSvg(color: number, pattern: number, size = 14, title = '', traitor = false): string {
  const s = blasonShapes(pattern), dark = hex(charge(color));
  const d = 'M' + SHIELD.map(([u, v]) => `${f(u)} ${f(v)}`).join('L') + 'Z';
  let body = `<path d="${d}" fill="${hex(color)}"/>`;
  for (const p of s.polys) body += `<path d="M${p.map(([u, v]) => `${f(u)} ${f(v)}`).join('L')}Z" fill="${dark}"/>`;
  if (s.lines.length) body += `<path d="${s.lines.map(([a, b]) => `M${f(a[0])} ${f(a[1])}L${f(b[0])} ${f(b[1])}`).join('')}" stroke="${dark}" stroke-width="${s.width}" fill="none"/>`;
  for (const [u, v] of s.dots) body += `<circle cx="${f(u)}" cy="${f(v)}" r="0.055" fill="${dark}"/>`;
  // marque du traître : une barre noire en travers de l'écu (`lieux.betrayal`)
  if (traitor) body += `<clipPath id="bt"><path d="${d}"/></clipPath><path clip-path="url(#bt)" d="M1.05 -0.05L-0.05 1.25" stroke="#151110" stroke-width="0.2"/>`;
  body += `<path d="${d}" fill="none" stroke="${hex(INK_COLOR)}" stroke-width="0.08" stroke-linejoin="round"/>`;
  return `<svg class="blason" viewBox="-0.06 -0.06 1.12 1.32" width="${size}" height="${Math.round(size * 1.18)}" aria-hidden="true">${title ? `<title>${title}</title>` : ''}${body}</svg>`;
}
