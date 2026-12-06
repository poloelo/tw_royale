import { PERSONALITY_NAMES, type Command, type WorldView } from '@tdr/shared';
import { hex } from './dom';

/** Liste des joueurs groupés par royaume (seigneur puis vassaux), éliminés en bas. */
export class PlayersPanel {
  private root = document.getElementById('players')!;
  private key = '';

  constructor(private debug: boolean, private send: (cmd: Command) => void = () => {}) {
    this.root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b) return;
      if (b.dataset.fealty) {
        const to = b.dataset.fealty === '-' ? null : b.dataset.fealty;
        if (to === null || confirm('Proposer votre allégeance ? S’il accepte, vous et vos vassaux rejoignez son royaume et lui versez un tribut.')) this.send({ t: 'fealty', to });
      }
    });
  }

  update(view: WorldView) {
    const alive = view.players.filter((p) => p.alive);
    const dead = view.players.filter((p) => !p.alive).sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0));
    const me = view.players.find((p) => p.id === view.me.id);
    const free = !!me?.alive && !me.overlord && view.phase === 'play';
    const key = view.players.map((p) => `${p.id}${p.alive}${p.overlord}${p.arsonist}`).join() + `|${free}|${me?.fealtyTo}`;
    if (key === this.key) return;
    this.key = key;
    const lords = alive.filter((p) => !p.overlord || !alive.some((o) => o.id === p.overlord));
    const size = (id: string) => alive.filter((p) => p.overlord === id).length;
    lords.sort((a, b) => size(b.id) - size(a.id));
    const line = (p: (typeof view.players)[number], cls = '') =>
      `<div class="player ${cls} ${p.alive ? '' : 'dead'}"><span class="sw" style="background:${hex(p.color)}"></span>${p.name}${p.id === view.me.id ? ' <i>(vous)</i>' : ''}` +
      `${this.debug && p.personality ? ` <span class="pers">${PERSONALITY_NAMES[p.personality]}</span>` : ''}${p.arsonist ? ' <span class="arson" title="A allumé un incendie récemment">🔥 Incendiaire</span>' : ''}${p.alive ? '' : ` <span class="muted">† ${p.rank ?? ''}e</span>`}` +
      `${free && cls === 'lord' && p.id !== view.me.id ? (me!.fealtyTo === p.id ? ' <button data-fealty="-" class="fealty on" title="Retirer l’offre">offre envoyée ✕</button>' : ' <button data-fealty="' + p.id + '" class="fealty" title="Prêter allégeance à ce seigneur">⚑</button>') : ''}</div>`;
    let html = `<div class="title">Royaumes · ${lords.length}</div>`;
    for (const l of lords) {
      html += line(l, 'lord');
      for (const v of alive.filter((p) => p.overlord === l.id)) html += line(v, 'vassal');
    }
    if (dead.length) html += `<div class="title">Éliminés</div>` + dead.map((p) => line(p)).join('');
    this.root.innerHTML = html;
  }
}
