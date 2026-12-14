// Mesure des performances dans le navigateur (`?perf=1`, point 1 du 2026-12-14) : temps cumulé de chaque partie du
// rendu, de la simulation (bots, tick, vue) et de l'interface, lu par `window.__perf.report()`. Sans `?perf=1`,
// `timed` appelle seulement la fonction : rien ne change à la partie ni à l'image.
export const perfOn = new URLSearchParams(location.search).get('perf') === '1';

const acc = new Map<string, { ms: number; n: number }>();
let started = performance.now();
let frames = 0;
let worstFrame = 0;

function add(name: string, ms: number) {
  const e = acc.get(name) ?? acc.set(name, { ms: 0, n: 0 }).get(name)!;
  e.ms += ms;
  e.n++;
}

/** Chronomètre à étapes : `lap('nom')` compte le temps écoulé depuis l'étape précédente. */
export function lapper(): (name: string) => void {
  if (!perfOn) return () => {};
  let t = performance.now();
  return (name) => { const n = performance.now(); add(name, n - t); t = n; };
}

export function timed<T>(name: string, f: () => T): T {
  if (!perfOn) return f();
  const t0 = performance.now();
  const r = f();
  add(name, performance.now() - t0);
  return r;
}

/** Une image affichée (intervalle depuis la précédente, en ms). */
export function frameDone(dtMs: number) {
  if (!perfOn) return;
  frames++;
  if (dtMs > worstFrame) worstFrame = dtMs;
}

export function perfReset() { acc.clear(); started = performance.now(); frames = 0; worstFrame = 0; }

/** Bilan depuis le dernier `perfReset` : images/s, et pour chaque partie le temps moyen par image (ms). */
export function perfReport(extra: Record<string, number> = {}) {
  const secs = (performance.now() - started) / 1000;
  const parts = Object.fromEntries([...acc].sort((a, b) => b[1].ms - a[1].ms).map(([k, v]) => [k, { msParImage: +(v.ms / Math.max(1, frames)).toFixed(2), msParAppel: +(v.ms / Math.max(1, v.n)).toFixed(2), appels: v.n }]));
  return { secondes: +secs.toFixed(1), images: frames, imagesParSeconde: +(frames / secs).toFixed(1), pireImageMs: +worstFrame.toFixed(0), ...extra, parts };
}
