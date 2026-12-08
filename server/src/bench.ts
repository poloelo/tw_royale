// Mesure de performance d'une partie sans affichage, sans modifier la simulation :
//   npx tsx src/bench.ts [seed=1] [bots=49] [minutes=25]
// Rejoue Match.step étape par étape en chronométrant chacune (temps exclusif : le pathfinding est
// compté à part, retiré de l'étape qui l'appelle). Bots : vue filtrée (vision) et réflexion séparées.
// Réseau : vue d'un joueur puis JSON.stringify à chaque tick, comme le ferait un serveur pour un client.
import {
  BotRunner, CONFIG, Match, NEUTRAL, NavGrid, allied, applyCommand, assignColors, autoPlaceCastles, botSpecs, checkDomination, checkScoreVictory,
  checkVictory, generateTerrain, makeBots, moveArmies, placeStartCamps, resolveContacts, stepBattles, stepCarts, stepCastleFire,
  stepDiplomacy, stepEconomy, stepFire, stepReserve, stepRoads, stepSieges, stepTowers, stepTrade, territory, type Command, type GameEvent,
} from '@tdr/shared';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=')));
const n = Number(args.bots ?? 49), seed = Number(args.seed ?? 1), maxMin = Number(args.minutes ?? 25);

// --- chronométrage exclusif (pile) ---
const total = new Map<string, number>();
const stack: { k: string; t0: number; child: number }[] = [];
function timed<T>(k: string, f: () => T): T {
  const t0 = performance.now();
  stack.push({ k, t0, child: 0 });
  try { return f(); } finally {
    const s = stack.pop()!, dt = performance.now() - s.t0;
    total.set(k, (total.get(k) ?? 0) + dt - s.child);
    if (stack.length) stack[stack.length - 1].child += dt;
  }
}
const origFind = NavGrid.prototype.findPath;
let pathCalls = 0;
NavGrid.prototype.findPath = function (this: NavGrid, ...a: Parameters<typeof origFind>) { pathCalls++; return timed('pathfinding', () => origFind.apply(this, a)); };

const terrain = generateTerrain(seed);
const specs = botSpecs(n, seed);
const match = new Match(seed, specs, terrain);
const w = match.world;
const bots = makeBots(specs, terrain, seed);
const runner = new BotRunner(match, bots); // seulement pour son intervalle ; la boucle est rejouée ici
const interval = Math.max(1, Math.round(CONFIG.bots.perceiveInterval * CONFIG.tickRate));
const buffers: GameEvent[][] = bots.map(() => []);
void runner;

// --- mouvements : chaque nouvelle armée classée selon sa destination ---
const seen = new Set<number>();
const moves = { attaque: 0, interne: 0, neutre: 0, autre: 0 };
function classify() {
  for (const a of w.armies.values()) {
    if (seen.has(a.id)) continue;
    seen.add(a.id);
    if (w.phase !== 'play') continue;
    const t = a.target;
    if (!t) { moves.autre++; continue; }
    if (t.t === 'building') {
      const b = w.buildings.get(t.id);
      if (!b) moves.autre++;
      else if (b.owner === 'neutral') moves.neutre++;
      else if (allied(w, b.owner, a.owner)) moves.interne++;
      else moves.attaque++;
    } else if (t.t === 'army') {
      const o = w.armies.get(t.id);
      if (o && allied(w, o.owner, a.owner)) moves.interne++; else moves.attaque++;
    } else {
      // point : dans sa zone (ou celle d'un allié) = regroupement interne, sinon sortie
      const g = territory(w), i = Math.floor(t.x / g.cell), j = Math.floor(t.y / g.cell);
      const o = g.owner[j * g.n + i];
      if (o >= 0 && allied(w, g.ids[o], a.owner)) moves.interne++; else moves.attaque++;
    }
  }
}

// --- villages, éliminations, routes ---
let villageTakes = 0, retakes = 0;
const lastTake = new Map<number, number>();
const elimTick = new Map<string, number>();
const roadSamples: { comps: number; inter: number }[] = [];
function gameplay() {
  for (const e of w.events) {
    if (e.e === 'neutralTaken' && e.kind === 'village') villageTakes++;
    if (e.e === 'captured' && w.buildings.get(e.id)?.kind === 'village') {
      villageTakes++;
      const prev = lastTake.get(e.id);
      if (prev !== undefined && w.tick - prev <= 60 * CONFIG.tickRate) retakes++;
      lastTake.set(e.id, w.tick);
    }
    if (e.e === 'eliminated') elimTick.set(e.player, w.tick);
  }
  if (w.tick % (60 * CONFIG.tickRate) === 0) roadSamples.push(roadComponents());
  if (w.tick % CONFIG.tickRate === 0) trackHolds();
}
/** Tenue des villages : chaque changement de maître (prise, neutre après élimination) clôt la tenue précédente. */
const holds = new Map<number, { owner: string; since: number }>();
const held: number[] = []; // durées (s) des tenues closes de villages pris par un joueur
function trackHolds() {
  for (const b of w.buildings.values()) {
    if (b.kind !== 'village') continue;
    const h = holds.get(b.id);
    if (h && h.owner === b.owner) continue;
    if (h && h.since >= 0 && h.owner !== NEUTRAL) held.push((w.tick - h.since) / CONFIG.tickRate);
    // une tenue ne compte que si le village a été pris (pas construit) : `since` = -1 pour un village posé par son maître
    holds.set(b.id, { owner: b.owner, since: h ? w.tick : -1 });
  }
}
function holdShare() {
  const end = w.tick, keep = 120;
  let kept = 0, total = 0;
  for (const d of held) { total++; if (d >= keep) kept++; }
  for (const h of holds.values()) {
    if (h.since < 0 || h.owner === NEUTRAL) continue;
    const d = (end - h.since) / CONFIG.tickRate;
    if (d >= keep) { total++; kept++; } // encore tenu à la fin depuis plus de 2 min
    // pris il y a moins de 2 min et encore tenu : issue inconnue, non compté
  }
  return { kept, total };
}
/** Routes actives = composantes connexes de cellules de route ; inter-royaumes = touchent les terres de ≥ 2 royaumes. */
function roadComponents() {
  const on = w.roadOn, nw = w.nav.w, nh = w.nav.h, cell = w.nav.cell, seenC = new Uint8Array(on.length);
  const g = territory(w);
  let comps = 0, inter = 0;
  for (let s0 = 0; s0 < on.length; s0++) {
    if (!on[s0] || seenC[s0]) continue;
    comps++;
    const ks = new Set<string>();
    const q = [s0]; seenC[s0] = 1;
    while (q.length) {
      const k = q.pop()!, i = k % nw, j = (k - i) / nw;
      const x = (i + 0.5) * cell, y = (j + 0.5) * cell;
      const ti = Math.floor(x / g.cell), tj = Math.floor(y / g.cell), o = g.owner[tj * g.n + ti];
      if (o >= 0) ks.add(g.ids[o]);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const ni = i + di, nj = j + dj;
        if (ni < 0 || nj < 0 || ni >= nw || nj >= nh) continue;
        const nk = nj * nw + ni;
        if (on[nk] && !seenC[nk]) { seenC[nk] = 1; q.push(nk); }
      }
    }
    if (ks.size >= 2) inter++;
  }
  return { comps, inter };
}

const tickMs: number[] = [];
const samples: { armies: number; carts: number; caravans: number; alive: number }[] = [];
let bytes = 0, viewCount = 0;
const endTick = w.placementEnds + maxMin * 60 * CONFIG.tickRate;
const pending = (match as unknown as { pending: { pid: string; cmd: Command }[] });
const t0 = performance.now();
while (w.tick < endTick && w.phase !== 'over') {
  const start = performance.now();
  // bots (même ordre et même décalage que BotRunner)
  const t = w.tick;
  bots.forEach((bot, i) => {
    const buf = buffers[i];
    for (const e of w.events) if (e.e !== 'shot' && e.e !== 'error') buf.push(e);
    if ((t + i * 7) % interval !== 0) return;
    buffers[i] = [];
    const view = timed('vision/filtrage (vues des bots)', () => match.viewFor(bot.id, buf));
    for (const cmd of timed('bots (réflexion)', () => bot.think(view))) match.queueCommand(bot.id, cmd);
  });
  // Match.step rejoué
  {
    w.tick++;
    w.events = [];
    timed('commandes', () => {
      for (const { pid, cmd } of pending.pending) {
        const err = applyCommand(w, pid, cmd);
        if (err) w.events.push({ e: 'error', player: pid, msg: err });
      }
      pending.pending = [];
    });
    let skip = false;
    if (w.phase === 'placement') {
      if (w.tick < w.placementEnds) skip = true;
      else timed('placement', () => { autoPlaceCastles(w); placeStartCamps(w); assignColors(w); w.phase = 'play'; });
    }
    if (!skip) {
      const dt = 1 / CONFIG.tickRate;
      timed('déplacements', () => moveArmies(w, dt));
      timed('combats', () => { resolveContacts(w); stepSieges(w, dt); stepBattles(w, dt); stepCastleFire(w, dt); stepTowers(w, dt); });
      timed('convois', () => { stepTrade(w, dt); stepCarts(w, dt); });
      timed('routes', () => stepRoads(w));
      timed('économie', () => { stepEconomy(w, dt); stepReserve(w, dt); });
      timed('divers (feu, diplomatie, victoire)', () => {
        stepFire(w); stepDiplomacy(w);
        for (const [id, a] of w.armies) if (a.dead || a.count <= 0) w.armies.delete(id);
        checkVictory(w); checkDomination(w); checkScoreVictory(w);
      });
    }
  }
  // réseau : la vue d'un joueur, sérialisée
  timed('sérialisation réseau (1 client)', () => {
    const pid = [...w.players.values()].find((p) => p.alive)?.id ?? 'spectator';
    const s = JSON.stringify(match.viewFor(pid));
    bytes += s.length; viewCount++;
  });
  const dt = performance.now() - start;
  if (w.phase === 'play') {
    tickMs.push(dt);
    classify();
    gameplay();
    if (w.tick % (10 * CONFIG.tickRate) === 0) {
      const alive = [...w.players.values()].filter((p) => p.alive).length;
      samples.push({ armies: [...w.armies.values()].filter((a) => !a.dead).length, carts: w.carts.size, caravans: w.caravans.size, alive });
    }
  }
}
const wall = performance.now() - t0;

const sorted = [...tickMs].sort((a, b) => a - b);
const mean = tickMs.reduce((s, v) => s + v, 0) / tickMs.length;
const pct = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
const sum = [...total.values()].reduce((s, v) => s + v, 0);
const avg = (f: (s: typeof samples[0]) => number) => samples.reduce((s, x) => s + f(x), 0) / samples.length;
console.log(`graine ${seed}, ${n} bots, ${(tickMs.length / CONFIG.tickRate / 60).toFixed(1)} min de jeu, fin : ${w.phase === 'over' ? w.victory : 'temps écoulé'} — ${(wall / 1000).toFixed(0)} s réels`);
console.log(`temps par tick (phase de jeu) : moyenne ${mean.toFixed(2)} ms · médiane ${pct(0.5).toFixed(2)} · p99 ${pct(0.99).toFixed(1)} · pire ${sorted[sorted.length - 1].toFixed(1)} ms`);
console.log('répartition (temps exclusif, toute la partie) :');
for (const [k, v] of [...total.entries()].sort((a, b) => b[1] - a[1])) console.log(`  ${k.padEnd(48)} ${(100 * v / sum).toFixed(1).padStart(5)} %  ${(v / tickMs.length).toFixed(2)} ms/tick`);
console.log(`pathfinding : ${pathCalls} appels (${(pathCalls / (tickMs.length / CONFIG.tickRate)).toFixed(1)} par seconde de jeu)`);
console.log(`par joueur en vie (moyenne des relevés toutes les 10 s) : armées ${avg((s) => s.armies / s.alive).toFixed(2)} · charrettes ${avg((s) => s.carts / s.alive).toFixed(2)} · caravanes ${avg((s) => s.caravans / s.alive).toFixed(2)}`);
console.log(`totaux moyens : ${avg((s) => s.armies).toFixed(0)} armées, ${avg((s) => s.carts).toFixed(0)} charrettes, ${avg((s) => s.caravans).toFixed(0)} caravanes, ${avg((s) => s.alive).toFixed(1)} joueurs en vie`);
const mv = moves.attaque + moves.interne + moves.neutre + moves.autre;
console.log(`nouvelles armées : ${mv} — internes (vers un lieu, une armée ou un point de son camp) ${(100 * moves.interne / mv).toFixed(0)} % · vers l'ennemi ${(100 * moves.attaque / mv).toFixed(0)} % · vers un neutre ${(100 * moves.neutre / mv).toFixed(0)} % · autres ${(100 * moves.autre / mv).toFixed(0)} %`);
const minutes = tickMs.length / CONFIG.tickRate / 60;
console.log(`villages pris : ${villageTakes} (${(villageTakes / minutes).toFixed(2)} par minute) · repris dans les 60 s : ${retakes}`);
const hs = holdShare();
console.log(`sièges (tous lieux) : ${w.stats.sieges} commencés (${(w.stats.sieges / minutes).toFixed(2)} par minute) · villages pris gardés plus de 2 min : ${hs.total ? Math.round((100 * hs.kept) / hs.total) : 0} % (${hs.kept} / ${hs.total} prises dont l’issue est connue)`);
const rAvg = (f: (r: typeof roadSamples[0]) => number) => roadSamples.reduce((s, r) => s + f(r), 0) / Math.max(1, roadSamples.length);
const last = roadSamples[roadSamples.length - 1] ?? { comps: 0, inter: 0 };
console.log(`routes actives : moyenne ${rAvg((r) => r.comps).toFixed(1)} (fin ${last.comps}) · inter-royaumes ${(100 * rAvg((r) => r.inter) / Math.max(1, rAvg((r) => r.comps))).toFixed(0)} % (fin ${last.inter})`);
const playEnd = w.tick, start0 = w.placementEnds;
const lives = [...w.players.values()].map((p) => ((elimTick.get(p.id) ?? playEnd) - start0) / CONFIG.tickRate / 60);
const dead = [...elimTick.values()].map((t) => (t - start0) / CONFIG.tickRate / 60);
console.log(`éliminés : ${elimTick.size} / ${w.players.size} · durée de vie moyenne des éliminés ${dead.length ? (dead.reduce((s, v) => s + v, 0) / dead.length).toFixed(1) : '—'} min · de tous ${(lives.reduce((s, v) => s + v, 0) / lives.length).toFixed(1)} min`);
const st = w.stats;
console.log(`sièges de château : ${st.castleSieges} commencés · ${st.castleSiegesWon} réussis · ${st.castleSiegesLost} interrompus (retombés à zéro ou repris par un autre) · ${st.castleSieges - st.castleSiegesWon - st.castleSiegesLost} en cours à la fin`);
console.log(`butin : ${Math.round(st.lootTransferred + st.lootBattles)} or en tout · ${Math.round(st.lootTransferred)} transférés (bâtiments pris ou détruits) · ${Math.round(st.lootBattles)} créés (batailles gagnées)`);
let open = 0, pairs = 0;
for (const p of w.players.values()) for (const o of p.tradeOpen) { pairs++; if (w.players.get(o)?.tradeOpen.has(p.id)) open++; }
console.log(`commerce : ${open / 2} paires de royaumes ouvertes des deux côtés (${pairs} ouvertures en tout) · ${w.routes.size} liens · ${w.caravans.size} caravanes à la fin`);
console.log(`vue réseau d'un client : ${(bytes / viewCount / 1024).toFixed(1)} Ko par tick en JSON`);
