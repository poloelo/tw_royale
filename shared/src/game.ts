// Montage d'une partie, le même pour le navigateur (LocalHost) et pour les scripts sans rendu (sim, diag, bench) :
// taille de carte, type, terrain, joueurs, bots. Ainsi un script mesure exactement la partie qu'on lancerait du menu.
import { CONFIG, resolveMapType, scaleWorld, type Difficulty, type MapType } from './config';
import { applyCustomConfig, customChanges, type CustomChange, type CustomSettings } from './custom';
import { BotRunner } from './bots/runner';
import { botSpecs, makeBot, makeBots } from './bots/setup';
import { SeigneurBot } from './bots/seigneur';
import { Match } from './sim/match';
import type { Personality } from './types';
import { generateTerrain, type Terrain } from './world/terrain';

export interface GameOptions {
  seed: number;
  /** Nombre de bots. */
  bots: number;
  /** Joueur humain (absent : spectateur ou partie entre bots). `auto` : un bot de cette personnalité joue à sa place. */
  human?: { id: string; name: string; auto?: Personality | null } | null;
  /** Type de carte ; « random » est tiré de la graine. */
  map?: MapType | 'random';
  /** Taille de carte (u) ; absente : équilibrée pour le nombre de joueurs. */
  size?: number;
  difficulty?: Difficulty;
  /** Phase de placement avant la partie (`lieux.placement`) ; par défaut oui. */
  placement?: boolean;
  /** Partie personnalisée (`custom.ts`) : CONFIG remis à la partie normale puis changé pour cette partie, difficulté de
   *  chaque bot, placement imposé. Absente : CONFIG tel quel. */
  custom?: CustomSettings | null;
}

export interface Game {
  match: Match;
  runner: BotRunner;
  bots: SeigneurBot[];
  terrain: Terrain;
  specs: ReturnType<typeof botSpecs>;
  map: MapType;
  players: number;
  /** Options changées d'une partie personnalisée (vide : partie normale), et les clés ignorées. */
  changes: CustomChange[];
  ignored: string[];
}

export function createGame(o: GameOptions): Game {
  // partie personnalisée : réglages appliqués avant tout (taille, terrain, lieux, bots)
  const ignored = o.custom ? applyCustomConfig(o.custom) : [];
  const changes = o.custom ? customChanges(o.custom, o.difficulty ?? 'normal') : [];
  const n = Math.max(0, Math.min(CONFIG.bots.maxCount, Math.floor(o.bots)));
  const map = resolveMapType(o.map ?? 'continent', o.seed);
  const players = n + (o.human ? 1 : 0);
  // la carte : taille choisie (sinon équilibrée), puis le terrain ; chacun choisit son château parmi les emplacements
  // de l'aperçu du menu (placement)
  scaleWorld(players, map, o.size);
  const terrain = generateTerrain(o.seed, map);
  const specs = botSpecs(n, o.seed);
  const h = o.human;
  const placement = (o.placement ?? true) && o.custom?.placement !== false;
  const match = new Match(o.seed, h ? [{ id: h.id, name: h.name, isBot: false }, ...specs] : specs, terrain, { placement });
  const bots = makeBots(specs, terrain, o.seed, o.difficulty ?? 'normal', o.custom?.difficulties);
  if (h?.auto) bots.push(makeBot(h.id, terrain, o.seed * 7 + 1, h.auto, 'normal'));
  for (const b of bots) if (b instanceof SeigneurBot) b.net = match.world.roadNet;
  return { match, runner: new BotRunner(match, bots), bots, terrain, specs, map, players, changes, ignored };
}

export const DIFFICULTY_ALIASES: Record<string, Difficulty> = { easy: 'easy', facile: 'easy', normal: 'normal', hard: 'hard', difficile: 'hard' };
export const MAP_ALIASES: Record<string, MapType | 'random'> = {
  random: 'random', aleatoire: 'random', 'aléatoire': 'random', continent: 'continent', archipel: 'archipel', archipelago: 'archipel',
  fleuve: 'fleuve', river: 'fleuve', montagnes: 'montagnes', mountains: 'montagnes', plaines: 'plaines', plains: 'plaines',
};

/** Arguments des scripts sans rendu (`bots= seed= map= size= difficulty=`), mêmes valeurs que les options d'URL.
 *  Par défaut : 14 bots (défaut du menu), graine 1, carte tirée de la graine (« random »), taille équilibrée, Normal. */
export function gameOptionsFromArgs(args: Record<string, string | undefined>): GameOptions {
  const map = MAP_ALIASES[(args.map ?? 'random').toLowerCase()];
  if (!map) throw new Error(`map=${args.map} inconnu (${Object.keys(MAP_ALIASES).join(', ')})`);
  const difficulty = DIFFICULTY_ALIASES[(args.difficulty ?? 'normal').toLowerCase()];
  if (!difficulty) throw new Error(`difficulty=${args.difficulty} inconnu (easy, normal, hard)`);
  const size = Number(args.size);
  return { seed: Number(args.seed ?? 1), bots: Number(args.bots ?? 14), map, difficulty, size: size > 0 ? Math.round(size) : undefined };
}
