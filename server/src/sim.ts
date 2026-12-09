// Partie sans affichage entre bots :
//   npm run sim -- [bots=14] [seed=1] [map=random] [size=] [difficulty=normal] [minutes=45] [log=logs/partie.jsonl] [cmds=1] [every=30]
// La partie est montée comme depuis le menu (createGame) : mêmes valeurs que les options d'URL ?map, ?size, ?difficulty ;
// sans `size`, taille équilibrée pour le nombre de joueurs ; « random » : type tiré de la graine.
// En fin de partie, le tableau de jouabilité de la refonte « Lieux » (jouabilite.ts) ; sans survivant unique, la partie
// s'arrête à `lieux.safetyMinutes` et on classe par lieux. (L'ancien relevé, control.ts, est débranché.)
// `log` écrit un journal JSON Lines (une ligne = un objet) : début de partie, événements, instantanés
// réguliers de chaque joueur, et avec `cmds=1` chaque commande des bots (et ses refus).
import { createWriteStream, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { CONFIG, PERSONALITY_NAMES, createGame, gameOptionsFromArgs, isLieu, NEUTRAL, type Personality } from '@tdr/shared';
import { Jouabilite } from './jouabilite';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=')));
const opts = gameOptionsFromArgs(args);
const seed = opts.seed, n = opts.bots, maxMin = Number(args.minutes ?? CONFIG.lieux.safetyMinutes);

const t0 = Date.now();
const game = createGame(opts);
const { match, runner, specs } = game;
const w = match.world;
const table = new Jouabilite(game);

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
  for (const p of w.players.values()) {
    if (!p.alive && p.eliminatedTick !== null && p.eliminatedTick < w.tick - snapEvery) continue;
    const counts: Record<string, number> = {};
    let garrison = 0, army = 0, armies = 0;
    for (const b of w.buildings.values()) {
      if (b.owner !== p.id || !isLieu(b)) continue;
      counts[b.kind] = (counts[b.kind] ?? 0) + 1;
      garrison += Math.floor(b.garrison);
    }
    for (const a of w.armies.values()) if (a.owner === p.id && !a.dead) { army += a.count; armies++; }
    log('snap', {
      player: p.id, name: p.name, personality: p.personality, alive: p.alive, allies: [...p.allies],
      garrison, army, armies, lieux: counts, produced: p.stats.soldiersProduced, killed: p.stats.soldiersKilled,
    });
  }
}

log('start', { seed, bots: n, map: game.map, size: CONFIG.world.size, difficulty: opts.difficulty, config: CONFIG, players: specs.map((s) => ({ id: s.id, name: s.name, personality: s.personality })) });
const pers = new Map(specs.map((s) => [s.id, s.personality]));
const min = (tick: number) => (tick / CONFIG.tickRate / 60).toFixed(1);

let lastReport = 0;
const maxTicks = maxMin * 60 * CONFIG.tickRate + w.placementEnds;
while (w.phase !== 'over' && w.tick < maxTicks) {
  const ta = performance.now();
  runner.tick();
  match.step();
  table.tick(performance.now() - ta);
  if (w.tick === w.placementEnds) {
    for (const p of w.players.values()) log('castle', { player: p.id, x: Math.round(p.stats.castleSpot?.x ?? -1), y: Math.round(p.stats.castleSpot?.y ?? -1) });
  }
  if (out && w.tick >= w.placementEnds && (w.tick - w.placementEnds) % snapEvery === 0) snapshot();
  for (const e of w.events) {
    if (e.e === 'shot') continue;
    if (e.e === 'error') { if (logCmds) log('refused', { bot: e.player, msg: e.msg }); continue; }
    if (out) log('event', e);
  }
  if (w.tick - lastReport >= 5 * 60 * CONFIG.tickRate) {
    lastReport = w.tick;
    const alive = [...w.players.values()].filter((p) => p.alive);
    let neutral = 0;
    for (const b of w.buildings.values()) if (isLieu(b) && b.owner === NEUTRAL) neutral++;
    console.log(`min ${min(w.tick - w.placementEnds)} — ${alive.length} en vie, ${neutral} lieux neutres, ${w.armies.size} colonnes`);
  }
}

console.log(`\n=== Tableau de jouabilité (${game.map}, graine ${seed}, ${n} bots) ===`);
console.log(table.report());
console.log(`(${((Date.now() - t0) / 1000).toFixed(1)} s de calcul)`);
const byPers = new Map<string, { alive: number; total: number }>();
for (const p of w.players.values()) {
  const k = PERSONALITY_NAMES[pers.get(p.id) as Personality];
  const r = byPers.get(k) ?? { alive: 0, total: 0 };
  r.total++;
  if (p.alive) r.alive++;
  byPers.set(k, r);
}

if (out) {
  snapshot();
  log('end', {
    over: w.phase === 'over', winners: w.winners, byPersonality: Object.fromEntries(byPers),
  });
  out.end(() => console.log(`Journal : ${logPath}`));
}
