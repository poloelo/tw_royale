// Index spatial (spatial hash) : évite de comparer chaque objet avec tous les autres.

export class SpatialHash<T> {
  private cells = new Map<number, T[]>();

  constructor(readonly cellSize: number) {}

  private key(i: number, j: number) {
    return (i + 4096) * 8192 + (j + 4096);
  }

  clear() { this.cells.clear(); }

  /** Insère un objet couvrant le cercle (x, y, r). */
  insert(item: T, x: number, y: number, r = 0) {
    const s = this.cellSize;
    const i0 = Math.floor((x - r) / s), i1 = Math.floor((x + r) / s);
    const j0 = Math.floor((y - r) / s), j1 = Math.floor((y + r) / s);
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const k = this.key(i, j);
        const arr = this.cells.get(k);
        if (arr) arr.push(item); else this.cells.set(k, [item]);
      }
    }
  }

  /** Objets dont la boîte touche le cercle (x, y, r). Sans doublons. */
  query(x: number, y: number, r: number): T[] {
    const s = this.cellSize;
    const i0 = Math.floor((x - r) / s), i1 = Math.floor((x + r) / s);
    const j0 = Math.floor((y - r) / s), j1 = Math.floor((y + r) / s);
    if (i0 === i1 && j0 === j1) return this.cells.get(this.key(i0, j0)) ?? [];
    const out = new Set<T>();
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const arr = this.cells.get(this.key(i, j));
        if (arr) for (const it of arr) out.add(it);
      }
    }
    return [...out];
  }
}
