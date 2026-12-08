import { CONFIG, type WorldView } from '@tdr/shared';
import { formatTime, hex } from './dom';
import type { MatchJournal } from './journal';
import { kingdomRanking } from './players';

const HOW = { kingdom: 'Un seul royaume (ou une seule alliance) subsiste.', domination: `Domination : un royaume (ou une alliance) pèse ${Math.round(CONFIG.domination.powerShare * 100)} % de la puissance de tous les royaumes en vie.`, score: `${CONFIG.score.at} min écoulées : victoire du royaume (ou de l’alliance) le plus puissant.` };

const playTime = (tick: number) => formatTime(Math.max(0, tick - CONFIG.placement.duration * CONFIG.tickRate), CONFIG.tickRate);

/** Deux ou trois phrases : ce qui a fait perdre (ou gagner), tirées du journal de partie. */
function explain(view: WorldView, j: MatchJournal, nameOf: (p: string) => string): string[] {
  const won = view.winners.includes(view.me.id);
  const out: string[] = [];
  const fall = j.falls[j.falls.length - 1];
  if (won) {
    out.push(`Votre royaume l’emporte${j.castlesTaken ? ` après ${j.castlesTaken} château${j.castlesTaken > 1 ? 'x' : ''} pris` : ''}.`);
  } else if (fall) {
    const att = fall.attacker ? ` (armée annoncée ~${fall.attacker})` : '';
    out.push(`Votre château a été détruit à ${playTime(fall.tick)} par ${nameOf(fall.by)}${att} ; votre réserve comptait ${fall.garrison} soldats.${j.falls.length > 1 ? ` Vous avez perdu ${j.falls.length} châteaux.` : ''}`);
  } else if (view.victory) {
    const ranking = kingdomRanking(view);
    const mine = ranking.find((r) => r.members.some((m) => m.id === view.me.id));
    const top = ranking[0];
    if (view.victory === 'score' && top && mine) out.push(`Au score, le royaume de ${top.lord.name} pesait ≈ ${top.power} en puissance, contre ≈ ${mine.power} pour le vôtre.`);
    else if (top) out.push(`Le royaume de ${top.lord.name} a réuni assez de joueurs pour dominer.`);
  }
  // ce qui a pesé : une ou deux causes, les plus marquantes d'abord
  const causes: [number, string][] = [];
  if (j.raided >= 3) causes.push([j.raided * 15, `${j.raided} pillages de vos champs (${j.raidGold} or volés) : chassez les armées posées dessus, elles bloquent la production.`]);
  if (j.convoysLost >= 3) causes.push([j.convoysLost * 10, `${j.convoysLost} de vos convois ont été pillés : une armée ennemie, même petite, prend tout ce qu’elle croise.`]);
  if (!won && j.neutrals === 0) causes.push([60, 'Vous n’avez pris aucune ville libre : c’est l’expansion la plus facile du début (les bourgs près de chez vous).']);
  else if (!won && j.firstNeutralTick !== null && j.firstNeutralTick - CONFIG.placement.duration * CONFIG.tickRate > 4 * 60 * CONFIG.tickRate) causes.push([30, 'Votre première ville libre n’a été prise qu’après 4 min : les voisins ont grandi plus vite.']);
  if (!won && fall && fall.attacker > fall.garrison * 2) causes.push([50, `L’assaut était plus de deux fois plus nombreux que votre réserve : prenez des villages pour la faire grandir, et répondez aux alertes de siège en envoyant une armée.`]);
  causes.sort((a, b) => b[0] - a[0]);
  for (const [, c] of causes.slice(0, out.length ? 2 : 3)) out.push(c);
  if (out.length < 2 && !won) out.push(`Votre plus grande armée : ${j.peakSoldiers} soldats.`);
  return out;
}

export function showGameOver(view: WorldView, journal: MatchJournal, nameOf: (p: string) => string, onClose: () => void, actions: { replay?: () => void; menu?: () => void } = {}) {
  const root = document.getElementById('overlay')!;
  const won = view.winners.includes(view.me.id);
  const over = view.phase === 'over';
  const ranking = [...view.players].sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));
  const winnerLord = view.winners[0];
  const spect = view.spectator;
  const title = spect ? 'Partie terminée' : won ? 'Victoire !' : over ? 'Défaite' : 'Éliminé';
  const why = spect ? [] : explain(view, journal, nameOf);
  root.innerHTML = `
    <div class="card">
      <h2>${title}</h2>
      ${over && winnerLord ? `<div class="winner">👑 Vainqueur : <b style="color:${hex(view.players.find((p) => p.id === winnerLord)?.color ?? 0xffffff)}">${nameOf(winnerLord)}</b>${view.winners.length > 1 ? ` et ${view.winners.length - 1} allié${view.winners.length > 2 ? 's' : ''}` : ''}</div>` : ''}
      ${view.victory ? `<div class="muted">${HOW[view.victory]}</div>` : ''}
      ${spect ? '' : `<div>Votre rang : <b>${view.me.rank ?? '—'}</b> / ${view.players.length} · survie ${playTime(view.me.survivedTicks)}${!won && view.me.cause ? ` · ${view.me.cause}` : ''}</div>
      <div class="why"><b>${won ? 'Pourquoi vous avez gagné' : 'Pourquoi vous avez perdu'}</b>${why.map((w) => `<p>${w}</p>`).join('')}</div>`}
      <table><tr class="muted"><td>Rang</td><td>Joueur</td><td>${over ? 'Fin' : 'État'}</td></tr>${ranking.map((p) => `<tr class="${p.id === view.me.id ? 'me' : ''}"><td>${p.rank ?? '…'}</td><td><span class="sw" style="background:${hex(p.color)}"></span>${p.name}${p.id === view.me.id ? ' <i>(vous)</i>' : ''}</td><td>${view.winners.includes(p.id) ? 'vainqueur' : p.alive ? 'en vie' : 'éliminé'}</td></tr>`).join('')}</table>
      <div class="end-actions"><button id="restart" title="Mêmes réglages, même carte">Rejouer</button> <button id="to-menu">Menu</button>${over ? '' : ' <button id="watch">Regarder la suite</button>'}${over ? ' <button id="watch">Voir la carte</button>' : ''}</div>
    </div>`;
  root.classList.remove('hidden');
  root.querySelector<HTMLButtonElement>('#restart')!.onclick = () => (actions.replay ? actions.replay() : location.reload());
  root.querySelector<HTMLButtonElement>("#to-menu")!.onclick = () => (actions.menu ? actions.menu() : (location.href = location.pathname));
  root.querySelector<HTMLButtonElement>('#watch')!.onclick = () => { root.classList.add('hidden'); onClose(); };
}
