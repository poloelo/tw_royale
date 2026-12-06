// Définitions descriptives (noms, descriptions). Les chiffres sont dans config.ts.
import type { BuildingKind } from './types';

export interface BuildingDef { name: string; description: string; key: string }

export const BUILDING_DEFS: Record<BuildingKind, BuildingDef> = {
  castle: { name: 'Château', key: '', description: 'Votre vie. Produit des soldats, grande vision. S’il tombe, vous êtes éliminé.' },
  field: { name: 'Champ', key: '1', description: 'Produit de l’or. Bien plus rentable près d’une rivière ou d’un lac.' },
  market: { name: 'Marché', key: '2', description: 'Envoie des caravanes vers d’autres marchés (phase 3).' },
  tower: { name: 'Tour', key: '3', description: 'Vision, tire sur les armées ennemies, étend la zone constructible.' },
  wall: { name: 'Mur', key: '4', description: 'Bloque le passage. Peut devenir une porte. Clic début puis clic fin.' },
  village: { name: 'Village', key: '5', description: 'Mini-château : soldats, vision, étend la zone constructible. Peut être capturé.' },
};

/** Couleurs des joueurs, bien distinctes. */
export const PLAYER_COLORS = [
  0x4f8cff, 0xff5a5a, 0x3ecf6e, 0xffc23d, 0xb46cff, 0x2fd3d3, 0xff8a3d, 0xff6fb5,
  0x9bd34a, 0x6f7dff, 0xd9a066, 0x5ee0a8, 0xe85d9a, 0xa0a8ff, 0xc9d65a, 0x48b0ff,
];

export const BOT_NAMES = [
  'Aldric', 'Brunhild', 'Cedric', 'Daria', 'Edmond', 'Fiona', 'Godric', 'Helga', 'Isolde', 'Jorund',
  'Kaelen', 'Liesel', 'Magnus', 'Nerys', 'Osric', 'Perrine', 'Quentin', 'Rowena', 'Sigurd', 'Thibault',
  'Ulric', 'Viviane', 'Wulfric', 'Yseult', 'Zoran', 'Amaury', 'Bérengère', 'Clovis', 'Déodat', 'Eudes',
];
