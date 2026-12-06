// Types échangés entre la simulation (serveur ou hôte local) et le client.
import type { MonsterKind, MonsterSource, PowerKind, TurretKind, TurretPriority } from './types';

// ---- Commandes (client → serveur) -----------------------------------------

export type Command =
  | { t: 'place'; kind: TurretKind; x: number; y: number }
  | { t: 'upgrade'; id: number }
  | { t: 'sell'; id: number }
  | { t: 'priority'; id: number; priority: TurretPriority }
  | { t: 'overcharge'; id: number }
  | { t: 'power'; power: PowerKind; x: number; y: number };

// ---- Événements de simulation (pour les effets visuels) -------------------

export type SimEvent =
  | { e: 'shot'; turret: number; kind: TurretKind; x: number; y: number }
  | { e: 'splash'; x: number; y: number; r: number }
  | { e: 'kill'; kind: MonsterKind; x: number; y: number; gold: number }
  | { e: 'leak'; kind: MonsterKind; damage: number; source: MonsterSource; x: number; y: number }
  | { e: 'sabotage'; turret: number; x: number; y: number }
  | { e: 'income'; turret: number; amount: number }
  | { e: 'power'; power: PowerKind; x: number; y: number; r: number }
  | { e: 'wave'; n: number; fever: boolean; gold: number }
  | { e: 'error'; msg: string };

// ---- Vue d'un plateau (serveur → client, chaque tick) ---------------------

export type TurretState = 'ok' | 'disabled' | 'overcharge' | 'lockout';

export interface TurretView {
  id: number;
  kind: TurretKind;
  x: number;
  y: number;
  level: number;
  priority: TurretPriority;
  state: TurretState;
  /** Fraction restante (0..1) de l'état courant, pour les jauges circulaires. */
  stateLeft: number;
  kills: number;
}

export interface MonsterView {
  id: number;
  kind: MonsterKind;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  slowed: boolean;
  frozen: boolean;
  source: MonsterSource;
}

export interface ZoneView {
  id: number;
  kind: 'freeze' | 'wall';
  x: number;
  y: number;
  radius: number;
  left: number;
}

export interface LeakSummary {
  kind: MonsterKind;
  source: MonsterSource;
  damage: number;
  count: number;
}

export interface BoardView {
  tick: number;
  hp: number;
  maxHp: number;
  gold: number;
  gauge: number;
  alive: boolean;
  turrets: TurretView[];
  monsters: MonsterView[];
  zones: ZoneView[];
  /** Ticks restants avant que chaque pouvoir soit prêt (0 = prêt). */
  powers: Record<PowerKind, number>;
  events: SimEvent[];
  wave: { number: number; nextIn: number; fever: boolean };
  /** Dégâts subis, regroupés : sert à expliquer l'élimination. */
  leaks: LeakSummary[];
  eliminatedTick: number | null;
}
