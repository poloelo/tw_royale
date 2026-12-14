// Couleurs et motifs des joueurs : palette très contrastée, attribuée à la fin du placement pour maximiser
// l'écart (perceptif, OKLab) entre voisins sur la carte ; un motif par joueur (zone politique) départage
// deux voisins de couleurs proches, et deux royaumes de même couleur, où qu'ils soient. Déterministe (ordre des
// joueurs, positions des châteaux).
import { CONFIG } from '../config';
import { PLAYER_COLORS } from '../defs';
import type { World } from './state';

/** Nombre de motifs de zone (0 = uni, puis rayures, points, hachures, damier…). */
export const PATTERN_COUNT = 8;
/** Nom héraldique de chaque motif, sur le blason du royaume (refonte, étape 5). */
export const PATTERN_NAMES = ['plein', 'barré', 'bandé', 'semé', 'fretté', 'échiqueté', 'fascé', 'palé'] as const;

function oklab(c: number): [number, number, number] {
  const lin = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const r = lin((c >> 16) & 255), g = lin((c >> 8) & 255), b = lin(c & 255);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

/** Écart perceptif entre deux couleurs (0 = identiques, ~0.4 = très différentes). */
export function colorDistance(a: number, b: number): number {
  const p = oklab(a), q = oklab(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

/**
 * Attribue couleur et motif à chaque joueur : les plus entourés d'abord, chacun prend la couleur la plus éloignée
 * (pondérée par la distance) de celles de ses voisins déjà servis, puis le motif le moins utilisé autour de lui.
 * Une couleur déjà portée, même à l'autre bout de la carte, impose un motif : deux royaumes de même couleur n'ont
 * jamais le même motif (le premier peut rester uni). Une couleur sert donc au plus `PATTERN_COUNT` fois.
 */
export function assignColors(world: World) {
  const P = CONFIG.colors, R = P.neighborRadius;
  const placed = [...world.players.values()].filter((p) => p.castleId !== null && world.buildings.has(p.castleId));
  // les humains gardent leur couleur ; elle est retirée de la palette des bots
  const humans = placed.filter((p) => !p.isBot);
  const reserved = new Set(world.players.size ? [...world.players.values()].filter((p) => !p.isBot).map((p) => p.color) : []);
  const palette = PLAYER_COLORS.filter((c) => !reserved.has(c));
  const players = placed;
  const pos = new Map(players.map((p) => { const c = world.buildings.get(p.castleId!)!; return [p.id, { x: c.x, y: c.y }]; }));
  const near = (a: string, b: string) => { const p = pos.get(a)!, q = pos.get(b)!; return Math.hypot(p.x - q.x, p.y - q.y); };
  const crowd = new Map(players.map((p) => [p.id, players.filter((o) => o !== p && near(p.id, o.id) < R).length]));
  const order = players.filter((p) => p.isBot).sort((a, b) => crowd.get(b.id)! - crowd.get(a.id)! || (a.id < b.id ? -1 : 1));
  const done: typeof players = [...humans];
  const uses = new Map<number, number>();
  // motifs déjà pris, par couleur
  const taken = new Map<number, Set<number>>();
  for (const p of order) {
    let best = palette[0], bs = Infinity;
    for (const c of palette) {
      if ((uses.get(c) ?? 0) >= PATTERN_COUNT) continue; // tous ses motifs sont pris
      let penalty = (uses.get(c) ?? 0) * P.reusePenalty;
      for (const o of done) {
        const d = near(p.id, o.id);
        if (d >= R) continue;
        const w = 1 - d / R;
        penalty += w * w * Math.exp(-colorDistance(c, o.color) / P.contrast);
      }
      if (penalty < bs) { bs = penalty; best = c; }
    }
    p.color = best;
    uses.set(best, (uses.get(best) ?? 0) + 1);
    // motif : obligatoire si la couleur est déjà portée (n'importe où) ou si un voisin a une couleur proche, sinon uni ;
    // jamais celui d'un royaume de même couleur, et le moins présent chez les voisins de couleur proche
    const close = done.filter((o) => near(p.id, o.id) < R && colorDistance(best, o.color) < P.patternBelow);
    const used = taken.get(best) ?? new Set<number>();
    const need = used.size > 0 || close.length > 0;
    let pat = 0, ps = Infinity;
    for (let k = need ? 1 : 0; k < (need ? PATTERN_COUNT : 1); k++) {
      if (used.has(k)) continue;
      let pen = 0;
      for (const o of close) if (o.pattern === k) pen += 1 - near(p.id, o.id) / R;
      if (pen < ps) { ps = pen; pat = k; }
    }
    p.pattern = pat;
    used.add(pat);
    taken.set(best, used);
    done.push(p);
  }
}
