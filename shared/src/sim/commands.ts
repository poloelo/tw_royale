// Application des commandes joueur sur un plateau (validation incluse).
import { CONFIG, secToTicks } from '../config';
import { GRID_COLS, GRID_ROWS, isBuildable, progressOfCell } from '../map';
import type { Command } from '../messages';
import { PRIORITIES, TURRET_KINDS, POWER_KINDS } from '../types';
import type { Board, Turret } from './board';
import { damageMonster, dist2 } from './combat';

/** Applique une commande. Renvoie un message d'erreur, ou null si tout va bien. */
export function applyCommand(board: Board, cmd: Command, tick: number): string | null {
  if (!board.alive) return 'Éliminé';
  switch (cmd.t) {
    case 'place': return place(board, cmd.kind, cmd.x, cmd.y);
    case 'upgrade': return upgrade(board, cmd.id);
    case 'sell': return sell(board, cmd.id);
    case 'priority': {
      const t = findTurret(board, cmd.id);
      if (!t) return 'Tourelle introuvable';
      if (!PRIORITIES.includes(cmd.priority)) return 'Priorité inconnue';
      t.priority = cmd.priority;
      return null;
    }
    case 'overcharge': return overcharge(board, cmd.id, tick);
    case 'power': return castPower(board, cmd, tick);
    default: return 'Commande inconnue';
  }
}

export const findTurret = (board: Board, id: number) => board.turrets.find((t) => t.id === id);
export const turretAt = (board: Board, x: number, y: number) => board.turrets.find((t) => t.x === x && t.y === y);

function place(board: Board, kind: Turret['kind'], x: number, y: number): string | null {
  if (!TURRET_KINDS.includes(kind)) return 'Tourelle inconnue';
  if (!isBuildable(x, y)) return 'Case non constructible';
  if (turretAt(board, x, y)) return 'Case occupée';
  const cost = CONFIG.turrets[kind][0].cost;
  if (board.gold < cost) return "Pas assez d'or";
  board.gold -= cost;
  board.stats.spentOn[kind] += cost;
  board.turrets.push({
    id: board.nextId++, kind, x, y, level: 0, priority: 'first', cooldown: 0, invested: cost,
    disabledUntil: 0, disabledFrom: 0, ocUntil: 0, ocLockUntil: 0,
    bankTimer: secToTicks(CONFIG.bankInterval), kills: 0,
  });
  return null;
}

function upgrade(board: Board, id: number): string | null {
  const t = findTurret(board, id);
  if (!t) return 'Tourelle introuvable';
  if (t.level >= 2) return 'Niveau maximum';
  const cost = CONFIG.turrets[t.kind][t.level + 1].cost;
  if (board.gold < cost) return "Pas assez d'or";
  board.gold -= cost;
  board.stats.spentOn[t.kind] += cost;
  t.invested += cost;
  t.level++;
  return null;
}

export function sellValue(t: Turret): number {
  return Math.floor(t.invested * CONFIG.player.sellRefund);
}

function sell(board: Board, id: number): string | null {
  const t = findTurret(board, id);
  if (!t) return 'Tourelle introuvable';
  board.gold += sellValue(t);
  board.turrets = board.turrets.filter((o) => o !== t);
  return null;
}

function overcharge(board: Board, id: number, tick: number): string | null {
  const t = findTurret(board, id);
  if (!t) return 'Tourelle introuvable';
  if (t.kind === 'bank') return 'Une Banque ne peut pas être surchargée';
  if (tick < t.ocLockUntil) return 'Surcharge pas encore prête';
  const oc = CONFIG.overcharge;
  t.ocUntil = tick + secToTicks(oc.duration);
  t.ocLockUntil = t.ocUntil + secToTicks(oc.lockout);
  return null;
}

function castPower(board: Board, cmd: Extract<Command, { t: 'power' }>, tick: number): string | null {
  if (!POWER_KINDS.includes(cmd.power)) return 'Pouvoir inconnu';
  if (!Number.isFinite(cmd.x) || !Number.isFinite(cmd.y)) return 'Position invalide';
  if (cmd.x < 0 || cmd.y < 0 || cmd.x > GRID_COLS || cmd.y > GRID_ROWS) return 'Hors du plateau';
  if (tick < board.powerReadyAt[cmd.power]) return 'Pouvoir en recharge';
  const stats = CONFIG.powers[cmd.power];
  const r = stats.radius;
  if (cmd.power === 'bomb') {
    for (const m of board.monsters) {
      if (!m.dead && dist2(cmd.x, cmd.y, m.x, m.y) <= r * r) damageMonster(board, m, stats.damage ?? 0, 'power');
    }
    board.monsters = board.monsters.filter((m) => !m.dead);
    board.events.push({ e: 'power', power: 'bomb', x: cmd.x, y: cmd.y, r });
  } else if (cmd.power === 'freeze') {
    board.zones.push({
      id: board.nextId++, kind: 'freeze', x: cmd.x, y: cmd.y, radius: r, progress: 0,
      start: tick, until: tick + secToTicks(stats.duration ?? 0),
    });
    board.events.push({ e: 'power', power: 'freeze', x: cmd.x, y: cmd.y, r });
  } else {
    const cx = Math.floor(cmd.x);
    const cy = Math.floor(cmd.y);
    const progress = progressOfCell(cx, cy);
    if (progress === null) return 'Le Mur doit être posé sur le chemin';
    board.zones.push({
      id: board.nextId++, kind: 'wall', x: cx + 0.5, y: cy + 0.5, radius: r, progress,
      start: tick, until: tick + secToTicks(stats.duration ?? 0),
    });
    board.events.push({ e: 'power', power: 'wall', x: cx + 0.5, y: cy + 0.5, r });
  }
  board.powerReadyAt[cmd.power] = tick + secToTicks(stats.cooldown);
  return null;
}
