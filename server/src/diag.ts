// Diagnostic chiffré d'une partie sans affichage (une graine), résultat en JSON :
//   npm run diag -- seed=1 [bots=49] [minutes=25] [out=logs/diag/1.json]
// Mesures par tranche de 2 minutes : royaumes, attaques de châteaux et leur issue, chutes,
// vassalisations, rébellions, éliminations, armées vs défense effective des châteaux, revenus,
// et pour les bots les raisons qui bloquent leurs attaques. Agrégation : src/diagReport.ts.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import {
  BotRunner, CONFIG, Match, StrategicBot, allied, armySpeed, botSpecs, defenseMult, garrisonDefense, generateTerrain,
  incomeBreakdowns, kingdomOf, makeBots, type Personality,
} from '@tdr/shared';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=')));
const n = Number(args.bots ?? 49), seed = Number(args.seed ?? 1), maxMin = Number(args.minutes ?? 31);
const outPath = resolve(process.env.INIT_CWD ?? process.cwd(), args.out ?? `logs/diag/${seed}.json`);
const BUCKET = 2;

const terrain = generateTerrain(seed);
const specs = botSpecs(n, seed);
const match = new Match(seed, specs, terrain);
const bots = makeBots(specs, terrain, seed);
const runner = new BotRunner(match, bots);
const w = match.world;
const pers = new Map(specs.map((s) => [s.id, s.personality as Personality]));
const playMin = () => (w.tick - w.placementEnds) / CONFIG.tickRate / 60;

interface Attack {
  army: number; owner: string; pers: Personality; target: number; targetOwner: string; level: number;
  start: number; count: number; outcome: string | null; end: number | null;
  /** Relance d'une attaque du même joueur sur la même cible lancée moins d'une minute avant. */
  relaunch: boolean; lastGarrison: number; deathDist: number | null; startDist: number;
  /** Compagnie de mercenaires. */
  merc: boolean;
  /** Effectif au tick précédent (avant le premier choc du siège). */
  lastCount: number;
  /** À l'arrivée : garnison × bonus défensif, et effectif de l'attaquant. */
  arrival: { garrison: number; mult: number; count: number } | null;
}
interface Bucket {
  from: number; alive: number; kingdoms: number;
  falls: number; vassalised: number; rebellions: number; eliminations: number;
  attacks: number; success: number; outcomes: Record<string, number>;
  armyAvg: number; armyMax: number; soldiersPerPlayerAvg: number;
  defense: { level: number; n: number; garrisonAvg: number; multAvg: number; effAvg: number; hpAvg: number }[];
  grossIncomeAvg: number; netIncomeAvg: number; upkeepAvg: number; sustainable: number;
  /** % des bots (en vie) d'une personnalité qui n'ont lancé aucune attaque de château pendant la tranche. */
  idle: Record<string, { bots: number; noAttack: number }>;
}

const attacks = new Map<number, Attack>();
const done: Attack[] = [];
const buckets: Bucket[] = [];
let cur = { falls: 0, vassalised: 0, rebellions: 0, eliminations: 0 };
let firstFall: number | null = null;
const diplo = { fealties: 0, fealtyOffers: 0, cascades: 0, cascadeVassals: 0, mercsBought: 0, mercSoldiers: 0, fires: 0, marches: 0, vassalAlerts: 0, coalitions: 0, coalitionMin: [] as number[], pacts: 0, pactOffers: 0, fealtyToLeader: 0, fealtyDuringCoalition: 0 };
const kingdomsAt: Record<number, number> = {};
let crownChanges = 0, crownMax = 0, crownStart: number | null = null;
const launchedBy = new Set<string>();
const lastLaunch = new Map<string, number>();
const lastPos = new Map<number, { x: number; y: number }>();

function closeAttack(a: Attack, outcome: string) {
  a.outcome = outcome;
  a.end = playMin();
  attacks.delete(a.army);
  done.push(a);
}

function trackAttacks() {
  for (const a of w.armies.values()) {
    if (a.dead || a.target?.t !== 'building') continue;
    const b = w.buildings.get(a.target.id);
    if (!b || b.kind !== 'castle' || allied(w, a.owner, b.owner)) continue;
    const known = attacks.get(a.id);
    if (known && known.target === b.id) continue;
    if (known) closeAttack(known, 'cible_changee');
    if (known) launchedBy.add(a.owner);
    const key = `${a.owner}>${b.id}`, prev = lastLaunch.get(key);
    lastLaunch.set(key, playMin());
    attacks.set(a.id, {
      army: a.id, owner: a.owner, pers: pers.get(a.owner)!, target: b.id, targetOwner: b.owner, level: b.level,
      start: playMin(), count: a.count, outcome: null, end: null, arrival: null,
      merc: a.mercUntil !== null, lastCount: a.count, relaunch: prev !== undefined && playMin() - prev < 1, lastGarrison: b.garrison, deathDist: null, startDist: Math.hypot(a.x - b.x, a.y - b.y),
    });
    launchedBy.add(a.owner);
  }
  for (const at of [...attacks.values()]) {
    const a = w.armies.get(at.army);
    const b = w.buildings.get(at.target);
    if (a && a.sieging === at.target && !at.arrival && b) {
      at.arrival = { garrison: at.lastGarrison, mult: defenseMult(w, b.owner, b.x, b.y, garrisonDefense(b)), count: at.lastCount };
    }
    if (a && !at.arrival) at.lastCount = a.count;
    if (b && !at.arrival) at.lastGarrison = b.garrison;
    if (a && !a.dead) lastPos.set(at.army, { x: a.x, y: a.y });
    if (!a || a.dead) {
      const pos = lastPos.get(at.army);
      if (pos && b) at.deathDist = Math.hypot(pos.x - b.x, pos.y - b.y);
      closeAttack(at, at.arrival ? 'battue_au_siege' : at.deathDist !== null && at.deathDist < 100 ? 'battue_au_siege' : at.deathDist !== null && at.deathDist < 450 ? 'interceptee_devant_la_cible' : 'detruite_en_route');
      continue;
    }
    if (!b || b.kind !== 'castle') { closeAttack(at, 'pris_par_un_autre'); continue; }
    if (allied(w, a.owner, b.owner)) { closeAttack(at, 'cible_devenue_alliee'); continue; }
    if (a.target?.t !== 'building' || a.target.id !== at.target) {
      const t = a.target?.t === 'building' ? w.buildings.get(a.target.id) : null;
      closeAttack(at, t && allied(w, t.owner, a.owner) ? 'rappel_maison' : a.target === null ? 'arret' : 'cible_changee');
      continue;
    }
  }
}

function snapshotBucket(from: number) {
  const alive = [...w.players.values()].filter((p) => p.alive);
  const kingdoms = new Set(alive.map((p) => kingdomOf(w, p.id))).size;
  const armies = [...w.armies.values()].filter((a) => !a.dead);
  const soldiers = new Map<string, number>();
  for (const a of armies) soldiers.set(a.owner, (soldiers.get(a.owner) ?? 0) + a.count);
  for (const b of w.buildings.values()) if (b.garrison > 0) soldiers.set(b.owner, (soldiers.get(b.owner) ?? 0) + b.garrison);
  const lv = [0, 1, 2].map((level) => {
    const cs = [...w.buildings.values()].filter((b) => b.kind === 'castle' && b.level === level);
    const mults = cs.map((b) => defenseMult(w, b.owner, b.x, b.y, garrisonDefense(b)));
    const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);
    return {
      level: level + 1, n: cs.length, garrisonAvg: avg(cs.map((b) => b.garrison)), multAvg: avg(mults),
      effAvg: avg(cs.map((b, i) => b.garrison * mults[i])), hpAvg: avg(cs.map((b) => b.hp)),
    };
  });
  const inc = incomeBreakdowns(w);
  let gross = 0, net = 0, upkeep = 0;
  for (const p of alive) {
    const i = inc.get(p.id)!;
    gross += i.castle + i.fields + i.holdings + i.tributeIn - i.tributeOut;
    net += i.net;
    upkeep += i.upkeep;
  }
  const na = Math.max(1, alive.length);
  const outs = done.filter((a) => a.end !== null && a.end >= from && a.end < from + BUCKET);
  const outcomes: Record<string, number> = {};
  for (const a of outs) outcomes[a.outcome!] = (outcomes[a.outcome!] ?? 0) + 1;
  const idle: Bucket['idle'] = {};
  for (const p of alive) {
    const k = pers.get(p.id)!;
    idle[k] ??= { bots: 0, noAttack: 0 };
    idle[k].bots++;
    if (!launchedBy.has(p.id)) idle[k].noAttack++;
  }
  launchedBy.clear();
  buckets.push({
    from, alive: alive.length, kingdoms, ...cur,
    attacks: done.concat([...attacks.values()]).filter((a) => a.start >= from && a.start < from + BUCKET).length,
    success: outcomes.succes ?? 0, outcomes,
    armyAvg: armies.length ? armies.reduce((s, a) => s + a.count, 0) / armies.length : 0,
    armyMax: Math.max(0, ...armies.map((a) => a.count)),
    soldiersPerPlayerAvg: [...soldiers.entries()].filter(([id]) => w.players.get(id)?.alive).reduce((s, [, c]) => s + c, 0) / na,
    defense: lv, grossIncomeAvg: gross / na, netIncomeAvg: net / na, upkeepAvg: upkeep / na,
    sustainable: gross / na / CONFIG.economy.upkeepPerSoldier, idle,
  });
  cur = { falls: 0, vassalised: 0, rebellions: 0, eliminations: 0 };
}

const t0 = Date.now();
const maxTicks = maxMin * 60 * CONFIG.tickRate + w.placementEnds;
const bucketTicks = BUCKET * 60 * CONFIG.tickRate;
let endMin: number | null = null;
while (w.tick < maxTicks) {
  runner.tick();
  match.step();
  if (w.tick < w.placementEnds) continue;
  for (const e of w.events) {
    if (e.e === 'conquered') {
      cur.falls++;
      firstFall ??= playMin();
      if (w.players.get(e.loser)?.alive) cur.vassalised++;
      if (e.vassals.length > 0) { diplo.cascades++; diplo.cascadeVassals += e.vassals.length; }
      // l'attaque qui a fait tomber le château (même position, même camp)
      for (const at of [...attacks.values()]) {
        const b = w.buildings.get(at.target);
        if (b && Math.hypot(b.x - e.x, b.y - e.y) < 5 && kingdomOf(w, at.owner) === kingdomOf(w, e.by)) closeAttack(at, 'succes');
      }
    } else if (e.e === 'rebellion') cur.rebellions++;
    else if (e.e === 'crown') { crownChanges++; if (crownStart !== null) crownMax = Math.max(crownMax, playMin() - crownStart); crownStart = e.kingdom ? playMin() : null; }
    else if (e.e === 'eliminated') cur.eliminations++;
    else if (e.e === 'fealty') { diplo.fealties++; if (w.coalition.leader !== null) { diplo.fealtyDuringCoalition++; if (e.lord === w.coalition.leader) diplo.fealtyToLeader++; } }
    else if (e.e === 'coalition') { if (e.on) { diplo.coalitions++; diplo.coalitionMin.push(Math.round(playMin() * 10) / 10); } }
    else if (e.e === 'pact') diplo.pacts++;
    else if (e.e === 'pactOffer') diplo.pactOffers++;
    else if (e.e === 'fealtyOffer') diplo.fealtyOffers++;
    else if (e.e === 'mercs') { diplo.mercsBought++; diplo.mercSoldiers += e.count; }
    else if (e.e === 'fire') diplo.fires++;
    else if (e.e === 'march') diplo.marches++;
    else if (e.e === 'vassalAttacked') diplo.vassalAlerts++;
  }
  trackAttacks();
  const t = w.tick - w.placementEnds;
  if (t > 0 && t % (5 * 60 * CONFIG.tickRate) === 0) kingdomsAt[t / (60 * CONFIG.tickRate)] = new Set([...w.players.values()].filter((p) => p.alive).map((p) => kingdomOf(w, p.id))).size;
  if (t > 0 && t % bucketTicks === 0) snapshotBucket(t / bucketTicks * BUCKET - BUCKET);
  if (w.phase === 'over') { endMin = playMin(); break; }
}
for (const a of [...attacks.values()]) closeAttack(a, 'en_cours');

// temps de traversée d'une demi-carte selon l'effectif (chemins réels, terrain et routes compris)
const half = terrain.size / 2;
const travel: Record<number, number[]> = {};
for (let i = 0; i < 12; i++) {
  const a = (i / 12) * Math.PI * 2;
  const from = { x: terrain.size / 2 + Math.cos(a) * half / 2, y: terrain.size / 2 + Math.sin(a) * half / 2 };
  const to = { x: terrain.size / 2 - Math.cos(a) * half / 2, y: terrain.size / 2 - Math.sin(a) * half / 2 };
  const path = w.nav.findPath(from, to);
  if (!path) continue;
  for (const count of [10, 25, 50, 100, 200, 400]) {
    let t = 0, px = from.x, py = from.y;
    for (const q of path) {
      const d = Math.hypot(q.x - px, q.y - py), steps = Math.max(1, Math.ceil(d / 10));
      for (let s = 0; s < steps; s++) {
        const x = px + ((q.x - px) * (s + 0.5)) / steps, y = py + ((q.y - py) * (s + 0.5)) / steps;
        t += d / steps / armySpeed(w, x, y, count);
      }
      px = q.x; py = q.y;
    }
    (travel[count] ??= []).push(t);
  }
}

const decisions: Record<string, Record<string, number>> = {};
const needRatios: Record<string, number[]> = {};
bots.forEach((b) => {
  if (!(b instanceof StrategicBot)) return;
  const d = (decisions[b.personality] ??= {});
  for (const [k, v] of Object.entries(b.decisions)) d[k] = (d[k] ?? 0) + v;
  (needRatios[b.personality] ??= []).push(...b.needRatios);
});

const result = {
  diplo, fireStats: w.stats,
  kingdomsAt,
  seed, bots: n, endMin, crown: { changes: crownChanges, maxHeldSec: Math.round(Math.max(crownMax, crownStart !== null ? playMin() - crownStart : 0) * 60) }, over: w.phase === 'over', winners: w.winners, firstFall, buckets, travel, decisions,
  needRatios: Object.fromEntries(Object.entries(needRatios).map(([k, v]) => {
    const s = [...v].sort((a, b) => a - b);
    return [k, { n: s.length, median: s[Math.floor(s.length / 2)] ?? 0, p25: s[Math.floor(s.length / 4)] ?? 0 }];
  })),
  attacks: done.map((a) => ({ ...a, army: undefined })),
  winnerPersonalities: (w.winners ?? []).map((id) => pers.get(id)),
  finalKingdoms: [...new Set([...w.players.values()].filter((p) => p.alive).map((p) => kingdomOf(w, p.id)))].map((k) => ({
    lord: k, pers: pers.get(k), members: [...w.players.values()].filter((p) => p.alive && kingdomOf(w, p.id) === k).length,
  })),
  victory: w.victory,
  computeSec: (Date.now() - t0) / 1000,
};
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, JSON.stringify(result));
console.log(`graine ${seed} : ${result.over ? `finie à ${endMin?.toFixed(1)} min` : 'non finie'}, ${buckets.at(-1)?.kingdoms} royaumes, ${result.computeSec.toFixed(0)} s`);
