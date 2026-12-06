// État d'un plateau de joueur. Aucune dépendance au réseau ni au rendu.
import { CONFIG } from '../config';
import { pathPos } from '../map';
import type { SimEvent } from '../messages';
import {
  MONSTER_KINDS, POWER_KINDS, TURRET_KINDS,
  type MonsterKind, type MonsterSource, type PowerKind, type TurretKind, type TurretPriority,
} from '../types';

export interface Turret {
  id: number;
  kind: TurretKind;
  x: number;
  y: number;
  /** 0, 1 ou 2. */
  level: number;
  priority: TurretPriority;
  /** Secondes avant le prochain tir. */
  cooldown: number;
  /** Or total investi (construction + améliorations). */
  invested: number;
  disabledUntil: number;
  disabledFrom: number;
  /** Surcharge active jusqu'à ocUntil, puis inactive jusqu'à ocLockUntil. */
  ocUntil: number;
  ocLockUntil: number;
  bankTimer: number;
  kills: number;
}

export interface Monster {
  id: number;
  kind: MonsterKind;
  hp: number;
  maxHp: number;
  /** Distance parcourue le long du chemin (cases). */
  progress: number;
  x: number;
  y: number;
  slowUntil: number;
  slowFactor: number;
  frozen: boolean;
  sabotageReadyAt: number;
  source: MonsterSource;
  dead: boolean;
}

export interface Zone {
  id: number;
  kind: 'freeze' | 'wall';
  x: number;
  y: number;
  radius: number;
  /** Mur : position le long du chemin. */
  progress: number;
  start: number;
  until: number;
}

export interface SpawnEntry {
  kind: MonsterKind;
  at: number;
  hpMul: number;
  source: MonsterSource;
}

export interface LeakRecord {
  kind: MonsterKind;
  source: MonsterSource;
  damage: number;
  tick: number;
}

export interface BoardStats {
  kills: Record<MonsterKind, number>;
  damageBy: Record<TurretKind | 'power', number>;
  spentOn: Record<TurretKind, number>;
  goldEarned: number;
  leaks: LeakRecord[];
}

export interface Board {
  id: string;
  tick: number;
  hp: number;
  gold: number;
  gauge: number;
  alive: boolean;
  turrets: Turret[];
  monsters: Monster[];
  zones: Zone[];
  /** Trié par `at` croissant. */
  spawnQueue: SpawnEntry[];
  powerReadyAt: Record<PowerKind, number>;
  nextId: number;
  /** Événements du tick courant (vidés au début de chaque tick). */
  events: SimEvent[];
  stats: BoardStats;
  eliminatedTick: number | null;
}

const zeroRecord = <K extends string>(keys: readonly K[]): Record<K, number> =>
  Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>;

export function createBoard(id: string): Board {
  return {
    id,
    tick: 0,
    hp: CONFIG.player.startHp,
    gold: CONFIG.player.startGold,
    gauge: 0,
    alive: true,
    turrets: [],
    monsters: [],
    zones: [],
    spawnQueue: [],
    powerReadyAt: zeroRecord(POWER_KINDS),
    nextId: 1,
    events: [],
    stats: {
      kills: zeroRecord(MONSTER_KINDS),
      damageBy: zeroRecord([...TURRET_KINDS, 'power'] as const),
      spentOn: zeroRecord(TURRET_KINDS),
      goldEarned: 0,
      leaks: [],
    },
    eliminatedTick: null,
  };
}

/** Ajoute des monstres à la file d'apparition en gardant l'ordre chronologique. */
export function enqueueSpawns(board: Board, entries: SpawnEntry[]): void {
  board.spawnQueue.push(...entries);
  board.spawnQueue.sort((a, b) => a.at - b.at); // tri stable : ordre d'insertion conservé
}

export function spawnMonster(board: Board, entry: SpawnEntry): Monster {
  const stats = CONFIG.monsters[entry.kind];
  const hp = Math.max(1, Math.round(stats.hp * entry.hpMul));
  const { x, y } = pathPos(0);
  const m: Monster = {
    id: board.nextId++,
    kind: entry.kind,
    hp,
    maxHp: hp,
    progress: 0,
    x,
    y,
    slowUntil: 0,
    slowFactor: 0,
    frozen: false,
    sabotageReadyAt: 0,
    source: entry.source,
    dead: false,
  };
  board.monsters.push(m);
  return m;
}

export function addGold(board: Board, amount: number): void {
  board.gold += amount;
  board.stats.goldEarned += amount;
}
