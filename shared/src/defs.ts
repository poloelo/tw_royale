// Définitions descriptives (noms, couleurs, règles qualitatives).
// Les chiffres d'équilibrage sont dans config.ts.
import type { MonsterKind, PowerKind, TurretKind, TurretPriority } from './types';

export interface TurretDef {
  name: string;
  color: number;
  hitsGround: boolean;
  hitsAir: boolean;
  description: string;
}

export const TURRET_DEFS: Record<TurretKind, TurretDef> = {
  cannon: { name: 'Canon', color: 0x9fb4d4, hitsGround: true, hitsAir: true, description: 'Polyvalent : sol et air.' },
  ice: { name: 'Glace', color: 0x6fe3ff, hitsGround: true, hitsAir: true, description: 'Ralentit les monstres touchés.' },
  mortar: { name: 'Mortier', color: 0xd08a4a, hitsGround: true, hitsAir: false, description: 'Dégâts de zone. Ne touche pas les volants.' },
  laser: { name: 'Laser', color: 0xff4d6d, hitsGround: true, hitsAir: true, description: 'Gros dégâts sur une seule cible.' },
  antiair: { name: 'Anti-air', color: 0x7ddc6a, hitsGround: false, hitsAir: true, description: 'Volants uniquement, très efficace.' },
  bank: { name: 'Banque', color: 0xffd23f, hitsGround: false, hitsAir: false, description: "Ne tire pas. Rapporte de l'or régulièrement." },
};

export interface MonsterDef {
  name: string;
  color: number;
  flying: boolean;
  /** Rayon d'affichage en cases. */
  size: number;
  description: string;
}

export const MONSTER_DEFS: Record<MonsterKind, MonsterDef> = {
  basic: { name: 'Basique', color: 0xe05252, flying: false, size: 0.27, description: 'Monstre standard.' },
  swarm: { name: 'Nuée', color: 0xff9f43, flying: false, size: 0.16, description: 'Petits, rapides et nombreux.' },
  tank: { name: 'Tank', color: 0xa070e8, flying: false, size: 0.4, description: 'Lent, énormément de PV.' },
  flyer: { name: 'Volant', color: 0x8ec5ff, flying: true, size: 0.26, description: 'Vole : le Mortier ne le touche pas.' },
  shield: { name: 'Bouclier', color: 0x3fd6b4, flying: false, size: 0.31, description: 'Réduit les dégâts subis par les monstres proches.' },
  saboteur: { name: 'Saboteur', color: 0xf5e050, flying: false, size: 0.26, description: 'Désactive la tourelle la plus proche en passant.' },
};

export interface PowerDef {
  name: string;
  key: string;
  color: number;
  description: string;
}

export const POWER_DEFS: Record<PowerKind, PowerDef> = {
  bomb: { name: 'Bombe', key: 'A', color: 0xff7a2f, description: 'Dégâts de zone immédiats.' },
  freeze: { name: 'Gel', key: 'Z', color: 0xb8ecff, description: 'Fige une zone.' },
  wall: { name: 'Mur', key: 'E', color: 0xc9c9c9, description: 'Bloque le chemin (case de chemin).' },
};

export const PRIORITY_NAMES: Record<TurretPriority, string> = {
  first: 'Premier',
  last: 'Dernier',
  strong: 'Plus fort',
  weak: 'Plus faible',
};
