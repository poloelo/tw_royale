// Refonte « Lieux », étape 4 : panneau de diplomatie, sous la liste des royaumes. Les propositions reçues (accepter,
// refuser), puis le royaume choisi dans la liste : ses trahisons, le lien avec lui (en guerre, non-agression, allié) et
// les boutons pour proposer la non-agression ou l'alliance, ou pour rompre (une trahison).
import { CONFIG, PATTERN_NAMES, type Command, type OfferKind, type PlayerId, type WorldView } from '@tdr/shared';
import { blasonSvg } from '../render/blason';

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const KIND: Partial<Record<OfferKind, string>> = { nap: 'non-agression', pact: 'alliance' };

/** Trahisons d'un royaume, pour le classement et le panneau. */
/** Description du blason d'un royaume (bulle) : « Blason : écu rose, fascé ». */
export function blasonTitle(p: { pattern: number }): string {
  return `Blason : ${p.pattern === 0 ? 'écu plein, de sa couleur' : `écu ${PATTERN_NAMES[p.pattern] ?? ''}`}`;
}

export function betrayalBadge(n: number): string {
  if (!n) return '';
  return ` <span class="betray" title="${n} trahison${n > 1 ? 's' : ''} : pacte rompu ou alliance quittée">🗡${n}</span>`;
}

export class DiplomacyPanel {
  private root = document.createElement('div');
  private key = '';
  /** Royaume choisi dans la liste (null : aucun). */
  lord: PlayerId | null = null;

  constructor(private send: (cmd: Command) => void, private nameOf: (p: PlayerId) => string) {
    this.root.id = 'diplo';
    this.root.className = 'hidden';
    document.body.appendChild(this.root);
    // au pointerdown : le panneau se redessine, un clic pourrait tomber entre deux
    this.root.addEventListener('pointerdown', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-act]');
      if (!b || b.disabled) return;
      e.preventDefault();
      const who = b.dataset.who as PlayerId, act = b.dataset.act!;
      if (act === 'close') { this.lord = null; this.key = ''; return; }
      if (act === 'nap') this.send({ t: 'nap', to: who });
      else if (act === 'pact') this.send({ t: 'pact', to: who });
      else if (act === 'unpact') this.send({ t: 'pact', to: null });
      else if (act === 'breakNap') this.send({ t: 'breakNap', with: who });
      else if (act === 'leave') this.send({ t: 'leaveAlliance' });
      else if (act === 'yes' || act === 'no') this.send({ t: 'answer', kind: b.dataset.kind as OfferKind, from: who, accept: act === 'yes' });
    });
  }

  update(view: WorldView) {
    const me = view.players.find((p) => p.id === view.me.id);
    if (!me || !view.me.alive || view.phase !== 'play') return this.show('');
    const offers = view.me.offers.filter((o) => o.kind === 'nap' || o.kind === 'pact');
    let html = '';
    if (offers.length) {
      html += `<div class="title">Propositions</div>`;
      for (const o of offers) {
        const p = view.players.find((x) => x.id === o.from);
        html += `<div class="offer">${p ? blasonSvg(p.color, p.pattern, 16) : ""}<span><b>${this.nameOf(o.from)}</b>${betrayalBadge(p?.betrayals ?? 0)} propose ${o.kind === 'nap' ? `la non-agression (${mmss(CONFIG.lieux.diplomacy.napSeconds)})` : 'l’alliance'} <span class="muted">${o.left} s</span></span>`
          + `<span class="btns"><button data-act="yes" data-kind="${o.kind}" data-who="${o.from}">Accepter</button><button data-act="no" data-kind="${o.kind}" data-who="${o.from}">Refuser</button></span></div>`;
      }
    }
    const o = this.lord && this.lord !== me.id ? view.players.find((p) => p.id === this.lord && p.alive) : undefined;
    if (o) {
      const allied = me.allies.includes(o.id);
      const sent = view.me.offersSent.filter((s) => s.to === o.id).map((s) => s.kind);
      const full = 1 + me.allies.length + 1 + o.allies.length > CONFIG.pacts.maxMembers;
      const link = allied ? '<span class="ok">Allié</span> : même camp en bataille, vision partagée'
        : o.nap ? `<span class="ok">Non-agression</span> encore ${mmss(o.nap)}`
        : '<span class="err">En guerre</span>';
      html += `<div class="title">${o.name}${betrayalBadge(o.betrayals)}<button class="x" data-act="close" title="Fermer">×</button></div>`;
      html += `<div class="r">${blasonSvg(o.color, o.pattern, 22, blasonTitle(o))}<span>${o.lieux} lieu${o.lieux > 1 ? 'x' : ''}${o.allies.length ? ` · alliés : ${o.allies.map((a) => this.nameOf(a)).join(', ')}` : ''}</span></div>`;
      html += `<div class="r">${link}</div>`;
      if (o.betrayals) html += `<div class="r muted">A trahi ${o.betrayals} fois : méfiance.</div>`;
      const btn = (act: string, label: string, title: string, off = false) => `<button data-act="${act}" data-who="${o.id}" title="${title}" ${off ? 'disabled' : ''}>${label}</button>`;
      html += '<div class="btns">';
      if (allied) html += btn('leave', 'Quitter l’alliance', 'Vous quittez votre alliance (tous vos alliés) : une trahison, visible de tous, pour toute la partie.');
      else {
        html += btn('nap', o.nap ? 'Renouveler la non-agression' : 'Proposer la non-agression', `Pendant ${mmss(CONFIG.lieux.diplomacy.napSeconds)}, ni vous ni lui ne pouvez attaquer les lieux ou les colonnes de l’autre. Il expire seul ; le laisser expirer n’est pas une trahison.`, sent.includes('nap'));
        html += sent.includes('pact') ? btn('unpact', 'Retirer la proposition d’alliance', 'Retirer votre proposition')
          : btn('pact', 'Proposer l’alliance', `Alliés : même camp en bataille, vision partagée, pas d’attaque entre vous ; ${CONFIG.pacts.maxMembers} royaumes au plus. Il n’y a qu’un vainqueur : quand il ne reste que des alliés, les alliances tombent.`, full);
        if (o.nap) html += btn('breakNap', 'Rompre la non-agression', 'Vous pourrez l’attaquer aussitôt : une trahison, visible de tous, pour toute la partie.');
      }
      html += '</div>';
      if (sent.length) html += `<div class="r muted">Proposition envoyée : ${sent.map((k) => KIND[k] ?? k).join(', ')}</div>`;
    }
    this.show(html);
  }

  private show(html: string) {
    this.root.classList.toggle('hidden', !html);
    if (html === this.key) return;
    this.key = html;
    this.root.innerHTML = html;
  }
}
