// Partie sans affichage entre bots :
//   npm run sim -- [bots=14] [seed=1] [map=random] [size=] [difficulty=normal] [minutes=45] [log=full|off] [trace=logs/partie.jsonl] [cmds=1] [every=30]
//                  [out=dossier] [csv=partie.csv] [rapport=partie.txt]
// Plusieurs parties en parallèle (un processus par partie, voir server/README.md) :
//   npm run sim -- seeds=1-8 map=archipel [jobs=4] [out=mesures/lot]
// Partie personnalisée : `preset=<nom>` (presets/<nom>.json) ou `config=<fichier.json>`, le texte exporté par l'écran
// « Partie personnalisée » (customArgs.ts) ; la partie est marquée dans le tableau, le journal et le résumé.
// La partie est montée comme depuis le menu (createGame) : mêmes valeurs que les options d'URL ?map, ?size, ?difficulty ;
// sans `size`, taille équilibrée pour le nombre de joueurs ; « random » : type tiré de la graine.
// En fin de partie, le tableau de jouabilité de la refonte « Lieux » (jouabilite.ts) ; sans survivant unique, la partie
// s'arrête à `lieux.safetyMinutes` et on classe par lieux. (L'ancien relevé, control.ts, est débranché.)
// `log=full` (par défaut) écrit le journal complet (journal.ts, champs : docs/mesures/README.md) ; `log=off` s'en passe.
// `trace=<chemin>` écrit une trace brute JSON Lines (une ligne = un objet) : début de partie, événements, instantanés
// réguliers de chaque joueur, et avec `cmds=1` chaque commande des bots (et ses refus).
// Chaque partie écrit son relevé compact (releve.ts, CSV : une ligne toutes les `every` s) et son tableau, par défaut
// dans docs/mesures/sim/<date>-<commit court>/ (`out=` pour un autre dossier, `csv=` / `rapport=` pour un fichier).
import { createWriteStream, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { CONFIG, PERSONALITY_NAMES, createGame, gameOptionsFromArgs, isLieu, Journal, NEUTRAL, type Personality } from '@tdr/shared';
import { Jouabilite } from './jouabilite';
import { writeJournal } from './journal';
import { Releve } from './releve';
import { gameLabel, outputDir, runBatch } from './lot';
import { customLine, loadCustomArgs, withPresetGame } from './customArgs';

const raw = Object.fromEntries(process.argv.slice(2).map((a) => a.split('='))) as Record<string, string>;
const custom = loadCustomArgs(raw);
const args = withPresetGame(raw, custom);
if (args.seeds || args.games) await runBatch(args, custom);
else runOne();

function runOne() {
  const opts = { ...gameOptionsFromArgs(args), custom: custom?.custom ?? null };
  const seed = opts.seed, n = opts.bots, maxMin = Number(args.minutes ?? CONFIG.lieux.safetyMinutes);
  /** Lancée par un lot : pas de tableau, le résumé part au processus parent. */
  const worker = typeof process.send === 'function';
  const say = (msg: string) => { if (!worker) console.log(msg); };
  const t0 = Date.now();
  const game = createGame(opts);
  const { match, runner, specs } = game;
  const w = match.world;
  const table = new Jouabilite(game);
  const releve = new Releve(game, Number(args.every ?? 30));

  // ---- journal --------------------------------------------------------------
  // trace brute (ancien `log=<chemin>`) : chaque événement, et les ordres des bots avec `cmds=1`
  const logPath = args.trace ? resolve(process.env.INIT_CWD ?? process.cwd(), args.trace) : null;
  // journal complet de la partie (shared/src/journal.ts, écrit par server/src/journal.ts) : `log=full` par défaut, `log=off` pour s'en passer
  const journal = (args.log ?? 'full') === 'off' ? null : new Journal(game, custom?.name);
  if (logPath) mkdirSync(dirname(logPath), { recursive: true });
  const out = logPath ? createWriteStream(logPath) : null;
  const r2 = (v: number) => Math.round(v * 100) / 100;
  const nowMin = () => r2((w.tick - w.placementEnds) / CONFIG.tickRate / 60);
  const log = (type: string, data: object) => out?.write(JSON.stringify({ t: w.tick, min: nowMin(), type, ...data }) + '\n');
  const logCmds = args.cmds === '1';
  const snapEvery = Math.round(Number(args.every ?? 30) * CONFIG.tickRate);
  runner.onCommand = (bot, cmd) => {
    if (logCmds) log('cmd', { bot, cmd });
    journal?.onCommand(bot, cmd);
  };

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

  log('start', { seed, bots: n, map: game.map, size: CONFIG.world.size, difficulty: opts.difficulty, config: CONFIG, custom: custom ? { name: custom.name, changes: game.changes } : null, players: specs.map((s) => ({ id: s.id, name: s.name, personality: s.personality })) });
  const pers = new Map(specs.map((s) => [s.id, s.personality]));
  const min = (tick: number) => (tick / CONFIG.tickRate / 60).toFixed(1);

  let lastReport = 0;
  const maxTicks = maxMin * 60 * CONFIG.tickRate + w.placementEnds;
  while (w.phase !== 'over' && w.tick < maxTicks) {
    const ta = performance.now();
    runner.tick();
    match.step();
    table.tick(performance.now() - ta);
    releve.tick();
    journal?.tick();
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
      say(`min ${min(w.tick - w.placementEnds)} — ${alive.length} en vie, ${neutral} lieux neutres, ${w.armies.size} colonnes`);
    }
  }

  releve.finish();
  const resume = releve.resume({ seed, map: game.map, bots: n, difficulty: opts.difficulty ?? 'normal', computeSeconds: (Date.now() - t0) / 1000 });
  // Sorties : chemins donnés par le lot, sinon docs/mesures/sim/<date>-<commit court>/<carte>-s<graine>.csv / .txt
  const cwd = process.env.INIT_CWD ?? process.cwd(), label = gameLabel(game.map, seed, n, opts.difficulty ?? 'normal', custom?.name);
  const csvPath = resolve(cwd, args.csv ?? `${outputDir(args)}/${label}.csv`);
  const reportPath = resolve(cwd, args.rapport ?? `${outputDir(args)}/${label}.txt`);
  mkdirSync(dirname(csvPath), { recursive: true });
  mkdirSync(dirname(reportPath), { recursive: true });
  writeFileSync(csvPath, releve.csv());
  const journalFiles = (journal ? writeJournal(journal, csvPath.replace(/\.csv$/, '')) : null) ?? [];
  const mark = customLine(custom, opts.difficulty);
  writeFileSync(reportPath, `Tableau de jouabilité (${game.map}, graine ${seed}, ${n} joueurs, ${opts.difficulty})\n${mark ? `${mark}\n` : ''}${table.report()}\n`);
  if (worker) process.send!(resume);
  say(`\n=== Tableau de jouabilité (${game.map}, graine ${seed}, ${n} bots) ===`);
  if (mark) say(mark);
  say(table.report());
  say(`(${((Date.now() - t0) / 1000).toFixed(1)} s de calcul)`);
  say(`Relevé et tableau : ${csvPath.replace(/\.csv$/, '')}.csv / .txt`);
  if (journalFiles.length) say(`Journal : ${journalFiles.join(', ')}`);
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
}
