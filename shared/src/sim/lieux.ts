// Lieux de la refonte « Lieux, colonnes et châteaux » (docs/rework.md) : villages, bourgs, villes et châteaux.
// Chaque lieu garde ses hommes (sa garnison) et en produit tout seul jusqu'à son plafond, sauf pendant une bataille.
// Sa garnison se bat avec la défense de base du lieu (× remparts, au plus `lieux.defenseCap`). Une colonne qui la bat
// prend le lieu : ses survivants deviennent sa garnison. Un royaume sans lieu ni colonne est éliminé ; le dernier
// royaume debout gagne, seul (s'il ne reste que des alliés, les alliances tombent).
import { CONFIG } from '../config';
import { nodeNear } from '../world/roadNet';
import { onRoads } from './roadMove';
import { LIEU_KINDS, NEUTRAL, type EntityId, type LieuKind, type PlayerId } from '../types';
import { fertilityAt } from '../world/terrain';
import { createBuilding } from './buildings';
import { leavePacts } from './pacts';
import { betrayalMult, dissolveIfStuck } from './treaties';
import { type Army, type Battle, type Building, type World } from './state';
import { columnPath } from './wall';
import { caserneMult, loseLevels, rempartsMult, slotsFor } from './structures';
import { markTerritoryDirty } from './territory';
import { followsInfluence, influenceOn } from './rally';

export const isLieuKind = (k: string): k is LieuKind => (LIEU_KINDS as readonly string[]).includes(k);
export const isLieu = (b: { kind: string }): boolean => isLieuKind(b.kind);
export const lieuStats = (kind: LieuKind) => CONFIG.lieux.kinds[kind];

/** Facteur de production d'un lieu selon la fertilité du sol : en ligne droite de 0,8 (sol le plus pauvre) à 1,25. */
export function fertilityFactor(fertility: number): number {
  const F = CONFIG.fertility, [lo, hi] = CONFIG.lieux.fertilityFactor;
  const u = Math.max(0, Math.min(1, (fertility - F.min) / (F.max - F.min)));
  return lo + (hi - lo) * u;
}

/** Pose un lieu ; un lieu neutre reçoit sa garnison fixe. */
export function addLieu(world: World, owner: PlayerId, kind: LieuKind, x: number, y: number): Building {
  const b = createBuilding(world, owner, kind, x, y);
  b.prodMult = fertilityFactor(fertilityAt(world.terrain, x, y));
  b.garrison = owner === NEUTRAL && !(kind === 'village' && routesVillages(world)) ? lieuStats(kind).neutral : 0;
  b.structures = new Array(slotsFor(kind)).fill(null);
  if (world.roadNet) { const n = nodeNear(world.roadNet, x, y); if (n >= 0) b.node = n; }
  return b;
}

/** Rework « routes » (étape 2) : les villages n'ont pas de garnison ; neutres, ils se prennent à l'arrivée ; ennemis,
 *  ils se pillent tant que leur fort tient. */
export const routesVillages = (world: World) => !!world.roadNet && CONFIG.routes.enabled;

/** Le fort ou le château dont dépend un village d'un royaume tient-il encore (même maître que lui) ? */
export function seatHolds(world: World, v: Building): boolean {
  const seat = v.seat !== undefined ? world.buildings.get(v.seat) : undefined;
  return !!seat && seat.owner === v.owner && v.owner !== NEUTRAL;
}

/** Plafond de garnison : la production s'arrête au-delà (un renfort peut le dépasser). */
export const lieuCap = (b: Building): number => (isLieuKind(b.kind) ? lieuStats(b.kind).cap : 0);

/** Hommes produits par seconde par un lieu possédé (hors plafond et bataille) ; 0 pour un neutre. Caserne : × sa
 *  production. */
export function productionRate(b: Pick<Building, 'kind' | 'owner' | 'prodMult'> & Partial<Pick<Building, 'structures'>>): number {
  if (!isLieuKind(b.kind) || b.owner === NEUTRAL) return 0;
  return lieuStats(b.kind).production * b.prodMult * caserneMult(b);
}

/** Défense de la garnison d'un lieu : base de sa sorte × remparts, plafonnée (`lieux.defenseCap`). */
export function lieuDefense(b: Pick<Building, 'kind'> & Partial<Pick<Building, 'structures' | 'buildLeft'>>): number {
  if (!isLieuKind(b.kind)) return 1;
  return Math.min(CONFIG.lieux.defenseCap, lieuStats(b.kind).defense * rempartsMult(b));
}

/** Bataille en cours devant ce lieu (contre sa garnison), s'il y en a une. */
export function lieuBattle(world: World, id: EntityId): Battle | null {
  for (const bt of world.battles.values()) if (bt.sides[0].garrison === id || bt.sides[1].garrison === id) return bt;
  return null;
}

/** Camp de la garnison dans une bataille devant un lieu (null : bataille entre colonnes). */
export const garrisonSide = (bt: Battle): 0 | 1 | null => (bt.sides[0].garrison !== null ? 0 : bt.sides[1].garrison !== null ? 1 : null);

/** Production : chaque lieu possédé produit jusqu'à son plafond, sauf pendant une bataille devant lui. */
export function stepLieux(world: World, dt: number) {
  const fighting = new Set<EntityId>();
  for (const bt of world.battles.values()) for (const s of bt.sides) if (s.garrison !== null) fighting.add(s.garrison);
  for (const b of world.buildings.values()) {
    if (!isLieu(b) || fighting.has(b.id)) continue;
    const cap = lieuCap(b);
    if (CONFIG.lieux.desertion.enabled && b.owner !== NEUTRAL && b.garrison > cap) {
      // au-dessus du plafond, les hommes en trop désertent (`lieux.desertion` ; sur le réseau, vite : `routes.desertion`)
      const D = CONFIG.routes.desertion, excess = b.garrison - cap;
      const lost = routesVillages(world) ? Math.min(excess, Math.max(D.min, excess * D.perSecond) * dt) : excess * CONFIG.lieux.desertion.perSecond * dt;
      b.garrison -= lost;
      world.stats.deserted = (world.stats.deserted ?? 0) + lost;
      const by = (world.stats.desertedAt ??= {}); // par lieu, pour le journal des mesures
      by[b.id] = (by[b.id] ?? 0) + lost;
      continue;
    }
    const rate = productionRate(b) * betrayalMult(world, b.owner);
    if (rate <= 0 || b.encircled) continue; // encerclé : ne recrute plus
    // rework « routes » : un village amasse ses recrues pour la prochaine charrette vers le fort ou le château de son
    // seigneur le plus proche par la route (`stepWagons`, étape 3) ; pillé, sans fort ou château où les envoyer, s'il se
    // bat ou s'il est plein, il ne produit rien
    const seat = b.seat !== undefined ? world.buildings.get(b.seat) : undefined;
    const roads = b.kind === 'village' && routesVillages(world);
    if (roads && ((b.burnUntil ?? -1) > world.tick || !seat || seat.owner !== b.owner || fighting.has(seat.id))) continue;
    if (roads) {
      if (seat!.garrison >= lieuCap(seat!)) continue;
      b.cartLoad = (b.cartLoad ?? 0) + rate * dt;
      continue;
    }
    const into = b;
    const intoCap = lieuCap(into);
    if (into.garrison >= intoCap) continue;
    const before = into.garrison;
    into.garrison = Math.min(intoCap, into.garrison + rate * dt);
    const p = world.players.get(b.owner);
    if (p) p.stats.soldiersProduced += into.garrison - before;
  }
}

/** Lieux possédés par chaque royaume en vie. */
export function lieuxCount(world: World): Map<PlayerId, number> {
  const out = new Map<PlayerId, number>();
  for (const p of world.players.values()) if (p.alive) out.set(p.id, 0);
  for (const b of world.buildings.values()) if (isLieu(b) && out.has(b.owner)) out.set(b.owner, out.get(b.owner)! + 1);
  return out;
}

/** Le lieu passe à `by`, tenu par `garrison` hommes ; ses aménagements perdent un niveau. */
export function takeLieu(world: World, b: Building, by: PlayerId, garrison: number) {
  const from = b.owner;
  world.stats.structuresLost += loseLevels(b);
  b.engine = null; // un engin qui attendait dans le château (ou son chantier) est perdu
  b.raise = null; // un château en chantier est perdu
  b.owner = by;
  b.garrison = garrison;
  b.encircled = null;
  b.rally = null;
  markTerritoryDirty(world);
  const loser = world.players.get(from), winner = world.players.get(by);
  if (loser) loser.killedBy = by; // dernier preneur connu (celui qui l'élimine, le cas échéant)
  if (b.kind === 'castle') {
    // D2 : chaque château perdu rend le suivant plus cher, et en bloque un nouveau un temps
    if (loser && from !== NEUTRAL) { loser.castlesLost = (loser.castlesLost ?? 0) + 1; loser.castleLostAt = world.tick; }
    if (loser && loser.castleId === b.id) {
      const other = [...world.buildings.values()].find((o) => o.kind === 'castle' && o.owner === from);
      loser.castleId = other?.id ?? null;
    }
    if (winner && winner.castleId === null) winner.castleId = b.id;
  }
  if (winner) {
    if (from === NEUTRAL) winner.stats.townsTaken++;
    else if (b.kind === 'castle') winner.stats.castlesTaken++;
  }
  world.events.push({ e: 'lieuTaken', id: b.id, kind: b.kind, x: Math.round(b.x), y: Math.round(b.y), from, by, garrison: Math.floor(garrison) });
  if (b.kind === 'fort' || b.kind === 'castle') {
    world.blockVersion++; // les routes bloquées changent
    // une armée par bâtiment militaire : les armées de ce bâtiment perdent leur maison (bannière déchirée)
    for (const a of world.armies.values()) if (a.home === b.id && a.owner !== by) a.home = null;
  }
  b.burnUntil = undefined;
  b.cartLoad = 0; // les recrues qui attendaient la charrette sont perdues
  // rework « routes » : fort pris, les villages de son fief redeviennent neutres (sans garnison ; docs/rework-routes.md §4)
  if (b.kind === 'fort' && from !== NEUTRAL && routesVillages(world)) {
    let n = 0;
    for (const v of world.buildings.values()) {
      if (v.kind !== 'village' || v.owner !== from || v.seat !== b.id) continue;
      v.owner = NEUTRAL;
      v.garrison = 0;
      v.seat = undefined;
      v.burnUntil = undefined;
      n++;
    }
    if (n) world.events.push({ e: 'fiefFreed', id: b.id, x: Math.round(b.x), y: Math.round(b.y), from, by, villages: n });
  }
  if (b.kind !== 'castle') return;
  demoteCastle(world, b);
  // son dernier château pris, le royaume tombe : tout passe au vainqueur (Paul, 2026-12-11)
  if (loser?.alive && world.phase === 'play' && !hasCastle(world, from)) fallKingdom(world, from, by, b);
}

/** Un château pris devient une ville (`lieux.castleTaken`) : il garde son meilleur aménagement, son maître le désigne
 *  comme château principal seulement s'il en tient un autre. */
function demoteCastle(world: World, b: Building) {
  const kind = onRoads(world) ? CONFIG.routes.combat.castleBecomes : CONFIG.lieux.castleTaken.becomes;
  b.kind = kind;
  b.r = CONFIG.buildings[kind].radius;
  const kept = b.structures.filter((s) => s !== null)
    .sort((x, y) => (y!.level + (y!.next > 0 ? 1 : 0)) - (x!.level + (x!.next > 0 ? 1 : 0)) || (x!.kind === 'remparts' ? -1 : 1));
  b.structures = Array.from({ length: slotsFor(kind) }, (_, i) => kept[i] ?? null);
  const owner = world.players.get(b.owner);
  if (owner && owner.castleId === b.id) {
    const other = [...world.buildings.values()].find((o) => o.kind === 'castle' && o.owner === b.owner);
    owner.castleId = other?.id ?? null;
  }
  world.stats.castlesDemoted = (world.stats.castlesDemoted ?? 0) + 1;
}

/** Le royaume tient-il encore un château achevé ? */
export function hasCastle(world: World, pid: PlayerId): boolean {
  for (const b of world.buildings.values()) if (b.kind === 'castle' && b.owner === pid && b.buildLeft <= 0) return true;
  return false;
}

/**
 * Chute d'un royaume qui a perdu son dernier château (Paul, 2026-12-11) : ses lieux passent à `by` tels quels (garnisons,
 * aménagements et chantiers compris ; un château qui s'élève continue), ses colonnes se dispersent, il est éliminé.
 * Une bataille devant un lieu passé à `by` s'arrête si ses assaillants sont à lui ou à un allié (voir `stepBattles`).
 */
export function fallKingdom(world: World, from: PlayerId, by: PlayerId, at: { x: number; y: number }) {
  const winner = world.players.get(by);
  const shares = new Map<PlayerId, number>();
  let n = 0, neutral = 0;
  const give = (o: Building, to: PlayerId) => {
    o.owner = to;
    o.encircled = null;
    o.rally = null;
    n++;
    if (to === NEUTRAL) {
      // redevenu neutre : la garnison d'un neutre de sa sorte, le reste se disperse
      o.garrison = lieuStats(o.kind as LieuKind).neutral;
      neutral++;
      return;
    }
    shares.set(to, (shares.get(to) ?? 0) + 1);
    const p = world.players.get(to);
    if (o.kind === 'castle' && p && p.castleId === null) p.castleId = o.id;
  };
  const lieux = [...world.buildings.values()].filter((o) => o.owner === from && isLieu(o));
  // rework « routes » : le vainqueur hérite de tout le royaume, armées comprises (docs/rework-routes.md §4)
  const inherit = onRoads(world);
  if (inherit || !CONFIG.lieux.fall.split) for (const o of lieux) give(o, by);
  else {
    // partage (proposition 1 de Paul, 2026-12-14) : chaque ville ou château va au royaume dont une ville ou un château
    // a l'influence la plus forte sur lui, sans le royaume tombé ; puis les villages, à qui les tient (villes comprises
    // celles qui viennent d'être partagées) ; sans influence, le lieu redevient neutre. Il garde sa garnison.
    const pick = (m: Map<PlayerId, { v: number }> | undefined): PlayerId => {
      let to: PlayerId = NEUTRAL, tv = 0;
      for (const [p, { v }] of m ?? []) if (p !== from && (v > tv || (v === tv && to !== NEUTRAL && p < to))) { tv = v; to = p; }
      return to;
    };
    const towns = lieux.filter((o) => !followsInfluence(o));
    const villages = lieux.filter((o) => followsInfluence(o));
    const src = (s: Building) => s.owner !== from && !followsInfluence(s);
    const inf1 = influenceOn(world, (b) => b.owner === from && !followsInfluence(b), src);
    const to1 = towns.map((o) => pick(inf1.get(o.id)));
    towns.forEach((o, k) => give(o, to1[k]));
    const inf2 = influenceOn(world, (b) => b.owner === from, src);
    const to2 = villages.map((o) => pick(inf2.get(o.id)));
    villages.forEach((o, k) => give(o, to2[k]));
  }
  if (inherit) {
    // ses armées passent au vainqueur : elles gardent leur ordre, sauf celles qui visaient une armée du vainqueur
    for (const a of world.armies.values()) {
      if (a.owner !== from || a.dead) continue;
      a.owner = by;
      if (a.target?.t === 'army' && world.armies.get(a.target.id)?.owner === by) { a.target = null; a.path = []; }
    }
    // une bataille entre lui et le vainqueur s'arrête (`stepBattles` : camps alliés)
    for (const bt of world.battles.values()) for (const sd of bt.sides) if (sd.owner === from) sd.owner = by;
    world.blockVersion++;
  } else for (const a of world.armies.values()) if (a.owner === from && !a.dead) a.dead = true;
  markTerritoryDirty(world);
  world.stats.kingdomFalls = (world.stats.kingdomFalls ?? 0) + 1;
  const toBy = shares.get(by) ?? 0;
  world.events.push({ e: 'kingdomFell', player: from, by, lieux: n, toBy, neutral, shares: Object.fromEntries(shares), x: Math.round(at.x), y: Math.round(at.y) });
  const name = winner?.name ?? by;
  const others = [...shares].filter(([p]) => p !== by).map(([p, k]) => `${world.players.get(p)?.name ?? p} ${k}`);
  eliminatePlayer(world, from, !n ? `Dernier château pris par ${name}`
    : inherit ? `Château pris par ${name} : son royaume et ses armées passent à lui`
    : !CONFIG.lieux.fall.split ? `Dernier château pris par ${name} : ses ${n} lieux passent à lui`
    : `Dernier château pris par ${name} : ses lieux se partagent (${[...(toBy ? [`${name} ${toBy}`] : []), ...others, ...(neutral ? [`${neutral} neutres`] : [])].join(', ')})`);
}

/**
 * Une colonne sans cible rentre à son lieu de départ, ou au plus proche des lieux de son royaume si on le lui a pris.
 * `nearest` : elle va directement au plus proche de ses lieux (colonne visée morte : elle reste près du front, décision
 * de Paul du 2026-12-11). Sans lieu où rentrer, elle s'arrête.
 */
export function homeward(world: World, a: Army, nearest = false) {
  // le ban ne rentre nulle part : il se disperse (jouabilité 2b)
  if (a.ban) { dissolveBan(world, a); return; }
  a.sieging = null;
  // rework « routes » : pas de retour automatique, l'armée reste postée là où elle est
  if (onRoads(world)) { a.path = []; a.target = null; a.wallStop = null; return; }
  let dest: Building | null = null;
  const src = a.source !== null ? world.buildings.get(a.source) : undefined;
  // un lieu encerclé ne reçoit plus personne (jouabilité 2a) : on rentre au plus proche des autres
  if (!nearest && src && src.owner === a.owner && !src.encircled) dest = src;
  else {
    let bd = Infinity;
    for (const b of world.buildings.values()) {
      if (b.owner !== a.owner || !isLieu(b) || b.encircled) continue;
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      if (d < bd) { bd = d; dest = b; }
    }
  }
  a.wallStop = null;
  const path = dest ? columnPath(world, a.owner, a, dest, a.count) : null;
  if (!dest || !path) { a.path = []; a.target = null; return; }
  a.path = path.slice(1);
  a.target = { t: 'building', id: dest.id };
}

/** Le ban se disperse (jouabilité 2b) : ses hommes rentrent chez eux, ils ne vont dans aucun lieu. */
export function dissolveBan(world: World, a: Army) {
  if (a.dead) return;
  a.dead = true;
  world.events.push({ e: 'banEnd', x: Math.round(a.x), y: Math.round(a.y), owner: a.owner, count: a.count });
}

/**
 * Fin d'une bataille devant un lieu. La garnison est battue et il reste des assaillants : le lieu passe à celui qui a
 * le plus de survivants dans leur camp (à égalité, le premier arrivé), dont les colonnes forment la garnison ; les
 * colonnes de ses alliés rentrent chez elles. Sinon les colonnes du maître du lieu rentrent dans le lieu, celles de ses
 * alliés chez elles.
 */
export function settleLieuBattle(world: World, bt: Battle) {
  const gk = garrisonSide(bt);
  if (gk === null) return;
  const L = world.buildings.get(bt.sides[gk].garrison!);
  if (!L) return;
  const alive = (k: 0 | 1) => bt.sides[k].armies.map((id) => world.armies.get(id)).filter((a): a is Army => !!a && !a.dead && a.count > 0);
  const att = alive(gk === 0 ? 1 : 0), def = alive(gk);
  const defenders = def.reduce((n, a) => n + a.count, 0) + (L.garrison >= 1 ? L.garrison : 0);
  if (att.length > 0 && defenders < 1) {
    const by = new Map<PlayerId, number>();
    for (const a of att) by.set(a.owner, (by.get(a.owner) ?? 0) + a.count);
    let best = att[0].owner;
    for (const [o, n] of by) if (n > by.get(best)!) best = o;
    let n = 0, ban = false;
    for (const a of att) {
      if (a.owner === best) { n += a.count; a.dead = true; ban ||= !!a.ban; } else homeward(world, a);
    }
    if (ban) { world.stats.banTaken++; if (L.kind === 'castle') world.stats.banCastles++; }
    takeLieu(world, L, best, n);
    return;
  }
  if (L.garrison < 1) L.garrison = 0;
  for (const a of def) {
    if (a.owner === L.owner) { L.garrison += a.count; a.dead = true; } else homeward(world, a);
  }
}

/** Élimine un royaume (plus de lieu ni de colonne). */
export function eliminatePlayer(world: World, pid: PlayerId, cause: string) {
  const p = world.players.get(pid);
  if (!p || !p.alive) return;
  p.rank = [...world.players.values()].filter((o) => o.alive).length;
  p.alive = false;
  p.eliminatedTick = world.tick;
  p.cause = cause;
  p.castleId = null;
  leavePacts(world, pid);
  markTerritoryDirty(world);
  world.events.push({ e: 'eliminated', player: pid, by: p.killedBy, cause });
}

/** Un royaume qui n'a plus de château (Paul, 2026-12-11), ou plus aucun lieu ni aucune colonne, est éliminé. Sa chute
 *  passe d'ordinaire par `takeLieu` (dernier château pris) ; ici, le filet de sécurité. */
export function checkEliminations(world: World) {
  if (world.phase !== 'play') return;
  const has = new Set<PlayerId>();
  for (const b of world.buildings.values()) if (isLieu(b)) has.add(b.owner);
  for (const a of world.armies.values()) if (!a.dead && a.count > 0) has.add(a.owner);
  for (const p of world.players.values()) {
    if (!p.alive) continue;
    if (!hasCastle(world, p.id)) {
      const by = p.killedBy && world.players.get(p.killedBy)?.alive ? p.killedBy : null;
      if (by) { fallKingdom(world, p.id, by, world.players.get(p.id)!.stats.castleSpot ?? { x: 0, y: 0 }); continue; }
    }
    if (has.has(p.id) && hasCastle(world, p.id)) continue;
    if (!hasCastle(world, p.id)) {
      // sans preneur connu : ses lieux redeviennent neutres
      for (const b of world.buildings.values()) if (b.owner === p.id && isLieu(b)) { b.owner = NEUTRAL; b.encircled = null; b.raise = null; }
      for (const a of world.armies.values()) if (a.owner === p.id) a.dead = true;
      markTerritoryDirty(world);
      eliminatePlayer(world, p.id, 'Plus aucun château');
      continue;
    }
    const by = p.killedBy ? world.players.get(p.killedBy)?.name : null;
    eliminatePlayer(world, p.id, by ? `Dernier lieu pris par ${by}` : 'Plus aucun lieu ni aucune colonne');
  }
}

/** Victoire : il ne reste qu'un royaume. S'il ne reste que des alliés, les alliances tombent (un seul vainqueur). */
export function checkLastStanding(world: World) {
  if (world.phase !== 'play') return;
  const alive = [...world.players.values()].filter((p) => p.alive);
  if (alive.length <= 1) {
    if (world.players.size < 2 && alive.length === 1) return; // partie solo de test : pas de victoire immédiate
    world.phase = 'over';
    world.victory = 'kingdom';
    world.winners = alive.map((p) => p.id);
    for (const p of alive) p.rank = 1;
    world.events.push({ e: 'victory', players: world.winners, how: 'kingdom' });
    return;
  }
  dissolveIfStuck(world);
}

/** Classement par nombre de lieux (puis par hommes) des royaumes en vie : limite de sécurité des mesures. */
export function rankByLieux(world: World): { id: PlayerId; lieux: number; men: number }[] {
  const lieux = lieuxCount(world), men = new Map<PlayerId, number>();
  for (const b of world.buildings.values()) if (isLieu(b) && lieux.has(b.owner)) men.set(b.owner, (men.get(b.owner) ?? 0) + b.garrison);
  for (const a of world.armies.values()) if (!a.dead && lieux.has(a.owner)) men.set(a.owner, (men.get(a.owner) ?? 0) + a.count);
  return [...lieux.entries()].map(([id, n]) => ({ id, lieux: n, men: Math.floor(men.get(id) ?? 0) })).sort((a, b) => b.lieux - a.lieux || b.men - a.men);
}
