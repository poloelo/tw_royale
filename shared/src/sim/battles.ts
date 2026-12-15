// Batailles progressives : les armées ennemies au contact s'accrochent (immobilisées) et perdent des soldats en continu.
// Refonte (docs/rework.md) : une colonne ne se bat qu'à l'arrivée sur un lieu (contre sa garnison) ou contre la colonne
// qu'elle vise ; la garnison d'un lieu se bat avec la défense du lieu, et la fin d'une bataille devant un lieu règle sa
// prise (`settleLieuBattle`).
// Chaque camp perd la même force effective par seconde (`rate` = plus petite force / durée), si bien que deux armées
// comparables se battent environ CONFIG.battle.seconds et que le résultat reste celui de la soustraction.
// Les renforts rejoignent leur camp (le rythme est recalculé), une retraite coûte des soldats ; l'attaque d'un site
// neutre gardé suit la même logique contre sa garnison.
import { CONFIG } from '../config';
import type { PlayerId } from '../types';
import { creditKills, setCount } from './armies';
import { positionMods, positionMult } from './combat';
import { garrisonMult } from './endgame';
import { isLieu, lieuCap, lieuDefense, settleLieuBattle } from './lieux';
import { garrisonBonus, onRoads } from './roadMove';
import { allied, type Army, type Battle, type BattleSide, type Building, type World } from './state';

/** Multiplicateur de force d'une garnison : défense du lieu (refonte), ou celle d'une ville libre (ancien jeu). */
const garrisonStrength = (world: World, g: Building) => (isLieu(g) ? lieuDefense(g) : garrisonMult(world, g));

const newSide = (owner: PlayerId): BattleSide => ({ owner, armies: [], mult: {}, mods: {}, garrison: null, garrisonAcc: 0, engaged: 0, killed: 0 });

function armiesOf(world: World, s: BattleSide): Army[] {
  const out: Army[] = [];
  for (const id of s.armies) { const a = world.armies.get(id); if (a && !a.dead && a.count > 0) out.push(a); }
  return out;
}

function garrisonOf(world: World, s: BattleSide): Building | null {
  return s.garrison !== null ? world.buildings.get(s.garrison) ?? null : null;
}

/** Force effective d'un camp (effectif × bonus défensif). */
function sideEff(world: World, b: Battle, k: 0 | 1): { eff: number; count: number } {
  const s = b.sides[k];
  let eff = 0, count = 0;
  for (const a of armiesOf(world, s)) { eff += a.count * (s.mult[a.id] ?? 1); count += a.count; }
  const g = garrisonOf(world, s);
  if (g && g.garrison >= 1) {
    eff += g.garrison * garrisonStrength(world, g);
    count += g.garrison;
  }
  return { eff, count };
}

function resetRate(world: World, b: Battle) {
  const B = CONFIG.battle;
  b.rate = Math.max(B.minRate, Math.min(sideEff(world, b, 0).eff, sideEff(world, b, 1).eff) / B.seconds);
}

function addArmy(world: World, b: Battle, k: 0 | 1, a: Army) {
  const s = b.sides[k];
  s.armies.push(a.id);
  // effets de position au moment de l'entrée (montagne, gué), gardés pour toute la bataille
  const mods = positionMods(world.terrain, a.x, a.y);
  s.mult[a.id] = positionMult(1, mods);
  s.mods[a.id] = mods.map((q) => q.kind);
  s.engaged += a.count;
  a.battle = b.id;
  a.lossAcc = 0;
}

function createBattle(world: World, x: number, y: number, o0: PlayerId, o1: PlayerId): Battle {
  const b: Battle = { id: world.nextId++, x, y, sides: [newSide(o0), newSide(o1)], rate: 0, start: world.tick };
  world.battles.set(b.id, b);
  return b;
}

/** Camp de la bataille où se range cette armée : celui de ses alliés, sinon l'opposé de `foe`. */
function sideFor(world: World, b: Battle, a: Army, foe: Army | null): 0 | 1 | null {
  if (allied(world, b.sides[0].owner, a.owner)) return 0;
  if (allied(world, b.sides[1].owner, a.owner)) return 1;
  if (!foe) return null;
  return b.sides[0].armies.includes(foe.id) ? 1 : 0;
}

/** Une armée rejoint le camp `k` d'une bataille. */
export function joinBattle(world: World, bt: Battle, k: 0 | 1, a: Army) {
  if (a.battle !== null) return;
  addArmy(world, bt, k, a);
  resetRate(world, bt);
}

/** Les forces d'une bataille ont changé (renfort entré dans la garnison) : le rythme des pertes est recalculé. */
export const refreshBattle = (world: World, bt: Battle) => resetRate(world, bt);

/** Deux armées ennemies au contact : bataille nouvelle, ou l'une rejoint celle de l'autre. */
export function engage(world: World, a: Army, b: Army) {
  if (a.battle !== null && b.battle !== null) return; // déjà engagées (même bataille, ou deux batailles distinctes)
  if (world.tick < a.retreatUntil || world.tick < b.retreatUntil) return; // retraite en cours : on la laisse filer
  if (a.battle === null && b.battle === null) {
    const bt = createBattle(world, (a.x + b.x) / 2, (a.y + b.y) / 2, a.owner, b.owner);
    addArmy(world, bt, 0, a);
    addArmy(world, bt, 1, b);
    resetRate(world, bt);
    return;
  }
  const [free, busy] = a.battle === null ? [a, b] : [b, a];
  const bt = world.battles.get(busy.battle!);
  if (!bt) { busy.battle = null; return; }
  const k = sideFor(world, bt, free, busy);
  if (k === null) return;
  addArmy(world, bt, k, free);
  resetRate(world, bt);
}

/** Renfort : une armée alliée touche une armée engagée et rejoint son camp. */
export function reinforce(world: World, free: Army, busy: Army) {
  const bt = busy.battle !== null ? world.battles.get(busy.battle) : undefined;
  if (!bt || free.battle !== null) return;
  const k = sideFor(world, bt, free, null);
  if (k === null) return;
  addArmy(world, bt, k, free);
  resetRate(world, bt);
}

/** Une armée assiège un bâtiment dont la garnison résiste : elle rejoint (ou ouvre) la bataille contre cette garnison. */
export function engageGarrison(world: World, a: Army, g: Building) {
  if (a.battle !== null) return;
  for (const bt of world.battles.values()) {
    const k: 0 | 1 | null = bt.sides[0].garrison === g.id ? 0 : bt.sides[1].garrison === g.id ? 1 : null;
    if (k === null) continue;
    const side = k === 0 ? 1 : 0;
    if (allied(world, bt.sides[k].owner, a.owner)) return;
    addArmy(world, bt, side, a);
    resetRate(world, bt);
    return;
  }
  const bt = createBattle(world, g.x, g.y, a.owner, g.owner);
  addArmy(world, bt, 0, a);
  bt.sides[1].garrison = g.id;
  bt.sides[1].engaged = Math.floor(g.garrison);
  resetRate(world, bt);
}

/** Retraite d'une armée engagée : elle quitte la bataille en perdant une part de ses soldats. */
export function retreat(world: World, a: Army) {
  const bt = a.battle !== null ? world.battles.get(a.battle) : undefined;
  a.battle = null;
  a.retreatUntil = world.tick + Math.round(CONFIG.battle.retreatGrace * CONFIG.tickRate);
  if (!bt) return;
  const k = bt.sides[0].armies.includes(a.id) ? 0 : 1;
  const s = bt.sides[k];
  s.armies = s.armies.filter((id) => id !== a.id);
  const lost = Math.min(a.count, Math.ceil(a.count * CONFIG.battle.retreatLoss));
  setCount(a, a.count - lost);
  creditKills(world, bt.sides[k === 0 ? 1 : 0].owner, lost);
  resetRate(world, bt);
}

function endBattle(world: World, bt: Battle) {
  world.battles.delete(bt.id);
  world.stats.battles++;
  world.stats.battleTicks += world.tick - bt.start;
  const left = [0, 1].map((k) => {
    const s = bt.sides[k];
    let n = 0;
    for (const a of armiesOf(world, s)) { a.battle = null; n += a.count; }
    for (const id of s.armies) { const a = world.armies.get(id); if (a) a.battle = null; }
    const g = garrisonOf(world, s);
    if (g) n += Math.floor(g.garrison);
    return n;
  });
  const winner = left[0] > 0 && left[1] <= 0 ? bt.sides[0].owner : left[1] > 0 && left[0] <= 0 ? bt.sides[1].owner : null;
  world.events.push({
    e: 'combat', x: bt.x, y: bt.y,
    a: { owner: bt.sides[0].owner, count: bt.sides[0].engaged },
    b: { owner: bt.sides[1].owner, count: bt.sides[1].engaged },
    winner, left: left[0] + left[1],
  });
  settleLieuBattle(world, bt);
}

/**
 * Rework « routes » (le nombre compte, Paul 2026-12-15) : hommes au contact d'un camp de `n` hommes contre `foe` :
 * `combat.front`, et le plus nombreux déborde, min(n, front × (n / foe) ^ `flank`). Devant un fort ou un château
 * (`siege`), les murs empêchent d'encercler : `combat.siegeFront` au plus de chaque côté, le surnombre attend au pied
 * des murs et remplace les morts.
 */
export function contactMen(n: number, foe: number, siege = false): number {
  const C = CONFIG.routes.combat;
  if (n <= 0) return 0;
  if (siege) return Math.min(n, C.siegeFront);
  return Math.min(n, C.front * Math.pow(Math.max(1, n / Math.max(1, foe)), C.flank));
}

/** Bataille devant un fort ou un château : l'un des camps défend une garnison (rework « routes », assaut à front fixe). */
const isSiege = (b: Battle) => b.sides[0].garrison !== null || b.sides[1].garrison !== null;

/** Hommes au contact d'un camp (`contactMen`, garnison comprise). */
function roomOf(world: World, b: Battle, k: 0 | 1): number {
  return contactMen(sideEff(world, b, k).count, sideEff(world, b, k === 0 ? 1 : 0).count, isSiege(b));
}

/**
 * Rework « routes » (étape 2, docs/rework-routes.md §4) : force d'un camp au front. Seuls `contactMen` hommes
 * combattent à la fois, la garnison d'abord (× `garrisonMult`), puis les armées (× le terrain où elles sont entrées).
 */
function frontPower(world: World, b: Battle, k: 0 | 1): number {
  const s = b.sides[k];
  let room = roomOf(world, b, k), p = 0;
  const g = garrisonOf(world, s);
  if (g && g.garrison >= 1) { const n = Math.min(room, g.garrison); p += n * garrisonBonus(g.garrison, lieuCap(g)); room -= n; }
  for (const a of armiesOf(world, s)) {
    if (room <= 0) break;
    const n = Math.min(room, a.count);
    p += n * (s.mult[a.id] ?? 1);
    room -= n;
  }
  return p;
}

/** Hommes d'un camp au contact (`contactMen`, garnison comprise ; mesures, duels, rendu). */
export const frontMen = (world: World, b: Battle, k: 0 | 1): number => roomOf(world, b, k);

export function stepBattles(world: World, dt: number) {
  const roads = onRoads(world);
  for (const bt of [...world.battles.values()]) {
    // ménage : armées mortes, garnison perdue ou passée dans l'autre camp
    for (const k of [0, 1] as const) {
      const s = bt.sides[k];
      s.armies = s.armies.filter((id) => { const a = world.armies.get(id); return !!a && !a.dead && a.count > 0; });
      const g = garrisonOf(world, s);
      if (s.garrison !== null && (!g || !allied(world, g.owner, s.owner))) s.garrison = null;
    }
    if (allied(world, bt.sides[0].owner, bt.sides[1].owner)) { endBattle(world, bt); continue; }
    const e = [sideEff(world, bt, 0), sideEff(world, bt, 1)];
    if (e[0].count < 1 || e[1].count < 1 || bt.rate <= 0) { endBattle(world, bt); continue; }
    // rework « routes » : chaque camp tue `kill` homme par seconde et par homme au front (`frontPower`)
    const dealt = roads ? [frontPower(world, bt, 0), frontPower(world, bt, 1)].map((p) => p * CONFIG.routes.combat.kill * dt) : null;
    for (const k of [0, 1] as const) {
      const s = bt.sides[k], foeSide = bt.sides[k === 0 ? 1 : 0], foe = foeSide.owner;
      // chaque soldat d'un camp perd la même part : pertes = rythme × dt × effectif / force du camp (routes : les
      // pertes infligées par l'autre camp, partagées entre tous ses hommes)
      const perSoldier = dealt ? Math.min(1, dealt[k === 0 ? 1 : 0] / e[k].count) : Math.min(1, (bt.rate * dt) / e[k].eff);
      for (const a of armiesOf(world, s)) {
        a.lossAcc += a.count * perSoldier;
        let n = 0;
        if (dealt && CONFIG.routes.combat.randomLoss) {
          // rework « routes » : chaque mort tombe quand les pertes dues atteignent un seuil tiré au sort entre 0 et 1
          // (même rythme moyen ; deux camps égaux ne s'annulent plus exactement)
          a.lossAt ??= world.rng.next();
          while (a.lossAcc >= a.lossAt && n < a.count) { n++; a.lossAcc -= 1; a.lossAt = world.rng.next(); }
        } else {
          n = Math.min(a.count, Math.floor(a.lossAcc + 1e-9));
          a.lossAcc -= n;
        }
        if (n > 0) { setCount(a, a.count - n); creditKills(world, foe, n); foeSide.killed += n; }
      }
      const g = garrisonOf(world, s);
      if (g && g.garrison >= 1) {
        const loss = Math.min(g.garrison, g.garrison * perSoldier);
        g.garrison -= loss;
        s.garrisonAcc += loss;
        const n = Math.floor(s.garrisonAcc + 1e-9);
        if (n > 0) { s.garrisonAcc -= n; creditKills(world, foe, n); foeSide.killed += n; }
        if (g.garrison < 1 - 1e-6) g.garrison = 0;
      }
    }
    const after = [sideEff(world, bt, 0), sideEff(world, bt, 1)];
    if (after[0].count < 1 || after[1].count < 1) endBattle(world, bt);
  }
}

/** L'armée est-elle engagée (immobilisée) ? */
export const engaged = (a: Army) => a.battle !== null;
