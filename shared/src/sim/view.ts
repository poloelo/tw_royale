// Conversion de l'état interne vers la vue envoyée au client.
import { CONFIG } from '../config';
import type { BoardView, LeakSummary, TurretState, TurretView } from '../messages';
import { POWER_KINDS, type PowerKind } from '../types';
import type { Board, Turret } from './board';
import type { Match } from './match';

const r2 = (v: number) => Math.round(v * 100) / 100;

function turretState(t: Turret, tick: number): { state: TurretState; stateLeft: number } {
  const frac = (from: number, until: number) => Math.max(0, Math.min(1, (until - tick) / Math.max(1, until - from)));
  if (tick < t.disabledUntil) return { state: 'disabled', stateLeft: frac(t.disabledFrom, t.disabledUntil) };
  if (tick < t.ocUntil) return { state: 'overcharge', stateLeft: frac(t.ocUntil - Math.round(CONFIG.overcharge.duration * CONFIG.tickRate), t.ocUntil) };
  if (tick < t.ocLockUntil) return { state: 'lockout', stateLeft: frac(t.ocUntil, t.ocLockUntil) };
  return { state: 'ok', stateLeft: 0 };
}

export function summarizeLeaks(board: Board): LeakSummary[] {
  const map = new Map<string, LeakSummary>();
  for (const l of board.stats.leaks) {
    const key = `${l.kind}|${l.source}`;
    const s = map.get(key) ?? { kind: l.kind, source: l.source, damage: 0, count: 0 };
    s.damage += l.damage;
    s.count++;
    map.set(key, s);
  }
  return [...map.values()].sort((a, b) => b.damage - a.damage);
}

export function toBoardView(board: Board, match: Match): BoardView {
  const tick = match.tick;
  const turrets: TurretView[] = board.turrets.map((t) => ({
    id: t.id, kind: t.kind, x: t.x, y: t.y, level: t.level, priority: t.priority, kills: t.kills,
    ...turretState(t, tick),
  }));
  const powers = Object.fromEntries(
    POWER_KINDS.map((p) => [p, Math.max(0, board.powerReadyAt[p] - tick)]),
  ) as Record<PowerKind, number>;
  return {
    tick,
    hp: board.hp,
    maxHp: CONFIG.player.startHp,
    gold: board.gold,
    gauge: r2(board.gauge),
    alive: board.alive,
    turrets,
    monsters: board.monsters.map((m) => ({
      id: m.id, kind: m.kind, x: r2(m.x), y: r2(m.y), hp: Math.ceil(m.hp), maxHp: m.maxHp,
      slowed: m.slowUntil > tick, frozen: m.frozen, source: m.source,
    })),
    zones: board.zones.map((z) => ({
      id: z.id, kind: z.kind, x: z.x, y: z.y, radius: z.radius, left: Math.max(0, (z.until - tick) / (z.until - z.start)),
    })),
    powers,
    events: board.events,
    wave: { number: match.waveNumber, nextIn: Math.max(0, match.nextWaveTick - tick), fever: match.fever },
    leaks: summarizeLeaks(board),
    eliminatedTick: board.eliminatedTick,
  };
}
