export const BUILDING_KINDS = ['castle', 'field', 'market', 'tower', 'village', 'town', 'bourg', 'ville', 'fort'] as const;
export type BuildingKind = (typeof BUILDING_KINDS)[number];

/** Lieux (refonte « Lieux, colonnes et châteaux », docs/rework.md) : chacun garde ses hommes et en produit. Semés sur
 *  la carte, un château de départ par joueur (le fortin, bâti à l'étape 3, a été retiré : Paul, 2026-12-12). */
export const LIEU_KINDS = ['village', 'bourg', 'ville', 'fort', 'castle'] as const;
export type LieuKind = (typeof LIEU_KINDS)[number];

/** Aménagements d'un lieu (refonte, étape 3) : remparts (niveaux 1 et 2), caserne (la tour de guet a été retirée : Paul, 2026-12-12, remplacée par le mur de frontière). */
export const STRUCTURE_KINDS = ['remparts', 'caserne'] as const;
export type StructureKind = (typeof STRUCTURE_KINDS)[number];

/** Bâtiments que le joueur peut poser depuis la barre (le premier château se pose au placement, les suivants s'achètent). */
export const BUILDABLE_KINDS = ['castle', 'field', 'market', 'tower', 'village'] as const;
export type BuildableKind = (typeof BUILDABLE_KINDS)[number];

/** Lieux neutres répartis sur la carte : les villes libres. */
export const NEUTRAL_KINDS = ['town'] as const;
export type NeutralKind = (typeof NEUTRAL_KINDS)[number];

/** Sortes de villes libres : bourg (faible, petit revenu), ville fertile (grain), ville de passage (gué ou col),
 *  ville riche (or, très défendue, rare). Prise, une ville devient un village du joueur (un château pour la riche). */
export const TOWN_KINDS = ['bourg', 'fertile', 'passage', 'riche'] as const;
export type TownKind = (typeof TOWN_KINDS)[number];

/** Propriétaire des lieux neutres non conquis. */
export const NEUTRAL = 'neutral';

export const PERSONALITIES = ['seigneur', 'tortue', 'pillard', 'rusher', 'avide', 'opportuniste', 'diplomate', 'marchand'] as const;
export type Personality = (typeof PERSONALITIES)[number];

export interface Vec { x: number; y: number }

export type PlayerId = string;
export type EntityId = number;

export type GamePhase = 'placement' | 'play' | 'over';

/** Ressources spéciales : filon d'or, pêcherie. */
export const RESOURCE_KINDS = ['gold', 'fish'] as const;
export type ResourceKind = (typeof RESOURCE_KINDS)[number];
