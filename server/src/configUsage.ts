// Quelles clés de CONFIG le modèle actuel (lieux et colonnes) lit-il vraiment ? Chaque objet de CONFIG est remplacé par
// un proxy qui note les chemins lus, puis on monte et on joue des parties comme `npm run sim` (génération de chaque type
// de carte, parties complètes entre bots de chaque difficulté, vues des joueurs). Sert à la partie personnalisée : on
// n'y expose que des clés lues (test `custom-options`), et à lister celles des anciens systèmes, devenues mortes.
//   npm run config-usage -w server -- [out=docs/mesures/config-usage.txt] [minutes=45]
// Une clé lue seulement par le client (affichage) n'apparaît pas ici : le client n'est pas joué.
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
// CONFIG seul d'abord : les proxys sont posés avant que le reste du code partagé soit chargé, pour voir aussi les
// valeurs lues au chargement d'un module (figées : changées pour une partie, elles n'auraient aucun effet)
import { CONFIG } from '../../shared/src/config';
import type { Difficulty, MapType } from '@tdr/shared';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split('='))) as Record<string, string>;
const seen = new Set<string>();
/** Lues pendant le chargement des modules (avant toute partie). */
const atLoad = new Set<string>();
let loading = true;
/** Faux pendant le relevé final (le parcours de CONFIG passe lui aussi par les proxys). */
let recording = true;
const proxies = new WeakMap<object, object>();

function wrap(obj: object, path: string): object {
  const known = proxies.get(obj);
  if (known) return known;
  const p = new Proxy(obj, {
    get(t, k, r) {
      const v = Reflect.get(t, k, r);
      if (typeof k !== 'string') return v;
      const sub = Array.isArray(t) ? `${path}[]` : `${path}.${k}`;
      if (Array.isArray(t) && !/^\d+$/.test(k)) return typeof v === 'function' ? v.bind(r) : v;
      if (recording) { seen.add(sub); if (loading) atLoad.add(sub); }
      return v !== null && typeof v === 'object' ? wrap(v, sub) : v;
    },
  });
  proxies.set(obj, p);
  return p;
}

// les objets de CONFIG sont remplacés en place : tout le code qui lit CONFIG.x.y passe par un proxy
const root = CONFIG as unknown as Record<string, unknown>;
for (const k of Object.keys(root)) {
  const v = root[k];
  if (v !== null && typeof v === 'object') root[k] = wrap(v, k);
}
const scalars = Object.keys(root).filter((k) => typeof root[k] !== 'object');
for (const k of scalars) {
  let v = root[k];
  Object.defineProperty(root, k, { get: () => { if (recording) { seen.add(k); if (loading) atLoad.add(k); } return v; }, set: (x) => { v = x; }, enumerable: true });
}

// la partie personnalisée copie tout CONFIG à son chargement (valeurs par défaut) : cette copie ne compte pas
recording = false;
await import('../../shared/src/custom');
recording = true;
const { MAP_TYPES, createGame } = await import('@tdr/shared');
if ((await import('@tdr/shared')).CONFIG !== CONFIG) throw new Error('CONFIG chargé deux fois : chemins différents');
loading = false;
const minutes = Number(args.minutes ?? 45);
const diffs: Difficulty[] = ['easy', 'normal', 'hard'];
const plays: { map: MapType; difficulty: Difficulty; seed: number }[] = [
  { map: 'archipel', difficulty: 'normal', seed: 1 }, { map: 'fleuve', difficulty: 'hard', seed: 2 }, { map: 'continent', difficulty: 'easy', seed: 3 },
];
const t0 = Date.now();
// chaque type de carte : génération, placement et 3 minutes de jeu
for (const map of MAP_TYPES) {
  const g = createGame({ seed: 5, bots: 10, map, difficulty: diffs[MAP_TYPES.indexOf(map) % 3] });
  for (let i = 0; i < (CONFIG.lieux.placement.seconds + 180) * CONFIG.tickRate; i++) { g.runner.tick(); g.match.step(); }
}
// parties complètes (ou jusqu'à `minutes`), vue d'un joueur toutes les 5 s
for (const p of plays) {
  const g = createGame({ seed: p.seed, bots: 14, map: p.map, difficulty: p.difficulty });
  const w = g.match.world, end = w.placementEnds + minutes * 60 * CONFIG.tickRate;
  while (w.phase !== 'over' && w.tick < end) {
    g.runner.tick();
    g.match.step();
    if (w.tick % (5 * CONFIG.tickRate) === 0) for (const pl of w.players.values()) if (pl.alive) { g.match.viewFor(pl.id, []); break; }
  }
  console.log(`${p.map} graine ${p.seed} (${p.difficulty}) : ${((w.tick - w.placementEnds) / CONFIG.tickRate / 60).toFixed(1)} min, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}

recording = false;
// toutes les feuilles de CONFIG (un tableau de nombres ou de chaînes compte pour une feuille)
const leaves: string[] = [];
function walk(v: unknown, path: string) {
  if (Array.isArray(v)) {
    if (v.every((x) => x === null || typeof x !== 'object')) { leaves.push(path); return; }
    v.forEach((x) => walk(x, `${path}[]`));
    return;
  }
  if (v !== null && typeof v === 'object') { for (const k of Object.keys(v)) walk((v as Record<string, unknown>)[k], `${path}.${k}`); return; }
  leaves.push(path);
}
for (const k of Object.keys(root)) walk(root[k], k);
const uniq = [...new Set(leaves)];
const used = (leaf: string) => seen.has(leaf) || [...seen].some((s) => s.startsWith(leaf + '.') || s.startsWith(leaf + '[]'));
const bySection = new Map<string, { used: string[]; dead: string[] }>();
for (const l of uniq) {
  const sec = l.split(/[.[]/)[0];
  const e = bySection.get(sec) ?? bySection.set(sec, { used: [], dead: [] }).get(sec)!;
  (used(l) ? e.used : e.dead).push(l);
}
const lines = [`# Clés de CONFIG lues par la simulation, les bots, la génération et la vue (server/src/configUsage.ts)`,
  `# ${MAP_TYPES.length} cartes générées et jouées 3 min, ${plays.length} parties complètes (${plays.map((p) => `${p.map} ${p.difficulty}`).join(', ')}).`,
  `# Une clé lue seulement par le client (rendu, interface) est comptée « non lue ».`, ''];
lines.push(`## Lues au chargement des modules (valeur figée : la changer pour une partie n'aurait pas d'effet)`, [...atLoad].sort().join(', ') || 'aucune', '');
for (const [sec, e] of [...bySection].sort((a, b) => b[1].used.length - a[1].used.length || a[0].localeCompare(b[0]))) {
  lines.push(`## ${sec} : ${e.used.length} lues, ${e.dead.length} non lues`);
  if (e.used.length) lines.push(`lues : ${e.used.join(', ')}`);
  if (e.dead.length) lines.push(`non lues : ${e.dead.join(', ')}`);
  lines.push('');
}
const outPath = resolve(process.env.INIT_CWD ?? process.cwd(), args.out ?? 'docs/mesures/config-usage.txt');
writeFileSync(outPath, lines.join('\n'));
console.log(`${outPath} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
