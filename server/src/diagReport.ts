// Agrège les diagnostics JSON produits par diag.ts :
//   npm run diag:report -- logs/diag/avant [logs/diag/apres]
// Avec deux dossiers : tableau comparatif avant / après en fin de rapport.
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const load = (dir: string): Any[] => readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')));
const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : NaN);
const f1 = (x: number) => (Number.isFinite(x) ? x.toFixed(1) : '—');
const f0 = (x: number) => (Number.isFinite(x) ? Math.round(x).toString() : '—');
const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)} %` : '—');
const pad = (s: string | number, n: number) => String(s).padStart(n);

function report(dir: string) {
  const runs = load(dir);
  console.log(`\n######## ${dir} — ${runs.length} parties ########\n`);
  const nb = Math.max(...runs.map((r) => r.buckets.length));

  console.log('— Par tranche de 2 minutes (moyennes sur les parties encore en cours) —');
  console.log('min    joueurs royaumes | attaques réussies chutes vassal. rébell. élimin. | armée moy/max | soldats/joueur | défense eff. niv1  niv2  niv3 | revenu brut  entretenable');
  for (let i = 0; i < nb; i++) {
    const bs = runs.map((r) => r.buckets[i]).filter(Boolean);
    const g = (k: string) => avg(bs.map((b: Any) => b[k]));
    const d = (l: number) => avg(bs.map((b: Any) => b.defense[l]).filter((x: Any) => x.n > 0).map((x: Any) => x.effAvg));
    console.log(
      `${pad(bs[0].from, 2)}-${pad(bs[0].from + 2, 2)} ${pad(f1(g('alive')), 7)} ${pad(f1(g('kingdoms')), 8)} | ${pad(f1(g('attacks')), 8)} ${pad(f1(g('success')), 8)} ${pad(f1(g('falls')), 6)} ${pad(f1(g('vassalised')), 7)} ${pad(f1(g('rebellions')), 7)} ${pad(f1(g('eliminations')), 7)} | ${pad(f0(g('armyAvg')), 5)} / ${pad(f0(g('armyMax')), 4)} | ${pad(f0(g('soldiersPerPlayerAvg')), 14)} | ${pad(f0(d(0)), 17)} ${pad(f0(d(1)), 5)} ${pad(f0(d(2)), 5)} | ${pad(f1(g('grossIncomeAvg')), 11)} ${pad(f0(g('sustainable')), 13)}`,
    );
  }

  // issues des attaques
  const attacks = runs.flatMap((r) => r.attacks);
  // mort au contact de la cible dans le tick même où le siège commence : c'est un siège perdu
  for (const a of attacks) if (a.outcome === 'interceptee_devant_la_cible' && a.deathDist !== null && a.deathDist < 100) a.outcome = 'battue_au_siege';
  const out: Record<string, number> = {};
  for (const a of attacks) out[a.outcome] = (out[a.outcome] ?? 0) + 1;
  const fresh = attacks.filter((a) => !a.relaunch);
  console.log(`\n— Attaques de châteaux : ${attacks.length} envois (${f1(attacks.length / runs.length)} par partie), dont ${fresh.length} nouvelles attaques (hors relances < 1 min sur la même cible) —`);
  for (const [k, v] of Object.entries(out).sort((a, b) => b[1] - a[1])) console.log(`  ${k.padEnd(22)} ${pad(v, 6)}  ${pct(v, attacks.length)}`);
  const sieges = attacks.filter((a) => a.arrival);
  const won = sieges.filter((a) => a.outcome === 'succes'), lost = sieges.filter((a) => a.outcome === 'battue_au_siege');
  const ratio = (xs: Any[]) => avg(xs.map((a) => a.arrival.count / Math.max(1, a.arrival.garrison * a.arrival.mult)));
  console.log(`  arrivées au siège : ${sieges.length} ; rapport effectif / (garnison × bonus) à l'arrivée : réussies ${f1(ratio(won))}, battues ${f1(ratio(lost))}`);
  const ws = attacks.filter((a) => a.outcome === 'interceptee_devant_la_cible' || a.outcome === 'detruite_en_route');
  console.log(`  armées détruites avant le siège : distance moyenne au départ ${f0(avg(ws.map((a) => a.startDist)))}, à la mort ${f0(avg(ws.map((a) => a.deathDist ?? NaN)))}`);
  const rec = attacks.filter((a) => a.outcome === 'rappel_maison');
  console.log(`  rappels : après ${f0(avg(rec.map((a) => (a.end - a.start) * 60)))} s de marche en moyenne`);
  console.log(`  effectif moyen au départ : ${f0(avg(attacks.map((a) => a.count)))} ; au départ des attaques réussies : ${f0(avg(attacks.filter((a) => a.outcome === 'succes').map((a) => a.count)))}`);
  const byLvl = [0, 1, 2].map((l) => attacks.filter((a) => a.level === l));
  console.log(`  par niveau de la cible : ${byLvl.map((xs, l) => `niv${l + 1} ${xs.length} lancées / ${xs.filter((a) => a.outcome === 'succes').length} réussies`).join(' ; ')}`);

  // trajets
  console.log('\n— Temps pour traverser une demi-carte (2400 unités, chemins réels) —');
  const counts = Object.keys(runs[0].travel);
  console.log('  ' + counts.map((c) => `${c} soldats : ${f0(avg(runs.flatMap((r) => r.travel[c])))} s`).join(' | '));

  // personnalités
  console.log('\n— Par personnalité —');
  const perso = [...new Set(runs.flatMap((r) => Object.keys(r.decisions)))];
  for (const p of perso) {
    let bots = 0, idle = 0;
    for (const r of runs) for (const b of r.buckets) if (b.idle[p] && b.from >= 2) { bots += b.idle[p].bots; idle += b.idle[p].noAttack; }
    const dec: Record<string, number> = {};
    for (const r of runs) for (const [k, v] of Object.entries(r.decisions[p] ?? {})) dec[k] = (dec[k] ?? 0) + (v as number);
    const total = Object.entries(dec).filter(([k]) => k !== 'armee_rappelee_defense').reduce((s, [, v]) => s + v, 0);
    const nr = runs.map((r) => r.needRatios[p]).filter((x: Any) => x && x.n > 0);
    const launched = attacks.filter((a) => a.pers === p);
    console.log(`  ${p.padEnd(13)} sans attaque : ${pct(idle, bots)} des tranches (à partir de 2 min) ; ${launched.length} attaques, ${launched.filter((a) => a.outcome === 'succes').length} réussies ; rappels défensifs d'armées en marche : ${dec.armee_rappelee_defense ?? 0}`);
    console.log(`  ${''.padEnd(13)} décisions : ${Object.entries(dec).filter(([k]) => k !== 'armee_rappelee_defense').sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${pct(v, total)}`).join(', ')}`);
    if (nr.length) console.log(`  ${''.padEnd(13)} quand la force manque : besoin / disponible médian ${f1(avg(nr.map((x: Any) => x.median)))}`);
  }

  // conquête, diplomatie, mercenaires, feu
  if (runs[0].diplo) {
    const sum = (f: (r: Any) => number) => runs.reduce((s, r) => s + f(r), 0);
    const at = (m: number) => avg(runs.map((r) => r.kingdomsAt?.[m]).filter((x: Any) => x !== undefined && x !== null));
    console.log('\n— Conquête et diplomatie (moyennes par partie ; une partie finie compte pour la suite avec son dernier état) —');
    const atEnd = (m: number) => avg(runs.map((r) => r.kingdomsAt?.[m] ?? (r.over && r.endMin < m ? r.finalKingdoms.length : NaN)).filter((x: number) => Number.isFinite(x)));
    console.log(`  royaumes restants : min 10 → ${f1(at(10))} | min 15 → ${f1(atEnd(15))} | min 20 → ${f1(atEnd(20))}  (parties encore en cours : min 15 ${runs.filter((r) => r.kingdomsAt?.[15] !== undefined).length}, min 20 ${runs.filter((r) => r.kingdomsAt?.[20] !== undefined).length})`);
    console.log(`  allégeances volontaires : ${f1(sum((r) => r.diplo.fealties) / runs.length)} (propositions ${f1(sum((r) => r.diplo.fealtyOffers) / runs.length)}) ; alertes « vassal attaqué » : ${f1(sum((r) => r.diplo.vassalAlerts) / runs.length)}`);
    console.log(`  chutes en cascade : ${f1(sum((r) => r.diplo.cascades) / runs.length)} seigneurs tombés avec leurs vassaux, ${f1(sum((r) => r.diplo.cascadeVassals) / runs.length)} vassaux transférés`);
    console.log(`  grandes armées annoncées : ${f1(sum((r) => r.diplo.marches) / runs.length)}`);
    const merc = attacks.filter((a) => a.merc);
    console.log(`  mercenaires : ${f1(sum((r) => r.diplo.mercsBought) / runs.length)} achats (${f0(sum((r) => r.diplo.mercSoldiers) / Math.max(1, sum((r) => r.diplo.mercsBought)))} soldats en moyenne) ; assauts de château : ${merc.length}, réussis ${merc.filter((a) => a.outcome === 'succes').length} (${pct(merc.filter((a) => a.outcome === 'succes').length, merc.length)})`);
    console.log(`  incendies : ${f1(sum((r) => r.fireStats.fires) / runs.length)} allumés ; ${f0(sum((r) => r.fireStats.cellsBurnt) / runs.length)} cases brûlées, ${f1(sum((r) => r.fireStats.fireBuildingsDestroyed) / runs.length)} bâtiments détruits, ${f0(sum((r) => r.fireStats.fireHpDamage) / runs.length)} PV de dégâts, ${f0(sum((r) => r.fireStats.fireSoldiersKilled) / runs.length)} soldats tués`);
    const S = attacks.filter((a) => a.arrival && a.count > 0 && a.lastCount !== undefined);
    const loss = S.map((a) => 1 - a.arrival.count / a.count);
    const big = S.filter((a) => a.count >= 80).map((a) => 1 - a.arrival.count / a.count);
    console.log(`  pertes avant le siège (tours, interceptions) : médiane ${pct(loss.sort((x, y) => x - y)[Math.floor(loss.length / 2)] ?? 0, 1)} ; armées < 30 % de pertes : ${pct(loss.filter((l) => l < 0.3).length, loss.length)} (≥ 80 soldats : ${pct(big.filter((l) => l < 0.3).length, big.length)})`);
  }

  // fin de partie
  const over = runs.filter((r) => r.over);
  const winners: Record<string, number> = {};
  for (const r of runs) {
    // personnalité du seigneur du royaume vainqueur (ou en tête)
    const lord = r.over ? r.finalKingdoms.find((k: Any) => r.winners.includes(k.lord)) : [...r.finalKingdoms].sort((a: Any, b: Any) => b.members - a.members)[0];
    const key = r.over ? lord?.pers ?? '?' : `(${lord?.pers} en tête)`;
    winners[key] = (winners[key] ?? 0) + 1;
  }
  const victories: Record<string, number> = {};
  for (const r of over) victories[r.victory] = (victories[r.victory] ?? 0) + 1;
  const summary = {
    finished: over.length / runs.length,
    duration: avg(runs.map((r) => (r.over ? r.endMin : r.buckets.length * 2))),
    atScore: runs.filter((r) => r.victory === 'score').length,
    firstFall: avg(runs.map((r) => r.firstFall).filter((x) => x !== null)),
    kingdomsEnd: avg(runs.map((r) => r.finalKingdoms.length)),
    winners, victories,
  };
  console.log(`\n— Fin de partie — terminées : ${pct(over.length, runs.length)} ; durée moyenne ${f1(summary.duration)} min ; 1er château tombé à ${f1(summary.firstFall)} min ; royaumes à la fin ${f1(summary.kingdomsEnd)}`);
  console.log(`  types de victoire : ${JSON.stringify(victories)} ; gagnants : ${Object.entries(winners).map(([k, v]) => `${k} ${f1(v)}`).join(', ')}`);
  return summary;
}

const dirs = process.argv.slice(2).map((d) => resolve(process.env.INIT_CWD ?? process.cwd(), d));
const sums = dirs.map(report);
if (sums.length === 2) {
  const [a, b] = sums;
  console.log('\n######## Comparaison avant / après ########');
  console.log(`  parties terminées     ${pad(pct(a.finished, 1), 6)} → ${pct(b.finished, 1)}`);
  console.log(`  durée moyenne         ${pad(f1(a.duration), 6)} → ${f1(b.duration)} min`);
  console.log(`  1er château tombé     ${pad(f1(a.firstFall), 6)} → ${f1(b.firstFall)} min`);
  console.log(`  royaumes à la fin     ${pad(f1(a.kingdomsEnd), 6)} → ${f1(b.kingdomsEnd)}`);
  console.log(`  fins au score         ${pad(a.atScore, 6)} → ${b.atScore} / ${dirs.length && 20}`);
  console.log(`  types de victoire     ${JSON.stringify(a.victories)} → ${JSON.stringify(b.victories)}`);
}
