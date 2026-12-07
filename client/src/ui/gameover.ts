import { CONFIG, type WorldView } from '@tdr/shared';
import { formatTime, hex } from './dom';
import type { MatchJournal } from './journal';
import { kingdomRanking } from './players';

const HOW = { kingdom: 'Un seul royaume subsiste.', domination: 'Domination : un royaume rassemble assez de joueurs en vie.', score: `${CONFIG.score.at} min écoulées : victoire du royaume le plus puissant.` };

const playTime = (tick: number) => formatTime(Math.max(0, tick - CONFIG.placement.duration * CONFIG.tickRate), CONFIG.tickRate);

/** Deux ou trois phrases : ce qui a fait perdre (ou gagner), tirées du journal de partie. */
function explain(view: WorldView, j: MatchJournal, nameOf: (p: string) => string): string[] {
  const won = view.winners.includes(view.me.id);
  const out: string[] = [];
  const fall = j.falls[j.falls.length - 1];
  if (won) {
    out.push(view.me.overlord ? `Votre seigneur ${nameOf(view.me.overlord)} l’emporte : en vassal, vous gagnez avec lui.` : `Votre royaume l’emporte${j.castlesTaken ? ` après ${j.castlesTaken} château${j.castlesTaken > 1 ? 'x' : ''} pris` : ''}.`);
  } else if (fall) {
    const att = fall.attacker ? ` (armée annoncée ~${fall.attacker})` : '';
    out.push(`Votre château est tombé à ${playTime(fall.tick)} face à ${nameOf(fall.by)}${att} ; il gardait ${fall.garrison} soldats.${j.falls.length > 1 ? ` C’était votre ${j.falls.length}e chute.` : ''}`);
  } else if (view.victory) {
    const ranking = kingdomRanking(view);
    const mine = ranking.find((r) => r.members.some((m) => m.id === view.me.id));
    const top = ranking[0];
    if (view.victory === 'score' && top && mine) out.push(`Au score, le royaume de ${top.lord.name} pesait ≈ ${top.power} en puissance, contre ≈ ${mine.power} pour le vôtre.`);
    else if (top) out.push(`Le royaume de ${top.lord.name} a réuni assez de joueurs pour dominer.`);
  }
  // ce qui a pesé : une ou deux causes, les plus marquantes d'abord
  const causes: [number, string][] = [];
  if (j.desertSec >= 20) causes.push([j.desertSec, `Votre caisse est restée vide ${Math.round(j.desertSec)} s : vos soldats impayés ont déserté. Gardez des revenus au-dessus de l’entretien.`]);
  else if (j.brokeSec >= 30) causes.push([j.brokeSec * 0.8, `Votre caisse a été vide ${Math.round(j.brokeSec)} s : sans or, aucun soldat n’est produit.`]);
  if (j.raided >= 3) causes.push([j.raided * 15, `${j.raided} de vos champs ont été pillés et détruits (${j.raidGold} or volés) : une tour ou une garnison proche les protège.`]);
  if (j.convoysLost >= 3) causes.push([j.convoysLost * 10, `${j.convoysLost} de vos convois ont été pillés : une route proche d’une garnison les protège, et un pillard doit compter au moins ${CONFIG.army.minAttack} soldats.`]);
  if (!won && j.neutrals === 0) causes.push([60, 'Vous n’avez pris aucun camp ni site : c’est l’or et le revenu les plus faciles du début.']);
  else if (!won && j.firstNeutralTick !== null && j.firstNeutralTick - CONFIG.placement.duration * CONFIG.tickRate > 4 * 60 * CONFIG.tickRate) causes.push([30, 'Votre premier camp ou site n’a été pris qu’après 4 min : les voisins ont grandi plus vite.']);
  if (!won && fall && fall.attacker > fall.garrison * 2) causes.push([50, `L’assaut était plus de deux fois plus nombreux que votre garnison : une tour aurait donné l’alerte, un rappel de vos armées l’aurait peut-être tenu.`]);
  causes.sort((a, b) => b[0] - a[0]);
  for (const [, c] of causes.slice(0, out.length ? 2 : 3)) out.push(c);
  if (out.length < 2 && !won) out.push(`Votre plus grande armée : ${j.peakSoldiers} soldats.`);
  return out;
}

export function showGameOver(view: WorldView, journal: MatchJournal, nameOf: (p: string) => string, onClose: () => void) {
  const root = document.getElementById('overlay')!;
  const won = view.winners.includes(view.me.id);
  const over = view.phase === 'over';
  const ranking = [...view.players].sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));
  const winnerLord = view.winners.find((w) => !view.players.find((p) => p.id === w)?.overlord) ?? view.winners[0];
  const spect = view.spectator;
  const title = spect ? 'Partie terminée' : won ? 'Victoire !' : over ? 'Défaite' : 'Éliminé';
  const why = spect ? [] : explain(view, journal, nameOf);
  root.innerHTML = `
    <div class="card">
      <h2>${title}</h2>
      ${over && winnerLord ? `<div class="winner">👑 Vainqueur : <b style="color:${hex(view.players.find((p) => p.id === winnerLord)?.color ?? 0xffffff)}">${nameOf(winnerLord)}</b>${view.winners.length > 1 ? ` et ${view.winners.length - 1} vassa${view.winners.length > 2 ? 'ux' : 'l'} ou allié${view.winners.length > 2 ? 's' : ''}` : ''}</div>` : ''}
      ${view.victory ? `<div class="muted">${HOW[view.victory]}</div>` : ''}
      ${spect ? '' : `<div>Votre rang : <b>${view.me.rank ?? '—'}</b> / ${view.players.length} · survie ${playTime(view.me.survivedTicks)}${!won && view.me.cause ? ` · ${view.me.cause}` : ''}</div>
      <div class="why"><b>${won ? 'Pourquoi vous avez gagné' : 'Pourquoi vous avez perdu'}</b>${why.map((w) => `<p>${w}</p>`).join('')}</div>`}
      <table><tr class="muted"><td>Rang</td><td>Joueur</td><td>${over ? 'Fin' : 'État'}</td></tr>${ranking.map((p) => `<tr class="${p.id === view.me.id ? 'me' : ''}"><td>${p.rank ?? '…'}</td><td><span class="sw" style="background:${hex(p.color)}"></span>${p.name}${p.id === view.me.id ? ' <i>(vous)</i>' : ''}</td><td>${view.winners.includes(p.id) ? 'vainqueur' : p.alive ? (p.overlord ? `vassal de ${nameOf(p.overlord)}` : 'en vie') : 'éliminé'}</td></tr>`).join('')}</table>
      <button id="restart">Rejouer</button>${over ? '' : ' <button id="watch">Regarder la suite</button>'}${over ? ' <button id="watch">Voir la carte</button>' : ''}
    </div>`;
  root.classList.remove('hidden');
  root.querySelector<HTMLButtonElement>('#restart')!.onclick = () => location.reload();
  root.querySelector<HTMLButtonElement>('#watch')!.onclick = () => { root.classList.add('hidden'); onClose(); };
}
