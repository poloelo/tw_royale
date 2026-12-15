// Dessine la carte dans un canvas (contours organiques, relief ombré). Aucun quadrillage.
import { CONFIG, classifyNatural, T, type Terrain } from '@tdr/shared';

// Même palette parchemin que le rendu principal (utilisé pour la minimap).
const COLORS: Record<number, [number, number, number]> = {
  [T.plain]: [206, 207, 160],
  [T.forest]: [128, 152, 104],
  [T.mountain]: [184, 168, 146],
  [T.peak]: [240, 236, 226],
  [T.lake]: [120, 158, 172],
};
const WATER = 'rgb(112,150,168)';
const SAND: [number, number, number] = [222, 204, 160];

/**
 * Les champs de bruit sont échantillonnés sur une grille moyenne puis interpolés
 * à haute résolution : les contours (lacs, forêts, montagnes) restent courbes et doux.
 */
export function renderTerrain(t: Terrain, px = 400, sample = 300): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = px;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(px, px);
  const ss = t.size / (sample - 1);
  const E = new Float32Array(sample * sample), M = new Float32Array(sample * sample);
  for (let j = 0; j < sample; j++) {
    for (let i = 0; i < sample; i++) {
      E[j * sample + i] = t.fields.elev(i * ss, j * ss);
      M[j * sample + i] = t.fields.moist(i * ss, j * ss);
    }
  }
  const bil = (A: Float32Array, fx: number, fy: number) => {
    const i = Math.min(sample - 2, Math.floor(fx)), j = Math.min(sample - 2, Math.floor(fy));
    const u = fx - i, v = fy - j;
    const k = j * sample + i;
    return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + sample] * (1 - u) + A[k + sample + 1] * u) * v;
  };
  const th = t.thresholds;
  const f = (sample - 1) / px;
  const d = 1.5; // pas (en pixels de sortie) pour l'ombrage
  for (let j = 0; j < px; j++) {
    for (let i = 0; i < px; i++) {
      const k = j * px + i;
      const fx = (i + 0.5) * f, fy = (j + 0.5) * f;
      const e = bil(E, fx, fy);
      const type = classifyNatural(e, bil(M, fx, fy), th);
      let [r, g, b] = COLORS[type];
      if (type === T.lake) {
        const depth = Math.min(1, (th.lake - e) * 12);
        r -= depth * 20; g -= depth * 30; b -= depth * 25;
      } else {
        if (e < th.lake + 0.004) [r, g, b] = SAND; // rive (étroite)
        // relief ombré (lumière du nord-ouest), plus marqué en montagne
        const ex = bil(E, Math.min(sample - 1.001, fx + d * f), fy) - bil(E, Math.max(0, fx - d * f), fy);
        const ey = bil(E, fx, Math.min(sample - 1.001, fy + d * f)) - bil(E, fx, Math.max(0, fy - d * f));
        const relief = type === T.mountain || type === T.peak ? 1 : 0.35;
        const sh = Math.max(0.75, Math.min(1.2, 1 - (ex + ey) * 25 * relief));
        r *= sh; g *= sh; b *= sh;
        
      }
      img.data[k * 4] = r; img.data[k * 4 + 1] = g; img.data[k * 4 + 2] = b; img.data[k * 4 + 3] = 255;
    }
  }
  const s = t.size / px;
  ctx.putImageData(img, 0, 0);
  // rivières : courbes lisses passant par les milieux des segments
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const river of t.rivers) {
    ctx.beginPath();
    ctx.moveTo(river[0].x / s, river[0].y / s);
    for (let i = 1; i < river.length - 1; i++) {
      const mx = (river[i].x + river[i + 1].x) / 2, my = (river[i].y + river[i + 1].y) / 2;
      ctx.quadraticCurveTo(river[i].x / s, river[i].y / s, mx / s, my / s);
    }
    const last = river[river.length - 1];
    ctx.lineTo(last.x / s, last.y / s);
    ctx.strokeStyle = 'rgb(200,184,140)';
    ctx.lineWidth = (CONFIG.terrain.riverWidth + 8) / s;
    ctx.stroke();
    ctx.strokeStyle = WATER;
    ctx.lineWidth = CONFIG.terrain.riverWidth / s;
    ctx.stroke();
  }
  // gués : eau peu profonde, plus claire, avec des pierres de passage
  // rework « routes » (Paul, 2026-12-15) : plus de gués, des ponts à la place
  for (const fd of CONFIG.routes.fordsAsBridges ? [] : t.fords) {
    ctx.fillStyle = 'rgba(150,190,200,0.9)';
    ctx.beginPath();
    ctx.arc(fd.x / s, fd.y / s, (CONFIG.terrain.riverWidth * 0.62) / s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(215,205,170,0.95)';
    for (let k = -1; k <= 1; k++) {
      ctx.beginPath();
      ctx.arc((fd.x + k * 8) / s, (fd.y - k * 8) / s, 4 / s, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return canvas;
}
