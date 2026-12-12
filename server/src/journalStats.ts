// Mesures tirées du journal complet d'une partie (`journal.ts`), pour le résumé d'une série (`lot.ts`) :
// - concentration : part des hommes réunissables d'un bot qu'il pourrait mener sur le château ennemi le plus proche
//   (ses décisions, après `LATE` min), et part qu'il y a effectivement amenée (attaques de châteaux) ;
// - attaques de châteaux après `LATE` min, dont contre le plus grand royaume du moment ;
// - prises entre royaumes par paire : brutes (dans les deux sens) et nettes (prises moins reprises).
// Lecture seule des fichiers écrits par la partie ; rien si le journal est coupé (`log=off`).
import { existsSync, readFileSync } from 'node:fs';

/** Minute à partir de laquelle on regarde la fin de partie. */
export const LATE = 15;
/** Deux combats d'un même assaillant devant un même château à moins de tant de minutes : une seule attaque (vagues). */
const WAVE_GAP = 1;

export interface PairTakes { a: string; b: string; ab: number; ba: number }
export interface JournalStats {
  /** Médiane, après `LATE` min, de (réunissables sur le château ennemi le plus proche) / (réunissables en tout). */
  possible: number | null;
  /** Médiane, sur les attaques de châteaux, de (hommes amenés, toutes vagues) / (réunissables de l'assaillant). */
  brought: number | null;
  attacks: number;
  /** Attaques de châteaux (vagues regroupées) après `LATE` min, prises, et contre le plus grand royaume du moment. */
  lateAttacks: number; lateTaken: number; lateOnLeader: number;
  /** Prises d'un royaume à un autre (neutres exclus) : brutes, nettes (somme sur les paires de |a→b − b→a|). */
  gross: number; net: number;
  pairs: PairTakes[];
  /** Châteaux élevés (chantier achevé) après `LATE` min, et le royaume qui en a élevé le plus (toute la partie). */
  lateRaised: number;
  topRaiser: { name: string; n: number } | null;
  /** Hommes de chaque grande levée (la levée lancée contre le château, pas le rassemblement). */
  grandSizes: number[];
  /** Décisions « attend la prochaine grande levée » devant le château ennemi le plus proche. */
  waits: number;
  walls: WallStats;
}

/** Remparts (journal : `remparts_chantier`, `remparts_construits`, `remparts_perdus`, batailles devant un lieu). */
export interface WallStats {
  /** Chantiers commencés, hommes payés, chantiers à moins de `FRONT` u d'un lieu d'un autre royaume ; achevés par niveau. */
  started: number; men: number; front: number; built: [number, number];
  /** Batailles devant un lieu (hors châteaux / châteaux) : [nombre, lieu pris], avec ou sans remparts ; « gros » : plus
   *  de 50 hommes en tout, pour comparer à armes égales (les petites batailles sans remparts ne sont pas écrites). */
  fortified: [number, number]; fortifiedBig: [number, number]; bare: [number, number];
  /** Lieux attaqués au moins une fois avec des remparts debout : [nombre, pris au moins une fois dans ces batailles]. */
  fortifiedLieux: [number, number];
  castleWalls: [number, number]; castleBare: [number, number];
  /** Pertes de remparts (événements) par cause. */
  lost: Record<string, number>;
}
/** Un chantier de remparts « au front » : un lieu d'un autre royaume à moins de tant d'unités (`botWorks.front`). */
const FRONT = 700;

type Line = Record<string, any>;
const readLines = (path: string): Line[] => readFileSync(path, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const median = (v: number[]) => {
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** `base` : chemin de la partie sans extension (…/archipel-s1). */
export function journalStats(base: string): JournalStats | null {
  const evPath = `${base}-evenements.jsonl`, minds = `${base}-decisions-bots.jsonl`, kingdoms = `${base}-royaumes.csv`;
  if (![evPath, minds, kingdoms].every(existsSync)) return null;
  const events = readLines(evPath);
  const decisions = readLines(minds);

  // réunissables de chaque royaume au fil de la partie (lignes de décision, toutes les 30 s)
  const avail = new Map<string, { min: number; n: number }[]>();
  for (const d of decisions) {
    if (!avail.has(d.royaume)) avail.set(d.royaume, []);
    avail.get(d.royaume)!.push({ min: d.minute, n: d.hommes_reunissables });
  }
  const availAt = (who: string, min: number) => {
    let n: number | null = null;
    for (const r of avail.get(who) ?? []) { if (r.min > min) break; n = r.n; }
    return n;
  };
  const possible = median(decisions.filter((d) => d.minute >= LATE && d.chateau && d.hommes_reunissables > 0)
    .map((d) => d.chateau.reunissables / d.hommes_reunissables));

  // plus grand royaume (rang 1) au fil de la partie
  const leaders: { min: number; who: string }[] = [];
  for (const row of readFileSync(kingdoms, 'utf8').split('\n').slice(1)) {
    const c = row.split(';');
    if (c.length > 10 && c[10] === '1') leaders.push({ min: Number(c[0].replace(',', '.')), who: c[1] });
  }
  const leaderAt = (min: number) => { let w: string | null = null; for (const l of leaders) { if (l.min > min) break; w = l.who; } return w; };

  // attaques de châteaux : vagues d'un même assaillant regroupées
  const assaults: { start: number; end: number; castle: number; by: string; target: string; men: number; taken: boolean }[] = [];
  for (const e of events) {
    if (e.type !== 'chateau_attaque' || !e.attaquant) continue;
    const last = [...assaults].reverse().find((a) => a.castle === e.chateau && a.by === e.attaquant);
    if (last && !last.taken && e.debut <= last.end + WAVE_GAP) {
      last.men += e.hommes_attaquant.avant; last.end = e.minute; last.taken ||= e.resultat === 'pris';
    } else assaults.push({ start: e.debut, end: e.minute, castle: e.chateau, by: e.attaquant, target: e.defenseur, men: e.hommes_attaquant.avant, taken: e.resultat === 'pris' });
  }
  const brought = median(assaults.map((a) => ({ a, n: availAt(a.by, a.start) })).filter((x) => x.n !== null && x.n > 0).map((x) => x.a.men / x.n!));
  const late = assaults.filter((a) => a.start >= LATE);

  // prises entre royaumes
  const take = new Map<string, number>();
  for (const e of events) {
    if (e.type !== 'prise' || e.ancien_maitre === 'neutre' || !e.ancien_maitre || !e.nouveau_maitre) continue;
    const k = `${e.nouveau_maitre}\u0000${e.ancien_maitre}`;
    take.set(k, (take.get(k) ?? 0) + 1);
  }
  const pairs: PairTakes[] = [];
  const seen = new Set<string>();
  for (const k of take.keys()) {
    const [a, b] = k.split('\u0000');
    const key = [a, b].sort().join('\u0000');
    if (seen.has(key)) continue;
    seen.add(key);
    pairs.push({ a, b, ab: take.get(k) ?? 0, ba: take.get(`${b}\u0000${a}`) ?? 0 });
  }
  for (const p of pairs) if (p.ba > p.ab) Object.assign(p, { a: p.b, b: p.a, ab: p.ba, ba: p.ab });
  pairs.sort((x, y) => (y.ab + y.ba) - (x.ab + x.ba));
  const walls: WallStats = { started: 0, men: 0, front: 0, built: [0, 0], fortified: [0, 0], fortifiedBig: [0, 0], bare: [0, 0], fortifiedLieux: [0, 0], castleWalls: [0, 0], castleBare: [0, 0], lost: {} };
  const wallLieux = new Map<number, boolean>();
  const hit = (id: number, taken: boolean) => wallLieux.set(id, (wallLieux.get(id) ?? false) || taken);
  const add = (k: [number, number], taken: boolean) => { k[0]++; if (taken) k[1]++; };
  for (const e of events) {
    if (e.type === 'remparts_chantier') { walls.started++; walls.men += e.cout; if (e.ennemi_le_plus_proche_u !== null && e.ennemi_le_plus_proche_u < FRONT) walls.front++; }
    else if (e.type === 'remparts_construits') walls.built[Math.min(1, e.niveau - 1)]++;
    else if (e.type === 'remparts_perdus') walls.lost[e.cause] = (walls.lost[e.cause] ?? 0) + 1;
    else if (e.type === 'chateau_attaque') {
      add(e.remparts > 0 ? walls.castleWalls : walls.castleBare, e.resultat === 'pris');
      if (e.remparts > 0) hit(e.chateau, e.resultat === 'pris');
    } else if (e.type === 'bataille' && e.lieu !== null && e.lieu !== undefined) {
      const big = e.hommes_attaquant.avant + e.hommes_defenseur.avant > 50;
      if (e.remparts > 0) { add(walls.fortified, e.pris); if (big) add(walls.fortifiedBig, e.pris); hit(e.lieu, e.pris); }
      else if (e.defenseur !== 'neutre') add(walls.bare, e.pris);
    }
  }
  for (const taken of wallLieux.values()) add(walls.fortifiedLieux, taken);
  const raisedBy = new Map<string, number>();
  for (const e of events) if (e.type === 'chateau_construit') raisedBy.set(e.royaume, (raisedBy.get(e.royaume) ?? 0) + 1);
  const top = [...raisedBy.entries()].sort((a, b) => b[1] - a[1])[0];
  return {
    lateRaised: events.filter((e) => e.type === 'chateau_construit' && e.minute >= LATE).length,
    topRaiser: top ? { name: top[0], n: top[1] } : null,
    grandSizes: events.filter((e) => e.type === 'levee' && typeof e.raison === 'string' && e.raison.startsWith('grande levée')).map((e) => e.hommes),
    walls,
    waits: decisions.filter((d) => typeof d.chateau?.decision === 'string' && d.chateau.decision.startsWith('attend la prochaine grande levée')).length,
    possible, brought, attacks: assaults.length,
    lateAttacks: late.length, lateTaken: late.filter((a) => a.taken).length, lateOnLeader: late.filter((a) => a.target === leaderAt(a.start)).length,
    gross: pairs.reduce((n, p) => n + p.ab + p.ba, 0), net: pairs.reduce((n, p) => n + p.ab - p.ba, 0), pairs,
  };
}
