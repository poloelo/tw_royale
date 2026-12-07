import { CONFIG, PERSONALITY_NAMES, type Command, type PlayerView, type WorldView } from '@tdr/shared';
import { hex } from './dom';
import { displayColors } from './colors';

export interface KingdomRow {
  lord: PlayerView;
  members: PlayerView[];
  power: number;
}

/** Royaumes en vie (seigneur + vassaux), du plus puissant au moins puissant (puissance estimée). */
export function kingdomRanking(view: WorldView): KingdomRow[] {
  const alive = view.players.filter((p) => p.alive);
  const rows = new Map<string, KingdomRow>();
  for (const p of alive) {
    const lordId = p.overlord && alive.some((o) => o.id === p.overlord) ? p.overlord : p.id;
    let r = rows.get(lordId);
    if (!r) { r = { lord: alive.find((o) => o.id === lordId)!, members: [], power: 0 }; rows.set(lordId, r); }
    r.members.push(p);
    r.power += p.power;
  }
  return [...rows.values()].sort((a, b) => b.power - a.power || b.members.length - a.members.length);
}

const SHOWN = 10;

/** Classement des royaumes (coin haut gauche) : couleur, seigneur, membres, barre de puissance ; le mien en évidence. */
export class PlayersPanel {
  private root = document.getElementById('players')!;
  private key = '';
  private last = 0;

  /** Clic sur un royaume (hors boutons) : la carte se centre sur son château. */
  onPick: (lord: string) => void = () => {};
  /** Spectateur : tous les royaumes sont listés. */
  showAll = false;

  constructor(private debug: boolean, private send: (cmd: Command) => void = () => {}) {
    this.root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b) { const row = (e.target as HTMLElement).closest<HTMLElement>('[data-lord]'); if (row?.dataset.lord) this.onPick(row.dataset.lord); return; }
      if (b.dataset.pact) this.send({ t: 'pact', to: b.dataset.pact === '-' ? null : b.dataset.pact });
      if (b.dataset.breakpact && confirm('Rompre vos pactes ? Vous porterez l’étiquette « Traître », visible de tous, pendant quelques minutes.')) this.send({ t: 'breakPact' });
      if (b.dataset.fealty) {
        const to = b.dataset.fealty === '-' ? null : b.dataset.fealty;
        if (to === null || confirm('Proposer votre allégeance ? S’il accepte, vous et vos vassaux rejoignez son royaume et lui versez un tribut.')) this.send({ t: 'fealty', to });
      }
    });
  }

  update(view: WorldView) {
    const now = performance.now();
    const me = view.players.find((p) => p.id === view.me.id);
    const free = !!me?.alive && !me.overlord && view.phase === 'play';
    const myK = me ? (me.overlord ?? me.id) : null;
    const key = view.players.map((p) => `${p.id}${p.alive}${p.overlord}${p.traitor}${p.allies.length}`).join() + `|${free}|${me?.fealtyTo}|${me?.pactTo}`;
    if (key === this.key && now - this.last < 1000) return;
    this.key = key;
    this.last = now;
    const ranking = kingdomRanking(view);
    const shades = displayColors(view.players);
    const leader = ranking[0]?.lord.id ?? null;
    const max = Math.max(1, ranking[0]?.power ?? 1);
    const myLord = me ? (me.overlord ?? me.id) : null;
    const myIdx = ranking.findIndex((r) => r.lord.id === myLord);
    const tags = (p: PlayerView) => `${p.traitor ? ' <span class="traitor">Traître</span>' : ''}`;
    const row = (r: KingdomRow, i: number) => {
      const mine = i === myIdx;
      const l = r.lord;
      const pers = this.debug && l.personality ? ` <span class="pers">${PERSONALITY_NAMES[l.personality]}</span>` : '';
      const fealty = free && l.id !== view.me.id
        ? (me!.fealtyTo === l.id ? ' <button data-fealty="-" class="fealty on" title="Retirer l’offre">offre ✕</button>' : ` <button data-fealty="${l.id}" class="fealty" title="Prêter allégeance à ce seigneur">⚑</button>`)
        : '';
      const allyOfMine = !!me && myK !== null && (view.players.find((p) => p.id === myK)?.allies.includes(l.id) ?? false);
      const room = (me?.allies.length ?? 0) + 1 + l.allies.length + 1 <= CONFIG.pacts.maxMembers;
      const pact = free && l.id !== view.me.id && !allyOfMine && room
        ? (me!.pactTo === l.id ? ' <button data-pact="-" class="fealty on" title="Retirer l’offre de pacte">pacte ✕</button>' : ` <button data-pact="${l.id}" class="fealty" title="Proposer un pacte : pas d’attaque entre vous, portes ouvertes, vision partagée, commerce sans accord (${CONFIG.pacts.maxMembers} seigneurs au plus)">🤝</button>`)
        : free && allyOfMine ? ' <button data-breakpact="1" class="fealty" title="Rompre vos pactes (étiquette « Traître »)">✂</button>' : '';
      const badge = l.id === leader ? ` <span class="leader" title="1er en puissance : il gagne au score à ${CONFIG.score.at} min si aucun royaume ne domine">👑</span>` : allyOfMine ? ' <span class="ally" title="Pacte avec vous">🤝</span>' : '';
      let html = `<div class="krow ${mine ? 'mine' : ''} ${l.id === leader ? 'lead' : ''}" data-lord="${l.id}" title="Cliquer : centrer la carte sur son château"><span class="rk">${i + 1}</span><span class="sw" style="background:${hex(l.color)}"></span>` +
        `<span class="kn"><span class="knm">${l.name}</span>${l.id === view.me.id ? ' <i>(vous)</i>' : ''}${badge}${tags(l)}${pers}</span><span class="km" title="membres (seigneur + vassaux)">${r.members.length}</span><span>${fealty}${pact}</span>` +
        `<div class="bar" title="Puissance ≈ ${r.power} = soldats + revenu × ${CONFIG.power.perIncome} + vassaux × ${CONFIG.power.perVassal} + niveau du château × ${CONFIG.power.perCastleLevel}. C’est elle qui classe les royaumes et décide de la victoire au score à ${CONFIG.score.at} min."><i style="width:${Math.max(3, (100 * r.power) / max).toFixed(0)}%;background:${hex(l.color)}"></i></div></div>`;
      if (mine) for (const v of r.members.filter((m) => m.id !== l.id)) html += `<div class="kvassal"><span class="sw" style="background:${hex(shades.get(v.id) ?? v.color)}"></span>${v.name}${v.id === view.me.id ? ' <i>(vous)</i>' : ''}${tags(v)}</div>`;
      return html;
    };
    let html = `<div class="title" title="Classement par puissance (soldats, revenu, vassaux, niveau du château). À ${CONFIG.score.at} min, le 1er gagne si aucun royaume ne domine.">Royaumes · ${ranking.length} <span class="muted">· par puissance</span></div>`;
    const shown = this.showAll ? Infinity : SHOWN;
    ranking.forEach((r, i) => { if (i < shown) html += row(r, i); });
    if (myIdx >= shown) html += `<div class="muted gap">…</div>` + row(ranking[myIdx], myIdx);
    else if (ranking.length > shown) html += `<div class="muted gap">+ ${ranking.length - SHOWN} autres royaumes</div>`;
    const dead = view.players.filter((p) => !p.alive).length;
    if (dead) html += `<div class="muted gap">Éliminés : ${dead}</div>`;
    this.root.innerHTML = html;
  }
}
