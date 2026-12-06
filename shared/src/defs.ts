// Définitions descriptives (noms, descriptions). Les chiffres sont dans config.ts.
import type { BuildingKind, Personality } from './types';

export interface BuildingDef { name: string; description: string; key: string }

export const BUILDING_DEFS: Record<BuildingKind, BuildingDef> = {
  castle: { name: 'Château', key: '', description: 'Votre vie. Produit des soldats. S’il tombe, vous devenez vassal du vainqueur (éliminé à la 2e chute).' },
  field: { name: 'Champ', key: '1', description: 'Produit de l’or après avoir poussé. Meilleur près de l’eau, moins bon serré contre d’autres champs. Chaque champ coûte plus cher.' },
  market: { name: 'Marché', key: '2', description: 'Enverra des caravanes vers d’autres marchés (phase 3).' },
  tower: { name: 'Tour', key: '3', description: 'Vision, tire sur les armées ennemies, étend la zone constructible.' },
  wall: { name: 'Mur', key: '4', description: 'Bloque le passage. Peut devenir une porte. Clic début puis clic fin.' },
  village: { name: 'Village', key: '5', description: 'Mini-château : soldats, vision, étend la zone constructible. Peut être capturé.' },
  camp: { name: 'Camp de bandits', key: '', description: 'Neutre. Le prendre rapporte de l’or immédiatement (il est détruit).' },
  hamlet: { name: 'Hameau', key: '', description: 'Neutre. Le prendre rapporte un peu d’or, puis un petit revenu continu.' },
  mine: { name: 'Mine d’or', key: '', description: 'Site riche, bien défendu : gros revenu pour celui qui la tient.' },
  city: { name: 'Ville libre', key: '', description: 'Site riche, très défendu : revenu et soldats pour celui qui la tient.' },
};

export const PERSONALITY_NAMES: Record<Personality, string> = {
  seigneur: 'Seigneur', tortue: 'Tortue', pillard: 'Pillard', rusher: 'Rusher', avide: 'Avide', opportuniste: 'Opportuniste',
};

/** Couleurs des joueurs, bien distinctes et lisibles sur fond parchemin. */
export const PLAYER_COLORS = [
  0x2f6fe0, 0xd63a3a, 0x2a9d4f, 0xe0a020, 0x8a4fd8, 0x1fa3a8, 0xe0702a, 0xd8508f,
  0x6a9a1f, 0x4955d8, 0xa86a2a, 0x2fb889, 0xb83a78, 0x6f7cff, 0x9aa01f, 0x2a8ad8,
];
export const NEUTRAL_COLOR = 0x8c8070;

export const BOT_NAMES = [
  'Aldric', 'Brunhild', 'Cedric', 'Daria', 'Edmond', 'Fiona', 'Godric', 'Helga', 'Isolde', 'Jorund',
  'Kaelen', 'Liesel', 'Magnus', 'Nerys', 'Osric', 'Perrine', 'Quentin', 'Rowena', 'Sigurd', 'Thibault',
  'Ulric', 'Viviane', 'Wulfric', 'Yseult', 'Zoran', 'Amaury', 'Bérengère', 'Clovis', 'Déodat', 'Eudes',
  'Frédégonde', 'Gauvain', 'Hildegarde', 'Ingrid', 'Josselin', 'Kunigunde', 'Lancelot', 'Mathilde', 'Norbert', 'Odile',
  'Pépin', 'Radegonde', 'Sancha', 'Tancrède', 'Urraca', 'Valdemar', 'Wenceslas', 'Ximena', 'Ygraine', 'Zénobie',
];
