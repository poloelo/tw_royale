export const BUILDING_KINDS = ['castle', 'field', 'market', 'tower', 'wall', 'village'] as const;
export type BuildingKind = (typeof BUILDING_KINDS)[number];

/** Bâtiments que le joueur peut poser depuis la barre (le château se pose une seule fois). */
export const BUILDABLE_KINDS = ['field', 'market', 'tower', 'wall', 'village'] as const;
export type BuildableKind = (typeof BUILDABLE_KINDS)[number];

export interface Vec { x: number; y: number }

export type PlayerId = string;
export type EntityId = number;

export type GamePhase = 'placement' | 'play' | 'over';
