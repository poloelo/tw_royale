// Carte unique du MVP : grille 16×10 et chemin en serpentin.
// Coordonnées « monde » en cases : le centre de la case (cx, cy) est (cx + 0.5, cy + 0.5).

export const GRID_COLS = 16;
export const GRID_ROWS = 10;

/** Sommets du chemin, en coordonnées de case (l'entrée et la sortie sont hors grille). */
export const PATH_WAYPOINTS: ReadonlyArray<readonly [number, number]> = [
  [-1, 1], [14, 1], [14, 4], [1, 4], [1, 8], [16, 8],
];

interface Segment { ax: number; ay: number; dx: number; dy: number; len: number; start: number }

const SEGMENTS: Segment[] = [];
let total = 0;
for (let i = 0; i < PATH_WAYPOINTS.length - 1; i++) {
  const [ax, ay] = PATH_WAYPOINTS[i];
  const [bx, by] = PATH_WAYPOINTS[i + 1];
  const len = Math.abs(bx - ax) + Math.abs(by - ay);
  SEGMENTS.push({ ax, ay, dx: Math.sign(bx - ax), dy: Math.sign(by - ay), len, start: total });
  total += len;
}

/** Longueur totale du chemin en cases. */
export const PATH_LENGTH = total;

/** Position (centre de case, coordonnées monde) à une distance donnée depuis l'entrée. */
export function pathPos(progress: number): { x: number; y: number } {
  const p = Math.max(0, Math.min(PATH_LENGTH, progress));
  let seg = SEGMENTS[SEGMENTS.length - 1];
  for (const s of SEGMENTS) {
    if (p <= s.start + s.len) { seg = s; break; }
  }
  const d = p - seg.start;
  return { x: seg.ax + seg.dx * d + 0.5, y: seg.ay + seg.dy * d + 0.5 };
}

const cellKey = (x: number, y: number) => y * GRID_COLS + x;

/** Distance le long du chemin du centre de chaque case de chemin (première occurrence). */
const CELL_PROGRESS = new Map<number, number>();
for (let p = 0; p <= PATH_LENGTH; p++) {
  const { x, y } = pathPos(p);
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  if (inBounds(cx, cy) && !CELL_PROGRESS.has(cellKey(cx, cy))) CELL_PROGRESS.set(cellKey(cx, cy), p);
}

export function inBounds(x: number, y: number): boolean {
  return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < GRID_COLS && y < GRID_ROWS;
}

export function isPathCell(x: number, y: number): boolean {
  return inBounds(x, y) && CELL_PROGRESS.has(cellKey(x, y));
}

export function isBuildable(x: number, y: number): boolean {
  return inBounds(x, y) && !CELL_PROGRESS.has(cellKey(x, y));
}

/** Distance le long du chemin de la case donnée, ou null si ce n'est pas une case de chemin. */
export function progressOfCell(x: number, y: number): number | null {
  return inBounds(x, y) ? (CELL_PROGRESS.get(cellKey(x, y)) ?? null) : null;
}

/** Nombre de cases de chemin dans la grille. */
export const PATH_CELL_COUNT = CELL_PROGRESS.size;
