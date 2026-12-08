// Partie sans affichage entre bots :
//   npm run sim -- [bots=14] [seed=1] [map=random] [size=] [difficulty=normal] [minutes=60] [log=logs/partie.jsonl] [cmds=1] [every=30]
// La partie est montée comme depuis le menu (createGame) : mêmes valeurs que les options d'URL ?map, ?size, ?difficulty ;
// sans `size`, taille équilibrée pour le nombre de joueurs ; « random » : type tiré de la graine.
// En fin de partie, le relevé de contrôle (control.ts) : chutes, éliminations, sièges, villes prises, tableau par minute.
// `log` écrit un journal JSON Lines (une ligne = un objet) : début de partie, événements, instantanés
// réguliers de chaque joueur, et avec `cmds=1` chaque commande des bots (et ses refus).
import { createWriteStream, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { CONFIG, PERSONALITY_NAMES, createGame, gameOptionsFromArgs, incomeBreakdowns, type Personality, campOf } from '@tdr/shared';
import { Control } from './control';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=')));
const opts = gameOptionsFromArgs(args);
const seed = opts.seed, n = opts.bots, maxMin = Number(args.minutes ?? 60);

const t0 = Date.now();
const game = createGame(opts);
const { match, runner, specs } = game;
const w = match.world;
const control = new Control(game);

// ---- journal --------------------------------------------------------------
const logPath = args.log ? resolve(process.env.INIT_CWD ?? process.cwd(), args.log) : null;
if (logPath) mkdirSync(dirname(logPath), { recursive: true });
const out = logPath ? createWriteStream(logPath) : null;
const r2 = (v: number) => Math.round(v * 100) / 100;
const nowMin = () => r2((w.tick - w.placementEnds) / CONFIG.tickRate / 60);
const log = (type: string, data: object) => out?.write(JSON.stringify({ t: w.tick, min: nowMin(), type, ...data }) + '\n');
const logCmds = args.cmds === '1';
const snapEvery = Math.round(Number(args.every ?? 30) * CONFIG.tickRate);
if (logCmds) runner.onCommand = (bot, cmd) => log('cmd', { bot, cmd });

function snapshot() {
  const inc = incomeBreakdowns(w);
  for (const p of w.players.values()) {
    if (!p.alive && p.eliminatedTick !== null && p.eliminatedTick < w.tick - snapEvery) continue;
    const counts: Record<string, number> = {};
    let garrison = 0, army = 0, armies = 0, castleLevel = null as number | null;
    for (const b of w.buildings.values()) {
      if (b.owner !== p.id) continue;
      counts[b.kind] = (counts[b.kind] ?? 0) + 1;
      garrison += Math.floor(b.garrison);
      if (b.id === p.castleId) castleLevel = b.level + 1;
    }
    for (const a of w.armies.values()) if (a.owner === p.id && !a.dead) { army += a.count; armies++; }
    const i = inc.get(p.id)!;
    log('snap', {
      player: p.id, name: p.name, personality: p.personality, alive: p.alive, allies: [...p.allies], reserve: Math.round(p.reserve),
      gold: Math.round(p.gold), net: r2(i.net), income: { castle: r2(i.castle), fields: r2(i.fields), holdings: r2(i.holdings) },
      castleLevel, garrison, army, armies, buildings: counts,
      produced: p.stats.soldiersProduced, killed: p.stats.soldiersKilled, castlesTaken: p.stats.castlesTaken, goldEarned: Math.round(p.stats.goldEarned),
    });
  }
}

log('start', { seed, bots: n, map: game.map, size: CONFIG.world.size, difficulty: opts.difficulty, config: CONFIG, players: specs.map((s) => ({ id: s.id, name: s.name, personality: s.personality })) });
const pers = new Map(specs.map((s) => [s.id, s.personality]));
const label = (id: string) => `${w.players.get(id)?.name} (${PERSONALITY_NAMES[pers.get(id) as Personality]})`;
const min = (tick: number) => (tick / CONFIG.tickRate / 60).toFixed(1);

let firstFall: string | null = null;
let lastReport = 0;
const maxTicks = maxMin * 60 * CONFIG.tickRate + w.placementEnds;
while (w.phase !== 'over' && w.tick < maxTicks) {
  const ta = performance.now();
  runner.tick();
  const tb = performance.now();
  match.step();
  control.tick(tb - ta, performance.now() - tb);
  if (w.tick === w.placementEnds) {
    for (const p of w.players.values()) log('castle', { player: p.id, x: Math.round(p.stats.castleSpot?.x ?? -1), y: Math.round(p.stats.castleSpot?.y ?? -1) });
  }
  if (out && w.tick >= w.placementEnds && (w.tick - w.placementEnds) % snapEvery === 0) snapshot();
  for (const e of w.events) {
    if (e.e === 'shot') continue;
    if (e.e === 'error') { if (logCmds) log('refused', { bot: e.player, msg: e.msg }); continue; }
    if (out) log('event', e);
    if (e.e === 'castleFell' && !firstFall) firstFall = `min ${min(w.tick - w.placementEnds)} : château de ${label(e.owner)} détruit par ${label(e.by)}`;
  }
  if (w.tick - lastReport >= 5 * 60 * CONFIG.tickRate) {
    lastReport = w.tick;
    const alive = [...w.players.values()].filter((p) => p.alive);
    const kingdoms = new Set(alive.map((p) => campOf(w, p.id))).size;
    console.log(`min ${min(w.tick - w.placementEnds)} — ${alive.length} en vie, ${kingdoms} royaumes, ${w.armies.size} armées`);
  }
}

const playMin = min(w.tick - w.placementEnds);
console.log('\n=== Relevé de contrôle ===');
console.log(control.report());
console.log('\n=== Résultat ===');
console.log(`Durée : ${playMin} min de jeu (${((Date.now() - t0) / 1000).toFixed(1)} s de calcul)`);
console.log(`Premier château tombé : ${firstFall ?? 'aucun'}`);
const alive = [...w.players.values()].filter((p) => p.alive);
const kingdoms = new Map<string, string[]>();
for (const p of alive) {
  const k = campOf(w, p.id);
  kingdoms.set(k, [...(kingdoms.get(k) ?? []), p.id]);
}
const ranked = [...kingdoms.entries()].sort((a, b) => b[1].length - a[1].length);
console.log(w.phase === 'over' ? `Partie terminée (${w.victory}).` : `Partie non terminée (${kingdoms.size} camps restants).`);
for (const [lord, members] of ranked.slice(0, 6)) {
  const lp = w.players.get(lord)!;
  console.log(`  Camp de ${label(lord)} : ${members.length} membre(s), ${Math.round(lp.gold)} or, ${lp.stats.castlesTaken} châteaux pris`);
}
const byPers = new Map<string, { alive: number; lords: number; taken: number; total: number }>();
for (const p of w.players.values()) {
  const k = PERSONALITY_NAMES[pers.get(p.id) as Personality];
  const r = byPers.get(k) ?? { alive: 0, lords: 0, taken: 0, total: 0 };
  r.total++;
  if (p.alive) r.alive++;
  if (p.alive && p.allies.size === 0) r.lords++;
  r.taken += p.stats.castlesTaken;
  byPers.set(k, r);
}
console.log('Par personnalité (en vie / sans alliance / châteaux pris / total) :');
for (const [k, r] of byPers) console.log(`  ${k.padEnd(13)} ${r.alive} / ${r.lords} / ${r.taken} / ${r.total}`);

if (out) {
  snapshot();
  log('end', {
    over: w.phase === 'over', winners: w.winners, kingdoms: ranked.map(([lord, members]) => ({ lord, members })),
    byPersonality: Object.fromEntries(byPers), firstFall,
  });
  out.end(() => console.log(`Journal : ${logPath}`));
}
