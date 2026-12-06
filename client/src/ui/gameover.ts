import { CONFIG, type WorldView } from '@tdr/shared';
import { formatTime, hex } from './dom';

const HOW = { kingdom: 'Un seul royaume subsiste.', domination: `Domination : un royaume rassemble ${Math.round(CONFIG.domination.share * 100)} % des joueurs en vie.`, crown: 'La Couronne : le centre a été tenu sans interruption.', score: 'Temps écoulé : victoire du royaume le plus puissant.' };

export function showGameOver(view: WorldView, onClose: () => void) {
  const root = document.getElementById('overlay')!;
  const won = view.winners.includes(view.me.id);
  const ranking = [...view.players].sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));
  root.innerHTML = `
    <div class="card">
      <h2>${won ? 'Victoire !' : view.me.alive ? 'Défaite' : 'Éliminé'}</h2>
      ${view.victory ? `<div>${HOW[view.victory]}</div>` : ''}
      <div>Rang <b>${view.me.rank ?? '—'}</b> / ${view.players.length} · survie ${formatTime(view.me.survivedTicks, CONFIG.tickRate)}</div>
      ${won ? '' : `<div class="cause">Cause : <b>${view.me.cause ?? '—'}</b></div>`}
      <table>${ranking.map((p) => `<tr><td>${p.rank ?? '…'}</td><td><span class="sw" style="background:${hex(p.color)}"></span>${p.name}</td><td>${p.alive ? 'en vie' : 'éliminé'}</td></tr>`).join('')}</table>
      <button id="restart">Rejouer</button> <button id="watch">Regarder la suite</button>
    </div>`;
  root.classList.remove('hidden');
  root.querySelector<HTMLButtonElement>('#restart')!.onclick = () => location.reload();
  root.querySelector<HTMLButtonElement>('#watch')!.onclick = () => { root.classList.add('hidden'); onClose(); };
}
