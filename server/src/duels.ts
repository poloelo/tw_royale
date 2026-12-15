// Duels de combat (docs/rework-routes.md, « Combat ») : `npm run duels -w server`. Petites batailles construites à la
// main, sans bots : durée, pertes de chaque camp, hommes au contact au fil du temps.
import { CONFIG, DUEL_KINDS, DUEL_LABEL, runDuel, type DuelKind } from '@tdr/shared';

const SIZES: [number, number][] = [[50, 10], [20, 20], [10, 50], [30, 15]];
const SIZES_OF: Partial<Record<DuelKind, [number, number][]>> = { fort: [[20, 20], [30, 15], [40, 20], [80, 20]], chateau: [[60, 50], [100, 50]] };
const C = CONFIG.routes.combat;
console.log(`Règle : au contact min(effectif, ${C.front} × (effectif / ennemi) ^ ${C.flank}) hommes (devant un fort ou un château : ${C.siegeFront} au plus de chaque côté), ${C.kill} mort par homme au contact et par seconde${C.randomLoss ? " (part d’"+"homme tirée au sort)" : ""}, garnison × ${C.garrisonMult}`);
for (const kind of DUEL_KINDS) {
  console.log(`\n## ${DUEL_LABEL[kind]}`);
  console.log('A contre B | durée | pertes A | pertes B | restent A / B | vainqueur | au contact A/B à 0, 5, 10, 20, 30 s | remarque');
  for (const [nA, nB] of SIZES_OF[kind] ?? SIZES) {
    const r = runDuel(kind, nA, nB);
    const at = (t: number) => { const s = r.samples.find((x) => x.t === t); return s ? `${Math.round(s.frontA)}/${Math.round(s.frontB)}` : '–'; };
    const dur = r.duration === null ? '–' : `${r.duration.toFixed(1)} s${r.ended ? '' : ' (pas finie)'}`;
    const extra = [r.note, r.arrowKills ? `${r.arrowKills} tués par les flèches (${Math.round((100 * r.arrowKills) / Math.max(1, r.lostA + r.lostB))} % des morts)` : '', r.cuts ? `${r.cuts} coupe(s), B en ${r.pieces} morceau(x)` : ''].filter(Boolean).join(' ; ');
    console.log(`${nA} contre ${nB} | ${dur} | ${r.lostA} | ${r.lostB} | ${r.leftA} / ${r.leftB} | ${r.winner ?? 'aucun'} | ${[0, 5, 10, 20, 30].map(at).join(' · ')} | ${extra}`);
  }
}
