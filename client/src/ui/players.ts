import { CONFIG, PERSONALITY_NAMES, type Command, type PlayerView, type WorldView } from '@tdr/shared';
import { hex } from './dom';

export interface KingdomRow {
  lord: PlayerView;
  members: PlayerView[];
  power: number;
}

/** Royaumes en vie (un par joueur), du plus puissant au moins puissant (puissance estimée). */
export function kingdomRanking(view: WorldView): KingdomRow[] {
  return view.players.filter((p) => p.alive).map((p) => ({ lord: p, members: [p], power: p.power })).sort((a, b) => b.power - a.power);
}

const SHOWN = 10;

/** Classement des royaumes (coin haut gauche) : couleur, nom, barre de puissance, boutons pacte et commerce ; le mien
 *  en évidence. */
export class PlayersPanel {
  private root = document.getElementById('players')!;
  private key = '';
  private last = 0;

  /** Clic sur un royaume (hors boutons) : la carte se centre sur son château. */
  onPick: (lord: string) => void = () => {};
  /** Spectateur : tous les royaumes sont listés. */
  showAll = false;

  constructor(private debug: boolean, private send: (cmd: Command) => void = () => {}) {
    // action dès l'appui : la liste est redessinée souvent, un clic (appui + relâchement) pouvait se perdre
    this.root.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const b = (e.target as HTMLElement).closest('button');
      if (b?.disabled) return;
      if (!b) { const row = (e.target as HTMLElement).closest<HTMLElement>('[data-lord]'); if (row?.dataset.lord) this.onPick(row.dataset.lord); return; }
      if (b.dataset.pact) this.send({ t: 'pact', to: b.dataset.pact === '-' ? null : b.dataset.pact });
      if (b.dataset.breakpact && confirm('Rompre vos pactes ? Vous porterez l’étiquette « Traître », visible de tous, pendant quelques minutes.')) this.send({ t: 'breakPact' });
      if (b.dataset.trade) this.send({ t: 'trade', with: b.dataset.trade, open: b.dataset.open === '1' });
    });
  }

  update(view: WorldView) {
    const now = performance.now();
    const me = view.players.find((p) => p.id === view.me.id);
    const free = !!me?.alive && view.phase === 'play';
    const open = new Set(view.me.tradeOpen);
    const key = view.players.map((p) => `${p.id}${p.alive}${p.traitor}${p.allies.length}${p.tradeWithMe}${open.has(p.id)}`).join() + `|${free}|${me?.pactTo}`;
    if (key === this.key && now - this.last < 1000) return;
    // sous la souris, la liste ne bouge pas (sauf changement réel, au plus toutes les 3 s)
    if (this.root.matches(':hover') && now - this.last < 3000) return;
    this.key = key;
    this.last = now;
    const ranking = kingdomRanking(view);
    const leader = ranking[0]?.lord.id ?? null;
    const max = Math.max(1, ranking[0]?.power ?? 1);
    const myIdx = ranking.findIndex((r) => r.lord.id === view.me.id);
    const tags = (p: PlayerView) => `${p.traitor ? ' <span class="traitor">Traître</span>' : ''}`;
    const row = (r: KingdomRow, i: number) => {
      const mine = i === myIdx;
      const l = r.lord;
      const pers = this.debug && l.personality ? ` <span class="pers">${PERSONALITY_NAMES[l.personality]}</span>` : '';
      const allyOfMine = !!me && me.allies.includes(l.id);
      // commerce : ouvert ou fermé de mon côté ; les caravanes ne circulent que s'il l'a ouvert aussi
      const mineOpen = open.has(l.id), theirs = l.tradeWithMe;
      const tradeTitle = `Commerce avec ${l.name} : ${mineOpen ? 'ouvert' : 'fermé'} de votre côté, ${theirs ? 'ouvert' : 'fermé'} du sien. Les caravanes ne circulent que s’il est ouvert des deux côtés. Cliquer pour ${mineOpen ? 'le fermer' : 'l’ouvrir'}.`;
      const trade = free && l.id !== view.me.id
        ? ` <button data-trade="${l.id}" data-open="${mineOpen ? 0 : 1}" class="fealty trade ${mineOpen ? 'on' : ''} ${mineOpen && theirs ? 'both' : ''}" title="${tradeTitle}">${mineOpen && theirs ? '⚖ ✓' : mineOpen ? '⚖ …' : theirs ? '⚖ ?' : '⚖'}</button>`
        : '';
      const room = (me?.allies.length ?? 0) + 1 + l.allies.length + 1 <= CONFIG.pacts.maxMembers;
      const pact = free && l.id !== view.me.id && !allyOfMine && room
        ? (me!.pactTo === l.id ? ' <button data-pact="-" class="fealty on" title="Retirer l’offre de pacte">pacte ✕</button>' : ` <button data-pact="${l.id}" class="fealty" title="Proposer un pacte : pas d’attaque entre vous, vision partagée (${CONFIG.pacts.maxMembers} royaumes au plus)">🤝</button>`)
        : free && allyOfMine ? ' <button data-breakpact="1" class="fealty" title="Rompre vos pactes (étiquette « Traître »)">✂</button>'
        : free && l.id !== view.me.id && !room ? ` <span class="fealty off" title="Pacte impossible : vos deux alliances dépasseraient ${CONFIG.pacts.maxMembers} royaumes (${l.name} en compte déjà ${l.allies.length + 1})">🤝</span>` : '';
      const badge = l.id === leader ? ` <span class="leader" title="1er en puissance : il gagne au score à ${CONFIG.score.at} min si aucune alliance ne domine">👑</span>` : allyOfMine ? ' <span class="ally" title="Pacte avec vous">🤝</span>' : '';
      let html = `<div class="krow ${mine ? 'mine' : ''} ${l.id === leader ? 'lead' : ''}" data-lord="${l.id}" title="Cliquer : centrer la carte sur son château"><span class="rk">${i + 1}</span><span class="sw" style="background:${hex(l.color)}"></span>` +
        `<span class="kn"><span class="knm">${l.name}</span>${l.id === view.me.id ? ' <i>(vous)</i>' : ''}${badge}${tags(l)}${pers}</span><span>${trade}${pact}</span>` +
        `<div class="bar" title="Puissance ≈ ${r.power} = soldats + revenu × ${CONFIG.power.perIncome} + niveaux des châteaux × ${CONFIG.power.perCastleLevel}. C’est elle qui classe les royaumes et décide de la victoire au score à ${CONFIG.score.at} min."><i style="width:${Math.max(3, (100 * r.power) / max).toFixed(0)}%;background:${hex(l.color)}"></i></div></div>`;
      return html;
    };
    let html = `<div class="title" title="Classement par puissance (soldats, revenu, niveaux des châteaux). À ${CONFIG.score.at} min, le 1er gagne si aucune alliance ne domine. ⚖ : commerce (ouvert des deux côtés pour que les caravanes circulent).">Royaumes · ${ranking.length} <span class="muted">· par puissance</span></div>`;
    const shown = this.showAll ? Infinity : SHOWN;
    ranking.forEach((r, i) => { if (i < shown) html += row(r, i); });
    if (myIdx >= shown) html += `<div class="muted gap">…</div>` + row(ranking[myIdx], myIdx);
    else if (ranking.length > shown) html += `<div class="muted gap">+ ${ranking.length - SHOWN} autres royaumes</div>`;
    const dead = view.players.filter((p) => !p.alive).length;
    if (dead) html += `<div class="muted gap">Éliminés : ${dead}</div>`;
    this.root.innerHTML = html;
  }
}
