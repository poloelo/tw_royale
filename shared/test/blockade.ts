// Banc de scénarios « blocage de la guerre » (étape 4 du lot 1) : un attaquant A piloté à la main envoie toute sa
// réserve sur un château (ou un village) de B, défendu par un bot Normal. On relève l'issue, la durée, les pertes,
// les soldats tués par le tir du château et d'où vient la défense. Aucune règle n'est changée ici.
import { BotRunner, CONFIG, Match, StrategicBot, createBuilding, type Personality } from '../src';
import { flatTerrain } from './helpers';

export interface BlockadeOpts {
  /** Réserves au moment de l'envoi. */
  reserveA: number;
  reserveB: number;
  /** Cible : le château de B, ou un de ses villages (entre les deux châteaux). */
  target?: 'castle' | 'village';
  /** B a un second château (au sud du premier, plus loin de A). */
  secondCastle?: boolean;
  /** Personnalité du bot B (Tortue : pas de contre-attaque pendant le scénario, voir le rapport). */
  personality?: Personality;
  /** Minute de jeu au début du scénario. */
  minute?: number;
  /** Durée maximale suivie (s). */
  seconds?: number;
  /** Après une prise, suivre encore N s (0 : s'arrêter à la prise). */
  afterSeconds?: number;
}

export interface BlockadeResult {
  /** 'pris' : la cible tombe ; 'tenu' : l'attaque est détruite ou le siège retombe sans assiégeant. */
  outcome: 'pris' | 'tenu' | 'en_cours';
  /** Secondes entre l'envoi et l'issue. */
  seconds: number;
  sentA: number;
  lossesA: number;
  lossesB: number;
  /** Soldats de A tués par le tir des châteaux de B. */
  castleKills: number;
  /** Soldats levés par B (depuis sa réserve), en tout et depuis le château attaqué (ou le plus proche du village). */
  leviedB: number;
  leviedNear: number;
  /** Nombre de levées de B et d'où elles partent (id de château → soldats). */
  levies: { castle: string; count: number; at: number }[];
  /** Première réaction de B (s après l'envoi), null s'il n'a rien envoyé. */
  reactionSec: number | null;
  /** Ce qui reste à la fin. */
  leftA: number;
  reserveBEnd: number;
  /** Cible prise : la situation `afterSeconds` plus tard (B la reprend-il ? l'armée de A survit-elle ?). */
  after: { owner: string; leftA: number; lossesA: number; lossesB: number } | null;
}

export const POS = { a: { x: 800, y: 1500 }, b: { x: 2000, y: 1500 }, b2: { x: 2000, y: 2400 }, village: { x: 1550, y: 1500 } };

export function blockade(o: BlockadeOpts): BlockadeResult {
  const t = flatTerrain();
  const personality = o.personality ?? 'tortue';
  const spots = [POS.a, POS.b];
  const m = new Match(11, [{ id: 'A', name: 'A', isBot: false }, { id: 'B', name: 'B', isBot: true, personality }], t, { neutrals: false, spots });
  const w = m.world;
  w.resources = [];
  m.queueCommand('A', { t: 'placeCastle', x: POS.a.x, y: POS.a.y });
  m.queueCommand('B', { t: 'placeCastle', x: POS.b.x, y: POS.b.y });
  m.step();
  w.tick = w.placementEnds - 1;
  m.step();
  w.truceEnds = 0;
  w.castleTruceEnds = 0;
  w.tick = w.placementEnds + Math.round((o.minute ?? 3) * 60 * CONFIG.tickRate);
  const castleB = w.buildings.get(w.players.get('B')!.castleId!)!;
  const castleA = w.buildings.get(w.players.get('A')!.castleId!)!;
  const second = o.secondCastle ? createBuilding(w, 'B', 'castle', POS.b2.x, POS.b2.y) : null;
  const village = o.target === 'village' ? createBuilding(w, 'B', 'village', POS.village.x, POS.village.y) : null;
  // peu d'or : ni amélioration de château ni village pendant le scénario (sinon le plafond de B monte et sa réserve produit)
  for (const p of w.players.values()) p.gold = 100;
  const A = w.players.get('A')!, B = w.players.get('B')!;
  const bot = new StrategicBot('B', t, 5, personality, 'normal');
  const runner = new BotRunner(m, [bot]);
  // le bot vit 20 s avant l'attaque (premières décisions, éclaireur éventuel), réserves fixées au moment de l'envoi
  for (let i = 0; i < 20 * CONFIG.tickRate; i++) { runner.tick(); m.step(); }
  A.reserve = o.reserveA; B.reserve = o.reserveB;
  const target = village ?? castleB;
  const killsA0 = A.stats.soldiersKilled, killsB0 = B.stats.soldiersKilled;
  m.queueCommand('A', { t: 'send', from: castleA.id, count: o.reserveA, x: target.x, y: target.y, target: { t: 'building', id: target.id } });
  const t0 = w.tick;
  const res: BlockadeResult = { outcome: 'en_cours', seconds: 0, sentA: 0, lossesA: 0, lossesB: 0, castleKills: 0, leviedB: 0, leviedNear: 0, levies: [], reactionSec: null, leftA: 0, reserveBEnd: 0, after: null };
  const near = castleB; // château le plus proche de la cible (le village est entre les deux châteaux)
  const maxTicks = (o.seconds ?? 240) * CONFIG.tickRate;
  let arrived = false;
  while (w.tick - t0 < maxTicks) {
    runner.tick(); m.step();
    const sec = (w.tick - t0) / CONFIG.tickRate;
    for (const e of w.events) {
      if (e.e === 'levied' && e.owner === 'A') res.sentA += e.count;
      if (e.e === 'levied' && e.owner === 'B') {
        const from = Math.hypot(e.x - castleB.x, e.y - castleB.y) < 1 ? 'château attaqué' : second && Math.hypot(e.x - second.x, e.y - second.y) < 1 ? 'second château' : '?';
        res.levies.push({ castle: from, count: e.count, at: sec });
        res.leviedB += e.count;
        if (Math.hypot(e.x - near.x, e.y - near.y) < 1) res.leviedNear += e.count;
        res.reactionSec ??= sec;
      }
      if (e.e === 'shot' && e.owner === 'B') res.castleKills++;
    }
    const armiesA = [...w.armies.values()].filter((a) => a.owner === 'A' && !a.dead);
    res.leftA = armiesA.reduce((s, a) => s + a.count, 0);
    if (armiesA.some((a) => a.sieging === target.id)) arrived = true;
    if (target.owner === 'A' || !w.buildings.has(target.id)) { res.outcome = 'pris'; res.seconds = sec; break; }
    if (res.sentA > 0 && res.leftA === 0) { res.outcome = 'tenu'; res.seconds = sec; break; }
    if (arrived && !target.siege && armiesA.every((a) => a.sieging !== target.id)) { res.outcome = 'tenu'; res.seconds = sec; break; }
  }
  if (res.outcome === 'en_cours') res.seconds = (w.tick - t0) / CONFIG.tickRate;
  res.lossesA = B.stats.soldiersKilled - killsB0;
  res.lossesB = A.stats.soldiersKilled - killsA0;
  res.reserveBEnd = Math.round(B.reserve);
  if (res.outcome === 'pris' && o.afterSeconds) {
    for (let i = 0; i < o.afterSeconds * CONFIG.tickRate; i++) {
      runner.tick(); m.step();
      for (const e of w.events) if (e.e === 'levied' && e.owner === 'B') res.levies.push({ castle: 'après la prise', count: e.count, at: (w.tick - t0) / CONFIG.tickRate });
    }
    res.after = {
      owner: w.buildings.get(target.id)?.owner ?? 'détruit',
      leftA: [...w.armies.values()].filter((a) => a.owner === 'A' && !a.dead).reduce((s, a) => s + a.count, 0),
      lossesA: B.stats.soldiersKilled - killsB0, lossesB: A.stats.soldiersKilled - killsA0,
    };
  }
  return res;
}
