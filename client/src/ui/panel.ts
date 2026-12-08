// Panneau de la sélection : armée, bâtiment (envoi depuis un château : X % de la réserve).
import { BUILDING_DEFS, CONFIG, NEUTRAL, TOWN_DEFS, approxGarrison, type Command, type WorldView } from '@tdr/shared';
import type { UiState } from './state';

/** « 12 or/s » : une ou deux décimales sous 10. */
export const upkeepText = (v: number) => `${v >= 10 ? Math.round(v) : v.toFixed(v >= 1 ? 1 : 2)} or/s`;

/** Effectif envoyé : X % de la réserve du royaume (au moins 1 homme s'il y en a). */
export const sendCount = (reserve: number, pct: number) => Math.min(Math.floor(reserve), Math.max(1, Math.round((reserve * pct) / 100)));

export class SelectionPanel {
  private root = document.getElementById('panel')!;
  private key = '';

  constructor(private ui: UiState, private send: (cmd: Command) => void, private nameOf: (p: string) => string) {
    this.root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b || b.disabled) return;
      const id = Number(b.dataset.id);
      switch (b.dataset.action) {
        case 'upgrade': this.send({ t: 'upgrade', id }); break;
        case 'demolish': this.send({ t: 'demolish', id }); this.ui.selected = null; break;
        case 'split': this.send({ t: 'split', army: id }); break;
        case 'recall': this.send({ t: 'recall', army: id }); break;
        case 'hold': this.send({ t: 'hold', army: id }); break;
      }
    });
  }

  update(view: WorldView) {
    const sel = this.ui.selected;
    const me = view.me.id;
    if (!sel) return this.hide();
    if (sel.t === 'army') {
      const a = view.armies.find((o) => o.id === sel.id);
      if (!a) { this.ui.selected = null; return this.hide(); }
      const mine = a.owner === me;
      const state = a.sieging !== null ? 'assiège' : a.battle !== undefined ? 'en bataille' : a.holding ? 'tient sa position' : 'en marche';
      this.render(`a|${a.id}|${a.count}|${state}`, `
        <h3>Armée${mine ? '' : ` de ${this.nameOf(a.owner)}`} · ${a.approx ? '~' : ''}${a.count}</h3>
        <div class="row">${state}</div>
        ${mine ? `<div class="actions">
          <button data-action="split" data-id="${a.id}">Diviser [X]</button>
          <button data-action="recall" data-id="${a.id}">Rappeler [R]</button>
          <button data-action="hold" data-id="${a.id}">Stop [H]</button></div>
        <div class="hint">Clic droit : déplacer · sur un lieu ennemi : l’assiéger · sur votre château : rentrer dans la réserve. Deux de vos armées qui vont au même endroit fusionnent.</div>` : ''}`);
      return;
    }
    const b = view.buildings.find((o) => o.id === sel.id);
    if (!b) { this.ui.selected = null; return this.hide(); }
    const mine = b.owner === me;
    const def = BUILDING_DEFS[b.kind];
    let body = '';
    if (b.siege) {
      const left = b.siege.left !== null ? `≈ ${b.siege.left} s` : 'arrêté';
      body += `<div class="row ${mine ? 'err' : ''}"><span>⚔ Assiégé par ${this.nameOf(b.siege.by)}</span><b>${Math.round(b.siege.p * 100)} % · ${left}</b></div>`;
    }
    if (b.raided) body += '<div class="row err">🔥 Pillé : ne produit rien tant qu’une armée ennemie est dessus</div>';
    if (!b.stale && b.kind === 'town' && b.owner === NEUTRAL) body += `<div class="row"><span>Défense</span><b>~${approxGarrison(b.garrison)}</b></div>`;
    if (b.kind === 'village' && b.production !== undefined) body += `<div class="row"><span>Production réelle</span><b>+${b.production} soldat/s (×${b.distanceFactor ?? 1})</b></div><div class="hint">Pleine production à moins de ${CONFIG.villages.distance.full} u de votre château le plus proche, puis de moins en moins jusqu’à ${CONFIG.villages.distance.far} u (${Math.round(CONFIG.villages.distance.min * 100)} % au plus loin).</div>`;
    if (b.kind === 'village') body += `<div class="hint">Un village augmente la production et le plafond de la réserve (chacun un peu moins que le précédent). Pas de garnison : il se défend mal, gardez une armée près de lui.</div>`;
    if (mine && b.kind === 'castle') {
      const n = sendCount(view.me.reserve, this.ui.sendPercent);
      const full = view.me.campaign >= view.me.maxArmies;
      const upkeep = n * CONFIG.economy.upkeep * CONFIG.economy.armyUpkeepMult;
      if (b.blocked) body += `<div class="row err">🔒 Château assiégé : il ne peut plus faire sortir d’armée. Défendez-le avec vos armées dehors ou depuis un autre château.</div>`;
      body += `<div class="send">
        <div class="row"><span>Envoyer ${this.ui.sendPercent} % de la réserve</span><b>${n} hommes</b></div>
        <div class="row"><span>Entretien en campagne</span><b class="neg">${upkeepText(upkeep)}</b></div>
        <div class="row ${full ? 'err' : ''}"><span>Armées</span><b>${view.me.campaign}/${view.me.maxArmies} armées</b></div>
        <div class="hint">${full ? `<span class="err">Limite atteinte (${CONFIG.army.perCastle} par château, ${CONFIG.army.maxCampaign} au plus) : rappelez une armée, ou faites clic droit sur une de vos armées pour la renforcer.</span>` : '<b>Clic droit</b> sur la destination pour envoyer l’armée, sur une de vos armées pour la renforcer.'}
        En réserve, un soldat coûte ${CONFIG.economy.armyUpkeepMult} fois moins.
        Pourcentage : curseur en bas, <b>1</b>–<b>9</b> (10–90 %), <b>0</b> (100 %) ou Maj + molette.</div></div>`;
      const cost = CONFIG.castle.upgradeCost[b.level];
      body += `<div class="actions"><button data-action="upgrade" data-id="${b.id}" ${cost === undefined || view.me.gold < cost ? 'disabled' : ''}>
        ${cost === undefined ? 'Niveau max' : `Améliorer niv. ${b.level + 2} (${cost})`}</button></div>
        <div class="hint">Niveau ${b.level + 1} : +${CONFIG.reserve.castleProduction[b.level]} soldats/s à la réserve, plafond +${CONFIG.reserve.castleCap[b.level]}, tir ${CONFIG.castleDefense.perSecond} hommes/s à ${CONFIG.castleDefense.range} u.</div>`;
    }
    if (b.kind === 'field' && mine) {
      body += b.growth < 1 ? `<div class="row"><span>Pousse</span><b>${Math.round(b.growth * 100)} %</b></div>` : `<div class="row"><span>Grain</span><b>+${b.income} or/s</b></div>`;
      if (b.fertility !== undefined && !b.resource) body += `<div class="row"><span>Fertilité</span><b>×${b.fertility}</b></div>`;
      if (b.grain !== undefined && b.resource !== 'fish') body += `<div class="row"><span>Stock</span><b>${b.grain} or</b></div>`;
      if (b.supplied === false) body += '<div class="row err">Hors de votre zone : ne produit plus</div>';
    }
    if (b.kind === 'market') {
      const routes = view.routes.filter((r) => r.a === b.id || r.b === b.id);
      for (const r of routes) {
        const other = r.a === b.id ? r.ownerB : r.ownerA;
        body += `<div class="row"><span>Commerce${other !== b.owner ? ` avec ${this.nameOf(other)}` : ''} · ${r.length} u</span><b>+${r.gold}/caravane</b></div>`;
      }
      body += `<div class="hint">Les marchés commercent d’eux-mêmes avec les ${CONFIG.trade.partners} marchés les plus proches (à moins de ${CONFIG.trade.maxDistance} u), si le commerce est ouvert des deux côtés (bouton ⚖ dans la liste des royaumes ; toujours ouvert avec vous-même). Une caravane part toutes les ${CONFIG.trade.caravanEvery} s ; chaque arrivée paie les deux bouts. Une armée ennemie au contact la pille.</div>`;
    }
    if (mine && b.kind !== 'castle' && !b.town) body += `<div class="actions"><button data-action="demolish" data-id="${b.id}">Démolir (+${Math.round(CONFIG.economy.demolishRefund * 100)} %)</button></div>`;
    this.render(`b|${b.id}|${view.routes.filter((r) => r.a === b.id || r.b === b.id).map((r) => `${r.id}`).join()}|${b.garrison}|${b.siege ? `${Math.round(b.siege.p * 100)}/${b.siege.left}` : -1}|${b.raided}|${b.blocked}|${view.me.campaign}|${view.me.reserve}|${b.level}|${this.ui.sendPercent}|${view.me.gold >= (CONFIG.castle.upgradeCost[b.level] ?? Infinity)}|${b.growth}|${b.income}|${b.production}`, `
      <h3>${b.kind === 'town' && b.town ? TOWN_DEFS[b.town].name : def.name}${mine ? '' : b.owner === NEUTRAL ? ' (neutre)' : ` de ${this.nameOf(b.owner)}`}</h3>
      <div class="desc">${def.description}</div>${body}`);
  }

  private render(key: string, html: string) {
    this.root.classList.remove('hidden');
    if (key === this.key) return;
    // ne pas reconstruire pendant qu'on fait glisser le curseur
    if (document.activeElement?.closest('#panel input')) return;
    this.key = key;
    this.root.innerHTML = html;
  }

  private hide() {
    this.root.classList.add('hidden');
    this.key = '';
  }
}
