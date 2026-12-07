// Panneau « Mon royaume » : soldats (garnisons / armées), revenu net, vassaux, place au classement.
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
    const myLord = me.overlord ?? me.id;
    const rank = ranking.findIndex((r) => r.lord.id === myLord) + 1;
    const mine = ranking[rank - 1];
    const vassals = view.players.filter((p) => p.alive && p.overlord === me.id).length;
    const html = `<div class="title">Mon royaume${me.overlord ? ' <span class="muted">(vassal)</span>' : ''}</div>
      <div class="r"><span>Classement</span><b>${rank} / ${ranking.length}</b></div>
      <div class="r"><span>Soldats</span><b>${me.soldiers}</b></div>
      <div class="r sub"><span>réserve (mobilisable)</span><span>${me.reserve} / ${me.reserveCap}</span></div>
      <div class="r sub"><span>en garnison</span><span>${me.garrisoned}</span></div>
      <div class="r sub"><span>en armées</span><span>${me.inArmies} (${me.campaign} / ${CONFIG.army.maxCampaign} en campagne)</span></div>
      <div class="r"><span>Revenu net</span><b class="${me.income < 0 ? 'neg' : ''}">${me.income >= 0 ? '+' : ''}${me.income.toFixed(2)}/s</b></div>
      <div class="r"><span>Vassaux</span><b>${vassals}</b></div>
      <div class="r"><span>Membres du royaume</span><b>${mine?.members.length ?? 1} / ${view.domination.needed}</b></div>`;
    if (this.root.innerHTML !== html) this.root.innerHTML = html;
  }
}
