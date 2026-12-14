// Passage UI : le bloc permanent « Mes liens », en haut à droite. Mes alliés, mes pactes de non-agression (temps
// restant, renouveler), les propositions reçues (accepter, refuser d'un clic), celles que j'ai envoyées, et les
// royaumes en guerre avec moi (repère d'affichage). Un clic sur un royaume ouvre sa fiche.
import { CONFIG, type Command, type OfferKind, type PlayerId, type PlayerView, type WorldView } from '@tdr/shared';
import { blasonSvg } from '../render/blason';
import { blasonTitle, betrayalBadge } from './diplomacy';
import { mmss, type Relations } from './relations';

export class LinksBlock {
  private root = document.getElementById('liens')!;
  private key = '';

  constructor(private send: (cmd: Command) => void, private relations: Relations, private open: (p: PlayerId) => void) {
    // au pointerdown : le bloc se redessine chaque seconde, un clic pourrait tomber entre deux
    this.root.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const t = e.target as HTMLElement;
      const b = t.closest<HTMLElement>('[data-act]');
      if (b) {
        e.preventDefault();
        const who = b.dataset.who as PlayerId, act = b.dataset.act!;
        if (act === 'yes' || act === 'no') this.send({ t: 'answer', kind: b.dataset.kind as OfferKind, from: who, accept: act === 'yes' });
        else if (act === 'renew') this.send({ t: 'nap', to: who });
        return;
      }
      const row = t.closest<HTMLElement>('[data-lord]');
      if (row?.dataset.lord) { e.preventDefault(); this.open(row.dataset.lord); }
    });
  }

  update(view: WorldView) {
    const me = view.players.find((p) => p.id === view.me.id);
    if (!me || !view.me.alive || view.phase !== 'play' || view.spectator) return this.show('');
    const P = (id: PlayerId) => view.players.find((p) => p.id === id);
    const D = CONFIG.lieux.diplomacy;
    const others = view.players.filter((p) => p.alive && p.id !== me.id);
    const allies = me.allies.map(P).filter((p): p is PlayerView => !!p);
    const pacts = others.filter((p) => p.nap).sort((a, b) => (a.nap ?? 0) - (b.nap ?? 0));
    const offers = view.me.offers.filter((o) => o.kind === 'nap' || o.kind === 'pact');
    const sent = view.me.offersSent.filter((s) => s.kind === 'nap' || s.kind === 'pact');
    const wars = others.filter((p) => this.relations.of(view, p.id) === 'war').sort((a, b) => this.relations.assaults(b.id) - this.relations.assaults(a.id));
    const name = (p: PlayerView) => `${blasonSvg(p.color, p.pattern, 16, blasonTitle(p), !!p.traitorLeft)}<span class="nm">${p.name}</span>${betrayalBadge(p.betrayals)}`;
    let h = `<div class="lt" title="Vos pactes de non-agression et propositions. Cliquez un royaume pour ouvrir sa fiche.">Mes liens <span class="muted">· clic : fiche</span></div>`;
    if (me.traitorLeft) {
      const B = CONFIG.lieux.betrayal;
      h += `<div class="traitor-mark" title="Vous avez rompu un pacte : tous vos lieux recrutent ×${String(B.recruitMult).replace('.', ',')} pendant ${Math.round(B.seconds / 60)} min ; vos garnisons sont grisées sur la carte, et les bots refusent vos pactes tant que la marque dure.">🗡 Marque du traître : recrues ×${String(B.recruitMult).replace('.', ',')} encore ${mmss(me.traitorLeft)}</div>`;
    }
    if (offers.length) {
      h += `<div class="sec">Propositions reçues</div>`;
      for (const o of offers) {
        const p = P(o.from);
        if (!p) continue;
        const total = o.kind === 'nap' ? D.offerSeconds : CONFIG.pacts.offerSeconds;
        h += `<div class="lk offer" data-lord="${p.id}" title="Ouvrir sa fiche">${name(p)}<span class="what">${o.kind === 'nap' ? `propose un pacte (${Math.round(D.napSeconds / 60)} min)` : 'propose l’alliance'}</span>`
          + `<div class="acts"><button class="ok" data-act="yes" data-kind="${o.kind}" data-who="${p.id}" title="Accepter sa proposition">✓ Accepter</button><button data-act="no" data-kind="${o.kind}" data-who="${p.id}" title="Refuser sa proposition">✕ Refuser</button><span class="left" title="Temps pour répondre">${mmss(o.left)}</span></div>`
          + `<div class="tbar"><i style="width:${Math.min(100, (100 * o.left) / total).toFixed(0)}%"></i></div></div>`;
      }
    }
    if (allies.length) {
      h += `<div class="sec">Alliés</div>`;
      for (const p of allies) h += `<div class="lk" data-lord="${p.id}" title="Ouvrir sa fiche">${name(p)}<span class="muted"> · ${p.lieux} lieux</span><span class="rel ally">Allié</span></div>`;
    }
    if (pacts.length) {
      h += `<div class="sec">Pactes de non-agression</div>`;
      for (const p of pacts) {
        const left = p.nap ?? 0, short = left < 60;
        const renewing = sent.some((s) => s.kind === 'nap' && s.to === p.id);
        h += `<div class="lk" data-lord="${p.id}" title="Ouvrir sa fiche">${name(p)}<span class="time ${short ? 'short' : ''}" title="Temps restant du pacte">${mmss(left)}</span>`
          + (renewing ? `<span class="muted small">· proposé</span>` : `<button class="link" data-act="renew" data-who="${p.id}" title="Lui proposer de renouveler le pacte (${Math.round(D.napSeconds / 60)} min de plus)">renouveler</button>`)
          + `<div class="tbar pact"><i class="${short ? 'short' : ''}" style="width:${Math.min(100, (100 * left) / D.napSeconds).toFixed(0)}%"></i></div></div>`;
      }
    }
    if (sent.length) {
      const list = sent.filter((s) => !(s.kind === 'nap' && P(s.to)?.nap)).map((s) => { const p = P(s.to); return p ? `<span class="lk inl" data-lord="${p.id}" title="Ouvrir sa fiche">${blasonSvg(p.color, p.pattern, 14)}${p.name} <span class="muted">(${s.kind === 'nap' ? 'pacte' : 'alliance'})</span></span>` : ''; }).join(' ');
      if (list) h += `<div class="sec">En attente de réponse</div><div class="sent">${list}</div>`;
    }
    if (wars.length) {
      h += `<div class="sec" title="Repère d’affichage : vous vous êtes attaqués ces ${Math.round(CONFIG.lieux.ui.warSeconds / 60)} dernières minutes.">En guerre avec vous</div>`;
      for (const p of wars) {
        const n = this.relations.assaults(p.id);
        h += `<div class="lk" data-lord="${p.id}" title="${this.relations.reason(view, p)}. Ouvrir sa fiche.">${name(p)}<span class="muted"> · ${n ? `${n} assaut${n > 1 ? 's' : ''}` : 'attaqué par vous'}</span><span class="rel war">Guerre</span></div>`;
      }
    }
    if (!me.traitorLeft && !offers.length && !allies.length && !pacts.length && !wars.length && !sent.length) {
      h += `<div class="empty muted">Aucun lien. Cliquez un royaume (sur la carte ou dans le classement) pour lui proposer un pacte de non-agression.</div>`;
    }
    this.show(h);
  }

  private show(html: string) {
    this.root.classList.toggle('hidden', !html);
    if (html === this.key) return;
    this.key = html;
    this.root.innerHTML = html;
  }
}
