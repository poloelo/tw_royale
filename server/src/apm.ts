// Mesure des limites humaines des bots : actions par minute, temps de réaction, délai de défense.
//   npx tsx server/src/apm.ts diff=normal players=20 seed=1 minutes=15 [map=continent]
// Mesure : actions par minute (APM) des bots et délai de réaction à une menace sur un château.
import { BotRunner, Match, botSpecs, generateTerrain, makeBots, scaleWorld, CONFIG } from '@tdr/shared';
const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=')));
const n = Number(args.players ?? 20), seed = Number(args.seed ?? 1), minutes = Number(args.minutes ?? 15), diff = (args.diff ?? 'normal') as any, map = (args.map ?? 'continent') as any;
scaleWorld(n, map);
const terrain = generateTerrain(seed, map);
const specs = botSpecs(n, seed);
const match = new Match(seed, specs, terrain);
const bots = makeBots(specs, terrain, seed, diff);
const runner = new BotRunner(match, bots);
const w = match.world;
const rate = CONFIG.tickRate;
const cmdTimes = new Map<string, number[]>();
type Threat = { bot: string; army: number; castle: { x: number; y: number }; t0: number; done: boolean };
const threats: Threat[] = [];
const open = new Map<string, Threat>();
const delays: number[] = [];
let missed = 0;
const friendly = (a: string, b: string) => a === b || !!w.players.get(a)?.allies.has(b);
runner.onCommand = (bot, cmd) => {
  if (w.phase !== 'play') return;
  const t = w.tick / rate;
  (cmdTimes.get(bot) ?? cmdTimes.set(bot, []).get(bot)!).push(t);
  if (cmd.t !== 'send' && cmd.t !== 'move') return;
  for (const th of threats) {
    if (th.done || th.bot !== bot) continue;
    const tgt = cmd.target?.t === 'army' && cmd.target.id === th.army;
    const near = Math.hypot(cmd.x - th.castle.x, cmd.y - th.castle.y) < 400;
    if (tgt || near) { th.done = true; delays.push(t - th.t0); }
  }
};
while (w.phase === 'placement') { runner.tick(); match.step(); }
const start = w.tick;
for (let i = 0; i < minutes * 60 * rate && w.phase === 'play'; i++) {
  runner.tick(); match.step();
  if (i % 5) continue;
  const t = w.tick / rate;
  // menaces : armée ennemie en marche qui entre à < 600 d'un château d'un bot
  const castles = [...w.buildings.values()].filter((b) => b.kind === 'castle' && b.owner !== 'neutral' && !(b as any).build);
  for (const a of w.armies.values()) {
    for (const c of castles) {
      if (friendly(a.owner, c.owner)) continue;
      const key = `${c.owner}:${a.id}`;
      if (open.has(key)) continue;
      if (Math.hypot(a.x - c.x, a.y - c.y) < 600 && a.count >= 8) {
        const th = { bot: c.owner, army: a.id, castle: { x: c.x, y: c.y }, t0: t, done: false };
        open.set(key, th); threats.push(th);
      }
    }
  }
  for (const th of threats) if (!th.done && t - th.t0 > 60) { th.done = true; missed++; }
}
const dur = (w.tick - start) / rate / 60;
const apm = [...cmdTimes.values()].map((ts) => ts.length / dur).sort((a, b) => a - b);
// pointe : max d'actions sur une fenêtre glissante de 60 s
const peaks = [...cmdTimes.values()].map((ts) => { let best = 0, j = 0; for (let i = 0; i < ts.length; i++) { while (ts[i] - ts[j] > 60) j++; best = Math.max(best, i - j + 1); } return best; }).sort((a, b) => a - b);
const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length);
const q = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0; };
const human = bots.map((b: any) => b.human?.stats).filter(Boolean);
const perc = human.flatMap((s: any) => s.reactions as number[]);
const out = {
  diff, map, minutes: +dur.toFixed(1), end: w.phase,
  apm: { mean: +mean(apm).toFixed(1), median: +q(apm, 0.5).toFixed(1), p90: +q(apm, 0.9).toFixed(1), max: +apm[apm.length - 1].toFixed(1) },
  apmPeak60s: { median: q(peaks, 0.5), max: peaks[peaks.length - 1] },
  defense: { threats: threats.length, answered: delays.length, missed, mean: +mean(delays).toFixed(1), median: +q(delays, 0.5).toFixed(1), p90: +q(delays, 0.9).toFixed(1) },
  perception: perc.length ? { n: perc.length, mean: +mean(perc).toFixed(1), median: +q(perc, 0.5).toFixed(1), p90: +q(perc, 0.9).toFixed(1) } : null,
  dropped: human.length ? human.reduce((s: number, x: any) => s + x.dropped, 0) : null, kept: human.length ? human.reduce((s: number, x: any) => s + x.kept, 0) : null, threat: (() => { const t = human.flatMap((s: any) => s.threatReactions as number[]); return t.length ? { n: t.length, mean: +mean(t).toFixed(1), median: +q(t, 0.5).toFixed(1) } : null; })(),
  castlesTaken: [...w.buildings.values()].filter((b) => b.kind === 'castle').length,
};
console.log(JSON.stringify(out));
