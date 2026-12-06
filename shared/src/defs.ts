// Définitions descriptives (noms, descriptions). Les chiffres sont dans config.ts.
import type { BuildingKind, Personality } from './types';

export interface BuildingDef { name: string; description: string; key: string }

export const BUILDING_DEFS: Record<BuildingKind, BuildingDef> = {
  castle: { name: 'Château', key: '', description: 'Votre vie. Produit des soldats. S’il tombe, vous devenez vassal du vainqueur (éliminé à la 2e chute).' },
  field: { name: 'Champ', key: '1', description: 'Produit du grain selon la fertilité du sol ; des charrettes le livrent en or à la garnison la plus proche. Posé sur une ressource spéciale, il l’exploite. Chaque champ coûte plus cher.' },
  market: { name: 'Marché', key: '2', description: 'Tracez des routes vers d’autres marchés : des caravanes y rapportent de l’or. Proche = sûr mais peu rentable, lointain = très rentable mais exposé.' },
  tower: { name: 'Tour', key: '3', description: 'Tour de guet : grande vision, alerte quand une troupe ennemie passe, tir lent sur les groupes importants (pas les petits). Étend la zone constructible. Chaque tour coûte plus cher.' },
  wall: { name: 'Mur', key: '4', description: 'Bloque le passage. Peut devenir une porte. Clic début puis clic fin.' },
  village: { name: 'Village', key: '5', description: 'Mini-château : soldats, vision, étend votre territoire, reçoit le grain des charrettes. Peut être capturé.' },
  camp: { name: 'Camp de bandits', key: '', description: 'Neutre. Le prendre rapporte de l’or immédiatement (il est détruit).' },
  hamlet: { name: 'Hameau', key: '', description: 'Neutre. Le prendre rapporte un peu d’or, puis un petit revenu continu.' },
  mine: { name: 'Mine d’or', key: '', description: 'Site riche, bien défendu : gros revenu pour celui qui la tient.' },
  city: { name: 'Ville libre', key: '', description: 'Site riche, très défendu : revenu et soldats pour celui qui la tient.' },
};

export const PERSONALITY_NAMES: Record<Personality, string> = {
  seigneur: 'Seigneur', tortue: 'Tortue', pillard: 'Pillard', rusher: 'Rusher', avide: 'Avide', opportuniste: 'Opportuniste', diplomate: 'Diplomate', marchand: 'Marchand',
};

/** Couleurs des joueurs, bien distinctes et lisibles sur fond parchemin. */
/** Palette très contrastée (inspirée des 22 couleurs de Kelly, sans les gris et beiges qui se confondent avec
 *  le parchemin), attribuée selon le voisinage à la fin du placement (voir sim/colors.ts). */
export const PLAYER_COLORS = [
  0x2f6fe0, 0xd62828, 0x1e9e4a, 0xf3c300, 0x7b3fb8, 0x00a3ad, 0xf38400, 0xe0569a,
  0x8db600, 0x1f2f8f, 0x882d17, 0x40e0c0, 0xb3446c, 0xa1caf1, 0x654522, 0xff6f61,
  0x2b3d26, 0xdcd300, 0x5b2a86, 0xe25822, 0x0b6e4f, 0xc71585,
];
export const NEUTRAL_COLOR = 0x8c8070;

export const BOT_NAMES = [
  'Aldric', 'Brunhild', 'Cedric', 'Daria', 'Edmond', 'Fiona', 'Godric', 'Helga', 'Isolde', 'Jorund',
  'Kaelen', 'Liesel', 'Magnus', 'Nerys', 'Osric', 'Perrine', 'Quentin', 'Rowena', 'Sigurd', 'Thibault',
  'Ulric', 'Viviane', 'Wulfric', 'Yseult', 'Zoran', 'Amaury', 'Bérengère', 'Clovis', 'Déodat', 'Eudes',
  'Frédégonde', 'Gauvain', 'Hildegarde', 'Ingrid', 'Josselin', 'Kunigunde', 'Lancelot', 'Mathilde', 'Norbert', 'Odile',
  'Pépin', 'Radegonde', 'Sancha', 'Tancrède', 'Urraca', 'Valdemar', 'Wenceslas', 'Ximena', 'Ygraine', 'Zénobie',
];
