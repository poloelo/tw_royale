// Définitions descriptives (noms, descriptions). Les chiffres sont dans config.ts.
import type { BuildingKind, Personality } from './types';

export interface BuildingDef { name: string; description: string; key: string }

export const BUILDING_DEFS: Record<BuildingKind, BuildingDef> = {
  castle: { name: 'Château', key: 'K', description: 'Produit des soldats pour la réserve du royaume ; vos armées partent des châteaux. Tire sur les ennemis proches. Perdez tous vos châteaux et vous êtes éliminé. On peut en bâtir d’autres (prix croissant).' },
  field: { name: 'Champ', key: 'C', description: 'Produit du grain selon la fertilité du sol ; des convois le livrent en or au château ou village le plus proche. Une armée ennemie dessus le pille (il ne produit plus) sans le détruire. Chaque champ coûte plus cher.' },
  market: { name: 'Marché', key: 'M', description: 'Commerce automatique avec les marchés voisins, quel que soit leur maître : des caravanes rapportent de l’or aux deux bouts. Une armée ennemie au contact les pille.' },
  tower: { name: 'Tour', key: 'T', description: 'Tour de guet : grande vision, alerte quand une troupe ennemie passe, tir lent sur les groupes importants (pas les petits). Étend la zone constructible. Vos tours doivent être espacées.' },
  wall: { name: 'Mur', key: 'B', description: 'Bloque les ennemis, laisse passer vos troupes et celles de vos alliés. Clic début puis clic fin.' },
  village: { name: 'Village', key: 'V', description: 'Augmente la production et le plafond de votre réserve (chaque village un peu moins que le précédent), étend votre territoire, reçoit le grain. Sans garnison : il se prend en 20 s de siège.' },
  camp: { name: 'Camp de bandits', key: '', description: 'Neutre. Le prendre rapporte de l’or immédiatement (il est détruit).' },
  site: { name: 'Site', key: '', description: 'Neutre. Le tenir rapporte un revenu continu (les sites riches du centre : gros revenu, très défendus).' },
};

export const PERSONALITY_NAMES: Record<Personality, string> = {
  seigneur: 'Seigneur', tortue: 'Tortue', pillard: 'Pillard', rusher: 'Rusher', avide: 'Avide', opportuniste: 'Opportuniste', diplomate: 'Diplomate', marchand: 'Marchand',
};

/** Couleurs des joueurs, bien distinctes et lisibles sur fond parchemin. */
/** Palette très contrastée (inspirée des 22 couleurs de Kelly, sans les gris et beiges qui se confondent avec
 *  le parchemin), attribuée selon le voisinage à la fin du placement (voir sim/colors.ts). */
/** 12 teintes de seigneur très distinctes (écart perceptif ≥ 0,13) ; la première, bleu vif, est réservée au joueur
 *  humain dès son arrivée (les bots ne la prennent jamais). Les vassaux s'affichent en nuances de leur seigneur. */
export const PLAYER_COLORS = [
  0x2f6fe0, 0xd62828, 0x1e9e4a, 0xf3c300, 0x7b3fb8, 0x00b8c8, 0xf38400, 0xf032e6, 0x882d17, 0xdcbeff, 0x2a2a2a, 0x8db600,
];
export const NEUTRAL_COLOR = 0x8c8070;

export const BOT_NAMES = [
  'Aldric', 'Brunhild', 'Cedric', 'Daria', 'Edmond', 'Fiona', 'Godric', 'Helga', 'Isolde', 'Jorund',
  'Kaelen', 'Liesel', 'Magnus', 'Nerys', 'Osric', 'Perrine', 'Quentin', 'Rowena', 'Sigurd', 'Thibault',
  'Ulric', 'Viviane', 'Wulfric', 'Yseult', 'Zoran', 'Amaury', 'Bérengère', 'Clovis', 'Déodat', 'Eudes',
  'Frédégonde', 'Gauvain', 'Hildegarde', 'Ingrid', 'Josselin', 'Kunigunde', 'Lancelot', 'Mathilde', 'Norbert', 'Odile',
  'Pépin', 'Radegonde', 'Sancha', 'Tancrède', 'Urraca', 'Valdemar', 'Wenceslas', 'Ximena', 'Ygraine', 'Zénobie',
];
