// Avance un plateau d'un tick.
import { CONFIG, secToTicks } from '../config';
import { PATH_LENGTH, pathPos } from '../map';
import { addGold, spawnMonster, type Board, type Turret } from './board';
import { canHit, damageMonster, dist2, findTarget } from './combat';

const DT = 1 / CONFIG.tickRate;
/** Distance d'arrêt des monstres devant un Mur. */
const WALL_GAP = 0.4;

export function stepBoard(board: Board, tick: number): void {
  board.tick = tick;
  if (!board.alive) return;
  spawnDue(board, tick);
  board.zones = board.zones.filter((z) => z.until > tick);
  moveMonsters(board, tick);
  runSaboteurs(board, tick);
  runTurrets(board, tick);
  board.monsters = board.monsters.filter((m) => !m.dead);
  if (board.hp <= 0) eliminate(board, tick);
}

function spawnDue(board: Board, tick: number): void {
  while (board.spawnQueue.length > 0 && board.spawnQueue[0].at <= tick) {
    spawnMonster(board, board.spawnQueue.shift()!);
  }
}

function moveMonsters(board: Board, tick: number): void {
  const freezes = board.zones.filter((z) => z.kind === 'freeze');
  const walls = board.zones.filter((z) => z.kind === 'wall');
  for (const m of board.monsters) {
    if (m.dead) continue;
    m.frozen = freezes.some((z) => dist2(z.x, z.y, m.x, m.y) <= z.radius * z.radius);
    if (m.frozen) continue;
    const slow = m.slowUntil > tick ? m.slowFactor : 0;
    let next = m.progress + CONFIG.monsters[m.kind].speed * (1 - slow) * DT;
    for (const w of walls) {
      const stop = w.progress - WALL_GAP;
      if (m.progress <= stop + 1e-6 && next > stop) next = stop;
    }
    m.progress = next;
    if (next >= PATH_LENGTH) {
      leak(board, m.kind, m.source, m.x, m.y, tick);
      m.dead = true;
      continue;
    }
    const p = pathPos(next);
    m.x = p.x;
    m.y = p.y;
  }
}

function leak(board: Board, kind: Board['monsters'][number]['kind'], source: string, x: number, y: number, tick: number) {
  const damage = CONFIG.monsters[kind].leakDamage;
  board.hp -= damage;
  board.stats.leaks.push({ kind, source, damage, tick });
  board.events.push({ e: 'leak', kind, damage, source, x, y });
}

function runSaboteurs(board: Board, tick: number): void {
  const s = CONFIG.monsters.saboteur;
  const r2 = (s.sabotageRange ?? 0) ** 2;
  for (const m of board.monsters) {
    if (m.dead || m.kind !== 'saboteur' || tick < m.sabotageReadyAt) continue;
    let best: Turret | null = null;
    let bestD = Infinity;
    for (const t of board.turrets) {
      if (t.disabledUntil > tick) continue;
      const d = dist2(t.x + 0.5, t.y + 0.5, m.x, m.y);
      if (d <= r2 && d < bestD) { bestD = d; best = t; }
    }
    if (!best) continue;
    best.disabledFrom = tick;
    best.disabledUntil = tick + secToTicks(s.sabotageDuration ?? 0);
    m.sabotageReadyAt = tick + secToTicks(s.sabotageCooldown ?? 0);
    board.events.push({ e: 'sabotage', turret: best.id, x: m.x, y: m.y });
  }
}

export function isTurretActive(t: Turret, tick: number): boolean {
  if (tick < t.disabledUntil) return false;
  return !(tick >= t.ocUntil && tick < t.ocLockUntil);
}

function runTurrets(board: Board, tick: number): void {
  for (const t of board.turrets) {
    if (!isTurretActive(t, tick)) continue;
    const lvl = CONFIG.turrets[t.kind][t.level];
    if (t.kind === 'bank') {
      if (--t.bankTimer <= 0) {
        t.bankTimer = secToTicks(CONFIG.bankInterval);
        const amount = lvl.income ?? 0;
        addGold(board, amount);
        board.events.push({ e: 'income', turret: t.id, amount });
      }
      continue;
    }
    const mul = tick < t.ocUntil ? CONFIG.overcharge.rateMul : 1;
    t.cooldown -= DT * mul;
    if (t.cooldown > 0) continue;
    const target = findTarget(board, t, lvl.range);
    if (!target) { t.cooldown = 0; continue; }
    t.cooldown += 1 / lvl.rate;
    const tx = target.x;
    const ty = target.y;
    board.events.push({ e: 'shot', turret: t.id, kind: t.kind, x: tx, y: ty });
    if (lvl.splash) {
      const r2 = lvl.splash * lvl.splash;
      board.events.push({ e: 'splash', x: tx, y: ty, r: lvl.splash });
      for (const m of board.monsters) {
        if (!m.dead && canHit(t.kind, m) && dist2(tx, ty, m.x, m.y) <= r2) damageMonster(board, m, lvl.damage, t.kind, t);
      }
    } else {
      if (lvl.slow) {
        target.slowFactor = target.slowUntil > tick ? Math.max(target.slowFactor, lvl.slow) : lvl.slow;
        target.slowUntil = tick + secToTicks(lvl.slowDuration ?? 0);
      }
      damageMonster(board, target, lvl.damage, t.kind, t);
    }
  }
}

function eliminate(board: Board, tick: number): void {
  board.hp = 0;
  board.alive = false;
  board.eliminatedTick = tick;
  board.monsters = [];
  board.spawnQueue = [];
}
