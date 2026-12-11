// Passage UI : la fiche d'un royaume. Elle s'ouvre d'un clic sur son territoire, sur un de ses lieux ou une de ses
// colonnes, sur son nom dans le classement ou sur son blason dans « Mes liens ». On y lit sa relation avec moi (en
// gros, en couleur, avec sa raison), ses chiffres visibles (lieux, châteaux, hommes estimés, trahisons), ses alliés, et
// on y agit : proposer un pacte ou l'alliance, accepter ce qu'il propose, rompre, centrer la carte.
import { CONFIG, isLieuKind, type Command, type EntityId, type OfferKind, type PlayerId, type PlayerView, type WorldView } from '@tdr/shared';
import { blasonSvg } from '../render/blason';
import { blasonTitle } from './diplomacy';
import { REL_ICON, REL_LABEL, deName, mmss, type Relations } from './relations';

const fr = (n: number) => n.toLocaleString('fr-FR');

/** Hommes d'un royaume tels que je peux les connaître : garnisons vues ou dernières connues, colonnes vues. */
export function estimateMen(view: WorldView, p: PlayerId, lastSeen: (id: EntityId) => number | null): { men: number; exact: boolean } {
  let men = 0, exact = true;
  for (const b of view.buildings) {
    if (b.owner !== p || !isLieuKind(b.kind)) continue;
    if (b.garrison >= 0) men += b.garrison;
    else {
      exact = false;
      const last = lastSeen(b.id);
      men += last !== null && last >= 0 ? last : CONFIG.lieux.kinds[b.kind as keyof typeof CONFIG.lieux.kinds].cap / 2;
    }
  }
  for (const a of view.armies) if (a.owner === p) { men += a.count; if (a.approx) exact = false; }
  return { men: Math.round(men), exact };
}

export class KingdomCard {
  private root = document.createElement('div');
  private key = '';
  /** Royaume affiché (null : fiche fermée). */
  lord: PlayerId | null = null;

  constructor(private send: (cmd: Command) => void, private relations: Relations,
    private lastSeen: (id: EntityId) => number | null, private center: (p: PlayerId) => void, private spectate = false) {
    this.root.id = 'fiche';
    this.root.className = 'hidden';
    document.body.appendChild(this.root);
    // au pointerdown : la fiche se redessine souvent, un clic pourrait tomber entre deux
    this.root.addEventListener('pointerdown', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
      if (!b || (b as HTMLButtonElement).disabled) return;
      e.preventDefault();
      e.stopPropagation();
      const who = b.dataset.who as PlayerId, act = b.dataset.act!;
      if (act === 'close') { this.close(); return; }
      if (act === 'open') { this.open(who); return; }
      if (act === 'center') { this.center(who); return; }
      if (act === 'nap') this.send({ t: 'nap', to: who });
      else if (act === 'pact') this.send({ t: 'pact', to: who });
      else if (act === 'unpact') this.send({ t: 'pact', to: null });
      else if (act === 'breakNap') this.send({ t: 'breakNap', with: who });
      else if (act === 'leave') this.send({ t: 'leaveAlliance' });
      else if (act === 'yes' || act === 'no') this.send({ t: 'answer', kind: b.dataset.kind as OfferKind, from: who, accept: act === 'yes' });
    });
  }

  open(p: PlayerId | null) { this.lord = p; this.key = ''; }
  close() { this.lord = null; this.show(''); }

  update(view: WorldView) {
    const o = this.lord ? view.players.find((p) => p.id === this.lord) : undefined;
    if (!o || !o.alive || view.phase === 'over') { this.lord = null; return this.show(''); }
    const meId = view.me.id, mine = o.id === meId;
    const me = view.players.find((p) => p.id === meId);
    const rel = this.relations.of(view, o.id);
    const ranking = view.players.filter((p) => p.alive).sort((a, b) => b.lieux - a.lieux);
    const rank = ranking.findIndex((p) => p.id === o.id) + 1;
    const castles = view.buildings.filter((b) => b.owner === o.id && b.kind === 'castle').length;
    const est = mine ? { men: view.me.men, exact: true } : estimateMen(view, o.id, this.lastSeen);
    const menTxt = est.exact ? fr(est.men) : `~${fr(Math.round(est.men / 10) * 10)}`;
    let h = `<div class="fh">${blasonSvg(o.color, o.pattern, 46, blasonTitle(o))}<div class="ft"><div class="fn">${mine ? 'Votre royaume' : `Royaume ${deName(o.name)}`}</div>`
      + `<div class="muted">${rank}<sup>${rank === 1 ? 'er' : 'e'}</sup> sur ${ranking.length} par lieux${mine ? '' : o.isBot ? ' · seigneur (ordinateur)' : ' · seigneur'}</div></div>`
      + `<button class="x" data-act="close" title="Fermer (Échap)">×</button></div>`;
    if (!mine && !this.spectate) {
      h += `<div class="rel-line"><span class="rel big ${rel}" title="${relTitle(rel)}">${REL_ICON[rel]} ${REL_LABEL[rel]}${rel === 'pact' && o.nap ? ` · ${mmss(o.nap)}` : ''}</span>`
        + `<span class="why">${this.relations.reason(view, o)}</span></div>`;
    }
    h += `<div class="stats">`
      + stat(String(o.lieux), 'lieux', 'Villages, bourgs, villes, châteaux et fortins qu’il possède. Tous les lieux sont visibles sur la carte.')
      + stat(String(castles), castles > 1 ? 'châteaux' : 'château', 'Ses châteaux : deux emplacements d’aménagement, et l’engin de siège.')
      + stat(menTxt, est.exact ? 'hommes' : 'hommes (estimés)', est.exact ? 'Tous ses hommes sont dans votre vue.' : 'Garnisons vues, ou dernières connues hors de votre vue (« ~ » : arrondi), et colonnes vues. Rien de caché n’est révélé.')
      + stat(`${o.betrayals ? '🗡 ' : ''}${o.betrayals}`, o.betrayals > 1 ? 'trahisons' : 'trahison', 'Pactes rompus et alliances quittées, pour toute la partie.', o.betrayals ? 'bad' : '')
      + `</div>`;
    const allies = o.allies.map((id) => view.players.find((p) => p.id === id)).filter((p): p is PlayerView => !!p);
    h += `<div class="allies"><span class="muted">${mine ? 'Vos alliés' : 'Ses alliés'} :</span> ${allies.length ? allies.map((a) => `<span class="ally-chip" data-act="open" data-who="${a.id}" title="Ouvrir sa fiche">${blasonSvg(a.color, a.pattern, 16, blasonTitle(a))}${a.id === meId ? 'vous' : a.name}</span>`).join('') : '<span class="muted">aucun</span>'}`
      + `${1 + allies.length >= CONFIG.pacts.maxMembers ? ` <span class="muted">(alliance complète : ${CONFIG.pacts.maxMembers}/${CONFIG.pacts.maxMembers})</span>` : ''}</div>`;
    if (!mine && !this.spectate && me && view.me.alive && view.phase === 'play') h += this.actions(view, o, me);
    else if (mine && me && me.allies.length) h += `<div class="acts">${btn('leave', o.id, '🗡 Quitter l’alliance', 'Vous quittez votre alliance (tous vos alliés) : une trahison, visible de tous, pour toute la partie.')}</div>`;
    h += `<div class="acts">${btn('center', o.id, '⌖ Centrer la carte sur son château', 'La carte se centre sur son château (ou son plus grand lieu).', '', 'plain')}</div>`;
    this.show(h);
  }

  private actions(view: WorldView, o: PlayerView, me: PlayerView): string {
    const offers = view.me.offers.filter((f) => f.from === o.id && (f.kind === 'nap' || f.kind === 'pact'));
    const sent = view.me.offersSent.filter((s) => s.to === o.id).map((s) => s.kind);
    const allied = me.allies.includes(o.id);
    const D = CONFIG.lieux.diplomacy, max = CONFIG.pacts.maxMembers;
    let h = '';
    for (const f of offers) {
      h += `<div class="offer-in"><b>${o.name}</b> vous propose ${f.kind === 'nap' ? `un pacte de non-agression (${Math.round(D.napSeconds / 60)} min)` : 'l’alliance'} <span class="muted">· ${f.left} s</span>`
        + `<div class="acts row">${btn('yes', o.id, '✓ Accepter', 'Accepter sa proposition', `data-kind="${f.kind}"`, 'ok')}${btn('no', o.id, '✕ Refuser', 'Refuser sa proposition', `data-kind="${f.kind}"`)}</div></div>`;
    }
    h += '<div class="acts">';
    if (allied) {
      h += btn('leave', o.id, '🗡 Quitter l’alliance', 'Vous quittez votre alliance (tous vos alliés) : une trahison, visible de tous, pour toute la partie.', '', 'bad');
    } else {
      const napSent = sent.includes('nap');
      h += btnWhy('nap', o.id, `🕊 ${o.nap ? 'Renouveler le pacte' : 'Proposer un pacte de non-agression'} <span class="sub">· ${Math.round(D.napSeconds / 60)} min${o.nap ? '' : ', renouvelable'}</span>`,
        `Pendant ${Math.round(D.napSeconds / 60)} min, ni vous ni lui ne pouvez attaquer les lieux ou les colonnes de l’autre. Il expire seul ; le laisser expirer n’est pas une trahison.`,
        napSent ? `Proposition envoyée : il a ${D.offerSeconds} s pour répondre.` : '');
      const size = 1 + me.allies.length + 1 + o.allies.length;
      const pactWhy = size > max ? `Impossible : vos deux alliances feraient ${size} royaumes (${max} au plus).` : '';
      if (sent.includes('pact')) h += btnWhy('unpact', o.id, '🤝 Retirer la proposition d’alliance', 'Retirer votre proposition d’alliance', `Proposition envoyée : en attente de sa réponse.`, false);
      else h += btnWhy('pact', o.id, '🤝 Proposer l’alliance', `Alliés : même camp en bataille, vision partagée, pas d’attaque entre vous ; ${max} royaumes au plus. Un seul vainqueur : quand il ne reste que des alliés, les alliances tombent.`, pactWhy);
      if (o.nap) h += btn('breakNap', o.id, '🗡 Rompre le pacte <span class="sub">· une trahison</span>', 'Vous pourrez l’attaquer aussitôt : une trahison, visible de tous, pour toute la partie.', '', 'bad');
    }
    return h + '</div>';
  }

  private show(html: string) {
    this.root.classList.toggle('hidden', !html);
    if (html === this.key) return;
    this.key = html;
    this.root.innerHTML = html;
  }
}

const relTitle = (rel: string) => rel === 'war' ? `Repère d’affichage : vous vous êtes attaqués ces ${Math.round(CONFIG.lieux.ui.warSeconds / 60)} dernières minutes. Il ne change rien à ce qu’on peut faire.`
  : rel === 'neutral' ? 'Ni pacte, ni alliance, ni attaque récente. Vous pouvez vous attaquer.'
  : rel === 'pact' ? 'Pacte de non-agression : aucune attaque possible entre vous jusqu’à son expiration.'
  : 'Alliés : même camp, vision partagée, aucune attaque possible entre vous.';

const stat = (v: string, label: string, tip: string, cls = '') => `<div class="st ${cls}" title="${tip}"><b>${v}</b><span>${label}</span></div>`;

function btn(act: string, who: string, label: string, tip: string, extra = '', cls = ''): string {
  return `<button class="${cls}" data-act="${act}" data-who="${who}" title="${tip}" ${extra}>${label}</button>`;
}

/** Bouton avec la raison écrite dessous ; `off` (par défaut : s'il y a une raison) le grise. */
function btnWhy(act: string, who: string, label: string, tip: string, why: string, off = !!why): string {
  return `<button data-act="${act}" data-who="${who}" title="${tip}" ${off ? 'disabled' : ''}>${label}</button>${why ? `<div class="why-under">${why}</div>` : ''}`;
}
