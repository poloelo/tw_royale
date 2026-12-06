import { PERSONALITY_NAMES, type WorldView } from '@tdr/shared';
import { hex } from './dom';

/** Liste des joueurs groupés par royaume (seigneur puis vassaux), éliminés en bas. */
export class PlayersPanel {
  private root = document.getElementById('players')!;
  private key = '';

  constructor(private debug: boolean) {}

  update(view: WorldView) {
    const alive = view.players.filter((p) => p.alive);
    const dead = view.players.filter((p) => !p.alive).sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0));
    const key = view.players.map((p) => `${p.id}${p.alive}${p.overlord}`).join();
    if (key === this.key) return;
    this.key = key;
    const lords = alive.filter((p) => !p.overlord || !alive.some((o) => o.id === p.overlord));
    const size = (id: string) => alive.filter((p) => p.overlord === id).length;
    lords.sort((a, b) => size(b.id) - size(a.id));
    const line = (p: (typeof view.players)[number], cls = '') =>
      `<div class="player ${cls} ${p.alive ? '' : 'dead'}"><span class="sw" style="background:${hex(p.color)}"></span>${p.name}${p.id === view.me.id ? ' <i>(vous)</i>' : ''}` +
      `${this.debug && p.personality ? ` <span class="pers">${PERSONALITY_NAMES[p.personality]}</span>` : ''}${p.alive ? '' : ` <span class="muted">† ${p.rank ?? ''}e</span>`}</div>`;
    let html = `<div class="title">Royaumes · ${lords.length}</div>`;
    for (const l of lords) {
      html += line(l, 'lord');
      for (const v of alive.filter((p) => p.overlord === l.id)) html += line(v, 'vassal');
    }
    if (dead.length) html += `<div class="title">Éliminés</div>` + dead.map((p) => line(p)).join('');
    this.root.innerHTML = html;
  }
}
