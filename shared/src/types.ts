export const TURRET_KINDS = ['cannon', 'ice', 'mortar', 'laser', 'antiair', 'bank'] as const;
export type TurretKind = (typeof TURRET_KINDS)[number];

export const MONSTER_KINDS = ['basic', 'swarm', 'tank', 'flyer', 'shield', 'saboteur'] as const;
export type MonsterKind = (typeof MONSTER_KINDS)[number];

export const POWER_KINDS = ['bomb', 'freeze', 'wall'] as const;
export type PowerKind = (typeof POWER_KINDS)[number];

/** Priorité de tir d'une tourelle. */
export const PRIORITIES = ['first', 'last', 'strong', 'weak'] as const;
export type TurretPriority = (typeof PRIORITIES)[number];

/** Source d'un monstre : 'wave' pour les vagues de base, sinon l'id du joueur qui l'a envoyé. */
export type MonsterSource = string;
