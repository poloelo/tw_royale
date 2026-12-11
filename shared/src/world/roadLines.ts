// Tracé des routes émergentes pour l'affichage (aucune règle) : les cellules de route forment des bandes de largeur
// variable (plusieurs colonnes côte à côte) ; on en tire l'axe, d'une cellule de large (amincissement de Zhang-Suen),
// puis des lignes continues d'un carrefour ou d'un bout à l'autre, simplifiées (Douglas-Peucker) et lissées (Chaikin). Plus de points isolés, de
// triangles ni d'échelles quand deux voies se touchent.

export interface RoadLine {
  /** Points en unités du monde (centres de cellules, lissés). */
  pts: { x: number; y: number }[];
  /** Intensité de la route (1 à 3, comme `roadsView`) : la plus forte le long de la ligne et autour. */
  level: number;
}

const N8: [number, number][] = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];

/** Amincissement de Zhang-Suen (en place) : garde l'axe des bandes, d'une cellule de large, sans les couper. */
export function thin(mask: Uint8Array, w: number, h: number) {
  const at = (i: number, j: number) => (i >= 0 && j >= 0 && i < w && j < h ? mask[j * w + i] : 0);
  let live: number[] = [];
  for (let k = 0; k < mask.length; k++) if (mask[k]) live.push(k);
  const p = new Uint8Array(8), del: number[] = [];
  for (let changed = true; changed;) {
    changed = false;
    for (const pass of [0, 1]) {
      del.length = 0;
      for (const k of live) {
        const i = k % w, j = (k - i) / w;
        let b = 0;
        for (let n = 0; n < 8; n++) { p[n] = at(i + N8[n][0], j + N8[n][1]); b += p[n]; } // P2..P9, sens horaire depuis le nord
        if (b < 2 || b > 6) continue;
        let a = 0;
        for (let n = 0; n < 8; n++) if (!p[n] && p[(n + 1) % 8]) a++;
        if (a !== 1) continue;
        if (pass === 0 ? p[0] * p[2] * p[4] || p[2] * p[4] * p[6] : p[0] * p[2] * p[6] || p[0] * p[4] * p[6]) continue;
        del.push(k);
      }
      for (const k of del) mask[k] = 0;
      if (del.length) { changed = true; live = live.filter((k) => mask[k]); }
    }
  }
}

/** Voisines reliées : les quatre directes ; une diagonale seulement si aucune des deux cellules du coin n'est route
 *  (sinon on passerait par elle : pas de triangle). */
function links(mask: Uint8Array, w: number, h: number, k: number): number[] {
  const i = k % w, j = (k - i) / w, out: number[] = [];
  const on = (a: number, b: number) => a >= 0 && b >= 0 && a < w && b < h && mask[b * w + a] === 1;
  for (const [di, dj] of N8) {
    if (!on(i + di, j + dj)) continue;
    if (di !== 0 && dj !== 0 && (on(i + di, j) || on(i, j + dj))) continue;
    out.push((j + dj) * w + i + di);
  }
  return out;
}

/** Simplification de Douglas-Peucker : enlève les marches d'escalier de la grille (écart toléré `tol`). */
function simplify(pts: { x: number; y: number }[], tol: number): { x: number; y: number }[] {
  if (pts.length <= 2) return pts;
  const a = pts[0], b = pts[pts.length - 1], L = Math.hypot(b.x - a.x, b.y - a.y);
  let worst = 0, at = 0;
  for (let k = 1; k < pts.length - 1; k++) {
    const p = pts[k];
    const d = L > 0 ? Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / L : Math.hypot(p.x - a.x, p.y - a.y);
    if (d > worst) { worst = d; at = k; }
  }
  if (worst <= tol) return [a, b];
  return [...simplify(pts.slice(0, at + 1), tol).slice(0, -1), ...simplify(pts.slice(at), tol)];
}

/** Lissage de Chaikin (extrémités gardées). */
function chaikin(pts: { x: number; y: number }[], times: number) {
  let p = pts;
  for (let t = 0; t < times && p.length > 2; t++) {
    const q = [p[0]];
    for (let k = 0; k < p.length - 1; k++) {
      const a = p[k], b = p[k + 1];
      q.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 }, { x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
    }
    q.push(p[p.length - 1]);
    p = q;
  }
  return p;
}

/**
 * Lignes de route à dessiner, depuis la liste de `roadsView` (cellule × 4 + intensité) d'une grille `w` × `h` de
 * cellules de `cell` unités. `minCells` : une ligne plus courte que cela (bout isolé) n'est pas dessinée ; `tol` :
 * écart toléré (en cellules) en simplifiant l'axe avant de le lisser.
 */
export function roadLines(roads: readonly number[], w: number, h: number, cell: number, smooth = 2, minCells = 2, tol = 0.9): RoadLine[] {
  const level = new Uint8Array(w * h), mask = new Uint8Array(w * h);
  for (const r of roads) { level[r >> 2] = r & 3; mask[r >> 2] = 1; }
  thin(mask, w, h);
  // intensité de l'axe : la plus forte de la bande autour (rayon 2), l'axe pouvant passer sur une cellule plus pâle
  const lv = (k: number) => {
    const i = k % w, j = (k - i) / w;
    let m = 0;
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
      const a = i + di, b = j + dj;
      if (a >= 0 && b >= 0 && a < w && b < h) m = Math.max(m, level[b * w + a]);
    }
    return m;
  };
  const adj = new Map<number, number[]>();
  for (let k = 0; k < mask.length; k++) if (mask[k]) adj.set(k, links(mask, w, h, k));
  const seen = new Set<string>();
  const edge = (a: number, b: number) => (a < b ? `${a},${b}` : `${b},${a}`);
  const out: RoadLine[] = [];
  const emit = (cells: number[]) => {
    if (cells.length < minCells) return;
    const pts = cells.map((k) => { const i = k % w; return { x: (i + 0.5) * cell, y: ((k - i) / w + 0.5) * cell }; });
    let lvl = 0;
    for (const k of cells) lvl = Math.max(lvl, lv(k));
    out.push({ pts: chaikin(simplify(pts, tol * cell), smooth), level: Math.max(1, lvl) });
  };
  const walk = (from: number, next: number) => {
    const cells = [from];
    let prev = from, cur = next;
    seen.add(edge(prev, cur));
    for (;;) {
      cells.push(cur);
      const nb = adj.get(cur)!;
      if (nb.length !== 2) break; // carrefour ou bout
      const nx = nb[0] === prev ? nb[1] : nb[0];
      if (seen.has(edge(cur, nx))) break;
      seen.add(edge(cur, nx));
      prev = cur; cur = nx;
    }
    emit(cells);
  };
  // d'abord depuis les bouts et carrefours, puis les boucles qui restent
  for (const [k, nb] of adj) if (nb.length !== 2) for (const n of nb) if (!seen.has(edge(k, n))) walk(k, n);
  for (const [k, nb] of adj) for (const n of nb) if (!seen.has(edge(k, n))) walk(k, n);
  return out;
}
