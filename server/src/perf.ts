// Mesure des performances de la simulation (point 1 du 2026-12-14) : une partie comme dans le navigateur (14 bots,
// un seigneur humain joué par un bot pour qu'il reste en vie), avec le temps par tick de chaque phase de `Match.step`,
// des bots, de la vue du joueur et des recalculs du territoire, autour des minutes demandées.
//   npm run perf -w server -- map=archipel seed=1 bots=14 at=5,10,15,20
// Le rendu se mesure à part, dans le navigateur (`?perf=1`, voir client/src/perf.ts).
import { CONFIG, createGame, gameOptionsFromArgs, territoryStats } from '@tdr/shared';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=')).map(([k, v]) => [k, v ?? '']));
const at = (args.at ?? '5,10,15,20').split(',').map(Number);
const windowSec = Number(args.window ?? 30);
const opts = gameOptionsFromArgs({ map: 'archipel', ...args });
opts.human = { id: 'me', name: 'Moi', auto: 'seigneur' };
const { match, runner } = createGame(opts);
const rate = CONFIG.tickRate;
const C = CONFIG.crowd;

type Acc = { ticks: number; phases: Map<string, number>; bots: number; view: number; terr: number; terrN: number; armies: number; small: number; men: number; soldiers: number };
const fresh = (): Acc => ({ ticks: 0, phases: new Map(), bots: 0, view: 0, terr: 0, terrN: 0, armies: 0, small: 0, men: 0, soldiers: 0 });
const results = new Map<number, Acc>();
const end = Math.max(...at) * 60 + windowSec;
const ms = (a: Acc, v: number) => (v / Math.max(1, a.ticks)).toFixed(2);
const t0 = performance.now();

while (match.world.phase !== 'over' && match.world.tick < end * rate) {
  const sec = match.world.tick / rate;
  const m = at.find((x) => sec >= x * 60 - windowSec && sec < x * 60 + windowSec);
  const acc = m === undefined ? null : results.get(m) ?? results.set(m, fresh()).get(m)!;
  match.profile = acc ? acc.phases : null;
  const tb = performance.now();
  runner.tick();
  const ts = performance.now();
  const terr0 = territoryStats.ms, terrN0 = territoryStats.count;
  match.step();
  const tv = performance.now();
  if (match.world.phase === 'play') match.viewFor('me', match.world.events);
  const te = performance.now();
  if (!acc) continue;
  acc.ticks++;
  acc.bots += ts - tb;
  acc.view += te - tv;
  acc.terr += territoryStats.ms - terr0;
  acc.terrN += territoryStats.count - terrN0;
  for (const a of match.world.armies.values()) {
    if (a.dead || a.count <= 0) continue;
    acc.armies++;
    acc.men += a.count;
    if (a.count < 50) acc.small++;
    acc.soldiers += Math.min(C.maxSoldiers, Math.ceil(a.count / C.menPerSoldier));
  }
}

console.log(`${opts.map} graine ${opts.seed}, ${opts.bots} bots + 1, ${rate} ticks/s ; fenêtre ±${windowSec} s ; calcul ${((performance.now() - t0) / 1000).toFixed(0)} s`);
console.log('temps moyen par tick (ms) ; un tick doit tenir bien sous 100 ms (10 ticks/s) pour laisser la place au rendu');
const names = [...new Set([...results.values()].flatMap((a) => [...a.phases.keys()]))];
const rows: string[][] = [['minute', 'step', ...names, 'dont territoire', 'recalculs/s', 'bots', 'vue', 'total', 'colonnes', 'dont <50 h.', 'hommes en marche', 'soldats dessinés']];
for (const m of at) {
  const a = results.get(m);
  if (!a) { rows.push([String(m), 'partie finie']); continue; }
  const step = [...a.phases.values()].reduce((s, v) => s + v, 0);
  const n = Math.max(1, a.ticks);
  rows.push([String(m), ms(a, step), ...names.map((k) => ms(a, a.phases.get(k) ?? 0)), ms(a, a.terr), (a.terrN / (n / rate)).toFixed(1), ms(a, a.bots), ms(a, a.view), ms(a, step + a.bots + a.view),
    (a.armies / n).toFixed(0), (a.small / n).toFixed(0), (a.men / n).toFixed(0), (a.soldiers / n).toFixed(0)]);
}
// tableau transposé : une ligne par mesure, une colonne par minute
for (let c = 0; c < rows[0].length; c++) console.log(rows[0][c].padEnd(18) + rows.slice(1).map((r) => (r[c] ?? '').padStart(10)).join(''));
