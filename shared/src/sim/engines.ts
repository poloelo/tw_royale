// Engin de siège de la refonte « Lieux, colonnes et châteaux », étape 4 (docs/rework.md, règle 5). Il débloque les fins
// de partie : bâti dans un château à partir de la 10e minute, il part avec une colonne levée depuis ce château (si on le
// demande) et la ralentit. Tout le monde le voit venir, à travers le brouillard. À l'arrivée sur un lieu ennemi ou
// neutre, il abat tous ses remparts et tue une part de sa garnison avant la bataille, puis il est consommé. Il est
// détruit avec sa colonne.
import { CONFIG } from '../config';
import type { EntityId, PlayerId } from '../types';
import { playSeconds } from './endgame';
import { isLieu, lieuBattle } from './lieux';
import type { Army, Building, World } from './state';

const E = () => CONFIG.lieux.engine;

/** Secondes avant que l'engin ne soit disponible (0 : il l'est). */
export const engineWait = (world: World) => Math.max(0, Math.ceil(E().from - playSeconds(world)));

/** `engineWait` vu par un joueur (la refonte n'a pas de placement : la partie commence au tick 0). */
export const engineWaitView = (view: { tick: number }) => Math.max(0, Math.ceil(E().from - view.tick / CONFIG.tickRate));

/** Raison pour laquelle on ne peut pas bâtir d'engin dans `b`, ou null. Partagé avec le client et les bots (vue). */
export function engineError(b: { kind: string; owner: PlayerId; garrison: number; engine?: number | null; battle?: unknown }, pid: PlayerId, wait: number, inBattle: boolean): string | null {
  if (!E().enabled) return 'Pas d’engin de siège dans cette partie';
  if (b.kind !== 'castle') return 'Un engin se bâtit dans un château';
  if (b.owner !== pid) return 'Ce château n’est pas à vous';
  if (wait > 0) return `Engin de siège à partir de la ${Math.round(E().from / 60)}e minute (encore ${Math.floor(wait / 60)}:${String(wait % 60).padStart(2, '0')})`;
  if (b.engine !== undefined && b.engine !== null) return b.engine > 0 ? 'Engin déjà en chantier' : 'Un engin attend déjà dans ce château';
  if (inBattle) return 'Château en bataille';
  if (b.garrison < E().cost) return `Il faut ${E().cost} hommes dans le château`;
  return null;
}

/** Commande `engine` : chantier d'un engin dans son château `at` (coût pris dans la garnison). */
export function buildEngine(world: World, pid: PlayerId, at: EntityId): string | null {
  const b = world.buildings.get(at);
  if (!b || !isLieu(b)) return 'Lieu inconnu';
  const err = engineError(b, pid, engineWait(world), lieuBattle(world, b.id) !== null);
  if (err) return err;
  b.garrison -= E().cost;
  b.engine = E().buildSeconds;
  return null;
}

/** Avancement des chantiers d'engins ; engins perdus avec leur colonne (avant le retrait des colonnes mortes). */
export function stepEngines(world: World, dt: number) {
  for (const b of world.buildings.values()) {
    if (b.engine === null || b.engine <= 0 || b.kind !== 'castle') continue;
    if (lieuBattle(world, b.id)) continue;
    b.engine = Math.max(0, b.engine - dt);
    if (b.engine === 0) {
      world.stats.engines.built++;
      world.events.push({ e: 'built', id: b.id, kind: 'engine', level: 1, x: Math.round(b.x), y: Math.round(b.y), owner: b.owner });
    }
  }
  for (const a of world.armies.values()) {
    if (!a.engine || !(a.dead || a.count <= 0)) continue;
    a.engine = false;
    world.stats.engines.lost++;
    world.events.push({ e: 'engineLost', x: Math.round(a.x), y: Math.round(a.y), owner: a.owner });
  }
}

/** Un château pris perd l'engin qui l'attendait (un chantier aussi). */
export function loseEngine(b: Building) {
  b.engine = null;
}

/** L'engin part avec la colonne `a`, levée depuis le château `b` qui en a un de prêt. */
export function launchEngine(world: World, a: Army, b: Building, tx: number, ty: number, target: EntityId | null) {
  if (b.engine !== 0) return false;
  b.engine = null;
  a.engine = true;
  world.stats.engines.launched++;
  world.events.push({ e: 'engineOut', army: a.id, owner: a.owner, x: Math.round(b.x), y: Math.round(b.y), tx: Math.round(tx), ty: Math.round(ty), target });
  return true;
}

/** L'engin de `a` frappe le lieu `L` : tous ses remparts tombent (chantier compris) et `kill` de sa garnison meurt. */
export function engineStrike(world: World, a: Army, L: Building) {
  if (!a.engine) return;
  a.engine = false;
  let walls = 0;
  L.structures = L.structures.map((s) => {
    if (s?.kind !== 'remparts') return s;
    walls += Math.max(s.level, s.next);
    return null;
  });
  const killed = Math.floor(L.garrison * E().kill);
  L.garrison -= killed;
  world.stats.engines.arrived++;
  world.events.push({ e: 'engineStrike', id: L.id, kind: L.kind, x: Math.round(L.x), y: Math.round(L.y), owner: L.owner, by: a.owner, killed, walls });
}

/** Une colonne qui ramène son engin dans un de ses châteaux sans engin l'y laisse ; sinon il est perdu avec elle. */
export function storeEngine(a: Army, L: Building) {
  if (!a.engine) return;
  if (L.kind === 'castle' && L.engine === null) { L.engine = 0; a.engine = false; }
}
