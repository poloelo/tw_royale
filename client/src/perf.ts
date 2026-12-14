// Mesure des performances dans le navigateur (`?perf=1`, point 1 du 2026-12-14) : temps cumulé de chaque partie du
// rendu, de la simulation (bots, tick, vue) et de l'interface, lu par `window.__perf.report()`. Sans `?perf=1`,
// `timed` appelle seulement la fonction : rien ne change à la partie ni à l'image.
export const perfOn = new URLSearchParams(location.search).get('perf') === '1';
const gpuWait = perfOn && new URLSearchParams(location.search).get('gpu') === '1';
const onePixel = new Uint8Array(4);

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

export function perfReset() { acc.clear(); started = performance.now(); frames = 0; worstFrame = 0; countersReset(); }

/** Bilan depuis le dernier `perfReset` : images/s, et pour chaque partie le temps moyen par image (ms). */
export function perfReport(extra: Record<string, number> = {}) {
  const secs = (performance.now() - started) / 1000;
  const parts = Object.fromEntries([...acc].sort((a, b) => b[1].ms - a[1].ms).map(([k, v]) => [k, { msParImage: +(v.ms / Math.max(1, frames)).toFixed(2), msParAppel: +(v.ms / Math.max(1, v.n)).toFixed(2), appels: v.n }]));
  // temps non attribué : intervalle moyen entre deux images moins ce que mesurent les postes de premier niveau
  // (image, rendu Pixi, vue reçue, simulation) ; le reste se passe hors de notre code (navigateur, GPU, ramasse-miettes)
  const top = ['image : total (JS)', 'pixi : rendu', 'interface : vue reçue', 'simulation : bots', 'simulation : tick', 'simulation : vue', 'minuteries', ...[...acc.keys()].filter((k) => k.startsWith('événement : '))];
  const interval = (secs * 1000) / Math.max(1, frames);
  const mine = top.reduce((s, k) => s + (acc.get(k)?.ms ?? 0), 0) / Math.max(1, frames);
  const temps = { 'intervalle moyen entre deux images (ms)': +interval.toFixed(2), 'mesuré par les postes de premier niveau (ms)': +mine.toFixed(2), 'non attribué (ms)': +(interval - mine).toFixed(2) };
  return { secondes: +secs.toFixed(1), images: frames, imagesParSeconde: +(frames / secs).toFixed(1), pireImageMs: +worstFrame.toFixed(0), ...extra, temps, compteurs: counterReport(frames), parts };
}

// ---- compteurs du rendu Pixi (2026-12-14, étape 2 de la recherche des 36 ms) ----------------------------------
// À chaque rendu : objets parcourus, affichés, Graphics dont le tracé a changé (à retrianguler) et leurs instructions,
// textes dont le contenu a changé (redessinés sur un canevas puis renvoyés au GPU), filtres ; pendant le rendu :
// appels de dessin WebGL et envois de textures (nombre et octets). Moyennes par image dans `perfReport`.

type Node = { label?: string; children?: Node[]; visible?: boolean; renderable?: boolean; filters?: unknown; constructor: { name: string };
  context?: { dirty?: boolean; instructions?: unknown[] }; text?: unknown; style?: unknown; _didGraphicsUpdate?: boolean };

const counts = new Map<string, number>();
const bump = (k: string, n = 1) => counts.set(k, (counts.get(k) ?? 0) + n);
const lastText = new WeakMap<object, string>();
const filterKinds = new Map<string, number>();
/** Graphics retracés et textes changés, par calque (étiquette Pixi du plus proche parent qui en a une). */
const byLayer = new Map<string, number>();
const texSizes = new Map<string, number>();
const ctxLayer = new WeakMap<object, string>();
const tally = (m: Map<string, number>, k: string, n = 1) => m.set(k, (m.get(k) ?? 0) + n);
let renders = 0;
let rendererInfo: Record<string, string | number> = {};

function walk(n: Node, shown: boolean, layer = 'scène') {
  if (n.label && n.label !== n.constructor.name) layer = n.label;
  bump('objets parcourus');
  const vis = shown && n.visible !== false && n.renderable !== false;
  if (vis) bump('objets affichés');
  const f = n.filters as unknown[] | null | undefined;
  if (vis && f && (Array.isArray(f) ? f.length : true)) {
    bump('objets avec filtre');
    for (const x of Array.isArray(f) ? f : [f]) { const k = (x as { constructor: { name: string } }).constructor.name; filterKinds.set(k, (filterKinds.get(k) ?? 0) + 1); }
  }
  if (n.context && Array.isArray(n.context.instructions)) {
    bump('Graphics');
    if (vis) {
      bump('Graphics affichés');
      bump('instructions des Graphics affichés', n.context.instructions.length);
      if (n.context.dirty) { ctxLayer.set(n.context, layer); bump('Graphics retracés'); bump('instructions retracées', n.context.instructions.length); tally(byLayer, `retracé : ${layer}`, n.context.instructions.length); }
    }
  } else if (typeof n.text === 'string' && n.style !== undefined) {
    bump('textes');
    if (vis) {
      bump('textes affichés');
      const key = n.text + '§' + JSON.stringify((n.style as { _fontFamily?: unknown; fontSize?: unknown; fill?: unknown }).fontSize ?? '');
      if (lastText.get(n) !== key) { lastText.set(n, key); bump('textes changés'); tally(byLayer, `texte changé : ${layer}`); }
    }
  } else if (n.constructor.name === 'Sprite') { if (vis) bump('sprites affichés'); }
  else if (n.constructor.name === 'ParticleContainer') { if (vis) bump('ParticleContainer affichés'); }
  else if (n.constructor.name === 'Mesh' || n.constructor.name === 'MeshSimple') { if (vis) bump('maillages (shaders) affichés'); }
  for (const c of n.children ?? []) walk(c, vis, layer);
}

/** Étiquette chaque calque d'un objet (ses champs qui sont des objets Pixi) par le nom de son champ, pour les compteurs. */
export function labelLayers(owner: object, prefix = '') {
  if (!perfOn) return;
  const unnamed = (n: Node) => !n.label || n.label === n.constructor.name;
  for (const [k, v] of Object.entries(owner)) {
    if (!v || typeof v !== 'object') continue;
    // l'objet Pixi lui-même, ou celui que porte un de nos objets (container, root, mesh, sprite)
    const o = v as Record<string, unknown>;
    const n = (Array.isArray(o.children) ? o : [o.container, o.root, o.mesh, o.sprite].find((x) => x && typeof x === 'object' && Array.isArray((x as Node).children))) as Node | undefined;
    if (n && unnamed(n)) n.label = prefix + k;
  }
}

/** Branche les compteurs sur le moteur : `stage` parcouru avant chaque rendu, appels WebGL comptés pendant. */
export function pixiCounters(renderer: { gl?: WebGL2RenderingContext; resolution: number; width: number; height: number; render: (...a: unknown[]) => unknown }, stage: Node) {
  if (!perfOn) return;
  const gl = renderer.gl;
  if (gl) {
    const dims = (a: unknown[]) => {
      const n = a.filter((x) => typeof x === 'number') as number[];
      const src = a[a.length - 1] as { width?: number; height?: number; constructor?: { name: string } } | null;
      return src && typeof src === 'object' && src.width ? `${src.width}×${src.height} (${src.constructor?.name})` : `${n[3]}×${n[4]}`;
    };
    const wrap = (name: keyof WebGL2RenderingContext, label: string, bytes?: (a: unknown[]) => number) => {
      const f = (gl[name] as unknown as (...a: unknown[]) => unknown).bind(gl);
      (gl as unknown as Record<string, unknown>)[name] = (...a: unknown[]) => { bump(label); if (bytes) { const b = bytes(a); bump('octets envoyés (textures)', b); tally(texSizes, dims(a)); } return f(...a); };
    };
    wrap('drawElements', 'appels de dessin');
    wrap('drawArrays', 'appels de dessin');
    wrap('drawElementsInstanced', 'appels de dessin');
    wrap('drawArraysInstanced', 'appels de dessin');
    const px = (a: unknown[]) => {
      // texImage2D(target, level, internal, width, height, …) ou texImage2D(target, level, internal, format, type, source)
      if (typeof a[3] === 'number' && typeof a[4] === 'number' && a.length >= 9) return a[3] * a[4] * 4;
      const src = a[a.length - 1] as { width?: number; height?: number } | null;
      return (src?.width ?? 0) * (src?.height ?? 0) * 4;
    };
    wrap('texImage2D', 'envois de textures', px);
    wrap('texSubImage2D', 'envois de textures', (a) => (typeof a[4] === 'number' && typeof a[5] === 'number' && a.length >= 9 ? a[4] * a[5] * 4 : px(a)));
    wrap('bufferData', 'envois de tampons');
    wrap('bufferSubData', 'envois de tampons');
    wrap('useProgram', 'changements de shader');
    wrap('bindTexture', 'liaisons de texture');
  }
  // reconstruction des lots (Pixi 8) : dès qu'un Graphics d'un groupe de rendu change, toutes les instructions du
  // groupe sont recollectées et leurs sommets recopiés ; on compte ces reconstructions, leur durée et leur taille
  const rg = (renderer as unknown as { renderGroup?: Record<string, unknown> }).renderGroup;
  if (rg && typeof rg._buildInstructions === 'function') {
    const build = (rg._buildInstructions as (g: { root: Node; instructionSet: { instructionSize: number } }, r: unknown) => void).bind(rg);
    rg._buildInstructions = (g: { root: Node; instructionSet: { instructionSize: number } }, r: unknown) => {
      const t0 = performance.now();
      build(g, r);
      const ms = performance.now() - t0;
      bump('reconstructions de lots');
      bump('ms de reconstruction de lots', ms);
      tally(byLayer, `lots reconstruits : ${g.root.label ?? g.root.constructor.name}`);
    };
  }
  // préparation (mise à jour des groupes, retracés, lots, envoi des sommets) et envoi des tampons de lots ; le reste
  // de « pixi : rendu » est l'exécution des appels de dessin
  if (rg && typeof rg._updateRenderGroups === 'function') {
    const upd = (rg._updateRenderGroups as (g: unknown) => void).bind(rg);
    let depth = 0;
    rg._updateRenderGroups = (g: unknown) => {
      if (depth++ > 0) { try { upd(g); } finally { depth--; } return; }
      const t0 = performance.now();
      try { upd(g); } finally { depth--; bump('ms de préparation (groupes, retracés, lots)', performance.now() - t0); }
    };
  }
  const batch = (renderer as unknown as { renderPipes?: { batch?: Record<string, unknown> } }).renderPipes?.batch;
  if (batch && typeof batch.upload === 'function') {
    const up = (batch.upload as (i: unknown) => void).bind(batch);
    batch.upload = (i: unknown) => { const t0 = performance.now(); up(i); bump('ms d’envoi des sommets des lots', performance.now() - t0); };
  }
  // triangulation des Graphics retracés (tracés, arcs, épaisseurs de trait → triangles)
  const gcs = (renderer as unknown as { graphicsContext?: Record<string, unknown> }).graphicsContext;
  if (gcs && typeof gcs.updateGpuContext === 'function') {
    const ugc = (gcs.updateGpuContext as (c: { dirty?: boolean }) => unknown).bind(gcs);
    gcs.updateGpuContext = (c: { dirty?: boolean }) => {
      if (!c.dirty) return ugc(c);
      const t0 = performance.now();
      const r = ugc(c);
      const ms = performance.now() - t0;
      bump('ms de triangulation des Graphics retracés', ms);
      tally(byLayer, `ms de triangulation : ${ctxLayer.get(c) ?? '?'}`, ms);
      return r;
    };
  }
  const orig = renderer.render.bind(renderer);
  renderer.render = (...a: unknown[]) => {
    renders++;
    walk(stage, true);
    const r = orig(...a);
    // `&gpu=1` : attendre que le GPU ait fini l'image (lecture d'un pixel, qui force la synchronisation ; gl.finish
    // rend la main tout de suite dans Chrome) et chronométrer l'attente ; ralentit un peu la partie mais dit combien
    // de temps la carte graphique met à dessiner
    if (gpuWait && gl) { const t0 = performance.now(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, onePixel); bump('ms d’attente du GPU (&gpu=1)', performance.now() - t0); }
    rendererInfo = { résolution: renderer.resolution, 'taille du canevas (px réels)': `${Math.round(renderer.width * renderer.resolution)}×${Math.round(renderer.height * renderer.resolution)}` };
    return r;
  };
}

// ---- temps hors JavaScript : images longues du navigateur (Long Animation Frames, Chrome 123+) -----------------
const loaf = { images: 0, ms: 0, script: 0, styleLayout: 0, rendu: 0, attente: 0 };
if (perfOn && typeof PerformanceObserver !== 'undefined' && PerformanceObserver.supportedEntryTypes?.includes('long-animation-frame')) {
  new PerformanceObserver((list) => {
    for (const e of list.getEntries() as unknown as { duration: number; startTime: number; renderStart: number; styleAndLayoutStart: number; firstUIEventTimestamp: number; scripts: { duration: number }[] }[]) {
      loaf.images++;
      loaf.ms += e.duration;
      loaf.script += e.scripts.reduce((s, x) => s + x.duration, 0);
      const end = e.startTime + e.duration;
      if (e.styleAndLayoutStart) loaf.styleLayout += end - e.styleAndLayoutStart;
      if (e.renderStart) loaf.rendu += (e.styleAndLayoutStart || end) - e.renderStart;
      loaf.attente += Math.max(0, (e.renderStart || end) - e.startTime - e.scripts.reduce((s, x) => s + x.duration, 0));
    }
  }).observe({ type: 'long-animation-frame', buffered: false });
}

/** Compteurs moyens par image (depuis le dernier `perfReset`). */
export function counterReport(images: number) {
  const per = (k: string) => +((counts.get(k) ?? 0) / Math.max(1, renders)).toFixed(1);
  const out: Record<string, unknown> = { rendusPixi: renders, ...rendererInfo };
  for (const k of [...counts.keys()].sort()) out[k] = k.startsWith('ms ') ? +((counts.get(k) ?? 0) / Math.max(1, renders)).toFixed(2) : k === 'octets envoyés (textures)' ? `${(per(k) / 1024).toFixed(0)} Kio par image` : per(k);
  out['par calque (instructions retracées, textes changés ; par image)'] = Object.fromEntries([...byLayer].sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, +(v / Math.max(1, renders)).toFixed(1)]));
  out['textures envoyées (par taille, par image)'] = Object.fromEntries([...texSizes].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => [k, +(v / Math.max(1, renders)).toFixed(2)]));
  out['filtres (par sorte, par image)'] = Object.fromEntries([...filterKinds].map(([k, v]) => [k, +(v / Math.max(1, renders)).toFixed(1)]));
  const n = Math.max(1, images);
  out['images longues du navigateur (> 50 ms)'] = loaf.images
    ? { nombre: loaf.images, 'ms par image affichée': { total: +(loaf.ms / n).toFixed(2), 'scripts (JS)': +(loaf.script / n).toFixed(2), 'requestAnimationFrame et rendu': +(loaf.rendu / n).toFixed(2), 'style et mise en page (HTML)': +(loaf.styleLayout / n).toFixed(2), 'hors script avant le rendu': +(loaf.attente / n).toFixed(2) } }
    : 'non disponible (Chrome 123+ seulement) ou aucune';
  return out;
}

export function countersReset() { counts.clear(); filterKinds.clear(); byLayer.clear(); texSizes.clear(); renders = 0; Object.assign(loaf, { images: 0, ms: 0, script: 0, styleLayout: 0, rendu: 0, attente: 0 }); }

// ---- gestionnaires d'événements et minuteries (hors des postes de l'image et de la simulation) ----------------
// Branché avant la création du jeu : chaque gestionnaire ajouté ensuite est chronométré par type d'événement
// (« événement : pointermove »…), chaque minuterie (setTimeout) sous « minuteries ».
if (perfOn) {
  const add = EventTarget.prototype.addEventListener;
  const wrapped = new WeakMap<object, EventListener>();
  EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, l: EventListenerOrEventListenerObject | null, o?: boolean | AddEventListenerOptions) {
    if (!l) return add.call(this, type, l, o);
    let w = wrapped.get(l);
    if (!w) {
      const name = `événement : ${type}`;
      w = typeof l === 'function' ? function (this: unknown, e: Event) { return timed(name, () => (l as EventListener).call(this, e)); } : (e: Event) => timed(name, () => (l as EventListenerObject).handleEvent(e));
      wrapped.set(l, w);
    }
    return add.call(this, type, w, o);
  };
  const remove = EventTarget.prototype.removeEventListener;
  EventTarget.prototype.removeEventListener = function (this: EventTarget, type: string, l: EventListenerOrEventListenerObject | null, o?: boolean | EventListenerOptions) {
    return remove.call(this, type, (l && wrapped.get(l)) ?? l, o);
  };
  const st = window.setTimeout;
  (window as { setTimeout: unknown }).setTimeout = (f: TimerHandler, ms?: number, ...a: unknown[]) => st(typeof f === 'function' ? (...b: unknown[]) => timed('minuteries', () => (f as (...x: unknown[]) => unknown)(...b)) : f, ms, ...a);
}
