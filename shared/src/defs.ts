// Définitions descriptives (noms, descriptions). Les chiffres sont dans config.ts.
import type { BuildingKind, Personality, TownKind } from './types';

export interface BuildingDef { name: string; description: string; key: string }

export const BUILDING_DEFS: Record<BuildingKind, BuildingDef> = {
  castle: { name: 'Château', key: 'K', description: 'Produit des soldats pour la réserve du royaume ; vos armées partent des châteaux. Tire sur les ennemis proches. Relève le plafond du trésor. Pris, il passe à l’ennemi avec les villages et champs qui en dépendent ; perdez tous vos châteaux et vous êtes éliminé. On peut en bâtir d’autres (prix croissant, 60 s de chantier).' },
  field: { name: 'Champ', key: 'C', description: 'Produit du grain selon la fertilité du sol ; des convois le livrent en or au château ou village le plus proche. Une armée ennemie dessus le pille (il ne produit plus) sans le détruire. Chaque champ coûte plus cher.' },
  market: { name: 'Marché', key: 'M', description: 'Commerce avec vos propres marchés et ceux des royaumes avec qui le commerce est ouvert des deux côtés (panneau du royaume) : des caravanes rapportent de l’or aux deux bouts. Une armée ennemie au contact les pille.' },
  tower: { name: 'Tour', key: 'T', description: 'Tour de guet : grande vision, alerte quand une troupe ennemie passe, ralentit les armées ennemies à portée. Ne défend presque pas. Étend la zone constructible. Vos tours doivent être espacées.' },
  village: { name: 'Village', key: 'V', description: 'Augmente la production et le plafond de votre réserve (chaque village un peu moins que le précédent ; un village loin de vos châteaux produit moins), étend votre territoire, reçoit le grain. Sans garnison : il se prend en 20 s de siège avec une grosse armée (bien plus long avec une petite).' },
  town: { name: 'Ville libre', key: '', description: 'Neutre et défendue. Battez sa garnison puis assiégez-la : elle devient un de vos villages, avec sa zone et un revenu selon sa sorte (une ville riche devient un château). Elle compte dans la limite de villages par château. Sa garnison grossit lentement tant que personne ne la prend.' },
  bourg: { name: 'Bourg', key: '', description: 'Lieu moyen : il produit des hommes plus vite qu’un village et se défend un peu mieux.' },
  ville: { name: 'Ville', key: '', description: 'Grand lieu : il produit beaucoup d’hommes, en garde davantage et se défend bien.' },
  fortin: { name: 'Fortin', key: '', description: 'Bâti par un seigneur dans son territoire : il ne produit rien mais se défend très bien. Il verrouille un gué ou un col.' },
};

/** Sortes de villes libres : nom et rôle. */
export const TOWN_DEFS: Record<TownKind, { name: string; description: string }> = {
  bourg: { name: 'Bourg', description: 'Faiblement défendu, petit revenu : la première expansion.' },
  fertile: { name: 'Ville fertile', description: 'Entourée de bonnes terres : bon revenu en grain, et des champs qui produisent beaucoup autour.' },
  passage: { name: 'Ville de passage', description: 'Tient un gué ou un col : sa zone couvre le passage (les armées étrangères y entrent sur vos terres).' },
  riche: { name: 'Ville riche', description: 'Beaucoup d’or, très défendue, rare. Prise, elle devient un château (armée, production, plafond).' },
};

export const PERSONALITY_NAMES: Record<Personality, string> = {
  seigneur: 'Seigneur', tortue: 'Tortue', pillard: 'Pillard', rusher: 'Rusher', avide: 'Avide', opportuniste: 'Opportuniste', diplomate: 'Diplomate', marchand: 'Marchand',
};

/** Couleurs des joueurs, bien distinctes et lisibles sur fond parchemin. */
/** Palette très contrastée (inspirée des 22 couleurs de Kelly, sans les gris et beiges qui se confondent avec
 *  le parchemin), attribuée selon le voisinage à la fin du placement (voir sim/colors.ts). */
/** 12 teintes très distinctes : écart perceptif (OKLab) d'au moins `colors.contrast` entre elles, avec l'encre et avec
 *  le parchemin (test `couleurs-palette`). La première, bleu vif, est réservée au joueur humain dès son arrivée (les
 *  bots ne la prennent jamais). Rose 0xff6f91 et bleu canard 0x0b6e6e remplacent le gris très sombre (trop proche de
 *  l'encre) et la lavande (invisible sur le parchemin). */
export const PLAYER_COLORS = [
  0x2f6fe0, 0xd62828, 0x1e9e4a, 0xf3c300, 0x7b3fb8, 0x00b8c8, 0xf38400, 0xf032e6, 0x882d17, 0xff6f91, 0x0b6e6e, 0x8db600,
];
/** Encre des traits (bâtiments, contours) et fond parchemin de la carte : la palette doit s'en distinguer. */
export const INK_COLOR = 0x3b2d20;
export const PARCHMENT_COLOR = 0xece0c6;
export const NEUTRAL_COLOR = 0x8c8070;

export const BOT_NAMES = [
  'Aldric', 'Brunhild', 'Cedric', 'Daria', 'Edmond', 'Fiona', 'Godric', 'Helga', 'Isolde', 'Jorund',
  'Kaelen', 'Liesel', 'Magnus', 'Nerys', 'Osric', 'Perrine', 'Quentin', 'Rowena', 'Sigurd', 'Thibault',
  'Ulric', 'Viviane', 'Wulfric', 'Yseult', 'Zoran', 'Amaury', 'Bérengère', 'Clovis', 'Déodat', 'Eudes',
  'Frédégonde', 'Gauvain', 'Hildegarde', 'Ingrid', 'Josselin', 'Kunigunde', 'Lancelot', 'Mathilde', 'Norbert', 'Odile',
  'Pépin', 'Radegonde', 'Sancha', 'Tancrède', 'Urraca', 'Valdemar', 'Wenceslas', 'Ximena', 'Ygraine', 'Zénobie',
];
