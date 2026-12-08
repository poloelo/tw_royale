// Panneau « Mon royaume » : réserve (plafond, production), armées n/m, châteaux et prix du prochain, revenu net,
// commerce ouvert, place au classement.
import { CONFIG, type WorldView } from '@tdr/shared';
import { kingdomRanking } from './players';

export class KingdomPanel {
  private root = document.createElement('div');

  constructor() {
    this.root.id = 'mine';
    document.body.appendChild(this.root);
  }

  update(view: WorldView) {
    const me = view.me;
    if (view.phase === 'placement' || !me.alive) { this.root.classList.add('hidden'); return; }
    this.root.classList.remove('hidden');
    const ranking = kingdomRanking(view);
    const rank = ranking.findIndex((r) => r.lord.id === me.id) + 1;
    const myself = view.players.find((p) => p.id === me.id);
    const alliance = 1 + (myself?.allies.length ?? 0);
    const both = me.tradeOpen.filter((o) => view.players.find((p) => p.id === o)?.tradeWithMe).length;
    const html = `<div class="title">Mon royaume</div>
      <div class="r"><span>Classement</span><b>${rank} / ${ranking.length}</b></div>
      <div class="r big"><span>Réserve</span><b>${me.reserve} <span class="muted">/ ${me.reserveCap}</span></b></div>
      <div class="r sub"><span>production</span><span>${me.reserve >= me.reserveCap ? '<span class="warn">arrêtée (plafond)</span>' : `+${me.production.toFixed(2)}/s`}</span></div>
      <div class="r"><span>Armées</span><b class="${me.campaign >= me.maxArmies ? 'neg' : ''}">${me.campaign} / ${me.maxArmies}</b></div>
      <div class="r sub"><span>soldats en campagne</span><span>${me.inArmies}</span></div>
      <div class="r"><span>Châteaux</span><b>${me.castles}</b></div>
      <div class="r sub"><span>prochain château</span><span class="${me.gold >= me.nextCastle ? 'ok' : ''}">${me.nextCastle} or</span></div>
      <div class="r"><span>Trésor</span><b class="${me.gold >= me.goldCap - 1 ? 'neg' : ''}">${me.gold} <span class="muted">/ ${me.goldCap}</span></b></div>
      ${me.goldLost > 0 ? `<div class="r sub"><span>or perdu (trésor plein)</span><span class="warn">${me.goldLost}</span></div>` : ''}
      <div class="r"><span>Revenu net</span><b class="${me.income < 0 ? 'neg' : ''}">${me.income >= 0 ? '+' : ''}${me.income.toFixed(2)}/s</b></div>
      <div class="r" title="Bouton ⚖ dans la liste des royaumes : les caravanes ne circulent qu’entre deux royaumes qui ont ouvert le commerce tous les deux."><span>Commerce ouvert</span><b>${both} <span class="muted">/ ${me.tradeOpen.length}</span></b></div>
      <div class="r" title="Royaumes de mon alliance (pacte), moi compris : ${CONFIG.pacts.maxMembers} au plus. La puissance de l’alliance compte pour la domination."><span>Mon alliance</span><b>${alliance} / ${CONFIG.pacts.maxMembers}</b></div>
      <div class="r" title="Domination : à partir de ${CONFIG.domination.powerFrom} min, le camp qui pèse ${Math.round(CONFIG.domination.powerShare * 100)} % de la puissance de tous les royaumes en vie gagne."><span>Part de la puissance</span><b>${view.domination.mine} % <span class="muted">/ ${Math.round(CONFIG.domination.powerShare * 100)} %</span></b></div>`;
    if (this.root.innerHTML !== html) this.root.innerHTML = html;
  }
}
