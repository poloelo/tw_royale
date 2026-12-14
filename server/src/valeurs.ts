// Génère `docs/valeurs.md` : toutes les valeurs de `CONFIG`, groupées par système, avec le commentaire de chaque clé
// tiré de `shared/src/config.ts`. Aucune valeur n'est recopiée à la main : on lit l'objet `CONFIG` chargé.
// Usage des clés :
// - « modèle » : lue par la simulation, les bots, la génération ou la vue pendant des parties réelles
//   (`docs/mesures/config-usage.txt`, `npm run config-usage`) ;
// - « interface » : lue seulement par le client, d'après une lecture du code de `client/src` ;
// - « non lue » : ni l'un ni l'autre.
// `npm run doc` écrit le fichier ; le test `valeurs-doc` échoue s'il n'est plus à jour.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONFIG } from '@tdr/shared';

export const ROOT = resolve(fileURLToPath(import.meta.url), '../../..');
export const VALEURS_PATH = join(ROOT, 'docs/valeurs.md');

/** Commentaire de chaque clé de `CONFIG` (chemin « a.b.c », les tableaux d'objets en « a[] »). */
export function configComments(src: string): Map<string, string> {
  const start = src.indexOf('export const CONFIG = {');
  if (start < 0) throw new Error('CONFIG introuvable dans config.ts');
  const out = new Map<string, string>();
  // pile : objet (avec le chemin), tableau (chemin + « [] ») ou autre
  const stack: { kind: '{' | '[' | '('; path: string }[] = [];
  let i = src.indexOf('{', start);
  let pending = '';
  let lastKey: { path: string; line: number } | null = null;
  let currentKey: string | null = null; // clé dont on lit la valeur dans l'objet courant
  const lineOf = (p: number) => src.slice(0, p).split('\n').length;
  const top = () => stack[stack.length - 1];
  const childPath = () => {
    const t = top();
    if (t.kind === '[') return `${t.path}[]`;
    return currentKey ? (t.path ? `${t.path}.${currentKey}` : currentKey) : t.path;
  };
  for (; i < src.length; i++) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      const text = clean(src.slice(i + 2, end));
      i = end + 1;
      pending = pending ? `${pending} ${text}` : text;
      continue;
    }
    if (c === '/' && src[i + 1] === '/') {
      const end = src.indexOf('\n', i);
      const text = src.slice(i + 2, end).trim();
      // commentaire en fin de ligne : il décrit la clé de cette ligne
      if (lastKey && lineOf(i) === lastKey.line) add(out, lastKey.path, text);
      else pending = pending ? `${pending} ${text}` : text;
      i = end - 1;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') { i = skipString(src, i); continue; }
    if (c === '{' || c === '[' || c === '(') {
      stack.push({ kind: c, path: stack.length === 0 ? '' : childPath() });
      currentKey = null;
      continue;
    }
    if (c === '}' || c === ']' || c === ')') {
      stack.pop();
      if (stack.length === 0) break;
      currentKey = null;
      continue;
    }
    if (c === ',') { currentKey = null; continue; }
    if (top()?.kind !== '{') continue;
    // « as Type » après une valeur : on saute le type jusqu'à la virgule ou l'accolade de l'objet courant
    if (src.startsWith('as ', i) && /\W/.test(src[i - 1])) { i = skipType(src, i + 3) - 1; continue; }
    if (currentKey === null) {
      const m = /^([A-Za-z_$][\w$]*|'[^']*')\s*:/.exec(src.slice(i, i + 80));
      if (m) {
        currentKey = m[1].replace(/'/g, '');
        const path = childPath();
        if (pending) add(out, path, pending);
        pending = '';
        lastKey = { path, line: lineOf(i) };
        i += m[0].length - 1;
      }
    }
  }
  return out;
}

function add(out: Map<string, string>, path: string, text: string) {
  if (!text) return;
  const prev = out.get(path);
  out.set(path, prev ? `${prev} ${text}` : text);
}

function clean(block: string): string {
  return block.split('\n').map((l) => l.replace(/^\s*\*+\s?/, '').trim()).filter(Boolean).join(' ').replace(/^\*\s*/, '').trim();
}

function skipString(src: string, i: number): number {
  const q = src[i];
  for (let j = i + 1; j < src.length; j++) {
    if (src[j] === '\\') { j++; continue; }
    if (src[j] === q) return j;
  }
  return src.length;
}

function skipType(src: string, i: number): number {
  let depth = 0;
  for (let j = i; j < src.length; j++) {
    const c = src[j];
    if (c === '=' && src[j + 1] === '>') { j++; continue; }
    if (c === '{' || c === '[' || c === '(' || c === '<') depth++;
    else if (c === '}' || c === ']' || c === ')' || c === '>') { if (depth === 0) return j; depth--; }
    else if (c === ',' && depth === 0) return j;
    else if (c === "'" || c === '"') j = skipString(src, j);
  }
  return src.length;
}

/** Feuilles de `CONFIG` (un tableau de valeurs simples est une feuille ; un tableau d'objets donne « a[].b »). */
export function configLeaves(root: Record<string, unknown> = CONFIG as unknown as Record<string, unknown>): Map<string, unknown> {
  const out = new Map<string, unknown>();
  const walk = (v: unknown, path: string) => {
    if (Array.isArray(v)) {
      if (v.every((x) => x === null || typeof x !== 'object')) { out.set(path, v); return; }
      v.forEach((x) => walk(x, `${path}[]`));
      return;
    }
    if (v !== null && typeof v === 'object') { for (const k of Object.keys(v)) walk((v as Record<string, unknown>)[k], `${path}.${k}`); return; }
    out.set(path, v);
  };
  for (const k of Object.keys(root)) walk(root[k], k);
  return out;
}

/** Clés lues par le modèle, d'après l'inventaire de `npm run config-usage`. */
export function modelUsage(text: string): { read: Set<string>; listed: Set<string> } {
  const read = new Set<string>(), listed = new Set<string>();
  for (const line of text.split('\n')) {
    const m = /^(lues|non lues) : (.*)$/.exec(line);
    if (!m) continue;
    for (const k of m[2].split(', ')) { listed.add(k); if (m[1] === 'lues') read.add(k); }
  }
  return { read, listed };
}

/** Chemins de `CONFIG` lus par le client (accès directs et alias du type `const X = CONFIG.a.b`). */
export function clientReads(dir = join(ROOT, 'client/src')): string[][] {
  const paths: string[][] = [];
  const chain = String.raw`((?:\??\.[A-Za-z_$][\w$]*|\[[^\]\n]+\])+)`;
  const split = (s: string) => [...s.matchAll(/\.([A-Za-z_$][\w$]*)|\[([^\]\n]+)\]/g)].map((m) => m[1] ?? (/^'[^']*'$/.test(m[2]) ? m[2].slice(1, -1) : '*'));
  for (const file of listTs(dir)) {
    const src = readFileSync(file, 'utf8');
    for (const m of src.matchAll(new RegExp(`\\bCONFIG${chain}`, 'g'))) paths.push(split(m[1]));
    for (const m of src.matchAll(/\b(?:const|let)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:\(\)\s*=>\s*)?CONFIG((?:\.[A-Za-z_$][\w$]*)+)/g)) {
      const base = split(m[2]);
      for (const u of src.matchAll(new RegExp(`\\b${m[1]}(?:\\(\\))?${chain}`, 'g'))) paths.push([...base, ...split(u[1])]);
    }
    for (const m of src.matchAll(/\b(?:const|let)\s*\{([^}]+)\}\s*=\s*CONFIG((?:\.[A-Za-z_$][\w$]*)+)/g)) {
      const base = split(m[2]);
      for (const k of m[1].split(',')) { const name = k.split(':')[0].trim(); if (name) paths.push([...base, name]); }
    }
  }
  return paths;
}

function listTs(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) out.push(...listTs(p));
    else if (/\.ts$/.test(e)) out.push(p);
  }
  return out.sort();
}

/** Une feuille est lue par un accès dont le chemin en est un préfixe (`*` vaut n'importe quel segment). */
function readBy(leaf: string, reads: string[][]): boolean {
  const segs = leaf.replace(/\[\]/g, '.*').split('.');
  return reads.some((r) => r.length <= segs.length && r.every((s, k) => s === '*' || segs[k] === '*' || s === segs[k]));
}

/** Système d'une clé : la deuxième clé pour les gros blocs (`lieux.raise`, `bots.human`…), la première sinon. */
const SPLIT = new Set(['lieux', 'bots', 'maps', 'politics', 'territory', 'crowd', 'sound']);
const systemOf = (leaf: string) => {
  const segs = leaf.split(/\.|(?=\[)/);
  return SPLIT.has(segs[0]) && segs.length > 2 ? `${segs[0]}.${segs[1].replace('[]', '')}` : segs[0];
};

function fmt(v: unknown): string {
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : v > 0 ? 'Infinity' : '-Infinity';
  if (typeof v === 'string') return `'${v}'`;
  if (Array.isArray(v)) return `[${v.map(fmt).join(', ')}]`;
  return String(v);
}
const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');

export function buildValeurs(): string {
  const comments = configComments(readFileSync(join(ROOT, 'shared/src/config.ts'), 'utf8'));
  const leaves = configLeaves();
  const { read, listed } = modelUsage(readFileSync(join(ROOT, 'docs/mesures/config-usage.txt'), 'utf8'));
  const client = clientReads();
  const groups = { model: new Map<string, string[]>(), client: new Map<string, string[]>(), dead: new Map<string, string[]>() };
  const missing: string[] = [];
  for (const leaf of leaves.keys()) {
    if (!listed.has(leaf)) missing.push(leaf);
    const g = read.has(leaf) ? groups.model : readBy(leaf, client) ? groups.client : groups.dead;
    const sys = systemOf(leaf);
    (g.get(sys) ?? g.set(sys, []).get(sys)!).push(leaf);
  }
  const count = (g: Map<string, string[]>) => [...g.values()].reduce((s, l) => s + l.length, 0);
  const lines: string[] = [
    '<!-- Fichier généré par `npm run doc` (server/src/doc.ts) : ne pas modifier. -->',
    '# Valeurs de `CONFIG`',
    '',
    '> **Fichier généré, ne pas modifier.** Relancer `npm run doc` après avoir changé une valeur de `shared/src/config.ts` ; le test `valeurs-doc` échoue si ce fichier n\'est plus à jour.',
    '',
    'Chaque clé avec sa valeur par défaut et son commentaire dans `config.ts`. Une carte peut changer certaines valeurs pour sa partie (`maps`), et la partie personnalisée aussi.',
    '',
    `- **Modèle** (${count(groups.model)} clés) : lues par la simulation, les bots, la génération de la carte ou la vue, pendant des parties réelles (inventaire \`docs/mesures/config-usage.txt\`, \`npm run config-usage\`).`,
    `- **Interface** (${count(groups.client)} clés) : lues seulement par le client (rendu, sons, interface). Une partie de ce code appartient à l'ancien jeu débranché.`,
    `- **Non lues** (${count(groups.dead)} clés) : ni par le modèle ni par le client ; le plus souvent l'ancien jeu (or, champs, tours, vassalité…).`,
    '',
  ];
  if (missing.length) {
    lines.push('**Absentes de l\'inventaire** (clés ajoutées depuis le dernier `npm run config-usage` ; à relancer pour les classer) :', '', missing.map((k) => `\`${k}\``).join(', '), '');
  }
  const section = (title: string, g: Map<string, string[]>, full: boolean) => {
    lines.push(`## ${title}`, '');
    for (const sys of [...g.keys()].sort()) {
      const keys = g.get(sys)!;
      if (!full) { lines.push(`- \`${sys}\` : ${keys.map((k) => `\`${k.slice(sys.length + 1) || k}\``).join(', ')}`); continue; }
      lines.push(`### \`${sys}\``, '');
      const head = comments.get(sys);
      if (head) lines.push(head, '');
      lines.push('| Clé | Valeur | Commentaire |', '|---|---|---|');
      for (const k of keys) {
        const rel = k.slice(sys.length).replace(/^\./, '') || k;
        // commentaire de la feuille, sinon de l'objet intermédiaire le plus proche (sous le système)
        let note = comments.get(k) ?? '';
        if (!note) {
          const segs = k.split('.');
          for (let n = segs.length - 1; n > sys.split('.').length && !note; n--) {
            const parent = segs.slice(0, n).join('.');
            if (comments.has(parent)) note = `(${parent.slice(sys.length + 1)}) ${comments.get(parent)}`;
          }
        }
        lines.push(`| \`${rel}\` | ${cell(fmt(leaves.get(k)))} | ${cell(note)} |`);
      }
      lines.push('');
    }
  };
  section('Modèle', groups.model, true);
  section('Interface', groups.client, true);
  section('Non lues', groups.dead, false);
  lines.push('');
  return lines.join('\n');
}
