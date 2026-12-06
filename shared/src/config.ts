// ============================================================================
//  Jeu de châteaux — TOUS les chiffres d'équilibrage sont ici.
//  Unités : distances en unités monde, temps en secondes, vitesses en unités/s.
// ============================================================================
import type { BuildingKind } from './types';

export interface BuildingStats {
  cost: number;
  /** Rayon de collision. */
  radius: number;
  hp: number;
  vision: number;
  /** Rayon de la zone constructible autour de ce bâtiment (0 = aucune). */
  buildRadius: number;
}

export const CONFIG = {
  tickRate: 10,

  world: {
    size: 4800,
    /** Taille des cellules de la grille interne invisible (terrain, pathfinding). */
    navCell: 20,
  },

  terrain: {
    /** Part de la carte sous le niveau des lacs (percentile d'altitude). */
    lakeShare: 0.11,
    mountainShare: 0.12,
    /** Sommets infranchissables (part de la carte, incluse dans mountainShare). */
    peakShare: 0.04,
    forestMoisture: 0.57,
    elevationScale: 1100,
    moistureScale: 650,
    rivers: 5,
    riverWidth: 34,
    minRiverLength: 900,
    /** Un gué tous les N unités le long d'une rivière. */
    fordEvery: 420,
    fordRadius: 30,
  },

  /** Multiplicateurs de vitesse par terrain (0 = infranchissable). */
  speed: {
    base: 48,
    plain: 1,
    forest: 0.6,
    mountain: 0.4,
    ford: 0.55,
    road: 1.8,
  },

  placement: {
    duration: 20,
    minCastleDistance: 450,
  },

  economy: {
    startGold: 220,
    /** Or par seconde produit par le château, selon son niveau. */
    castleIncome: [2, 3, 4.5],
    fieldIncome: 0.9,
    /** Bonus maximal d'un champ collé à l'eau (+130 %), décroît jusqu'à `fieldWaterRange`. */
    fieldWaterBonus: 1.3,
    fieldWaterRange: 160,
    /** Part du coût rendue en démolissant. */
    demolishRefund: 0.25,
  },

  castle: {
    upgradeCost: [300, 600],
    hp: [1600, 2400, 3400],
    vision: [460, 540, 620],
    /** Soldats produits par seconde. */
    production: [0.9, 1.3, 1.8],
    garrisonCap: [150, 250, 400],
  },

  village: {
    production: 0.3,
    garrisonCap: 60,
    /** PV après capture (fraction des PV max). */
    captureHp: 0.5,
  },

  tower: {
    range: 230,
    /** Soldats ennemis tués par seconde. */
    dps: 2.2,
  },

  wall: {
    maxLength: 320,
    minLength: 40,
    thickness: 12,
    costPerUnit: 0.25,
    hpPerUnit: 4,
    /** Surcoût de pathfinding pour traverser un mur ennemi (en l'assiégeant). */
    siegePathCost: 30,
    vision: 90,
  },

  buildings: {
    castle: { cost: 0, radius: 44, hp: 1600, vision: 460, buildRadius: 430 },
    field: { cost: 60, radius: 30, hp: 160, vision: 150, buildRadius: 0 },
    market: { cost: 120, radius: 26, hp: 260, vision: 180, buildRadius: 0 },
    tower: { cost: 110, radius: 17, hp: 450, vision: 420, buildRadius: 230 },
    wall: { cost: 0, radius: 0, hp: 0, vision: 90, buildRadius: 0 },
    village: { cost: 220, radius: 28, hp: 550, vision: 320, buildRadius: 270 },
  } as Record<BuildingKind, BuildingStats>,

  army: {
    /** Rayon de collision = base + sqrt(effectif) × facteur. */
    radiusBase: 9,
    radiusPerSqrt: 2.0,
    vision: 220,
    /** En forêt, une armée n'est vue que de près. */
    forestRevealRange: 110,
    /** Dégâts infligés à un bâtiment par soldat et par seconde. */
    siegeDamagePerSoldier: 0.5,
    /** Délai entre deux recalculs de trajet quand on poursuit une armée. */
    chaseRepath: 1,
  },

  /** Bonus défensifs (multiplicateurs de force, combinés puis plafonnés). */
  defense: {
    garrison: 1.5,
    nearTower: 1.25,
    behindWall: 1.25,
    wallProximity: 45,
    mountain: 1.3,
    cap: 2.2,
  },

  bots: {
    /** Délai moyen entre deux décisions (s). Plus bas = bot plus réactif. */
    thinkInterval: 2,
  },
};

export type GameConfig = typeof CONFIG;

export function secToTicks(seconds: number): number {
  return Math.round(seconds * CONFIG.tickRate);
}

export const armyRadius = (count: number) => CONFIG.army.radiusBase + Math.sqrt(Math.max(0, count)) * CONFIG.army.radiusPerSqrt;
