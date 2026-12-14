import { CONFIG, type WorldView } from '@tdr/shared';
import { blasonSvg } from '../render/blason';
import { formatTime, hex } from './dom';
import type { MatchJournal } from './journal';
import type { CustomInfo } from './custom';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Partie personnalisée : marquée, avec la liste des options changées et le lien qui la relance. */
function customBlock(c: CustomInfo): string {
  const name = c.settings.name ? ` « ${esc(c.settings.name)} »` : '';
  const list = c.changes.length
    ? `<ul>${c.changes.map((x) => `<li>${esc(x.label)} : <b>${esc(x.value)}</b> <span class="muted">(normal ${esc(x.def)})</span></li>`).join('')}</ul>`
    : '<div class="muted">Aucune option changée : mêmes règles que la partie normale.</div>';
  return `<div class="custom-changes"><b>⚙ Partie personnalisée${name}</b> · ${c.changes.length} option${c.changes.length > 1 ? 's' : ''} changée${c.changes.length > 1 ? 's' : ''}${list}<button id="custom-link" title="Copie le lien qui relance exactement cette partie (même carte, mêmes réglages)">Copier le lien de la partie</button></div>`;
}

const HOW: Record<string, string> = { kingdom: 'Il ne reste qu’un royaume debout.', domination: '', score: '' };

const playTime = (tick: number) => formatTime(Math.max(0, tick), CONFIG.tickRate);

/** Deux ou trois phrases : ce qui a fait perdre (ou gagner), tirées du journal de partie. */
function explain(view: WorldView, j: MatchJournal, nameOf: (p: string) => string): string[] {
  const won = view.winners.includes(view.me.id);
  const out: string[] = [];
  if (won) out.push(`Votre royaume reste seul debout : ${j.neutrals} lieu${j.neutrals > 1 ? 'x' : ''} neutre${j.neutrals > 1 ? 's' : ''} et ${j.lieuxTaken} lieu${j.lieuxTaken > 1 ? 'x' : ''} ennemi${j.lieuxTaken > 1 ? 's' : ''} pris.`);
  else {
    const worst = [...j.lostTo].sort((a, b) => b[1] - a[1])[0];
    out.push(`Vous avez tenu jusqu’à ${j.peakLieux} lieu${j.peakLieux > 1 ? 'x' : ''} ; ${j.lieuxLost} vous ont été pris${worst ? `, dont ${worst[1]} par ${nameOf(worst[0])}` : ''}.`);
    if (j.neutrals < CONFIG.lieux.guide.count) out.push('Peu de neutres pris au début : ce sont eux qui donnent des recrues avant les premières guerres.');
    else if (j.firstNeutralTick !== null && j.firstNeutralTick > 2 * 60 * CONFIG.tickRate) out.push('Votre premier lieu neutre n’a été pris qu’après 2 min : les voisins ont grandi plus vite.');
    if (j.assaults >= 5) out.push(`${j.assaults} assauts reçus : gardez des hommes dans vos lieux de frontière, et renforcez (clic droit sur votre lieu) celui qui est attaqué.`);
  }
  if (out.length < 2) out.push(`Plus grand nombre d’hommes : ${j.peakSoldiers}.`);
  return out;
}

export function showGameOver(view: WorldView, journal: MatchJournal, nameOf: (p: string) => string, onClose: () => void, actions: { replay?: () => void; menu?: () => void; rewatch?: () => void; journal?: () => void } = {}, custom: CustomInfo | null = null) {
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
      ${view.victory && HOW[view.victory] ? `<div class="muted">${HOW[view.victory]}</div>` : ''}
      ${spect ? '' : `<div>Votre rang : <b>${view.me.rank ?? '—'}</b> / ${view.players.length} · survie ${playTime(view.me.survivedTicks)}${!won && view.me.cause ? ` · ${view.me.cause}` : ''}</div>
      <div class="why"><b>${won ? 'Pourquoi vous avez gagné' : 'Pourquoi vous avez perdu'}</b>${why.map((w) => `<p>${w}</p>`).join('')}</div>`}
      ${custom ? customBlock(custom) : ''}
      <table><tr class="muted"><td>Rang</td><td>Seigneur</td><td>${over ? 'Fin' : 'État'}</td></tr>${ranking.map((p) => `<tr class="${p.id === view.me.id ? 'me' : ''}"><td>${p.rank ?? '…'}</td><td>${blasonSvg(p.color, p.pattern, 14)} ${p.name}${p.id === view.me.id ? ' <i>(vous)</i>' : ''}</td><td>${view.winners.includes(p.id) ? 'vainqueur' : p.alive ? 'en vie' : 'éliminé'}</td></tr>`).join('')}</table>
      <div class="end-actions">${actions.journal ? `<button id="dl-journal" title="Toute la partie en un fichier JSON : événements, royaumes toutes les 10 s, décisions des bots, vos ordres et l’accéléré">📜 Télécharger le journal</button> ` : ''}${actions.rewatch ? `<button id="rewatch" title="La carte de toute la partie en ${CONFIG.lieux.replay.seconds} s">${over ? 'Revoir la partie' : 'Revoir jusqu’ici'} (accéléré)</button> ` : ''}<button id="restart" title="Mêmes réglages, même carte">Rejouer</button> <button id="to-menu">Accueil</button>${over ? '' : ' <button id="watch">Regarder la suite</button>'}${over ? ' <button id="watch">Voir la carte</button>' : ''}</div>
    </div>`;
  root.classList.remove('hidden');
  root.querySelector<HTMLButtonElement>('#restart')!.onclick = () => (actions.replay ? actions.replay() : location.reload());
  root.querySelector<HTMLButtonElement>("#to-menu")!.onclick = () => (actions.menu ? actions.menu() : (location.href = location.pathname));
  const dl = root.querySelector<HTMLButtonElement>('#dl-journal');
  if (dl && actions.journal) dl.onclick = actions.journal;
  const rw = root.querySelector<HTMLButtonElement>('#rewatch');
  if (rw && actions.rewatch) rw.onclick = actions.rewatch;
  const link = root.querySelector<HTMLButtonElement>('#custom-link');
  if (link && custom) link.onclick = () => {
    navigator.clipboard?.writeText(custom.link).then(() => (link.textContent = 'Lien copié'), () => prompt('Lien de la partie :', custom.link));
  };
  root.querySelector<HTMLButtonElement>('#watch')!.onclick = () => { root.classList.add('hidden'); onClose(); };
}
