// Réglages d'une partie : menu d'accueil, options d'URL, « Rejouer ». Mémorisés d'une fois sur l'autre (localStorage).
import {
  CONFIG, DIFFICULTIES, DIFFICULTY_ALIASES, MAP_ALIASES, MAP_TYPES, PERSONALITIES, cleanCustom, customFromUrl, emptyCustom,
  type CustomSettings, type Difficulty, type MapType, type Personality,
} from '@tdr/shared';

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
  /** Partie personnalisée (écran du même nom, ?custom=) : réglages de cette partie ; absente : partie normale. */
  custom?: CustomSettings | null;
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
  // les réglages personnalisés ont leur propre mémoire (`tdr.custom`) : « Lancer la partie » reste la partie normale
  const { auto: _a, debug: _d, custom: _c, ...keep } = s;
  localStorage.setItem(KEY, JSON.stringify(keep));
  if (s.onboarding) localStorage.removeItem('tdr.onboarding'); else localStorage.setItem('tdr.onboarding', 'off');
}

export const clampPlayers = (n: number) => Math.max(PLAYERS.min, Math.min(PLAYERS.max, Math.round(Number(n) || PLAYERS.default)));

const URL_KEYS = ['bots', 'seed', 'map', 'size', 'spectate', 'difficulty', 'fps', 'auto', 'custom'];

/** Options d'URL (?bots, ?seed, ?map, ?size, ?spectate, ?difficulty, ?fps, ?auto, ?custom) : null s'il n'y en a aucune
 *  (→ menu). `?custom=` : une partie personnalisée (lien copié de son écran), avec sa carte, sa graine et ses rivaux. */
export function settingsFromUrl(search: string): GameSettings | null {
  const p = new URLSearchParams(search);
  if (!URL_KEYS.some((k) => p.has(k))) return null;
  const s = loadSettings();
  if (p.has('custom')) {
    try {
      const { custom } = customFromUrl(p.get('custom')!);
      applyGame(s, custom);
      s.custom = custom;
      return s;
    } catch (e) {
      alert(`Partie personnalisée : ${(e as Error).message}`);
      return null;
    }
  }
  s.mode = p.get('spectate') === '1' ? 'watch' : 'play';
  if (p.has('bots')) s.players = Math.max(1, Math.min(CONFIG.bots.maxCount, Math.floor(Number(p.get('bots')) || 0))) + (s.mode === 'play' ? 1 : 0);
  if (p.has('seed') && Number.isFinite(Number(p.get('seed')))) { s.seedMode = 'fixed'; s.seed = Number(p.get('seed')); } else { s.seedMode = 'random'; s.seed = randomSeed(); }
  s.size = p.has('size') && Number(p.get('size')) > 0 ? Math.round(Number(p.get('size'))) : null;
  const map = MAP_ALIASES[(p.get('map') ?? '').toLowerCase()];
  if (map) s.map = map;
  const diff = DIFFICULTY_ALIASES[(p.get('difficulty') ?? '').toLowerCase()];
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

// ------------------------------------------------------------------ partie personnalisée

const CUSTOM = 'tdr.custom';
const PRESETS = 'tdr.customPresets';
/** Nom réservé : la partie normale, toujours proposée, jamais remplacée. */
export const NORMAL_PRESET = 'Normal';

/** Réglages personnalisés en cours (mémorisés d'une partie sur l'autre). */
export function loadCustom(): CustomSettings {
  try { return cleanCustom(JSON.parse(localStorage.getItem(CUSTOM) ?? 'null')).custom; } catch { return emptyCustom(); }
}
export function saveCustom(c: CustomSettings) { localStorage.setItem(CUSTOM, JSON.stringify(c)); }

/** Préréglages enregistrés (nom → réglages, sans la partie : carte, graine…). */
export function loadPresets(): Record<string, CustomSettings> {
  try {
    const raw = JSON.parse(localStorage.getItem(PRESETS) ?? '{}') as Record<string, CustomSettings>;
    return Object.fromEntries(Object.entries(raw).filter(([k]) => k !== NORMAL_PRESET).map(([k, v]) => [k, cleanCustom(v).custom]));
  } catch { return {}; }
}
export function savePresets(p: Record<string, CustomSettings>) { localStorage.setItem(PRESETS, JSON.stringify(p)); }

/** La partie d'un texte ou d'un lien de réglages (carte, graine, taille, rivaux, difficulté, spectateur) → réglages du menu. */
export function applyGame(s: GameSettings, c: CustomSettings) {
  const g = c.game;
  if (!g) return;
  if (g.watch !== undefined) s.mode = g.watch ? 'watch' : 'play';
  if (g.map && (g.map === 'random' || MAP_TYPES.includes(g.map))) s.map = g.map;
  if (typeof g.seed === 'number' && Number.isFinite(g.seed)) { s.seedMode = 'fixed'; s.seed = g.seed; }
  if (g.size === null || (typeof g.size === 'number' && g.size > 0)) s.size = g.size ?? null;
  if (g.difficulty && DIFFICULTIES.includes(g.difficulty)) s.difficulty = g.difficulty;
  if (typeof g.bots === 'number' && g.bots > 0) s.players = Math.min(CONFIG.bots.maxCount, Math.floor(g.bots)) + (s.mode === 'play' ? 1 : 0);
}

/** La partie des réglages du menu, pour l'export et le lien (la même carte, les mêmes rivaux). */
export function gameOf(s: GameSettings): NonNullable<CustomSettings['game']> {
  const watch = s.mode === 'watch';
  return { map: s.map, seed: s.seed, size: s.size, bots: Math.max(1, s.players - (watch ? 0 : 1)), difficulty: s.difficulty, watch };
}
