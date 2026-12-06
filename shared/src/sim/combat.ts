// Dégâts, boucliers et choix de cible.
import { CONFIG } from '../config';
import { MONSTER_DEFS, TURRET_DEFS } from '../defs';
import type { TurretKind } from '../types';
import { addGold, type Board, type Monster, type Turret } from './board';

export const dist2 = (ax: number, ay: number, bx: number, by: number) => (ax - bx) ** 2 + (ay - by) ** 2;

/** Multiplicateur de dégâts dû aux Boucliers proches (un Bouclier ne se protège pas lui-même). */
export function shieldFactor(board: Board, m: Monster): number {
  let best = 1;
  for (const o of board.monsters) {
    if (o === m || o.dead || o.kind !== 'shield') continue;
    const s = CONFIG.monsters.shield;
    const r = s.shieldRadius ?? 0;
    if (dist2(o.x, o.y, m.x, m.y) <= r * r) best = Math.min(best, 1 - (s.shieldReduction ?? 0));
  }
  return best;
}

/** Inflige des dégâts ; renvoie true si le monstre meurt. */
export function damageMonster(
  board: Board, m: Monster, amount: number, by: TurretKind | 'power', turret?: Turret,
): boolean {
  if (m.dead) return false;
  const dealt = amount * shieldFactor(board, m);
  board.stats.damageBy[by] += Math.min(dealt, m.hp);
  m.hp -= dealt;
  if (m.hp > 0) return false;
  m.dead = true;
  const stats = CONFIG.monsters[m.kind];
  addGold(board, stats.gold);
  board.gauge += stats.gauge;
  board.stats.kills[m.kind]++;
  if (turret) turret.kills++;
  board.events.push({ e: 'kill', kind: m.kind, x: m.x, y: m.y, gold: stats.gold });
  return true;
}

export function canHit(kind: TurretKind, m: Monster): boolean {
  const def = TURRET_DEFS[kind];
  return MONSTER_DEFS[m.kind].flying ? def.hitsAir : def.hitsGround;
}

/** Choisit la cible d'une tourelle selon sa priorité, ou null. */
export function findTarget(board: Board, t: Turret, range: number): Monster | null {
  const cx = t.x + 0.5;
  const cy = t.y + 0.5;
  const r2 = range * range;
  let best: Monster | null = null;
  let bestScore = -Infinity;
  for (const m of board.monsters) {
    if (m.dead || !canHit(t.kind, m) || dist2(cx, cy, m.x, m.y) > r2) continue;
    let score: number;
    switch (t.priority) {
      case 'first': score = m.progress; break;
      case 'last': score = -m.progress; break;
      case 'strong': score = m.hp; break;
      case 'weak': score = -m.hp; break;
    }
    if (score > bestScore) { bestScore = score; best = m; }
  }
  return best;
}
