// Réglages d'une partie : menu d'accueil, options d'URL, « Rejouer ». Mémorisés d'une fois sur l'autre (localStorage).
import { CONFIG, DIFFICULTIES, MAP_TYPES, PERSONALITIES, type Difficulty, type MapType, type Personality } from '@tdr/shared';

export interface GameSettings {
  name: string;
  /** Joueurs en tout, bots compris (en spectateur : rien que des bots). */
  players: number;
  /** Taille de la carte (u) ; null : équilibrée pour le nombre de joueurs (bouton « Équilibrer »). */
  size: number | null;
  difficulty: Difficulty;
  /** Type de carte choisi (« random » : tiré de la graine). */
  map: MapType | 'random';
  /** Graine : aléatoire (une nouvelle à chaque partie) ou fixée. */
  seedMode: 'random' | 'fixed';
  seed: number;
  mode: 'play' | 'watch';
  speed: number;
  fps: boolean;
  onboarding: boolean;
  /** Démonstration (?auto=) : une personnalité de bot joue à votre place. */
  auto?: Personality | null;
  debug?: boolean;
}

const KEY = 'tdr.settings';
const LAST = 'tdr.lastGame';
const REPLAY = 'tdr.replay';
export const PLAYERS = { min: 4, max: 30, default: 14 };

export const randomSeed = () => Math.floor(Math.random() * 1e9);

export function defaults(): GameSettings {
  return {
    name: 'Seigneur', players: PLAYERS.default, size: null, difficulty: 'easy', map: 'random', seedMode: 'random', seed: randomSeed(),
    mode: 'play', speed: 1, fps: false, onboarding: localStorage.getItem('tdr.onboarding') !== 'off',
  };
}

/** Derniers réglages (Facile au tout premier lancement). */
export function loadSettings(): GameSettings {
  const d = defaults();
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<GameSettings> | null;
    if (!s) return d;
    const out = { ...d, ...s };
    out.players = clampPlayers(out.players);
    if (typeof out.size !== 'number' || !Number.isFinite(out.size)) out.size = null;
    if (!DIFFICULTIES.includes(out.difficulty)) out.difficulty = d.difficulty;
    if (out.map !== 'random' && !MAP_TYPES.includes(out.map)) out.map = 'random';
    if (out.seedMode === 'random') out.seed = randomSeed();
    out.onboarding = localStorage.getItem('tdr.onboarding') !== 'off';
    return out;
  } catch { return d; }
}

export function saveSettings(s: GameSettings) {
  const { auto: _a, debug: _d, ...keep } = s;
  localStorage.setItem(KEY, JSON.stringify(keep));
  if (s.onboarding) localStorage.removeItem('tdr.onboarding'); else localStorage.setItem('tdr.onboarding', 'off');
}

export const clampPlayers = (n: number) => Math.max(PLAYERS.min, Math.min(PLAYERS.max, Math.round(Number(n) || PLAYERS.default)));

const DIFF_ALIASES: Record<string, Difficulty> = { easy: 'easy', facile: 'easy', normal: 'normal', hard: 'hard', difficile: 'hard' };
const MAP_ALIASES: Record<string, MapType | 'random'> = { random: 'random', aleatoire: 'random', 'aléatoire': 'random', continent: 'continent', archipel: 'archipel', archipelago: 'archipel', fleuve: 'fleuve', river: 'fleuve', montagnes: 'montagnes', mountains: 'montagnes', plaines: 'plaines', plains: 'plaines' };
const URL_KEYS = ['bots', 'seed', 'map', 'size', 'spectate', 'difficulty', 'fps', 'auto'];

/** Options d'URL (?bots, ?seed, ?map, ?size, ?spectate, ?difficulty, ?fps, ?auto) : null s'il n'y en a aucune (→ menu). */
export function settingsFromUrl(search: string): GameSettings | null {
  const p = new URLSearchParams(search);
  if (!URL_KEYS.some((k) => p.has(k))) return null;
  const s = loadSettings();
  s.mode = p.get('spectate') === '1' ? 'watch' : 'play';
  if (p.has('bots')) s.players = Math.max(1, Math.min(CONFIG.bots.maxCount, Math.floor(Number(p.get('bots')) || 0))) + (s.mode === 'play' ? 1 : 0);
  if (p.has('seed') && Number.isFinite(Number(p.get('seed')))) { s.seedMode = 'fixed'; s.seed = Number(p.get('seed')); } else { s.seedMode = 'random'; s.seed = randomSeed(); }
  s.size = p.has('size') && Number(p.get('size')) > 0 ? Math.round(Number(p.get('size'))) : null;
  const map = MAP_ALIASES[(p.get('map') ?? '').toLowerCase()];
  if (map) s.map = map;
  const diff = DIFF_ALIASES[(p.get('difficulty') ?? '').toLowerCase()];
  if (diff) s.difficulty = diff;
  if (p.has('fps')) s.fps = p.get('fps') === '1';
  const auto = p.get('auto') as Personality | null;
  s.auto = auto && PERSONALITIES.includes(auto) ? auto : null;
  s.debug = p.get('debug') === '1';
  return s;
}

/** « Rejouer » : mêmes réglages, même carte (graine et type résolus), au prochain chargement de la page. */
export function queueReplay(s: GameSettings) {
  sessionStorage.setItem(REPLAY, JSON.stringify({ ...s, seedMode: 'fixed' }));
}

export function takeReplay(): GameSettings | null {
  const raw = sessionStorage.getItem(REPLAY);
  sessionStorage.removeItem(REPLAY);
  try { return raw ? { ...defaults(), ...(JSON.parse(raw) as GameSettings) } : null; } catch { return null; }
}

/** Dernière partie lancée (graine et type résolus), affichée dans le menu pour la rejouer. */
export function saveLastGame(seed: number, map: MapType) { localStorage.setItem(LAST, JSON.stringify({ seed, map })); }
export function lastGame(): { seed: number; map: MapType } | null {
  try { return JSON.parse(localStorage.getItem(LAST) ?? 'null'); } catch { return null; }
}

/** Nom de la taille de carte (menu, bandeau). */
export function sizeName(size: number): string {
  return size < 2400 ? 'Petite' : size < 4200 ? 'Moyenne' : size < 5600 ? 'Grande' : 'Très grande';
}
