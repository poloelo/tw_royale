// Jauge d'envoi (Paul, 2026-12-17) : pas de la molette, sans DOM (testé dans shared/test).
import { CONFIG } from '@tdr/shared';

/** Part (1 à 100 %) après un cran de molette (`dir` +1 ou −1). `menAt(p)` : hommes qui partiraient à p %. Tant qu'il
 *  en part moins de `hud.gauge.fineBelow`, un cran ajoute ou retire un homme (la plus petite part qui change le
 *  nombre) ; au-delà, `hud.gauge.pctStep` %, calé sur ses multiples (37 → 40 ou 35). */
export function gaugeStep(pct: number, dir: number, menAt: (p: number) => number): number {
  const G = CONFIG.hud.gauge;
  const men = menAt(pct);
  if (dir > 0 ? men < G.fineBelow : men <= G.fineBelow) {
    for (let p = pct + dir; p >= 1 && p <= 100; p += dir) if (menAt(p) !== men) return p;
    return pct;
  }
  const st = G.pctStep;
  const next = dir > 0 ? Math.floor(pct / st) * st + st : Math.ceil(pct / st) * st - st;
  return Math.max(1, Math.min(100, next));
}

/** Lâcher à plus de `hud.gauge.cancelPx` px d'écran du point d'appui : annulé. */
export const gaugeCancelled = (from: { x: number; y: number }, at: { x: number; y: number }) =>
  Math.hypot(at.x - from.x, at.y - from.y) > CONFIG.hud.gauge.cancelPx;
