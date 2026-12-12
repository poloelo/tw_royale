// Trous enclavés de la carte politique (affichage seulement ; sans DOM, testable).
/**
 * Trous enclavés (affichage seulement) : un groupe de cases sans maître (pic, lac, rivière, case hors d'influence)
 * qui ne touche ni le bord de la carte ni un autre royaume, entouré par un seul royaume, et d'au plus `maxCells`
 * cases, est montré comme à lui. La règle du territoire ne change pas. `owner` : index du maître par case, −1 sinon.
 */
export function fillHoles(owner: ArrayLike<number>, n: number, maxCells: number): Int32Array {
  const out = Int32Array.from(owner as ArrayLike<number>);
  const seen = new Uint8Array(n * n), stack: number[] = [], comp: number[] = [];
  for (let c0 = 0; c0 < n * n; c0++) {
    if (out[c0] >= 0 || seen[c0]) continue;
    let lord = -1, open = false;
    comp.length = 0; stack.length = 0; stack.push(c0); seen[c0] = 1;
    while (stack.length) {
      const c = stack.pop()!, i = c % n, j = (c - i) / n;
      comp.push(c);
      if (i === 0 || j === 0 || i === n - 1 || j === n - 1) open = true;
      for (const d of [i > 0 ? c - 1 : -1, i < n - 1 ? c + 1 : -1, j > 0 ? c - n : -1, j < n - 1 ? c + n : -1]) {
        if (d < 0) continue;
        const o = out[d];
        if (o >= 0) { if (lord === -1) lord = o; else if (lord !== o) open = true; continue; }
        if (!seen[d]) { seen[d] = 1; stack.push(d); }
      }
    }
    if (!open && lord >= 0 && comp.length <= maxCells) for (const c of comp) out[c] = lord;
  }
  return out;
}
