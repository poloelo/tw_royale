// ============================================================================
//  TD Royale — TOUS les chiffres d'équilibrage sont ici.
//  Unités : temps en secondes, distances en cases, vitesses en cases/seconde.
// ============================================================================
import type { MonsterKind, PowerKind, TurretKind } from './types';

export interface TurretLevelStats {
  /** Niveau 1 : prix de construction. Niveaux 2-3 : prix de l'amélioration. */
  cost: number;
  damage: number;
  range: number;
  /** Tirs par seconde. */
  rate: number;
  /** Rayon des dégâts de zone. */
  splash?: number;
  /** Ralentissement (0.4 = -40 % de vitesse). */
  slow?: number;
  slowDuration?: number;
  /** Banque : or gagné à chaque cycle. */
  income?: number;
}

export interface MonsterStats {
  hp: number;
  speed: number;
  /** PV retirés au joueur si le monstre atteint la fin du chemin. */
  leakDamage: number;
  /** Or gagné quand on le tue. */
  gold: number;
  /** Remplissage de la jauge d'attaque quand on le tue. */
  gauge: number;
  /** « Coût » utilisé pour composer les vagues. */
  threat: number;
  /** Écart d'apparition après ce monstre dans une vague. */
  spacing: number;
  shieldRadius?: number;
  /** 0.4 = les monstres proches subissent 40 % de dégâts en moins. */
  shieldReduction?: number;
  sabotageRange?: number;
  sabotageDuration?: number;
  sabotageCooldown?: number;
}

export interface PowerStats {
  cooldown: number;
  radius: number;
  damage?: number;
  duration?: number;
}

export interface GameConfig {
  tickRate: number;
  player: { startHp: number; startGold: number; sellRefund: number };
  turrets: Record<TurretKind, [TurretLevelStats, TurretLevelStats, TurretLevelStats]>;
  bankInterval: number;
  monsters: Record<MonsterKind, MonsterStats>;
  waves: {
    firstDelay: number;
    interval: number;
    baseBudget: number;
    budgetPerWave: number;
    hpGrowthPerWave: number;
    /** Part du budget consacrée au type « thème » de la vague. */
    themeShare: number;
    /** Numéro de vague à partir duquel chaque type apparaît. */
    unlock: Record<MonsterKind, number>;
    goldBase: number;
    goldPerWave: number;
    feverStart: number;
    feverBudgetMul: number;
    feverHpMul: number;
    /** Croissance supplémentaire du budget par vague pendant la fièvre. */
    feverRampPerWave: number;
  };
  powers: Record<PowerKind, PowerStats>;
  overcharge: { rateMul: number; duration: number; lockout: number };
}

export const CONFIG: GameConfig = {
  tickRate: 20,

  player: {
    startHp: 20,
    startGold: 160,
    sellRefund: 0.7,
  },

  turrets: {
    cannon: [
      { cost: 50, damage: 14, range: 2.6, rate: 1.25 },
      { cost: 45, damage: 26, range: 2.8, rate: 1.4 },
      { cost: 90, damage: 46, range: 3.0, rate: 1.6 },
    ],
    ice: [
      { cost: 60, damage: 4, range: 2.2, rate: 1.0, slow: 0.4, slowDuration: 1.5 },
      { cost: 55, damage: 8, range: 2.4, rate: 1.2, slow: 0.5, slowDuration: 1.8 },
      { cost: 100, damage: 14, range: 2.7, rate: 1.4, slow: 0.6, slowDuration: 2.2 },
    ],
    mortar: [
      { cost: 90, damage: 26, range: 3.6, rate: 0.5, splash: 1.0 },
      { cost: 80, damage: 48, range: 3.9, rate: 0.55, splash: 1.15 },
      { cost: 150, damage: 88, range: 4.2, rate: 0.6, splash: 1.3 },
    ],
    laser: [
      { cost: 120, damage: 55, range: 3.0, rate: 0.6 },
      { cost: 110, damage: 100, range: 3.2, rate: 0.65 },
      { cost: 200, damage: 185, range: 3.5, rate: 0.7 },
    ],
    antiair: [
      { cost: 55, damage: 22, range: 3.6, rate: 1.6 },
      { cost: 50, damage: 40, range: 3.9, rate: 1.8 },
      { cost: 100, damage: 72, range: 4.3, rate: 2.0 },
    ],
    bank: [
      { cost: 100, damage: 0, range: 0, rate: 0, income: 15 },
      { cost: 90, damage: 0, range: 0, rate: 0, income: 28 },
      { cost: 160, damage: 0, range: 0, rate: 0, income: 50 },
    ],
  },
  bankInterval: 10,

  monsters: {
    basic: { hp: 40, speed: 1.5, leakDamage: 1, gold: 5, gauge: 1, threat: 1, spacing: 0.5 },
    swarm: { hp: 14, speed: 2.1, leakDamage: 1, gold: 1, gauge: 0.35, threat: 0.35, spacing: 0.18 },
    tank: { hp: 300, speed: 0.75, leakDamage: 4, gold: 16, gauge: 4, threat: 5, spacing: 1.2 },
    flyer: { hp: 45, speed: 1.8, leakDamage: 1, gold: 6, gauge: 1.2, threat: 1.3, spacing: 0.5 },
    shield: {
      hp: 110, speed: 1.2, leakDamage: 2, gold: 10, gauge: 2.5, threat: 3, spacing: 0.9,
      shieldRadius: 1.6, shieldReduction: 0.4,
    },
    saboteur: {
      hp: 70, speed: 1.7, leakDamage: 2, gold: 9, gauge: 2, threat: 2, spacing: 0.7,
      sabotageRange: 1.5, sabotageDuration: 3, sabotageCooldown: 4,
    },
  },

  waves: {
    firstDelay: 6,
    interval: 20,
    baseBudget: 6,
    budgetPerWave: 1.8,
    hpGrowthPerWave: 0.09,
    themeShare: 0.6,
    unlock: { basic: 1, swarm: 2, flyer: 4, tank: 5, shield: 7, saboteur: 9 },
    goldBase: 20,
    goldPerWave: 3,
    feverStart: 480,
    feverBudgetMul: 1.8,
    feverHpMul: 1.3,
    feverRampPerWave: 0.12,
  },

  powers: {
    bomb: { cooldown: 20, radius: 1.5, damage: 120 },
    freeze: { cooldown: 25, radius: 1.5, duration: 3 },
    wall: { cooldown: 18, radius: 0.5, duration: 2 },
  },

  overcharge: { rateMul: 2, duration: 3, lockout: 5 },
};

/** Convertit des secondes en ticks de simulation. */
export function secToTicks(seconds: number): number {
  return Math.round(seconds * CONFIG.tickRate);
}
