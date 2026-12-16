// Lots de parties sans affichage, en parallèle : un processus par partie (la simulation n'utilise qu'un cœur,
// et le processeur, pas la carte graphique). Mode d'emploi : server/README.md.
//   npm run sim -- seeds=1-8 map=archipel [bots=14] [difficulty=normal] [jobs=<cœurs>] [out=<dossier>]
// Chaque partie écrit son relevé (CSV) et son tableau de jouabilité ; le lot écrit un résumé (texte et CSV).
// Sorties par défaut : docs/mesures/sim/<date>-<commit court>/ (voir `outputDir`).
import { execSync, fork } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONFIG, type Difficulty } from '@tdr/shared';
import { customLine, type CustomArgs } from './customArgs';
import { journalStats, LATE, type JournalStats } from './journalStats';
import { CURVE_STEP, PIECES_MINUTES, RELEVE_MINUTES, type Resume } from './releve';

const f1 = (v: number) => v.toFixed(1).replace('.', ',');
const median = (v: number[]) => {
  if (!v.length) return 0;
  const s = [...v].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
/** Cible de la boussole d'équilibrage (CLAUDE.md) : un seul survivant entre ces minutes… */
const TARGET_END = [25, 35];
/** … et aucun combat de plus de tant de secondes sur le même lieu. */
const TARGET_FIGHT = 5 * 60;
/** Cible de `docs/vision.md` : première élimination entre ces minutes. */
const TARGET_FIRST_OUT = [5, 12];

type Game = Resume & { label: string; journal: JournalStats | null };

/** Dossier de sortie : `out=` s'il est donné, sinon docs/mesures/sim/<date>-<commit court>[-modifie]/ à la racine du dépôt. */
export function outputDir(args: Record<string, string>): string {
  const cwd = process.env.INIT_CWD ?? process.cwd();
  if (args.out) return resolve(cwd, args.out);
  const git = (cmd: string, at = cwd) => { try { return execSync(`git ${cmd}`, { cwd: at, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return ''; } };
  const root = git('rev-parse --show-toplevel') || resolve(fileURLToPath(new URL('../..', import.meta.url)));
  const hash = git('rev-parse --short HEAD', root) || 'sans-git';
  // Arbre modifié (hors sorties de mesure) : la série ne correspond pas exactement au commit, on le dit.
  const dirty = git("status --porcelain --untracked-files=no -- . ':(exclude)docs/mesures/sim'", root) !== '';
  const d = new Date(), p = (v: number) => String(v).padStart(2, '0');
  const date = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  return join(root, 'docs', 'mesures', 'sim', `${date}-${hash}${dirty ? '-modifie' : ''}`);
}

/** Nom d'une partie dans le dossier : carte, graine, et joueurs / difficulté / préréglage s'ils changent du défaut. */
export function gameLabel(map: string, seed: number, bots: number, difficulty: string, preset?: string): string {
  return `${map}-s${seed}${bots !== 14 ? `-${bots}j` : ''}${difficulty !== 'normal' ? `-${difficulty}` : ''}${preset ? `-perso-${slug(preset)}` : ''}`;
}

const slug = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'perso';

/** `1-8`, `1,3,5` ou `2-4,9`. */
function parseSeeds(spec: string): number[] {
  const out: number[] = [];
  for (const part of spec.split(',')) {
    const [a, b] = part.split('-').map(Number);
    if (!Number.isFinite(a)) throw new Error(`seeds=${spec} : attendu par exemple 1-8 ou 1,3,5`);
    for (let s = a; s <= (Number.isFinite(b) ? b : a); s++) out.push(s);
  }
  return out;
}

export async function runBatch(args: Record<string, string>, custom: CustomArgs | null = null) {
  const seeds = args.seeds ? parseSeeds(args.seeds) : Array.from({ length: Number(args.games) }, (_, i) => Number(args.seed ?? 1) + i);
  const maps = (args.map ?? 'random').split(',');
  const bots = Number(args.bots ?? 14), difficulty = args.difficulty ?? 'normal';
  const jobs = Math.max(1, Number(args.jobs ?? availableParallelism()));
  const dir = outputDir(args);
  mkdirSync(dir, { recursive: true });
  const pass = ['bots', 'difficulty', 'size', 'minutes', 'every', 'log'].filter((k) => args[k] !== undefined).map((k) => `${k}=${args[k]}`);
  // partie personnalisée : le même fichier pour chaque partie (chemin absolu : les parties tournent dans le dossier de sortie)
  if (custom) pass.push(args.preset ? `preset=${args.preset}` : `config=${custom.file}`);
  const games = maps.flatMap((map) => seeds.map((seed) => ({ map, seed, label: gameLabel(map, seed, bots, difficulty, custom?.name) })));
  const sim = fileURLToPath(new URL('./sim.ts', import.meta.url));
  console.log(`${games.length} parties (${maps.join(', ')} ; graines ${seeds.join(', ')} ; ${bots} joueurs, ${difficulty}), ${Math.min(jobs, games.length)} à la fois → ${dir}`);

  const t0 = Date.now();
  const results: Game[] = [];
  const failed: string[] = [];
  let next = 0, done = 0;
  const runOne = (g: (typeof games)[number]) => new Promise<void>((ok) => {
    const child = fork(sim, [...pass, `map=${g.map}`, `seed=${g.seed}`, `csv=${join(dir, `${g.label}.csv`)}`, `rapport=${join(dir, `${g.label}.txt`)}`], {
      stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
      env: { ...process.env, INIT_CWD: dir },
    });
    let got: Resume | null = null;
    child.on('message', (m) => { got = m as Resume; });
    child.on('exit', (code) => {
      done++;
      if (got && code === 0) {
        const r: Resume = got;
        results.push({ ...r, label: g.label, journal: journalStats(join(dir, g.label)) });
        const end = r.single ? `survivant unique à ${f1(r.minutes)} min (${r.winner})` : `${r.survivors[45] ?? '?'} en vie à ${f1(r.minutes)} min`;
        console.log(`[${done}/${games.length}] ${g.label} : ${end}, plus long combat ${f1(r.longestFight.seconds / 60)} min (${Math.round(r.computeSeconds)} s)`);
      } else {
        failed.push(g.label);
        console.log(`[${done}/${games.length}] ${g.label} : échec (code ${code})`);
      }
      ok();
    });
  });
  const worker = async () => { while (next < games.length) await runOne(games[next++]); };
  await Promise.all(Array.from({ length: Math.min(jobs, games.length) }, worker));

  results.sort((a, b) => games.findIndex((g) => g.label === a.label) - games.findIndex((g) => g.label === b.label));
  const name = `resume-${maps.join('+')}-s${args.seeds ?? `${seeds[0]}-${seeds[seeds.length - 1]}`}${bots !== 14 ? `-${bots}j` : ''}${difficulty !== 'normal' ? `-${difficulty}` : ''}${custom ? `-perso-${slug(custom.name)}` : ''}`.replace(/,/g, '_');
  const mark = customLine(custom, difficulty as Difficulty);
  const text = (mark ? `${mark}\n` : '') + summaryText(results, failed, { bots, difficulty, seconds: (Date.now() - t0) / 1000, jobs });
  writeFileSync(join(dir, `${name}.txt`), text);
  writeFileSync(join(dir, `${name}.csv`), summaryCsv(results));
  console.log('\n' + text);
  const rel = relative(process.env.INIT_CWD ?? process.cwd(), join(dir, `${name}.txt`));
  console.log(`Résumé : ${rel.startsWith('..') ? join(dir, `${name}.txt`) : rel} (et .csv) ; une partie : <carte>-s<graine>.csv / .txt`);
}

function summaryText(rs: Game[], failed: string[], o: { bots: number; difficulty: string; seconds: number; jobs: number }): string {
  const out: string[] = [];
  const ok = rs.filter((r) => r.single && r.minutes >= TARGET_END[0] && r.minutes <= TARGET_END[1]).length;
  const longFights = rs.filter((r) => r.longestFight.seconds > TARGET_FIGHT).length;
  out.push(`=== ${rs.length} parties, ${o.bots} joueurs, ${o.difficulty} (${f1(o.seconds / 60)} min de calcul, ${o.jobs} à la fois) ===`);
  out.push(`Cible : un seul survivant entre ${TARGET_END[0]} et ${TARGET_END[1]} min → ${ok} sur ${rs.length} ; aucun combat de plus de ${TARGET_FIGHT / 60} min sur un même lieu → ${rs.length - longFights} sur ${rs.length}`);
  const singles = rs.filter((r) => r.single);
  out.push(`Survivant unique : ${singles.length} sur ${rs.length}${singles.length ? ` (durée médiane ${f1(median(singles.map((r) => r.minutes)))} min)` : ''} ; limite de ${CONFIG.lieux.safetyMinutes} min atteinte : ${rs.length - singles.length}`);
  out.push(`Survivants (médiane) : ${RELEVE_MINUTES.map((m) => `${m} min ${f1(median(rs.map((r) => r.survivors[m] ?? 0)))}`).join(', ')}`);
  const steps = Math.max(0, ...rs.map((r) => r.curve.length));
  out.push(`Courbe des survivants (médiane, toutes les ${CURVE_STEP} min) : ${Array.from({ length: steps }, (_, k) => `${k * CURVE_STEP}:${f1(median(rs.map((r) => r.curve[k] ?? r.curve[r.curve.length - 1] ?? 0)))}`).join(' ')}`);
  const firsts = rs.filter((r) => r.eliminations.length).map((r) => r.eliminations[0].min);
  const firstOk = firsts.filter((m) => m >= TARGET_FIRST_OUT[0] && m <= TARGET_FIRST_OUT[1]).length;
  out.push(`Première élimination : médiane ${firsts.length ? f1(median(firsts)) : '—'} min (de ${firsts.length ? f1(Math.min(...firsts)) : '—'} à ${firsts.length ? f1(Math.max(...firsts)) : '—'}) ; entre ${TARGET_FIRST_OUT[0]} et ${TARGET_FIRST_OUT[1]} min → ${firstOk} sur ${rs.length}`);
  const buckets = [[0, 10], [10, 20], [20, 30], [30, 45]];
  out.push(`Éliminations par partie : ${buckets.map(([a, b]) => `${a}-${b} min ${f1(rs.reduce((n, r) => n + r.eliminations.filter((e) => e.min >= a && e.min < b).length, 0) / Math.max(1, rs.length))}`).join(', ')}`);
  out.push(`Plus long combat sur un même lieu (médiane des parties) : ${f1(median(rs.map((r) => r.longestFight.seconds)) / 60)} min ; plus forte garnison (médiane) : ${Math.round(median(rs.map((r) => r.maxGarrison.men)))}`);
  const mean = (f: (r: Resume) => number) => f1(rs.reduce((n, r) => n + f(r), 0) / Math.max(1, rs.length));
  out.push(`Par partie (moyenne) : royaumes tombés avec leur dernier château ${mean((r) => r.castles.kingdomFalls)}, châteaux élevés ${mean((r) => r.castles.raised)}, châteaux pris devenus villes ${mean((r) => r.castles.demoted ?? 0)}, bans ${mean((r) => r.castles.bans)}, châteaux pris par un ban ${mean((r) => r.castles.banCastles)}, hommes désertés ${mean((r) => r.deserted ?? 0)}, grandes levées ${mean((r) => r.grand ?? 0)}, châteaux pris après 10 min ${mean((r) => r.castlesLate ?? 0)}`);
  const js = rs.map((r) => r.journal).filter((j): j is JournalStats => !!j);
  if (js.length) {
    const pc = (v: number | null) => (v === null ? '-' : `${Math.round(v * 100)} %`);
    const med = (v: (number | null)[]) => { const n = v.filter((x): x is number => x !== null); return n.length ? median(n) : null; };
    const sum = (f: (j: JournalStats) => number) => js.reduce((n, j) => n + f(j), 0);
    out.push(`Concentration (journal) : réunissables sur le château ennemi le plus proche / réunissables, après ${LATE} min (médiane des parties) ${pc(med(js.map((j) => j.possible)))} ; hommes amenés sur un château / réunissables de l'assaillant (médiane des parties, vagues regroupées) ${pc(med(js.map((j) => j.brought)))}`);
    out.push(`Attaques de châteaux après ${LATE} min (par partie) : ${f1(sum((j) => j.lateAttacks) / js.length)}, dont prises ${f1(sum((j) => j.lateTaken) / js.length)}, dont contre le plus grand royaume ${f1(sum((j) => j.lateOnLeader) / js.length)}`);
    const sizes = js.flatMap((j) => j.grandSizes);
    out.push(`Victoires : ${rs.filter((r) => r.single).length} sur ${rs.length} (${rs.filter((r) => r.single).map((r) => `${f1(r.minutes)} min`).join(', ') || 'aucune'}) ; châteaux élevés après ${LATE} min (par partie) ${f1(sum((j) => j.lateRaised) / js.length)} ; grandes levées : ${sizes.length} (taille médiane ${Math.round(median(sizes))}, plus grande ${Math.max(0, ...sizes)}) ; décisions « attend la prochaine grande levée » (par partie) ${f1(sum((j) => j.waits) / js.length)}`);
    const W = (f: (w: JournalStats['walls']) => number) => js.reduce((n, j) => n + f(j.walls), 0);
    const rate = (f: (w: JournalStats['walls']) => [number, number]) => { const n = W((w) => f(w)[0]), t = W((w) => f(w)[1]); return `${f1(n / js.length)} (${n ? Math.round((100 * t) / n) : 0} % pris)`; };
    const causes = [...new Set(js.flatMap((j) => Object.keys(j.walls.lost)))].sort();
    out.push(`Remparts (par partie) : chantiers ${f1(W((w) => w.started) / js.length)} (${f1(W((w) => w.men) / js.length)} hommes, ${Math.round((100 * W((w) => w.front)) / Math.max(1, W((w) => w.started)))} % à moins de 700 u d'un rival), achevés niveau I ${f1(W((w) => w.built[0]) / js.length)}, niveau II ${f1(W((w) => w.built[1]) / js.length)} ; lieux fortifiés attaqués ${rate((w) => w.fortifiedLieux)} ; batailles devant un lieu fortifié (hors châteaux) ${rate((w) => w.fortified)}, dont plus de 50 hommes ${rate((w) => w.fortifiedBig)} ; devant un lieu d'un royaume sans remparts, plus de 50 hommes ${rate((w) => w.bare)} ; château avec remparts ${rate((w) => w.castleWalls)}, sans ${rate((w) => w.castleBare)} ; pertes ${causes.map((c) => `${c} ${f1(W((w) => w.lost[c] ?? 0) / js.length)}`).join(', ') || 'aucune'}`);
    out.push(`Prises entre royaumes (par partie) : ${f1(sum((j) => j.gross) / js.length)} brutes, ${f1(sum((j) => j.net) / js.length)} nettes (prises moins reprises, par paire) : ${pc(sum((j) => j.net) / Math.max(1, sum((j) => j.gross)))} des prises comptent`);
  }
  {
    // Éclatement : médiane des parties encore en cours à cette minute (une partie finie ne compte plus).
    const at = (m: number) => rs.map((r) => r.pieces?.[m]).filter((p): p is NonNullable<typeof p> => !!p);
    const line = (label: string, f: (p: NonNullable<Resume['pieces'][number]>) => number, unit = '') => `${label} ${PIECES_MINUTES.filter((m) => at(m).length).map((m) => `${m}:${f1(median(at(m).map(f)))}${unit}`).join(' ')}`;
    out.push(`Éclatement des royaumes (médiane des parties en cours ; morceaux = territoires de terre qui ne se touchent pas) :`);
    out.push(`  ${line('morceaux par royaume (médiane)', (p) => p.med)} ; ${line('par l\'eau', (p) => p.waterMed)}`);
    out.push(`  ${line('le plus éclaté', (p) => p.max)} ; ${line('par l\'eau', (p) => p.waterMax)}`);
    out.push(`  ${line('plus grand royaume', (p) => p.big)} ; ${line('par l\'eau', (p) => p.waterBig)}`);
    out.push(`  ${line('part hors du morceau principal, royaume médian', (p) => p.outMed, ' %')} ; ${line('plus grand royaume', (p) => p.outBig, ' %')} ; ${line('par l\'eau', (p) => p.waterOutBig, ' %')}`);
  }
  {
    // Rework « routes » (docs/rework-routes.md §8)
    const rr = rs.map((r) => r.routes).filter((x): x is NonNullable<Resume['routes']> => !!x);
    if (rr.length) {
      const avg = (f: (x: NonNullable<Resume['routes']>) => number) => f1(rr.reduce((n, x) => n + f(x), 0) / rr.length);
      const steps = Math.max(0, ...rr.map((x) => x.curve.length));
      const curve = (f: (c: NonNullable<Resume['routes']>['curve'][number]) => number) => Array.from({ length: steps }, (_, k) => {
        const v = rr.map((x) => x.curve[k]).filter((c) => !!c).map(f);
        return v.length ? `${k * CURVE_STEP}:${f1(median(v))}` : '';
      }).filter(Boolean).join(' ');
      out.push(`Routes (médiane des parties en cours, toutes les ${CURVE_STEP} min) :`);
      out.push(`  forts par royaume en vie (médiane) ${curve((c) => c.fortsMed)} ; le plus de forts ${curve((c) => c.fortsMax)} ; forts neutres ${curve((c) => c.fortsNeutral)}`);
      out.push(`  villages neutres ${curve((c) => c.villagesNeutral)}`);
      out.push(`  armées en marche ${curve((c) => c.marching)} ; postées ${curve((c) => c.posted)}`);
      const cuts = rr.reduce((n, x) => n + x.cuts.n, 0), won = rr.reduce((n, x) => n + x.cuts.rearWon, 0), lost = rr.reduce((n, x) => n + x.cuts.rearLost, 0);
      out.push(`  par partie (moyenne) : colonnes coupées ${avg((x) => x.cuts.n)} (arrière de ${cuts ? Math.round(rr.reduce((n, x) => n + x.cuts.rearMen, 0) / cuts) : 0} hommes en moyenne ; il gagne ${cuts ? Math.round((100 * won) / cuts) : 0} %, est détruit ${cuts ? Math.round((100 * lost) / cuts) : 0} %) ; flèches ${avg((x) => x.arrows.shot)}, tués par elles ${avg((x) => x.arrows.kills)} ; ponts brûlés ${avg((x) => x.bridgesBurnt)}`);
      const sent = rr.reduce((n, x) => n + x.carts.sent, 0), pil = rr.reduce((n, x) => n + x.carts.pillaged, 0);
      out.push(`  charrettes ${avg((x) => x.carts.sent)} parties, ${avg((x) => x.carts.arrived)} arrivées, ${avg((x) => x.carts.pillaged)} pillées (${sent ? Math.round((100 * pil) / sent) : 0} %, ${avg((x) => x.carts.menPillaged)} recrues), ${avg((x) => x.carts.lost)} perdues`);
      const wins = rr.flatMap((x) => x.castleTakes.filter((c) => c.winner));
      out.push(`  effectif total sur la carte (garnisons et armées) ${curve((c) => c.men ?? 0)} ; plus forte garnison d'un fort ${curve((c) => c.garFort ?? 0)} ; d'un château ${curve((c) => c.garCastle ?? 0)}`);
      const sumR = (f: (x: NonNullable<Resume['routes']>) => number) => rr.reduce((n, x) => n + f(x), 0);
      out.push(`  armées en marche par royaume en vie (vues toutes les 10 s) : moyenne ${avg((x) => x.armies?.marchingMean ?? 0)}, plus haut (médiane des parties) ${f1(median(rr.map((x) => x.armies?.marchingMax ?? 0)))} ; taille des armées : moyenne ${avg((x) => x.armies?.sizeMean ?? 0)}, plus grosse (médiane des parties) ${f1(median(rr.map((x) => x.armies?.sizeMax ?? 0)))}`);
      out.push(`  plus forte garnison sur la partie (médiane des parties) : fort ${f1(median(rr.map((x) => x.garMax?.fort ?? 0)))}, château ${f1(median(rr.map((x) => x.garMax?.castle ?? 0)))} ; morts par partie ${avg((x) => x.deaths?.all ?? 0)}, dont par les flèches ${Math.round((100 * sumR((x) => x.deaths?.arrows ?? 0)) / Math.max(1, sumR((x) => x.deaths?.all ?? 0)))} %`);
      const ca = sumR((x) => x.castleAssaults?.n ?? 0), cw = sumR((x) => x.castleAssaults?.won ?? 0);
      out.push(`  assauts de château (par partie) ${f1(ca / rr.length)}, réussis ${f1(cw / rr.length)} (${ca ? Math.round((100 * cw) / ca) : 0} %)`);
      const why = [...new Set(rr.flatMap((x) => Object.keys(x.badArrivals ?? {})))].sort();
      out.push(`  arrivées sur une cible devenue invalide (par partie) ${f1(sumR((x) => Object.values(x.badArrivals ?? {}).reduce((a, b) => a + b, 0)) / rr.length)}${why.length ? ` : ${why.map((k) => `${k} ${f1(sumR((x) => x.badArrivals?.[k] ?? 0) / rr.length)}`).join(', ')}` : ''}`);
      const takes = rr.flatMap((x) => x.castleTakes.filter((c) => (c.army ?? 0) > 0));
      out.push(`  fusions d'armées (par partie) ${avg((x) => x.merges ?? 0)} ; plus grosse armée (médiane des parties) ${f1(median(rr.map((x) => x.maxArmy ?? 0)))}, (plus haut) ${Math.max(0, ...rr.map((x) => x.maxArmy ?? 0))} ; armée qui prend un château (hommes devant lui pendant l'assaut) médiane ${takes.length ? Math.round(median(takes.map((c) => c.army))) : '—'}, de ${takes.length ? Math.min(...takes.map((c) => c.army)) : '—'} à ${takes.length ? Math.max(...takes.map((c) => c.army)) : '—'} (${takes.length} prises)`);
      {
        const fr = rr.reduce((a, x) => ({ b: a.b + (x.fronts?.battles ?? 0), m: a.m + (x.fronts?.multi ?? 0), s: a.s + (x.fronts?.seconds ?? 0) }), { b: 0, m: 0, s: 0 });
        out.push(`  batailles à plusieurs fronts (par partie) ${avg((x) => x.fronts?.multi ?? 0)} sur ${f1(fr.b / rr.length)} batailles sur route, durée moyenne ${fr.m ? f1(fr.s / fr.m) : '—'} s ; renforts envoyés ${avg((x) => x.supply?.sent ?? 0)} (${avg((x) => x.supply?.men ?? 0)} hommes), rejoints ${avg((x) => x.supply?.joined ?? 0)}, entrés dans le lieu pris ${avg((x) => x.supply?.into ?? 0)}, rentrés ${avg((x) => x.supply?.back ?? 0)} ; villages ralliés ${avg((x) => x.rallied ?? 0)}`);
      }
      out.push(`  embuscades (par partie) posées ${avg((x) => x.ambush?.set ?? 0)}, charges ${avg((x) => x.ambush?.charges ?? 0)}, colonnes coupées ${avg((x) => x.ambush?.cuts ?? 0)} ; pactes signés ${avg((x) => x.pacts?.signed ?? 0)}, rompus ${avg((x) => x.pacts?.broken ?? 0)}`);
      {
        const ft = rr.reduce((a, x) => ({ n: a.n + (x.fortTakes?.n ?? 0), held: a.held + (x.fortTakes?.held ?? 0) }), { n: 0, held: 0 });
        out.push(`  décapitation (par partie) : assauts de château du leader (le plus de lieux) après 20 min ${avg((x) => x.leaderCastleAssaults ?? 0)} ; forts pris ${avg((x) => x.fortTakes?.n ?? 0)}, qui tiennent 5 min ${ft.n ? Math.round((100 * ft.held) / ft.n) : 0} % ; interceptions ${avg((x) => x.defense?.intercepts ?? 0)}, rappels et renforts ${avg((x) => x.defense?.recalls ?? 0)} ; forts pris gardés ${avg((x) => x.afterTake?.kept ?? 0)}, laissés (on continue) ${avg((x) => x.afterTake?.onward ?? 0)}`);
      }
      out.push(`  châteaux pris par le futur vainqueur : ${wins.length} (lieux juste après, médiane ${wins.length ? Math.round(median(wins.map((c) => c.lieux))) : '—'} ; forts ${wins.length ? f1(median(wins.map((c) => c.forts))) : '—'} ; hommes ${wins.length ? Math.round(median(wins.map((c) => c.men))) : '—'})`);
    }
  }
  if (failed.length) out.push(`Échecs : ${failed.join(', ')}`);
  out.push('');
  for (const r of rs) {
    out.push(`--- ${r.label} : ${r.single ? `survivant unique ${r.winner} à ${f1(r.minutes)} min` : `pas de survivant unique à ${f1(r.minutes)} min`}`);
    out.push(`  survivants : ${RELEVE_MINUTES.map((m) => `${m} min ${r.survivors[m] ?? '-'}`).join(', ')} ; courbe (${CURVE_STEP} min) : ${r.curve.join(' ')}`);
    out.push(`  plus grand royaume : ${RELEVE_MINUTES.map((m) => (r.biggest[m] ? `${m} min ${r.biggest[m].lieux} lieux (${f1(r.biggest[m].land)} % de la terre)` : `${m} min -`)).join(', ')}`);
    const pc = PIECES_MINUTES.filter((m) => r.pieces?.[m]);
    if (pc.length) out.push(`  morceaux (médiane des royaumes / le plus éclaté / plus grand royaume, par l'eau entre parenthèses) : ${pc.map((m) => { const p = r.pieces[m]; return `${m} min ${f1(p.med)}/${p.max}/${p.big} (${f1(p.waterMed)}/${p.waterMax}/${p.waterBig})`; }).join(', ')}`);
    out.push(`  plus long combat sur un même lieu : ${f1(r.longestFight.seconds / 60)} min (${r.longestFight.kind}, ${r.longestFight.assaults} assauts, dès ${f1(r.longestFight.atMin)} min) ; plus forte garnison : ${r.maxGarrison.men} (${r.maxGarrison.kind}, ${f1(r.maxGarrison.atMin)} min)`);
    out.push(`  royaumes tombés avec leur dernier château ${r.castles.kingdomFalls}, châteaux élevés ${r.castles.raised}, châteaux pris devenus villes ${r.castles.demoted ?? 0}, bans ${r.castles.bans}, châteaux pris par un ban ${r.castles.banCastles}, hommes désertés ${r.deserted ?? 0}, grandes levées ${r.grand ?? 0}, châteaux pris après 10 min ${r.castlesLate ?? 0}`);
    const j = r.journal;
    if (j) {
      const pc = (v: number | null) => (v === null ? '-' : `${Math.round(v * 100)} %`);
      out.push(`  concentration possible ${pc(j.possible)}, amenée ${pc(j.brought)} (${j.attacks} attaques de châteaux) ; après ${LATE} min : ${j.lateAttacks} attaques de châteaux, ${j.lateTaken} prises, ${j.lateOnLeader} contre le plus grand`);
      out.push(`  châteaux élevés après ${LATE} min ${j.lateRaised}${j.topRaiser ? ` (le plus : ${j.topRaiser.name}, ${j.topRaiser.n} dans la partie)` : ''} ; grandes levées ${j.grandSizes.length}, taille médiane ${Math.round(median(j.grandSizes))} ; « attend la prochaine grande levée » ${j.waits}`);
      out.push(`  prises entre royaumes ${j.gross}, nettes ${j.net} ; paires : ${j.pairs.slice(0, 3).map((p) => `${p.a}→${p.b} ${p.ab} / ${p.b}→${p.a} ${p.ba}`).join(' · ') || 'aucune'}`);
    }
    const R = r.routes;
    if (R) {
      out.push(`  routes : coupes ${R.cuts.n} (arrière gagne ${R.cuts.rearWon}, détruit ${R.cuts.rearLost}), flèches ${R.arrows.shot} (tués ${R.arrows.kills}), ponts brûlés ${R.bridgesBurnt}, charrettes ${R.carts.sent} (pillées ${R.carts.pillaged}, ${R.carts.menPillaged} recrues) ; forts (médiane / max / neutres) ${R.curve.map((c) => `${c.min}:${f1(c.fortsMed)}/${c.fortsMax}/${c.fortsNeutral}`).join(' ')} ; villages neutres ${R.curve.map((c) => c.villagesNeutral).join(' ')} ; armées en marche ${R.curve.map((c) => c.marching).join(' ')}`);
      out.push(`  armées en marche par royaume (moyenne / plus haut) ${f1(R.armies?.marchingMean ?? 0)} / ${R.armies?.marchingMax ?? 0} ; taille (moyenne / plus grosse) ${f1(R.armies?.sizeMean ?? 0)} / ${R.armies?.sizeMax ?? 0} ; effectif total ${R.curve.map((c) => `${c.min}:${c.men ?? 0}`).join(' ')} ; garnison max fort ${R.garMax?.fort ?? 0}, château ${R.garMax?.castle ?? 0} ; morts ${R.deaths?.all ?? 0} (flèches ${R.deaths?.arrows ?? 0}) ; assauts de château ${R.castleAssaults?.n ?? 0} (réussis ${R.castleAssaults?.won ?? 0}) ; arrivées invalides ${Object.entries(R.badArrivals ?? {}).map(([k, v]) => `${k} ${v}`).join(', ') || '0'}`);
      if (R.castleTakes.length) out.push(`  châteaux pris (minute, preneur : lieux / forts / hommes juste après) : ${R.castleTakes.map((c) => `${f1(c.min)} ${c.by}${c.winner ? ' (vainqueur)' : ''} ${c.lieux}/${c.forts}/${c.men}${c.army ? ` (assaut ${c.army})` : ''}`).join(' · ')}`);
      out.push(`  leader : assauts de château après 20 min ${R.leaderCastleAssaults ?? 0} ; forts pris ${R.fortTakes?.n ?? 0} (tiennent ${R.fortTakes?.held ?? 0}) ; interceptions ${R.defense?.intercepts ?? 0}, rappels et renforts ${R.defense?.recalls ?? 0} ; forts gardés ${R.afterTake?.kept ?? 0}, laissés ${R.afterTake?.onward ?? 0}`);
      out.push(`  plusieurs fronts ${R.fronts?.multi ?? 0} (${R.fronts?.multi ? f1((R.fronts.seconds) / R.fronts.multi) : '—'} s) ; renforts ${R.supply?.sent ?? 0} (${R.supply?.men ?? 0} h., rejoints ${R.supply?.joined ?? 0}, entrés ${R.supply?.into ?? 0}, rentrés ${R.supply?.back ?? 0}) ; villages ralliés ${R.rallied ?? 0}`);
      out.push(`  fusions ${R.merges ?? 0}, plus grosse armée ${R.maxArmy ?? 0} ; embuscades ${R.ambush?.set ?? 0} (charges ${R.ambush?.charges ?? 0}, coupes ${R.ambush?.cuts ?? 0}) ; pactes signés ${R.pacts?.signed ?? 0}, rompus ${R.pacts?.broken ?? 0}`);
    }
    out.push(`  éliminations (${r.eliminations.length}) : ${r.eliminations.map((e) => `${f1(e.min)} ${e.name} (par ${e.by}, ${e.maxLieux} lieux au plus)`).join(' · ') || 'aucune'}`);
  }
  return out.join('\n') + '\n';
}

function summaryCsv(rs: Game[]): string {
  const r1 = (v: number) => v.toFixed(1).replace('.', ',');
  const head = ['partie', 'carte', 'graine', 'joueurs', 'difficulte', 'duree_min', 'survivant_unique', 'vainqueur',
    ...RELEVE_MINUTES.map((m) => `survivants_${m}`), ...RELEVE_MINUTES.map((m) => `plus_grand_lieux_${m}`), ...RELEVE_MINUTES.map((m) => `plus_grand_terre_pct_${m}`),
    ...Array.from({ length: 10 }, (_, k) => `en_vie_${k * CURVE_STEP}`), 'eliminations', 'premiere_elimination_min', 'plus_long_combat_min', 'plus_long_combat_lieu', 'garnison_max', 'garnison_max_lieu', 'dates_eliminations_min', 'calcul_s', 'concentration_possible_pct', 'concentration_amenee_pct', 'attaques_chateaux', 'attaques_chateaux_tardives', 'chateaux_pris_tard', 'attaques_tardives_contre_le_plus_grand', 'prises_entre_royaumes', 'prises_nettes', 'chateaux_eleves_tard', 'grandes_levees', 'grande_levee_mediane', 'attend_grande_levee'];
  const rows = rs.map((r) => [r.label, r.map, r.seed, r.bots, r.difficulty, r1(r.minutes), r.single ? 'oui' : 'non', r.winner,
    ...RELEVE_MINUTES.map((m) => r.survivors[m] ?? ''), ...RELEVE_MINUTES.map((m) => r.biggest[m]?.lieux ?? ''), ...RELEVE_MINUTES.map((m) => (r.biggest[m] ? r1(r.biggest[m].land) : '')),
    ...Array.from({ length: 10 }, (_, k) => r.curve[k] ?? ''), r.eliminations.length, r.eliminations[0] ? r1(r.eliminations[0].min) : '', r1(r.longestFight.seconds / 60), r.longestFight.kind,
    r.maxGarrison.men, r.maxGarrison.kind, r.eliminations.map((e) => r1(e.min)).join(' '), Math.round(r.computeSeconds),
    ...(r.journal ? [r.journal.possible === null ? '' : Math.round(r.journal.possible * 100), r.journal.brought === null ? '' : Math.round(r.journal.brought * 100), r.journal.attacks, r.journal.lateAttacks, r.journal.lateTaken, r.journal.lateOnLeader, r.journal.gross, r.journal.net, r.journal.lateRaised, r.journal.grandSizes.length, Math.round(median(r.journal.grandSizes)), r.journal.waits] : Array(12).fill(''))].join(';'));
  return [head.join(';'), ...rows].join('\n') + '\n';
}
