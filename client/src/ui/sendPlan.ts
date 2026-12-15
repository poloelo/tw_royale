// Plan d'envoi (point 3, client seulement ; aucune règle ne change) : à partir des lieux et des colonnes choisis, d'une
// part par sorte de lieu (`lieux.send.groups`) et de 1 à 3 cibles, les ordres à envoyer. Le moteur ne connaît que la
// levée (une part pour tous ses lieux, une cible) et le nouvel ordre d'une colonne : une part par sorte ou une
// répartition entre cibles devient simplement plusieurs levées.
//
// - « Au plus proche » : chaque lieu, chaque colonne va entier à la cible la plus proche (à vol d'oiseau).
// - « Répartition » : les hommes de l'envoi se partagent entre les cibles selon les parts. Une colonne ne se coupe pas :
//   elle va à la cible à laquelle il manque le plus ; les lieux complètent, chacun partagé entre les cibles (plusieurs
//   levées de suite depuis le même lieu, la part de chacune calculée sur ce qui reste).
import { CONFIG, type Command, type EntityId, type TargetRef } from '@tdr/shared';

export type SplitMode = 'nearest' | 'shares';

export interface PlanLieu { id: EntityId; kind: string; x: number; y: number; garrison: number; engine?: number }
export interface PlanColumn { id: EntityId; x: number; y: number; count: number }
export interface PlanTarget { ref: TargetRef; x: number; y: number }

export interface SendPlan {
  commands: Command[];
  /** Hommes envoyés vers chaque cible (dans l'ordre des cibles). */
  perTarget: number[];
  /** Sources (lieux et colonnes) qui partent vers chaque cible. */
  sourcesPerTarget: number[];
  total: number;
  /** Trajets à montrer : d'où vers quelle cible (index). */
  legs: { x: number; y: number; id: EntityId; to: number }[];
}

/** Groupe d'envoi (`lieux.send.groups`) d'une sorte de lieu, ou son nom à défaut. */
export function groupOf(kind: string): string {
  return CONFIG.lieux.send.groups.find((g) => (g.kinds as readonly string[]).includes(kind))?.name ?? kind;
}

/** Part d'un lieu selon sa sorte : celle de son groupe dans le panneau « Envoi », sinon la part générale ; 0 si sa
 *  sorte est écartée. */
export function kindPctOf(ui: { kindPct: Record<string, number>; kindOff: string[]; sendPercent: number }, kind: string): number {
  const g = groupOf(kind);
  return ui.kindOff.includes(g) ? 0 : ui.kindPct[g] ?? ui.sendPercent;
}

/** Parts toutes égales à la part générale ? Sinon « parts par sorte ». */
export const mixedPct = (ui: { kindPct: Record<string, number>; kindOff: string[]; sendPercent: number }) =>
  ui.kindOff.length > 0 || Object.values(ui.kindPct).some((v) => v !== ui.sendPercent);

/** Hommes qu'un lieu lève à `pct` % (comme le moteur : arrondi en dessous). */
export const outOf = (garrison: number, pct: number) => (pct > 0 ? Math.floor((garrison * Math.min(100, pct)) / 100 + 1e-9) : 0);

const same = (a: TargetRef, b: TargetRef) => {
  if (a.t === 'site' || b.t === 'site') return a.t === 'site' && b.t === 'site' && a.x === b.x && a.y === b.y;
  return a.t === b.t && a.id === b.id;
};
const isSelf = (t: TargetRef, l: PlanLieu) => t.t === 'building' && t.id === l.id;
const isSelfCol = (t: TargetRef, c: PlanColumn) => t.t === 'army' && t.id === c.id;

/** Parts normalisées (somme 1) ; toutes nulles : parts égales. */
export function normalize(shares: number[]): number[] {
  const s = shares.reduce((a, b) => a + Math.max(0, b), 0);
  return s > 0 ? shares.map((v) => Math.max(0, v) / s) : shares.map(() => 1 / shares.length);
}

/**
 * Ordres d'un envoi. `pctOf(kind)` : part du lieu (0 : sorte écartée). `engine` : l'engin d'un château choisi part avec
 * la première levée de ce château vers un lieu.
 */
export function planSend(lieux: PlanLieu[], cols: PlanColumn[], pctOf: (kind: string) => number, targets: PlanTarget[], shares: number[], mode: SplitMode, engine = false): SendPlan {
  const k = targets.length;
  const plan: SendPlan = { commands: [], perTarget: new Array(k).fill(0), sourcesPerTarget: new Array(k).fill(0), total: 0, legs: [] };
  if (!k) return plan;
  const d2 = (a: { x: number; y: number }, t: PlanTarget) => (a.x - t.x) ** 2 + (a.y - t.y) ** 2;
  // une colonne ou un lieu ne se vise pas lui-même
  const nearestOf = (o: { x: number; y: number }, ok: (t: PlanTarget) => boolean) => {
    let best = -1;
    targets.forEach((t, j) => { if (ok(t) && (best < 0 || d2(o, t) < d2(o, targets[best]))) best = j; });
    return best;
  };
  const src = lieux.map((l) => ({ l, out: outOf(l.garrison, pctOf(l.kind)) })).filter((s) => s.out >= 1);
  // part envoyée vers chaque cible : [lieu, cible] → hommes
  const alloc = src.map(() => new Array<number>(k).fill(0));
  const colTo = cols.map(() => -1);
  if (mode === 'nearest' || k === 1) {
    src.forEach((s, i) => { const j = nearestOf(s.l, (t) => !isSelf(t.ref, s.l)); if (j >= 0) alloc[i][j] = s.out; });
    cols.forEach((c, i) => { colTo[i] = nearestOf(c, (t) => !isSelfCol(t.ref, c)); });
  } else {
    const w = normalize(shares.slice(0, k));
    const total = src.reduce((n, s) => n + s.out, 0) + cols.reduce((n, c) => n + c.count, 0);
    const want = w.map((x) => x * total);
    const got = new Array<number>(k).fill(0);
    // colonnes entières, les plus grosses d'abord, vers la cible à laquelle il manque le plus (la plus proche à égalité)
    [...cols.keys()].sort((a, b) => cols[b].count - cols[a].count).forEach((i) => {
      const c = cols[i];
      let best = -1;
      for (let j = 0; j < k; j++) {
        if (isSelfCol(targets[j].ref, c)) continue;
        const gap = want[j] - got[j], bg = best < 0 ? -Infinity : want[best] - got[best];
        if (best < 0 || gap > bg + 1e-9 || (Math.abs(gap - bg) <= 1e-9 && d2(c, targets[j]) < d2(c, targets[best]))) best = j;
      }
      colTo[i] = best;
      if (best >= 0) got[best] += c.count;
    });
    // les lieux complètent : chacun partagé selon ce qui manque encore à chaque cible, au plus près du total voulu
    const lieuTotal = src.reduce((n, s) => n + s.out, 0);
    const rest = want.map((x, j) => Math.max(0, x - got[j]));
    const rw = normalize(rest);
    const lwant = rw.map((x) => x * lieuTotal);
    const lgot = new Array<number>(k).fill(0);
    // un lieu qui est lui-même une cible d'abord (il ne peut pas tout envoyer partout), puis chacun selon ce qui manque
    // encore à chaque cible
    const order = [...src.keys()].sort((a, b) => Number(targets.some((t) => isSelf(t.ref, src[b].l))) - Number(targets.some((t) => isSelf(t.ref, src[a].l))));
    for (const i of order) {
      const s = src[i];
      const ok = targets.map((t) => !isSelf(t.ref, s.l));
      if (!ok.some(Boolean)) continue;
      const gap = lwant.map((x, j) => (ok[j] ? Math.max(0, x - lgot[j]) : 0));
      const ww = gap.some((x) => x > 0) ? normalize(gap) : normalize(rw.map((x, j) => (ok[j] ? x : 0)));
      const ideal = ww.map((x) => x * s.out);
      const n = ideal.map(Math.floor);
      let left = s.out - n.reduce((a, b) => a + b, 0);
      // les hommes restants vont aux cibles les plus en retard sur leur part
      while (left > 0) {
        let best = -1, bg = -Infinity;
        for (let j = 0; j < k; j++) {
          if (!ok[j]) continue;
          const gap = lwant[j] - lgot[j] - n[j];
          if (gap > bg) { bg = gap; best = j; }
        }
        n[best]++; left--;
      }
      n.forEach((v, j) => { alloc[i][j] = v; lgot[j] += v; });
    }
  }
  // levées : cible par cible, dans l'ordre ; la part d'un lieu est prise sur ce qui lui reste
  const left = src.map((s) => s.l.garrison);
  const engineUsed = new Set<EntityId>();
  for (let j = 0; j < k; j++) {
    const t = targets[j];
    const groups = new Map<string, { pct: number; from: EntityId[]; engine: boolean }>();
    src.forEach((s, i) => {
      const n = alloc[i][j];
      if (n < 1) return;
      // une part entière quand le lieu lève toute sa part vers une seule cible (ordres regroupés, comme avant)
      const whole = alloc[i].filter((v) => v > 0).length === 1;
      const pct = whole ? pctOf(s.l.kind) : Math.min(100, (100 * (n + 0.5)) / left[i]);
      const eng = engine && t.ref.t === 'building' && s.l.kind === 'castle' && s.l.engine === 0 && !engineUsed.has(s.l.id);
      if (eng) engineUsed.add(s.l.id);
      const key = `${pct}|${eng ? 1 : 0}`;
      const g = groups.get(key) ?? { pct, from: [], engine: eng };
      g.from.push(s.l.id);
      groups.set(key, g);
      left[i] -= n;
      plan.perTarget[j] += n;
      plan.sourcesPerTarget[j]++;
      plan.legs.push({ x: s.l.x, y: s.l.y, id: s.l.id, to: j });
    });
    for (const g of groups.values()) plan.commands.push(g.engine ? { t: 'levy', from: g.from, pct: g.pct, target: t.ref, engine: true } : { t: 'levy', from: g.from, pct: g.pct, target: t.ref });
    const armies = cols.filter((_, i) => colTo[i] === j);
    if (armies.length) {
      plan.commands.push({ t: 'redirect', armies: armies.map((c) => c.id), target: t.ref });
      for (const c of armies) { plan.perTarget[j] += c.count; plan.sourcesPerTarget[j]++; plan.legs.push({ x: c.x, y: c.y, id: -c.id - 1, to: j }); }
    }
  }
  plan.total = plan.perTarget.reduce((a, b) => a + b, 0);
  return plan;
}

/** Cible déjà dans la liste ? */
export const targetIndex = (list: TargetRef[], t: TargetRef) => list.findIndex((o) => same(o, t));

/** Nouvelles parts quand la cible `j` passe à `v` % : les autres gardent leurs proportions et complètent à 100. */
export function setShare(shares: number[], j: number, v: number): number[] {
  const out = shares.slice();
  v = Math.max(0, Math.min(100, v));
  const others = out.reduce((s, x, i) => (i === j ? s : s + x), 0);
  out[j] = v;
  for (let i = 0; i < out.length; i++) {
    if (i === j) continue;
    out[i] = others > 0 ? (out[i] / others) * (100 - v) : (100 - v) / (out.length - 1);
  }
  return out;
}

/** Parts égales pour `k` cibles. */
export const equalShares = (k: number) => new Array(k).fill(100 / k);
