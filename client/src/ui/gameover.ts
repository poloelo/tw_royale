import { CONFIG, type WorldView } from '@tdr/shared';
import { formatTime, hex } from './dom';

export function showGameOver(view: WorldView, onClose: () => void) {
  const root = document.getElementById('overlay')!;
  const won = view.winners.includes(view.me.id);
  const ranking = [...view.players].sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));
  root.innerHTML = `
    <div class="card">
      <h2>${won ? 'Victoire !' : 'Éliminé'}</h2>
      <div>Rang <b>${view.me.rank ?? '—'}</b> / ${view.players.length} · survie ${formatTime(view.me.survivedTicks, CONFIG.tickRate)}</div>
      ${won ? '' : `<div class="cause">Cause : <b>${view.me.cause ?? '—'}</b></div>`}
      <table>${ranking.map((p) => `<tr><td>${p.rank ?? '…'}</td><td><span class="sw" style="background:${hex(p.color)}"></span>${p.name}</td><td>${p.alive ? 'en vie' : 'éliminé'}</td></tr>`).join('')}</table>
      <button id="restart">Rejouer</button> <button id="watch">Regarder la suite</button>
    </div>`;
  root.classList.remove('hidden');
  root.querySelector<HTMLButtonElement>('#restart')!.onclick = () => location.reload();
  root.querySelector<HTMLButtonElement>('#watch')!.onclick = () => { root.classList.add('hidden'); onClose(); };
}
