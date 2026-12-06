// Partie sans affichage entre bots : `npm run sim -- [bots=49] [seed=1] [minutes=60]`.
import { BotRunner, CONFIG, Match, PERSONALITY_NAMES, botSpecs, generateTerrain, makeBots, type Personality } from '@tdr/shared';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=')));
const n = Number(args.bots ?? 49), seed = Number(args.seed ?? 1), maxMin = Number(args.minutes ?? 60);

const t0 = Date.now();
const terrain = generateTerrain(seed);
const specs = botSpecs(n, seed);
const match = new Match(seed, specs, terrain);
const runner = new BotRunner(match, makeBots(specs, terrain, seed));
const w = match.world;
const pers = new Map(specs.map((s) => [s.id, s.personality]));
const label = (id: string) => `${w.players.get(id)?.name} (${PERSONALITY_NAMES[pers.get(id) as Personality]})`;
const min = (tick: number) => (tick / CONFIG.tickRate / 60).toFixed(1);

let firstFall: string | null = null;
let lastReport = 0;
const maxTicks = maxMin * 60 * CONFIG.tickRate + w.placementEnds;
while (w.phase !== 'over' && w.tick < maxTicks) {
  runner.tick();
  match.step();
  for (const e of w.events) {
    if (e.e === 'conquered' && !firstFall) firstFall = `min ${min(w.tick - w.placementEnds)} : ${label(e.loser)} pris par ${label(e.by)}`;
  }
  if (w.tick - lastReport >= 5 * 60 * CONFIG.tickRate) {
    lastReport = w.tick;
    const alive = [...w.players.values()].filter((p) => p.alive);
    const kingdoms = new Set(alive.map((p) => p.overlord ?? p.id)).size;
    console.log(`min ${min(w.tick - w.placementEnds)} — ${alive.length} en vie, ${kingdoms} royaumes, ${w.armies.size} armées`);
  }
}

const playMin = min(w.tick - w.placementEnds);
console.log('\n=== Résultat ===');
console.log(`Durée : ${playMin} min de jeu (${((Date.now() - t0) / 1000).toFixed(1)} s de calcul)`);
console.log(`Premier château tombé : ${firstFall ?? 'aucun'}`);
const alive = [...w.players.values()].filter((p) => p.alive);
const kingdoms = new Map<string, string[]>();
for (const p of alive) {
  const k = p.overlord ?? p.id;
  kingdoms.set(k, [...(kingdoms.get(k) ?? []), p.id]);
}
const ranked = [...kingdoms.entries()].sort((a, b) => b[1].length - a[1].length);
console.log(w.phase === 'over' ? 'Partie terminée : un seul royaume.' : `Partie non terminée (${kingdoms.size} royaumes restants).`);
for (const [lord, members] of ranked.slice(0, 6)) {
  const lp = w.players.get(lord)!;
  console.log(`  Royaume de ${label(lord)} : ${members.length} membre(s), ${Math.round(lp.gold)} or, ${lp.stats.castlesTaken} châteaux pris`);
}
const byPers = new Map<string, { alive: number; lords: number; taken: number; total: number }>();
for (const p of w.players.values()) {
  const k = PERSONALITY_NAMES[pers.get(p.id) as Personality];
  const r = byPers.get(k) ?? { alive: 0, lords: 0, taken: 0, total: 0 };
  r.total++;
  if (p.alive) r.alive++;
  if (p.alive && !p.overlord) r.lords++;
  r.taken += p.stats.castlesTaken;
  byPers.set(k, r);
}
console.log('Par personnalité (en vie / seigneurs libres / châteaux pris / total) :');
for (const [k, r] of byPers) console.log(`  ${k.padEnd(13)} ${r.alive} / ${r.lords} / ${r.taken} / ${r.total}`);
