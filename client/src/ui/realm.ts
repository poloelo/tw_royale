// Panneau du royaume sélectionné : relation, pacte (proposer, retirer, rompre), échange commercial, droit de passage,
// liens commerciaux avec leur maturité (jauge ×1 → ×3).
import { CONFIG, type Command, type PlayerId, type WorldView } from '@tdr/shared';
import { el, hex } from './dom';
import type { UiState } from './state';

export class RealmPanel {
  private root = el('div', 'realm hidden');
  private key = '';
  private shown: PlayerId | null = null;
  private drawn = 0;

  constructor(private ui: UiState, private send: (cmd: Command) => void) {
    document.body.appendChild(this.root);
    // action dès l'appui : le panneau se redessine quand la situation change, un clic pouvait se perdre entre-temps
    this.root.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      const k = this.ui.kingdom;
      if (!b || !k || b.disabled) return;
      const a = b.dataset.a;
      if (a === 'close') this.ui.kingdom = null;
      else if (a === 'pact') this.send({ t: 'pact', to: k });
      else if (a === 'unpact') this.send({ t: 'pact', to: null });
      else if (a === 'break') { if (confirm('Rompre vos pactes ? Vous porterez l’étiquette « Traître », visible de tous, et vos commerces avec vos alliés perdront leur maturité.')) this.send({ t: 'breakPact' }); }
      else if (a === 'trade') this.send({ t: 'offer', kind: 'trade', to: k });
      else if (a === 'untrade') this.send({ t: 'trade', with: k, open: false });
      else if (a === 'open') this.send({ t: 'passage', with: k, open: true });
      else if (a === 'shut') this.send({ t: 'passage', with: k, open: false });
      else if (a === 'ask') this.send({ t: 'offer', kind: 'passage', to: k });
      else if (a === 'yes' || a === 'no') this.send({ t: 'answer', kind: b.dataset.kind as 'pact' | 'trade' | 'passage', from: k, accept: a === 'yes' });
      this.key = '';
    });
  }

  update(view: WorldView, colorOf: (p: PlayerId) => number) {
    const k = this.ui.kingdom;
    const o = k ? view.players.find((p) => p.id === k) : undefined;
    if (!o || !o.alive || k === view.me.id || view.spectator) {
      if (k && (!o || !o.alive)) this.ui.kingdom = null;
      this.root.classList.add('hidden');
      return;
    }
    const me = view.players.find((p) => p.id === view.me.id)!;
    const ally = me.allies.includes(o.id);
    const sentPact = me.pactTo === o.id;
    const got = view.me.offers.filter((f) => f.from === o.id);
    const sent = new Set(view.me.offersSent.filter((f) => f.to === o.id).map((f) => f.kind));
    const tradeMine = view.me.tradeOpen.includes(o.id), tradeTheirs = o.tradeWithMe;
    const passMine = view.me.passageOpen.includes(o.id), passTheirs = o.passageForMe;
    // ses liens commerciaux (les nôtres d'abord) ; ceux qu'il a avec lui-même ne comptent pas
    const routes = view.routes.filter((r) => (r.ownerA === o.id) !== (r.ownerB === o.id))
      .sort((a, b) => Number(b.ownerA === me.id || b.ownerB === me.id) - Number(a.ownerA === me.id || a.ownerB === me.id) || b.mature - a.mature).slice(0, 4);
    const nameOf = (p: PlayerId) => (p === me.id ? 'vous' : view.players.find((x) => x.id === p)?.name ?? p);
    const room = me.allies.length + 1 + o.allies.length + 1 <= CONFIG.pacts.maxMembers;
    const free = view.phase === 'play' && view.me.alive;
    // clé sans les valeurs qui bougent sans cesse (puissance, maturité au dixième) ; pas de redessin sous la souris
    const key = JSON.stringify([o.id, o.allies, o.traitor, o.tradeWithMe, o.passageForMe, Math.round(o.power / 10), me.allies, ally, sentPact, got.map((f) => f.kind + f.from), [...sent], tradeMine, passMine, routes.map((r) => [r.id, Math.round(r.mature * 10), r.gold]), free]);
    if (key === this.key) return;
    if (this.root.matches(':hover') && this.ui.kingdom === this.shown && performance.now() - this.drawn < 2000) return;
    this.shown = this.ui.kingdom;
    this.drawn = performance.now();
    this.key = key;

    const btn = (a: string, label: string, title: string, extra = '') => `<button data-a="${a}" ${extra} title="${title}" ${free ? '' : 'disabled'}>${label}</button>`;
    const offers = got.map((f) => {
      const what = f.kind === 'pact' ? 'propose un pacte' : f.kind === 'trade' ? 'propose un échange commercial' : 'demande le droit de passage sur vos terres';
      return `<div class="offer-row">${o.name} ${what} <span class="muted">(${f.left} s)</span><div class="actions">${btn('yes', 'Accepter', 'Accepter', `data-kind="${f.kind}"`)}${btn('no', 'Refuser', 'Refuser', `data-kind="${f.kind}"`)}</div></div>`;
    }).join('');
    const status = ally ? '<span class="ok">🤝 Allié (pacte)</span>' : o.traitor ? '<span class="traitor">Traître</span>' : '<span class="muted">Sans pacte</span>';
    const pact = ally
      ? btn('break', '✂ Rompre le pacte', 'Rompre : étiquette « Traître » visible de tous ; vos terres se ferment entre anciens alliés ; les commerces perdent leur maturité.')
      : sentPact ? btn('unpact', 'Retirer la proposition', 'Retirer votre proposition de pacte')
      : room ? btn('pact', '🤝 Proposer un pacte', `Pas d’attaque entre vous, vision partagée, terres ouvertes (${CONFIG.pacts.maxMembers} royaumes au plus par alliance). Il répond après réflexion.`)
      : `<span title="Impossible : vos deux alliances dépasseraient ${CONFIG.pacts.maxMembers} royaumes">${btn('pact', '🤝 Proposer un pacte', '', 'disabled')}</span><div class="muted small">Impossible : ${o.name} est déjà dans une alliance de ${o.allies.length + 1} royaumes, la vôtre en compte ${me.allies.length + 1} (${CONFIG.pacts.maxMembers} au plus).</div>`;
    const tradeState = tradeMine && tradeTheirs ? '<b class="ok">ouvert des deux côtés</b>' : tradeMine ? '<b>en attente de sa réponse</b>' : tradeTheirs ? '<b>ouvert de son côté</b>' : '<b class="muted">fermé</b>';
    const trade = tradeMine
      ? btn('untrade', 'Fermer le commerce', 'Fermer : les caravanes s’arrêtent et le lien perd sa maturité')
      : btn('trade', tradeTheirs ? '⚖ Ouvrir le commerce' : '⚖ Proposer un échange', 'Ouvrir votre commerce ; les caravanes circulent quand il est ouvert des deux côtés', sent.has('trade') ? 'disabled' : '');
    const pass = passMine
      ? btn('shut', 'Fermer mes terres', 'Ses armées pourront encore entrer, mais ce sera un acte hostile annoncé, sans profiter de vos routes')
      : btn('open', 'Ouvrir mes terres', 'Ses armées traversent vos terres et empruntent vos routes sans que ce soit un acte hostile');
    const ask = passTheirs ? '' : btn('ask', 'Demander le passage', 'Demander le droit de traverser ses terres', sent.has('passage') ? 'disabled' : '');
    const M = CONFIG.trade.maxMult;
    const links = routes.length
      ? routes.map((r) => `<div class="route"><span>Avec <b>${nameOf(r.ownerA === o.id ? r.ownerB : r.ownerA)}</b> · ${Math.round(r.length)} u · ${r.gold} or / caravane</span><div class="gauge" title="Maturité : ×1 à la création, ×${M} après ${Math.round(CONFIG.trade.matureSeconds / 60)} min sans interruption. Retombe à zéro si une caravane est pillée, si un pacte est rompu ou en cas de guerre."><i style="width:${Math.round(r.mature * 100)}%"></i><b>×${r.mult.toFixed(1)}</b></div></div>`).join('')
      : '<div class="muted">Aucun lien avec un autre royaume : il faut un marché de chaque côté, à moins de ' + CONFIG.trade.maxDistance + ' u, et le commerce ouvert des deux côtés.</div>';
    this.root.innerHTML = `<div class="head"><span class="sw" style="background:${hex(colorOf(o.id))}"></span><h3>${o.name}</h3>${btn('close', '✕', 'Fermer', 'class="close"')}</div>
      <div class="row"><span>Relation</span>${status}</div>
      <div class="row"><span>Puissance</span><b>≈ ${o.power}</b></div>
      ${offers}
      <div class="sec">Pacte</div><div class="actions">${pact}</div>
      <div class="sec">Commerce</div><div class="row"><span>État</span>${tradeState}</div><div class="actions">${trade}</div>
      <div class="muted small">Ses liens commerciaux (lignes dorées sur la carte) :</div>${links}
      <div class="sec">Droit de passage</div>
      <div class="row"><span>Mes terres pour lui</span><b class="${passMine ? 'ok' : ''}">${passMine ? 'ouvertes' : 'fermées'}</b></div>
      <div class="row"><span>Ses terres pour moi</span><b class="${passTheirs ? 'ok' : ''}">${passTheirs ? 'ouvertes' : 'fermées'}</b></div>
      <div class="actions">${pass}${ask}</div>
      <div class="hint">Sans droit de passage, une armée peut entrer, mais c’est un acte hostile annoncé au propriétaire et elle n’y profite pas des routes.</div>`;
    this.root.classList.remove('hidden');
  }
}
