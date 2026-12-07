export const BUILDING_KINDS = ['castle', 'field', 'market', 'tower', 'wall', 'village', 'camp', 'site'] as const;
export type BuildingKind = (typeof BUILDING_KINDS)[number];

/** Bâtiments que le joueur peut poser depuis la barre (le premier château se pose au placement, les suivants s'achètent). */
export const BUILDABLE_KINDS = ['castle', 'field', 'market', 'tower', 'wall', 'village'] as const;
export type BuildableKind = (typeof BUILDABLE_KINDS)[number];

/** Sites neutres répartis sur la carte. */
export const NEUTRAL_KINDS = ['camp', 'site'] as const;
export type NeutralKind = (typeof NEUTRAL_KINDS)[number];

/** Propriétaire des sites neutres non conquis. */
export const NEUTRAL = 'neutral';

export const PERSONALITIES = ['seigneur', 'tortue', 'pillard', 'rusher', 'avide', 'opportuniste', 'diplomate', 'marchand'] as const;
export type Personality = (typeof PERSONALITIES)[number];

export interface Vec { x: number; y: number }

export type PlayerId = string;
export type EntityId = number;

export type GamePhase = 'placement' | 'play' | 'over';

/** Ressources spéciales : filon d'or, pêcherie, pâturage. */
export const RESOURCE_KINDS = ['gold', 'fish', 'pasture'] as const;
export type ResourceKind = (typeof RESOURCE_KINDS)[number];
