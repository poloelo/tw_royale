// Lieux neutres de la refonte « Lieux, colonnes et châteaux » (docs/rework.md). Calculés d'après la carte et les
// emplacements de départ seuls (graine, taille, type, nombre de joueurs) : l'aperçu du menu et la partie montrent les
// mêmes.
// - `start.villages` villages autour de chaque départ, à distances voisines et plus près de lui que de tout autre
//   départ : le début est le même pour tous ;
// - puis les villes, les bourgs et les villages restants, sur la terre reliée aux départs : chacun est posé, parmi des
//   candidats tirés au hasard, le plus loin possible des lieux déjà posés (répartition régulière). Les villes préfèrent
//   les places entre deux royaumes et les passages (gués, cols) : ce sont les lieux disputés.
import { CONFIG } from '../config';
import { Rng } from '../rng';
import { siteCheck } from '../sim/build';
import type { Spot } from './spots';
import type { Terrain } from './terrain';
import { crossings } from './towns';

export type NeutralLieuKind = 'village' | 'bourg' | 'ville' | 'fort';
export interface LieuSite { x: number; y: number; kind: NeutralLieuKind }

/** Lieux neutres d'une carte, dans l'ordre où ils sont posés. `players` : nombre de joueurs (par défaut un par
 *  emplacement ; avec le placement, il y a plus d'emplacements que de joueurs et le total suit les joueurs). */
export function lieuSites(terrain: Terrain, spots: Spot[], seed: number, players = spots.length): LieuSite[] {
  const L = CONFIG.lieux, size = terrain.size, rng = new Rng((seed * 7919) ^ 0x11e0);
  const out: LieuSite[] = [];
  const placed: Spot[] = [...spots];
  const nearest = (x: number, y: number) => {
    let d = Infinity;
    for (const o of placed) d = Math.min(d, Math.hypot(o.x - x, o.y - y));
    return d;
  };
  const fromCastles = (x: number, y: number) => {
    let d = Infinity;
    for (const s of spots) d = Math.min(d, Math.hypot(s.x - x, s.y - y));
    return d;
  };
  // terre praticable autour du lieu, reliée aux départs (`reach`), assez loin du bord et des autres lieux
  const ok = (x: number, y: number, kind: NeutralLieuKind) =>
    x >= L.edge && y >= L.edge && x <= size - L.edge && y <= size - L.edge &&
    nearest(x, y) >= L.spacing && siteCheck({ terrain, buildings: [] }, kind, x, y) === null;
  // village d'un fief : plus près des autres lieux que l'espacement normal (la moitié)
  const okNear = (x: number, y: number) =>
    x >= L.edge && y >= L.edge && x <= size - L.edge && y <= size - L.edge &&
    nearest(x, y) >= L.spacing / 2 && siteCheck({ terrain, buildings: [] }, 'village', x, y) === null;
  const add = (x: number, y: number, kind: NeutralLieuKind) => {
    const s = { x: Math.round(x), y: Math.round(y), kind };
    out.push(s);
    placed.push(s);
  };

  // 1. villages de départ
  const [d0, d1] = L.start.distance;
  let startVillages = 0;
  for (const s of spots) {
    for (let v = 0; v < L.start.villages; v++) {
      let best: { x: number; y: number; score: number } | null = null;
      for (let i = 0; i < L.candidates * 25 && (!best || i < L.candidates); i++) {
        const a = rng.next() * Math.PI * 2, d = d0 + rng.next() * (d1 - d0);
        const x = s.x + Math.cos(a) * d, y = s.y + Math.sin(a) * d;
        if (spots.some((o) => o !== s && Math.hypot(o.x - x, o.y - y) < d + L.start.margin)) continue;
        if (!ok(x, y, 'village')) continue;
        // les villages d'un départ s'écartent les uns des autres (autour du château, pas en grappe)
        const score = nearest(x, y) + rng.next() * 20;
        if (!best || score > best.score) best = { x, y, score };
      }
      if (best) { add(best.x, best.y, 'village'); startVillages++; }
    }
  }

  // 2. rework « routes » : des forts aux places disputées, chacun avec ses villages (un fief)
  const pass = crossings(terrain);
  // rapport des deux plus proches distances aux départs (1 : à égale distance de deux royaumes)
  const between = (x: number, y: number) => {
    let a = Infinity, b = Infinity;
    for (const s of spots) {
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    return b === Infinity ? 0 : a / b;
  };
  const nearPass = (x: number, y: number) => pass.some((c) => Math.hypot(c.x - x, c.y - y) <= L.passageReach);
  if (CONFIG.routes.enabled) {
    const F = CONFIG.routes.forts;
    const forts = Math.round(F.perPlayer * Math.max(1, players));
    for (let f = 0; f < forts; f++) {
      let best: { x: number; y: number; score: number } | null = null;
      for (let i = 0; i < L.candidates * 25 && (!best || i < L.candidates); i++) {
        const x = L.edge + rng.next() * (size - 2 * L.edge), y = L.edge + rng.next() * (size - 2 * L.edge);
        if (fromCastles(x, y) < d0 || !ok(x, y, 'fort')) continue;
        // un fort n'est posé que là où son fief tient : au moins `villages[0]` places libres autour de lui
        let room = 0;
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2, d = (F.villageDistance[0] + F.villageDistance[1]) / 2;
          const vx = x + Math.cos(a) * d, vy = y + Math.sin(a) * d;
          if (fromCastles(vx, vy) >= d0 && okNear(vx, vy)) room++;
        }
        if (room < F.villages[0]) continue;
        const score = Math.min(nearest(x, y), 3 * L.spacing) + rng.next() * 20 + between(x, y) * 300 + (nearPass(x, y) ? 150 : 0);
        if (!best || score > best.score) best = { x, y, score };
      }
      if (!best) continue;
      add(best.x, best.y, 'fort');
      const fx = best.x, fy = best.y;
      const want = F.villages[0] + Math.floor(rng.next() * (F.villages[1] - F.villages[0] + 1));
      const [v0, v1] = F.villageDistance;
      for (let v = 0; v < want; v++) {
        let bv: { x: number; y: number; score: number } | null = null;
        for (let i = 0; i < L.candidates * 10 && (!bv || i < L.candidates); i++) {
          const a = rng.next() * Math.PI * 2, d = v0 + rng.next() * (v1 - v0);
          const x = fx + Math.cos(a) * d, y = fy + Math.sin(a) * d;
          if (fromCastles(x, y) < d0 || !okNear(x, y)) continue;
          const score = nearest(x, y) + rng.next() * 20;
          if (!bv || score > bv.score) bv = { x, y, score };
        }
        if (bv) add(bv.x, bv.y, 'village');
      }
    }
    return out;
  }

  // 2 (ancien modèle). les autres lieux : villes d'abord (places disputées), puis bourgs et villages
  const total = Math.round(L.perPlayer * Math.max(1, players));
  const villages = Math.max(0, Math.round(total * L.mix.village) - startVillages);
  const bourgs = Math.round(total * L.mix.bourg);
  const villes = Math.max(0, total - startVillages - villages - bourgs);
  const plan: NeutralLieuKind[] = [...Array(villes).fill('ville'), ...Array(bourgs).fill('bourg'), ...Array(villages).fill('village')];
  for (const kind of plan) {
    let best: { x: number; y: number; score: number } | null = null;
    for (let i = 0; i < L.candidates * 25 && (!best || i < L.candidates); i++) {
      const x = L.edge + rng.next() * (size - 2 * L.edge), y = L.edge + rng.next() * (size - 2 * L.edge);
      if (fromCastles(x, y) < d0 || !ok(x, y, kind)) continue;
      let score = Math.min(nearest(x, y), 3 * L.spacing) + rng.next() * 20;
      if (kind === 'ville') score += between(x, y) * 300 + (nearPass(x, y) ? 150 : 0);
      if (!best || score > best.score) best = { x, y, score };
    }
    if (best) add(best.x, best.y, kind);
  }
  return out;
}
