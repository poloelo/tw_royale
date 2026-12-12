// Palissade de frontière (décision de Paul, 2026-12-12, `lieux.palisade` ; remplace la tour de guet). Un lieu à soi,
// hors bataille, paie en hommes un segment posé sur ses terres, près de lui. Une fois achevée, une colonne qui n'est ni
// à son maître ni alliée et qui la franchit s'arrête à son pied `halt` s, puis passe. Les chemins des autres la
// comptent comme `halt` s de marche : ils la contournent quand c'est plus court, vers les trous et les gués. Elle tombe
// si son lieu change de maître, ou si ses points ne sont presque plus sur les terres de son maître.
import { CONFIG } from '../config';
import type { ExtraCost } from '../world/nav';
import { cellIndex } from '../world/terrain';
import type { EntityId, PlayerId, Vec } from '../types';
import { isLieu, lieuBattle } from './lieux';
import { allied, type Army, type Palisade, type World } from './state';
import { territory, territoryAt, type TerritoryGrid } from './territory';

const P = () => CONFIG.lieux.palisade;

/** Prix d'une palissade de longueur `len` (hommes). */
export const palisadeCost = (len: number) => Math.max(P().minMen, Math.ceil((len / 100) * P().menPer100));

/** Points d'un segment tous les `sample` u (extrémités comprises). */
function samples(x1: number, y1: number, x2: number, y2: number): Vec[] {
  const len = Math.hypot(x2 - x1, y2 - y1), n = Math.max(1, Math.ceil(len / P().sample));
  const out: Vec[] = [];
  for (let k = 0; k <= n; k++) out.push({ x: x1 + ((x2 - x1) * k) / n, y: y1 + ((y2 - y1) * k) / n });
  return out;
}

/** Erreur de pose (null si elle est bonne) : la même pour la simulation et le client (`t` : territoire, `lieu` : le lieu
 *  qui paie, `garrison` : ses hommes, `has` : il tient déjà une palissade). */
export function palisadeError(t: TerritoryGrid | null | undefined, pid: PlayerId, lieu: { x: number; y: number; owner: PlayerId; garrison: number } | undefined, x1: number, y1: number, x2: number, y2: number, has: boolean, inBattle: boolean): string | null {
  const C = P();
  if (!lieu || lieu.owner !== pid) return 'Choisissez un de vos lieux pour payer la palissade';
  if (has) return 'Ce lieu tient déjà une palissade';
  if (inBattle) return 'Lieu en bataille : ses hommes se battent';
  if (![x1, y1, x2, y2].every(Number.isFinite)) return 'Tracé invalide';
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (len < C.minLength) return `Palissade trop courte (${C.minLength} u au moins)`;
  if (len > C.maxLength + 0.5) return `Palissade trop longue (${C.maxLength} u au plus)`;
  if (Math.hypot(x1 - lieu.x, y1 - lieu.y) > C.reach || Math.hypot(x2 - lieu.x, y2 - lieu.y) > C.reach) return `Trop loin du lieu qui la paie (${C.reach} u au plus)`;
  if (!t) return 'Territoire inconnu';
  for (const s of samples(x1, y1, x2, y2)) if (territoryAt(t, s.x, s.y) !== pid) return 'Elle se pose sur vos terres (ni l’eau, ni la terre d’un autre)';
  const cost = palisadeCost(len);
  if (lieu.garrison < cost) return `Il faut ${cost} hommes dans ce lieu`;
  return null;
}

/** Commande : le lieu `at` paie une palissade de (x1, y1) à (x2, y2). */
export function buildPalisade(world: World, pid: PlayerId, at: EntityId, x1: number, y1: number, x2: number, y2: number): string | null {
  const b = world.buildings.get(at);
  if (b && !isLieu(b)) return 'Choisissez un de vos lieux pour payer la palissade';
  const has = [...world.palisades.values()].some((p) => p.lieu === at);
  const err = palisadeError(territory(world), pid, b, x1, y1, x2, y2, has, !!b && !!lieuBattle(world, b.id));
  if (err) return err;
  const cost = palisadeCost(Math.hypot(x2 - x1, y2 - y1));
  b!.garrison -= cost;
  const p: Palisade = { id: world.nextId++, owner: pid, lieu: at, x1: Math.round(x1), y1: Math.round(y1), x2: Math.round(x2), y2: Math.round(y2), buildLeft: P().buildSeconds, cells: [] };
  world.palisades.set(p.id, p);
  world.events.push({ e: 'palisade', what: 'started', id: p.id, owner: pid, x: Math.round((x1 + x2) / 2), y: Math.round((y1 + y2) / 2) });
  return null;
}

/** Cellules de navigation couvertes : celles dont le centre est à moins de 0,75 cellule du segment (bande continue,
 *  qu'un pas en diagonale ne saute pas). */
function coverCells(world: World, p: Palisade): number[] {
  const t = world.terrain, c = t.cell, r = c * 0.75, out = new Set<number>();
  const minI = Math.max(0, Math.floor((Math.min(p.x1, p.x2) - r) / c)), maxI = Math.min(t.w - 1, Math.floor((Math.max(p.x1, p.x2) + r) / c));
  const minJ = Math.max(0, Math.floor((Math.min(p.y1, p.y2) - r) / c)), maxJ = Math.min(t.h - 1, Math.floor((Math.max(p.y1, p.y2) + r) / c));
  for (let j = minJ; j <= maxJ; j++) for (let i = minI; i <= maxI; i++) if (segDist((i + 0.5) * c, (j + 0.5) * c, p) <= r) out.add(j * t.w + i);
  return [...out];
}

function segDist(x: number, y: number, p: Palisade): number {
  const dx = p.x2 - p.x1, dy = p.y2 - p.y1, l2 = dx * dx + dy * dy;
  const k = l2 > 0 ? Math.max(0, Math.min(1, ((x - p.x1) * dx + (y - p.y1) * dy) / l2)) : 0;
  return Math.hypot(x - (p.x1 + dx * k), y - (p.y1 + dy * k));
}

function setCells(world: World, p: Palisade, on: boolean) {
  if (on) p.cells = coverCells(world, p);
  for (const idx of p.cells) {
    const list = world.palisadeCells.get(idx) ?? [];
    const next = on ? [...list, p.id] : list.filter((id) => id !== p.id);
    if (next.length) world.palisadeCells.set(idx, next); else world.palisadeCells.delete(idx);
  }
  if (!on) p.cells = [];
}

function fall(world: World, p: Palisade, why: 'lieu' | 'terres') {
  setCells(world, p, false);
  world.palisades.delete(p.id);
  for (const a of world.armies.values()) if (a.halt?.pal === p.id) a.halt = null;
  const st = (world.stats.palisades ??= { built: 0, fell: 0, halts: 0 });
  if (p.buildLeft <= 0) st.fell++;
  world.events.push({ e: 'palisade', what: 'fell', id: p.id, owner: p.owner, x: Math.round((p.x1 + p.x2) / 2), y: Math.round((p.y1 + p.y2) / 2), why });
}

/** Chantiers et chutes (une fois par seconde pour les chutes liées aux terres). */
export function stepPalisades(world: World, dt: number) {
  if (!world.palisades.size) return;
  const st = (world.stats.palisades ??= { built: 0, fell: 0, halts: 0 });
  const everySecond = world.tick % CONFIG.tickRate === 0;
  const t = everySecond ? territory(world) : null;
  for (const p of [...world.palisades.values()]) {
    const L = world.buildings.get(p.lieu);
    if (!L || L.owner !== p.owner) { fall(world, p, 'lieu'); continue; }
    if (t) {
      const pts = samples(p.x1, p.y1, p.x2, p.y2);
      const mine = pts.filter((s) => territoryAt(t, s.x, s.y) === p.owner).length;
      if (mine < pts.length * P().keepShare) { fall(world, p, 'terres'); continue; }
    }
    if (p.buildLeft > 0) {
      p.buildLeft = Math.max(0, p.buildLeft - dt);
      if (p.buildLeft === 0) {
        setCells(world, p, true);
        st.built++;
        world.events.push({ e: 'palisade', what: 'built', id: p.id, owner: p.owner, x: Math.round((p.x1 + p.x2) / 2), y: Math.round((p.y1 + p.y2) / 2) });
      }
    }
  }
}

/** Palissade achevée qui arrête cette colonne ? */
const stops = (world: World, a: Army, p: Palisade) => p.buildLeft <= 0 && !allied(world, p.owner, a.owner) && a.crossed !== p.id;

/** Coût ajouté au chemin d'une colonne de `owner` (en cellules de plaine) : `halt` s de marche pour chaque palissade
 *  achevée d'un autre, réparti sur les cellules de la bande (environ deux par traversée). Null s'il n'y en a pas. */
export function palisadeExtra(world: World, owner: PlayerId): ExtraCost | undefined {
  if (!world.palisadeCells.size) return undefined;
  const per = (P().halt * CONFIG.speed.base) / world.terrain.cell / 2;
  return (idx) => {
    const ids = world.palisadeCells.get(idx);
    if (!ids) return 0;
    for (const id of ids) {
      const p = world.palisades.get(id);
      if (p && p.buildLeft <= 0 && !allied(world, p.owner, owner)) return per;
    }
    return 0;
  };
}

/** Chemin d'une colonne de `owner` qui tient compte des palissades des autres. */
export function columnPath(world: World, owner: PlayerId, from: Vec, to: Vec): Vec[] | null {
  return world.nav.findPath(from, to, palisadeExtra(world, owner));
}

/** Pas de marche de (x0, y0) à (x1, y1) : s'il franchit une palissade qui arrête la colonne, le point où elle
 *  s'arrête (un peu en deçà) et la palissade ; sinon null. */
export function palisadeCrossing(world: World, a: Army, x0: number, y0: number, x1: number, y1: number): { x: number; y: number; p: Palisade } | null {
  if (!world.palisadeCells.size) return null;
  const t = world.terrain;
  const ids = new Set<EntityId>();
  for (const idx of [cellIndex(t, x0, y0), cellIndex(t, x1, y1)]) for (const id of world.palisadeCells.get(idx) ?? []) ids.add(id);
  let best: { x: number; y: number; p: Palisade; k: number } | null = null;
  for (const id of ids) {
    const p = world.palisades.get(id);
    if (!p || !stops(world, a, p)) continue;
    const k = segCross(x0, y0, x1, y1, p);
    if (k !== null && (!best || k < best.k)) {
      const len = Math.hypot(x1 - x0, y1 - y0), back = len > 0 ? Math.min(k, 2 / len) : 0;
      best = { x: x0 + (x1 - x0) * (k - back), y: y0 + (y1 - y0) * (k - back), p, k };
    }
  }
  return best;
}

/** Part (0 à 1) du pas (x0, y0) → (x1, y1) où il coupe la palissade, ou null. */
function segCross(x0: number, y0: number, x1: number, y1: number, p: Palisade): number | null {
  const rx = x1 - x0, ry = y1 - y0, sx = p.x2 - p.x1, sy = p.y2 - p.y1;
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-9) return null;
  const qx = p.x1 - x0, qy = p.y1 - y0;
  const k = (qx * sy - qy * sx) / den, u = (qx * ry - qy * rx) / den;
  return k >= 0 && k <= 1 && u >= 0 && u <= 1 ? k : null;
}

/** Une colonne arrive au pied d'une palissade : elle s'y arrête. */
export function haltAt(world: World, a: Army, p: Palisade) {
  a.halt = { pal: p.id, until: world.tick + Math.round(P().halt * CONFIG.tickRate) };
  (world.stats.palisades ??= { built: 0, fell: 0, halts: 0 }).halts++;
  world.events.push({ e: 'halted', army: a.id, owner: a.owner, by: p.owner, x: Math.round(a.x), y: Math.round(a.y) });
}

/** Halte en cours : true si la colonne reste arrêtée ce tick (à la fin, elle franchit). */
export function halted(world: World, a: Army): boolean {
  if (!a.halt) return false;
  if (!world.palisades.has(a.halt.pal)) { a.halt = null; return false; }
  if (world.tick < a.halt.until) return true;
  a.crossed = a.halt.pal;
  a.halt = null;
  return false;
}

/** Palissades d'un royaume et lieux qui en tiennent une. */
export function palisadesOf(world: World, pid: PlayerId): Palisade[] {
  return [...world.palisades.values()].filter((p) => p.owner === pid);
}
