// Levée locale : la réserve du royaume (hommes mobilisables, hors carte) devient une armée dans un château ou un
// village, peu à peu (délai selon l'effectif), visible sur place. Garde fixe : elle ne sort jamais. Une armée rentrée
// dans un lieu y reste stationnée (elle compte pour sa défense) et repart en priorité lors de la levée suivante.
import { armyRadius, CONFIG } from '../config';
import type { TargetRef } from '../messages';
import type { PlayerId } from '../types';
import { orderArmy, setCount, spawnArmy } from './armies';
import { canSendFrom, garrisonCap } from './buildings';
import type { Army, Building, World } from './state';

/** Garde fixe d'un lieu : elle défend, ne sort jamais. */
export function guardOf(b: Pick<Building, 'kind' | 'level'>): number {
  const G = CONFIG.levy.guard;
  if (b.kind === 'castle') return G.castle[b.level] ?? G.castle[0];
  if (b.kind === 'village') return G.village;
  return 0;
}

/** Les châteaux et villages lèvent dans la réserve du royaume ; ailleurs, seuls les soldats stationnés repartent. */
export const usesReserve = (b: Pick<Building, 'kind'>) => b.kind === 'castle' || b.kind === 'village';

/** Effectif maximal d'une levée dans ce lieu (taille et niveau). */
export function levyCapOf(b: Pick<Building, 'kind' | 'level'>): number {
  const C = CONFIG.levy.cap;
  if (b.kind === 'castle') return C.castle[b.level] ?? C.castle[0];
  if (b.kind === 'village') return C.village;
  return Infinity;
}

/** Soldats stationnés au-delà de la garde fixe. */
export const stationed = (b: Building) => Math.max(0, Math.floor(b.garrison) - guardOf(b));

/** Plafond de la réserve : la somme des garnisons maximales de ses châteaux et villages. */
export function reserveCap(world: World, pid: PlayerId): number {
  let n = 0;
  for (const b of world.buildings.values()) if (b.owner === pid && usesReserve(b)) n += garrisonCap(b);
  return n;
}

/** Effectif levable maintenant dans ce lieu. */
export function leviable(world: World, b: Building): number {
  if (b.levy || !canSendFrom(b.kind)) return 0;
  const p = world.players.get(b.owner);
  const pool = stationed(b) + (usesReserve(b) ? Math.floor(p?.reserve ?? 0) : 0);
  return Math.max(0, Math.min(levyCapOf(b), pool));
}

/** Durée d'une levée (s). */
export const levySeconds = (n: number) => CONFIG.levy.baseSeconds + CONFIG.levy.perSoldier * n;

/** Armées en campagne d'un joueur (hors mercenaires), levées en cours comprises. */
export function campaignCount(world: World, pid: PlayerId): number {
  let n = 0;
  for (const a of world.armies.values()) if (a.owner === pid && !a.dead && a.mercUntil === null) n++;
  for (const b of world.buildings.values()) if (b.owner === pid && b.levy && b.levy.army === null) n++;
  return n;
}

/** Lance une levée : l'armée apparaît peu à peu sur place, puis part vers (x, y). */
export function startLevy(world: World, pid: PlayerId, b: Building | undefined, count: number, x: number, y: number, target?: TargetRef): string | null {
  const p = world.players.get(pid);
  if (!p || !b || b.owner !== pid || !canSendFrom(b.kind)) return 'Lieu introuvable';
  if (b.levy) return 'Une levée est déjà en cours ici';
  if (campaignCount(world, pid) >= CONFIG.army.maxCampaign) return `${CONFIG.army.maxCampaign} armées en campagne au plus`;
  const n = Math.min(Math.floor(count), leviable(world, b));
  if (!(n >= 1)) return usesReserve(b) ? 'Réserve vide' : 'Aucun soldat stationné ici';
  const fromStation = Math.min(n, stationed(b));
  b.garrison -= fromStation;
  p.reserve -= n - fromStation;
  b.levy = { owner: pid, left: n, total: n, acc: 0, rate: n / levySeconds(n), army: null, x, y, target: target ?? null };
  return null;
}

/** Interrompt une levée : les hommes pas encore sortis retournent à la réserve (ou au lieu). */
export function cancelLevy(world: World, b: Building) {
  const l = b.levy;
  if (!l) return;
  if (usesReserve(b)) { const p = world.players.get(b.owner); if (p) p.reserve += l.left; } else b.garrison += l.left;
  const a = l.army !== null ? world.armies.get(l.army) : undefined;
  if (a) a.musterAt = null;
  b.levy = null;
}

export function stepLevies(world: World, dt: number) {
  for (const b of world.buildings.values()) {
    const l = b.levy;
    if (!l) continue;
    // lieu pris pendant la levée : les hommes qui n'étaient pas sortis sont perdus
    if (b.owner !== l.owner) { const a0 = l.army !== null ? world.armies.get(l.army) : undefined; if (a0) a0.musterAt = null; b.levy = null; continue; }
    let a: Army | undefined = l.army !== null ? world.armies.get(l.army) : undefined;
    // armée détruite pendant la levée : on arrête, le reste rentre
    if (l.army !== null && (!a || a.dead)) { l.army = null; cancelLevy(world, b); continue; }
    l.acc += l.rate * dt;
    const k = Math.min(l.left, Math.floor(l.acc));
    if (k > 0) {
      l.acc -= k;
      l.left -= k;
      if (a) setCount(a, a.count + k);
      else {
        const dx = l.x - b.x, dy = l.y - b.y, d = Math.hypot(dx, dy) || 1;
        const off = Math.min(b.r + armyRadius(l.total) * 0.5, d);
        a = spawnArmy(world, b.owner, k, b.x + (dx / d) * off, b.y + (dy / d) * off);
        a.musterAt = b.id;
        l.army = a.id;
      }
    }
    if (l.left <= 0 && a) {
      a.musterAt = null;
      b.levy = null;
      if (orderArmy(world, a, l.x, l.y, l.target ?? undefined)) a.path = [];
    }
  }
}
