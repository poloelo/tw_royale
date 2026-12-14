// Encerclement (jouabilité, point 2a, `lieux.encircle`). Un lieu dont la zone ne touche que des terres ennemies (ni eau,
// ni terre de personne, ni bord de carte, aucune terre à son maître, à un allié ou à un royaume en paix avec lui) est
// encerclé :
// - il ne recrute plus et perd un homme toutes les `lossEvery` s (pas pendant une bataille devant lui) ;
// - les colonnes de son maître n'y entrent plus : elles rentrent ailleurs ;
// - à 0 homme, il passe sans bataille au royaume qui tient le plus de terres autour.
// Pas pendant la trêve ; les lieux neutres (sans zone) ne sont pas concernés. Recalculé une
// fois par seconde d'après le territoire.
import { CONFIG } from '../config';
import { NEUTRAL, type PlayerId } from '../types';
import { castleShielded, truceLeft } from './endgame';
import { garrisonSide, isLieu, takeLieu } from './lieux';
import { allied, type Building, type World } from './state';
import { territory } from './territory';
import { atPeace } from './treaties';

const E = () => CONFIG.lieux.encircle;

/** Encerclé : par qui (le royaume qui tient le plus de terres autour). */
export interface Encirclement { by: PlayerId }

/** Recalcul des encerclements d'après le territoire courant : qui est encerclé, et par qui. */
export function detectEncirclements(world: World): Map<number, PlayerId> {
  const t = territory(world), n = t.n, out = new Map<number, PlayerId>();
  const S = t.srcIds.length;
  const safe = new Uint8Array(S);
  const enemies: Map<PlayerId, number>[] = Array.from({ length: S }, () => new Map());
  const friendly = (a: PlayerId, b: PlayerId) => a === b || allied(world, a, b) || atPeace(world, a, b);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const c = j * n + i, s = t.src[c];
    if (s < 0 || safe[s]) continue;
    const me = t.ids[t.owner[c]];
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = i + di, y = j + dj;
      if (x < 0 || y < 0 || x >= n || y >= n) { safe[s] = 1; break; }
      const d = y * n + x;
      if (t.src[d] === s) continue;
      const o = t.owner[d];
      if (o < 0) { safe[s] = 1; break; }
      const other = t.ids[o];
      if (friendly(me, other)) { safe[s] = 1; break; }
      enemies[s].set(other, (enemies[s].get(other) ?? 0) + 1);
    }
  }
  for (let s = 0; s < S; s++) {
    if (safe[s] || !enemies[s].size) continue;
    const b = world.buildings.get(t.srcIds[s]);
    if (!b || !isLieu(b) || b.owner === NEUTRAL) continue;
    let by: PlayerId | null = null, most = 0;
    for (const [p, k] of enemies[s]) if (k > most || (k === most && by !== null && p < by)) { most = k; by = p; }
    if (by !== null) out.set(b.id, by);
  }
  return out;
}

/** Un lieu encerclé de son maître : ses colonnes n'y entrent plus. */
export const isEncircled = (b: Building) => !!b.encircled;

/** Chaque tick : détection une fois par seconde, perte d'hommes, passage au royaume qui encercle. */
export function stepEncirclement(world: World, dt: number) {
  if (!CONFIG.lieux.encircle.enabled || truceLeft(world) > 0) return;
  if (world.tick % CONFIG.tickRate === 0) {
    const now = detectEncirclements(world);
    for (const b of world.buildings.values()) {
      if (!isLieu(b)) continue;
      const by = now.get(b.id) ?? null;
      const was = b.encircled?.by ?? null;
      if (by === was) continue;
      if (by === null) {
        b.encircled = null;
        world.events.push({ e: 'encircleEnd', id: b.id, kind: b.kind, x: Math.round(b.x), y: Math.round(b.y), owner: b.owner });
      } else {
        b.encircled = { by };
        if (was === null) world.stats.encircled++;
        world.events.push({ e: 'encircled', id: b.id, kind: b.kind, x: Math.round(b.x), y: Math.round(b.y), owner: b.owner, by });
      }
    }
  }
  const fighting = new Set<number>();
  for (const bt of world.battles.values()) { const k = garrisonSide(bt); if (k !== null) fighting.add(bt.sides[k].garrison!); }
  for (const b of [...world.buildings.values()]) {
    if (!b.encircled || fighting.has(b.id) || castleShielded(world, b)) continue;
    const by = b.encircled.by;
    if (b.owner === NEUTRAL || !world.players.get(by)?.alive) { b.encircled = null; continue; }
    b.garrison = Math.max(0, b.garrison - dt / E().lossEvery);
    if (b.garrison > 0) continue;
    b.encircled = null;
    world.stats.encircleTaken++;
    world.events.push({ e: 'encircleFall', id: b.id, kind: b.kind, x: Math.round(b.x), y: Math.round(b.y), owner: b.owner, by });
    takeLieu(world, b, by, 0);
  }
}
