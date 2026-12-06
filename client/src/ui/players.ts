import type { WorldView } from '@tdr/shared';
import { hex } from './dom';

/** Liste des joueurs : couleur, nom, vivant ou éliminé (alliances et « Traître » en phase 3). */
export class PlayersPanel {
  private root = document.getElementById('players')!;
  private key = '';

  update(view: WorldView) {
    const players = [...view.players].sort((a, b) => Number(b.alive) - Number(a.alive) || (a.rank ?? 0) - (b.rank ?? 0));
    const key = players.map((p) => `${p.id}${p.alive}`).join();
    if (key === this.key) return;
    this.key = key;
    this.root.innerHTML = `<div class="title">Joueurs</div>` + players.map((p) =>
      `<div class="player ${p.alive ? '' : 'dead'}"><span class="sw" style="background:${hex(p.color)}"></span>${p.name}${p.id === view.me.id ? ' <i>(vous)</i>' : ''}${p.alive ? '' : ` <span class="muted">† ${p.rank ?? ''}e</span>`}</div>`).join('');
  }
}
