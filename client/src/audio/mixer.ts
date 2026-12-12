// Règles du mélange des effets sonores (pures, testées) : combien de sons à la fois, lesquels on garde, et à quel
// volume on entend ce qui arrive ailleurs sur la carte. Réglages : CONFIG.sound.
import { CONFIG } from '@tdr/shared';

export interface Voice { name: string; prio: number; start: number }

/** Décision pour un nouveau son : le jouer (en coupant éventuellement `steal`), ou non. */
export type Admit = { play: false } | { play: true; steal: Voice | null };

/** Peut-on jouer `name` (importance `prio`) à l'instant `now` (ms), vu les sons en cours `voices` ? */
export function admit(voices: Voice[], name: string, prio: number, now: number): Admit {
  const S = CONFIG.sound;
  const same = voices.filter((v) => v.name === name);
  if (same.length >= S.maxSame) return { play: false };
  if (same.some((v) => now - v.start < S.sameGapMs)) return { play: false };
  if (voices.length < S.maxVoices) return { play: true, steal: null };
  // plein : on coupe le moins important (le plus ancien à égalité), s'il l'est strictement moins que le nouveau
  let low: Voice | null = null;
  for (const v of voices) if (!low || v.prio < low.prio || (v.prio === low.prio && v.start < low.start)) low = v;
  return low && low.prio < prio ? { play: true, steal: low } : { play: false };
}

/** Écran vu par la caméra : centre (monde), zoom, taille en pixels. */
export interface Ear { x: number; y: number; zoom: number; w: number; h: number }

/** Volume (0 à 1) d'un son arrivé en (x, y) chez un autre royaume : 0 hors de l'écran (plus la marge) ou de trop loin ;
 *  1 au centre de l'écran à `fullZoom` ou plus près, `edgeGain` au bord, × `othersGain`. */
export function nearGain(ear: Ear, x: number, y: number): number {
  const N = CONFIG.sound.nearby;
  if (ear.zoom < N.minZoom) return 0;
  const sx = (x - ear.x) * ear.zoom, sy = (y - ear.y) * ear.zoom;
  const hw = ear.w / 2 + N.marginPx, hh = ear.h / 2 + N.marginPx;
  if (Math.abs(sx) > hw || Math.abs(sy) > hh) return 0;
  const d = Math.min(1, Math.hypot(sx / hw, sy / hh) / Math.SQRT2 * 1.4);
  const place = 1 - (1 - N.edgeGain) * d;
  const far = Math.min(1, (ear.zoom - N.minZoom) / Math.max(1e-6, N.fullZoom - N.minZoom) * 0.6 + 0.4);
  return place * far * N.othersGain;
}
