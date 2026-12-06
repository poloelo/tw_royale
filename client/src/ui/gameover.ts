import { CONFIG, MONSTER_DEFS, type BoardView } from '@tdr/shared';
import { formatTime } from './dom';

const sourceName = (s: string) => (s === 'wave' ? 'vagues de base' : `envoi de ${s}`);

export function showGameOver(view: BoardView, onRestart: () => void) {
  const root = document.getElementById('overlay')!;
  const main = view.leaks[0];
  const rows = view.leaks.slice(0, 6).map((l) =>
    `<tr><td>${MONSTER_DEFS[l.kind].name}</td><td>${sourceName(l.source)}</td><td>×${l.count}</td><td><b>-${l.damage} PV</b></td></tr>`).join('');
  root.innerHTML = `
    <div class="card">
      <h2>Éliminé</h2>
      <div>Vague ${view.wave.number} · survie ${formatTime(view.eliminatedTick ?? view.tick, CONFIG.tickRate)}</div>
      <div class="cause">Cause principale : <b>${main ? `${MONSTER_DEFS[main.kind].name} (${sourceName(main.source)}), -${main.damage} PV` : '—'}</b></div>
      <table>${rows}</table>
      <button id="restart">Rejouer</button>
    </div>`;
  root.classList.remove('hidden');
  root.querySelector<HTMLButtonElement>('#restart')!.onclick = onRestart;
}
