// ============================================================================
//  Jeu de châteaux — TOUS les chiffres d'équilibrage sont ici.
//  Unités : distances en unités monde, temps en secondes, vitesses en unités/s.
// ============================================================================
import type { BuildingKind, Personality } from './types';

export interface BuildingStats {
  cost: number;
  /** Rayon de collision. */
  radius: number;
  hp: number;
  vision: number;
  /** Rayon de la zone constructible autour de ce bâtiment (0 = aucune). */
  buildRadius: number;
}

/** Comportement d'une personnalité de bot (minutes de jeu pour les dates). */
export interface BotProfile {
  /** Nombre de champs visé (début → fin de partie). */
  fieldsEarly: number;
  fieldsLate: number;
  villages: number;
  towers: number;
  walls: boolean;
  /** Minute à partir de laquelle il améliore son château. */
  upgradeFrom: number;
  /** Minute de la première attaque contre un château. */
  attackFrom: number;
  /** Supériorité estimée exigée avant d'attaquer un château. */
  attackRatio: number;
  /** Part de ses soldats envoyée dans une attaque. */
  attackShare: number;
  /** Minute à partir de laquelle il prend les sites neutres (Infinity = jamais). */
  neutralsFrom: number;
  /** Taille des raids contre les champs (0 = pas de raids). */
  raidSize: number;
  /** Préférence pour les sites riches du centre. */
  wantsCenter: boolean;
  /** Attend qu'un voisin soit affaibli pour frapper. */
  opportunist: boolean;
  /** Probabilité (par minute de vassalité) de se rebeller quand le seigneur faiblit. */
  rebelliousness: number;
}

export const CONFIG = {
  tickRate: 10,

  world: {
    size: 4800,
    /** Taille des cellules de la grille interne invisible (terrain, pathfinding). */
    navCell: 20,
  },

  terrain: {
    lakeShare: 0.11,
    mountainShare: 0.12,
    peakShare: 0.04,
    forestMoisture: 0.57,
    elevationScale: 1100,
    moistureScale: 650,
    rivers: 6,
    riverWidth: 34,
    minRiverLength: 900,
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
    /** Distance minimale entre un château et un site neutre. */
    neutralClearance: 260,
  },

  economy: {
    startGold: 90,
    /** Or par seconde produit par le château, selon son niveau. */
    castleIncome: [1.5, 2.5, 3.5],
    fieldCost: 50,
    /** Chaque champ possédé augmente le prix du suivant (+25 %). */
    fieldCostGrowth: 0.25,
    fieldIncome: 1.0,
    fieldWaterBonus: 1.3,
    fieldWaterRange: 160,
    /** Les champs à moins de ce rayon se partagent le rendement : ÷ (1 + k × voisins). */
    fieldCompetitionRadius: 150,
    fieldCompetition: 0.5,
    /** Un champ neuf ne produit qu'après ce délai. */
    fieldGrowTime: 45,
    /** Or par seconde et par soldat (garnisons + armées). À 0 or, plus de production de soldats. */
    upkeepPerSoldier: 0.01,
    /** Pillage d'un champ : part de l'or produit récemment par ce champ volée au propriétaire. */
    raidStealShare: 0.6,
    /** Fenêtre (s) de « l'or récent » d'un champ. */
    raidWindow: 90,
    raidMinGold: 15,
    demolishRefund: 0.25,
  },

  castle: {
    upgradeCost: [200, 450],
    /** PV après la garnison : faibles, c'est la garnison qui défend (une garnison battue = château vite pris). */
    hp: [150, 250, 380],
    vision: [460, 540, 620],
    /** Soldats produits par seconde. */
    production: [0.5, 1.0, 1.6],
    garrisonCap: [120, 220, 320],
    /** Bonus défensif de la garnison : faible au niveau 1, fort après améliorations. */
    defense: [1.1, 1.4, 1.7],
  },

  village: {
    production: 0.25,
    garrisonCap: 60,
    captureHp: 0.5,
    defense: 1.3,
  },

  tower: {
    range: 230,
    dps: 2.2,
  },

  wall: {
    maxLength: 320,
    minLength: 40,
    thickness: 12,
    costPerUnit: 0.25,
    hpPerUnit: 4,
    siegePathCost: 30,
    vision: 90,
  },

  buildings: {
    castle: { cost: 0, radius: 44, hp: 150, vision: 460, buildRadius: 430 },
    field: { cost: 50, radius: 30, hp: 160, vision: 150, buildRadius: 0 },
    market: { cost: 120, radius: 26, hp: 260, vision: 180, buildRadius: 0 },
    tower: { cost: 110, radius: 17, hp: 450, vision: 420, buildRadius: 230 },
    wall: { cost: 0, radius: 0, hp: 0, vision: 90, buildRadius: 0 },
    village: { cost: 200, radius: 28, hp: 200, vision: 320, buildRadius: 270 },
    camp: { cost: 0, radius: 24, hp: 200, vision: 150, buildRadius: 0 },
    hamlet: { cost: 0, radius: 24, hp: 300, vision: 180, buildRadius: 0 },
    mine: { cost: 0, radius: 34, hp: 300, vision: 260, buildRadius: 0 },
    city: { cost: 0, radius: 42, hp: 400, vision: 320, buildRadius: 0 },
  } as Record<BuildingKind, BuildingStats>,

  /** Sites neutres. */
  neutrals: {
    camps: 16,
    hamlets: 12,
    minSpacing: 320,
    /** Bonus défensif des garnisons neutres. */
    defense: 1.2,
    camp: { garrison: [10, 24], reward: 110 },
    hamlet: { garrison: [8, 16], reward: 40, income: 0.8, garrisonCap: 40, defense: 1.1 },
    /** Sites riches, placés autour du centre. */
    centerSpread: 450,
    mine: { garrison: 90, reward: 0, income: 5, garrisonCap: 200, defense: 1.3 },
    city: { garrison: 140, reward: 0, income: 4, production: 0.4, garrisonCap: 160, defense: 1.5 },
  },

  /** Prise de château : absorption et vassalité. */
  conquest: {
    /** Part de l'or du vaincu prise par le vainqueur. */
    goldShare: 0.6,
    /** Part du revenu brut du vassal versée à son seigneur. */
    tribute: 0.3,
    /** Le vassal repart avec un petit camp : château, garnison et or de départ. */
    respawnGarrison: 12,
    respawnGold: 60,
    respawnMinDistance: 600,
  },

  army: {
    radiusBase: 9,
    radiusPerSqrt: 2.0,
    /** Vitesse selon l'effectif : [effectif, multiplicateur], interpolé linéairement. */
    speedBySize: [[1, 1.7], [10, 1.5], [25, 1.2], [50, 1.0], [100, 0.72], [200, 0.55], [400, 0.45]] as [number, number][],
    vision: 220,
    forestRevealRange: 110,
    /** Les grosses armées se voient de plus loin : + N unités par soldat, plafonné. */
    visibilityPerSoldier: 0.8,
    visibilityMax: 160,
    siegeDamagePerSoldier: 0.5,
    chaseRepath: 1,
  },

  /** Bonus défensifs (multiplicateurs de force, combinés puis plafonnés). */
  defense: {
    nearTower: 1.25,
    behindWall: 1.25,
    wallProximity: 45,
    mountain: 1.3,
    cap: 2.2,
  },

  bots: {
    /** Délai moyen entre deux décisions (s) : le temps de réaction. */
    thinkInterval: 2,
    /** Qualité des décisions, 0 (brouillon) à 1 (précis) : échantillonnage, estimation des forces. */
    quality: 0.75,
    /** Nombre de bots par défaut en partie locale (?bots=N dans l'URL). */
    defaultCount: 15,
    maxCount: 49,
    /** Affiche la personnalité au-dessus des châteaux des bots (?debug=0 pour masquer). */
    debugLabels: true,
    profiles: {
      seigneur: { fieldsEarly: 3, fieldsLate: 7, villages: 5, towers: 1, walls: false, upgradeFrom: 4, attackFrom: 9, attackRatio: 1.4, attackShare: 0.7, neutralsFrom: 2, raidSize: 0, wantsCenter: true, opportunist: false, rebelliousness: 0.25 },
      tortue: { fieldsEarly: 4, fieldsLate: 8, villages: 1, towers: 4, walls: true, upgradeFrom: 1.5, attackFrom: 12, attackRatio: 1.5, attackShare: 0.8, neutralsFrom: 8, raidSize: 0, wantsCenter: false, opportunist: false, rebelliousness: 0.1 },
      pillard: { fieldsEarly: 2, fieldsLate: 4, villages: 1, towers: 0, walls: false, upgradeFrom: 3, attackFrom: 10, attackRatio: 1.4, attackShare: 0.6, neutralsFrom: 1, raidSize: 12, wantsCenter: false, opportunist: false, rebelliousness: 0.4 },
      rusher: { fieldsEarly: 1, fieldsLate: 4, villages: 1, towers: 0, walls: false, upgradeFrom: 0, attackFrom: 2.5, attackRatio: 1.05, attackShare: 0.95, neutralsFrom: 7, raidSize: 0, wantsCenter: false, opportunist: false, rebelliousness: 0.5 },
      avide: { fieldsEarly: 9, fieldsLate: 14, villages: 1, towers: 1, walls: false, upgradeFrom: 6, attackFrom: 11, attackRatio: 1.5, attackShare: 0.7, neutralsFrom: 6, raidSize: 0, wantsCenter: false, opportunist: false, rebelliousness: 0.2 },
      opportuniste: { fieldsEarly: 4, fieldsLate: 7, villages: 2, towers: 1, walls: false, upgradeFrom: 3, attackFrom: 5, attackRatio: 1.3, attackShare: 0.8, neutralsFrom: 3, raidSize: 0, wantsCenter: false, opportunist: true, rebelliousness: 0.35 },
    } as Record<Personality, BotProfile>,
  },
};

export type GameConfig = typeof CONFIG;

export function secToTicks(seconds: number): number {
  return Math.round(seconds * CONFIG.tickRate);
}

export const armyRadius = (count: number) => CONFIG.army.radiusBase + Math.sqrt(Math.max(0, count)) * CONFIG.army.radiusPerSqrt;

/** Multiplicateur de vitesse selon l'effectif (courbe interpolée). */
export function sizeSpeed(count: number): number {
  const c = CONFIG.army.speedBySize;
  if (count <= c[0][0]) return c[0][1];
  for (let i = 1; i < c.length; i++) {
    if (count <= c[i][0]) {
      const [x0, y0] = c[i - 1], [x1, y1] = c[i];
      return y0 + ((y1 - y0) * (count - x0)) / (x1 - x0);
    }
  }
  return c[c.length - 1][1];
}

/** Prix du prochain champ quand on en possède déjà `owned`. */
export function fieldCost(owned: number): number {
  return Math.round(CONFIG.economy.fieldCost * (1 + CONFIG.economy.fieldCostGrowth * owned));
}
