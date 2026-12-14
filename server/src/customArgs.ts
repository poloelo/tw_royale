// Partie personnalisée en mesure : `preset=<nom>` (presets/<nom>.json à la racine du dépôt) ou `config=<fichier.json>`,
// le même texte que l'export de l'écran « Partie personnalisée ». La carte, la graine, la taille, les rivaux et la
// difficulté du fichier servent quand la ligne de commande ne les donne pas.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { customChanges, customFromJson, type CustomSettings, type Difficulty } from '@tdr/shared';

export interface CustomArgs { custom: CustomSettings; name: string; file: string }

/** Dossier des préréglages : presets/ à la racine du dépôt. */
export const presetsDir = () => fileURLToPath(new URL('../../presets/', import.meta.url));

/** Réglages demandés par `preset=` ou `config=` (null : partie normale). Lève une erreur lisible sinon. */
export function loadCustomArgs(args: Record<string, string>): CustomArgs | null {
  if (!args.preset && !args.config) return null;
  if (args.preset && args.config) throw new Error('preset= et config= ensemble : choisissez l’un des deux');
  const file = args.preset ? resolve(presetsDir(), `${args.preset}.json`) : resolve(process.env.INIT_CWD ?? process.cwd(), args.config);
  let text: string;
  try { text = readFileSync(file, 'utf8'); } catch { throw new Error(`Réglages introuvables : ${file}`); }
  const { custom, ignored } = customFromJson(text);
  if (ignored.length) console.error(`Options ignorées (inconnues ou invalides) : ${ignored.join(', ')}`);
  const name = args.preset ?? custom.name ?? file.replace(/^.*[\\/]/, '').replace(/\.json$/, '');
  return { custom, name, file };
}

/** Complète les arguments avec la partie du fichier (carte, graine, taille, rivaux, difficulté) s'ils manquent. */
export function withPresetGame(args: Record<string, string>, c: CustomArgs | null): Record<string, string> {
  const g = c?.custom.game;
  if (!g) return args;
  const out = { ...args };
  if (out.map === undefined && g.map) out.map = g.map;
  if (out.seed === undefined && out.seeds === undefined && g.seed !== undefined) out.seed = String(g.seed);
  if (out.size === undefined && g.size) out.size = String(g.size);
  if (out.bots === undefined && g.bots !== undefined) out.bots = String(g.bots);
  if (out.difficulty === undefined && g.difficulty) out.difficulty = g.difficulty;
  return out;
}

/** Une ligne pour les tableaux et résumés : nom et options changées. */
export function customLine(c: CustomArgs | null, difficulty?: Difficulty): string {
  if (!c) return '';
  const ch = customChanges(c.custom, difficulty);
  return `Partie personnalisée « ${c.name} » : ${ch.length ? ch.map((x) => `${x.label} ${x.value} (normal ${x.def})`).join(' ; ') : 'aucune option changée (partie normale)'}`;
}
