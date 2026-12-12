import { PERSONALITY_NAMES, type Command, type PlayerView, type WorldView } from '@tdr/shared';
import { blasonSvg } from '../render/blason';
import { blasonTitle } from './diplomacy';
import { hex } from './dom';
import { betrayalBadge } from './diplomacy';

export interface KingdomRow {
  lord: PlayerView;
  members: PlayerView[];
  power: number;
}

/** Royaumes en vie, du plus grand au plus petit en lieux (refonte : `power` = nombre de lieux). */
export function kingdomRanking(view: WorldView): KingdomRow[] {
  return view.players.filter((p) => p.alive).map((p) => ({ lord: p, members: [p], power: p.lieux })).sort((a, b) => b.power - a.power);
}

const SHOWN = 10;
/** Classement ouvert, replié (le premier et moi) ou fermé (un bouton pour le rouvrir) ; gardé d'une partie à l'autre. */
type Fold = 'open' | 'folded' | 'closed';
const FOLD_KEY = 'tdr.players';

/** Classement des royaumes (coin haut gauche) : couleur, nom, barre du nombre de lieux ; le mien en évidence.
 *  Refonte « Lieux » : plus de boutons de commerce ni de pacte (diplomatie à l'étape 4). */
export class PlayersPanel {
  private root = document.getElementById('players')!;
  private key = '';
  private last = 0;
  private view: WorldView | null = null;
  private fold: Fold = (['open', 'folded', 'closed'] as const).find((f) => f === localStorage.getItem(FOLD_KEY)) ?? 'open';

  /** Clic sur un royaume : sa fiche s'ouvre (passage UI). */
  onPick: (lord: string) => void = () => {};
  /** Le royaume est-il en guerre avec moi (repère d'affichage) ? */
  atWar: (lord: string) => boolean = () => false;
  /** Spectateur : tous les royaumes sont listés. */
  showAll = false;

  constructor(private debug: boolean, _send: (cmd: Command) => void = () => {}) {
    this.root.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const act = (e.target as HTMLElement).closest<HTMLElement>('[data-fold]')?.dataset.fold as Fold | undefined;
      if (act) {
        e.stopPropagation();
        this.fold = act;
        localStorage.setItem(FOLD_KEY, act);
        this.key = '';
        if (this.view) this.update(this.view, true);
        return;
      }
      const row = (e.target as HTMLElement).closest<HTMLElement>('[data-lord]');
      if (row?.dataset.lord) this.onPick(row.dataset.lord);
    });
  }

  update(view: WorldView, force = false) {
    this.view = view;
    const now = performance.now();
    const mine = view.players.find((p) => p.id === view.me.id);
    const key = view.players.map((p) => `${p.id}${p.alive}${p.lieux}${p.betrayals}${p.nap ? Math.ceil(p.nap / 30) : ''}${p.allies.join('')}${this.atWar(p.id) ? 'w' : ''}`).join();
    if (!force && key === this.key && now - this.last < 1000) return;
    if (!force && this.root.matches(':hover') && now - this.last < 3000) return;
    this.key = key;
    this.last = now;
    const ranking = kingdomRanking(view);
    const leader = view.phase === 'placement' ? null : ranking[0]?.lord.id ?? null;
    const max = Math.max(1, ranking[0]?.power ?? 1);
    const myIdx = ranking.findIndex((r) => r.lord.id === view.me.id);
    const row = (r: KingdomRow, i: number) => {
      const l = r.lord;
      const pers = this.debug && l.personality ? ` <span class="pers">${PERSONALITY_NAMES[l.personality]}</span>` : '';
      const badge = (l.id === leader ? ' <span class="leader" title="Le plus de lieux">👑</span>' : '') + betrayalBadge(l.betrayals)
        + (mine?.allies.includes(l.id) ? ' <span class="link ally" title="Votre allié">🤝</span>' : l.nap ? ` <span class="link pact" title="Pacte de non-agression : encore ${Math.ceil(l.nap / 60)} min">🕊</span>` : this.atWar(l.id) ? ' <span class="link war" title="En guerre avec vous : vous vous êtes attaqués ces dernières minutes">⚔</span>' : '');
      return `<div class="krow ${i === myIdx ? 'mine' : ''} ${l.id === leader ? 'lead' : ''}" data-lord="${l.id}" title="Cliquer : ouvrir la fiche du royaume"><span class="rk">${i + 1}</span>${blasonSvg(l.color, l.pattern, 14, blasonTitle(l), !!l.traitorLeft)}`
        + `<span class="kn"><span class="knm">${l.name}</span>${l.id === view.me.id ? ' <i>(vous)</i>' : ''}${badge}${pers}</span><span class="muted">${r.power}</span>`
        + `<div class="bar" title="${r.power} lieu${r.power > 1 ? 'x' : ''}"><i style="width:${Math.max(3, (100 * r.power) / max).toFixed(0)}%;background:${hex(l.color)}"></i></div></div>`;
    };
    this.root.classList.toggle('closed', this.fold === 'closed');
    if (this.fold === 'closed') {
      this.root.innerHTML = `<button class="pfold" data-fold="open" title="Rouvrir le classement des royaumes">👑 Royaumes · ${ranking.length}</button>`;
      return;
    }
    const folded = this.fold === 'folded';
    const btns = `<span class="pbtns"><button data-fold="${folded ? 'open' : 'folded'}" title="${folded ? 'Déplier le classement' : 'Replier : le premier et vous seulement'}">${folded ? '▸' : '▾'}</button>`
      + `<button data-fold="closed" title="Fermer le classement (un bouton le rouvre)">✕</button></span>`;
    let html = `<div class="title"><span title="Classement par nombre de lieux. Le dernier royaume debout gagne.">Royaumes · ${ranking.length} <span class="muted">· par lieux</span></span>${btns}</div>`;
    const shown = folded ? 1 : this.showAll ? Infinity : SHOWN;
    ranking.forEach((r, i) => { if (i < shown) html += row(r, i); });
    if (folded) {
      if (myIdx >= shown) html += row(ranking[myIdx], myIdx);
      this.root.innerHTML = html;
      return;
    }
    if (myIdx >= shown) html += `<div class="muted gap">…</div>` + row(ranking[myIdx], myIdx);
    else if (ranking.length > shown) html += `<div class="muted gap">+ ${ranking.length - SHOWN} autres royaumes</div>`;
    const dead = view.players.filter((p) => !p.alive).length;
    if (dead) html += `<div class="muted gap">Éliminés : ${dead}</div>`;
    this.root.innerHTML = html;
  }
}
