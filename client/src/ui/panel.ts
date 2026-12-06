// Panneau de la sélection : garnison (curseur d'effectif), armée, bâtiment.
import { BUILDING_DEFS, CONFIG, NEUTRAL, type Command, type WorldView } from '@tdr/shared';
import type { UiState } from './state';

export class SelectionPanel {
  private root = document.getElementById('panel')!;
  private key = '';

  constructor(private ui: UiState, private send: (cmd: Command) => void, private nameOf: (p: string) => string) {
    this.root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b || b.disabled) return;
      const id = Number(b.dataset.id);
      switch (b.dataset.action) {
        case 'pct': this.ui.sendPercent = Number(b.dataset.pct); this.key = ''; break;
        case 'upgrade': this.send({ t: 'upgrade', id }); break;
        case 'gate': this.send({ t: 'gate', id }); break;
        case 'demolish': this.send({ t: 'demolish', id }); this.ui.selected = null; break;
        case 'split': this.send({ t: 'split', army: id }); break;
        case 'recall': this.send({ t: 'recall', army: id }); break;
        case 'hold': this.send({ t: 'hold', army: id }); break;
        case 'ignite': this.send({ t: 'ignite', army: id }); break;
        case 'firebreak': this.send({ t: 'firebreak', army: id }); break;
        case 'mercs': this.send({ t: 'mercs', target: id, gold: Number(b.dataset.gold) }); break;
        case 'route': this.ui.tool = { type: 'route', from: id }; break;
        case 'delroute': this.send({ t: 'deleteRoute', id }); break;
      }
    });
    this.root.addEventListener('input', (e) => {
      const input = e.target as HTMLInputElement;
      if (input.dataset.action === 'slider') {
        this.ui.sendPercent = Number(input.value);
        const out = this.root.querySelector('[data-out]');
        if (out) out.textContent = `${this.ui.sendPercent} %`;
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
      const state = a.sieging !== null ? 'assiège' : a.holding ? 'tient sa position' : 'en marche';
      this.render(`a|${a.id}|${a.count}|${state}|${view.fireIn}|${view.me.gold >= CONFIG.fire.cost}`, `
        <h3>${a.merc ? 'Mercenaires' : 'Armée'}${mine ? '' : ` de ${this.nameOf(a.owner)}`} · ${a.approx ? '~' : ''}${a.count}</h3>
        <div class="row">${state}</div>
        ${mine && a.merc ? '<div class="hint">Compagnie de mercenaires : elle ne tient aucune garnison et repart à la fin de son contrat.</div>' : ''}
        ${mine ? `<div class="actions">
          <button data-action="split" data-id="${a.id}">Diviser [X]</button>
          <button data-action="recall" data-id="${a.id}">Rappeler [R]</button>
          <button data-action="hold" data-id="${a.id}">Stop [H]</button></div>
        <div class="actions">
          <button data-action="ignite" data-id="${a.id}" ${view.fireIn > 0 || view.me.gold < CONFIG.fire.cost ? 'disabled' : ''} title="Met le feu à la forêt ou au champ sous l'armée (${CONFIG.fire.cost} or, puis ${Math.round(CONFIG.fire.cooldown / 60)} min d'attente). Le feu suit le vent et peut toucher vos alliés et vous-même.">🔥 Incendier ${view.fireIn > 0 ? `(${view.fireIn} s)` : `(${CONFIG.fire.cost} or)`}</button>
          <button data-action="firebreak" data-id="${a.id}" title="Abat la forêt autour de l'armée pour arrêter un incendie.">🪓 Coupe-feu</button></div>
        <div class="hint">Clic droit : déplacer · sur un bâtiment ennemi : attaquer · sur une de vos armées : fusionner · sur votre château/village : rentrer.</div>` : ''}`);
      return;
    }
    const b = view.buildings.find((o) => o.id === sel.id);
    if (!b) { this.ui.selected = null; return this.hide(); }
    const mine = b.owner === me;
    const def = BUILDING_DEFS[b.kind];
    let body = b.stale ? '<div class="row muted">Hors de vue : garnison et PV inconnus</div>' : `<div class="row"><span>PV</span><b>${b.hp} / ${b.maxHp}</b></div>`;
    if (!b.stale && ['castle', 'village', 'camp', 'hamlet', 'mine', 'city'].includes(b.kind)) {
      body += `<div class="row"><span>Garnison</span><b>${b.garrison}</b></div>`;
      if (mine && b.kind !== 'camp') {
        const n = Math.max(1, Math.round((b.garrison * this.ui.sendPercent) / 100));
        body += `<div class="send">
          <div class="row"><span>Envoyer</span><b data-out>${this.ui.sendPercent} %</b></div>
          <input type="range" min="1" max="100" value="${this.ui.sendPercent}" data-action="slider" />
          <div class="actions">${[25, 50, 100].map((p) => `<button data-action="pct" data-pct="${p}" class="${this.ui.sendPercent === p ? 'on' : ''}">${p} %</button>`).join('')}</div>
          <div class="hint">≈ ${b.garrison ? n : 0} soldats. <b>Clic droit</b> sur la destination pour envoyer.</div></div>`;
      }
      if (mine && b.kind === 'castle') {
        const cost = CONFIG.castle.upgradeCost[b.level];
        body += `<div class="actions"><button data-action="upgrade" data-id="${b.id}" ${cost === undefined || view.me.gold < cost ? 'disabled' : ''}>
          ${cost === undefined ? 'Niveau max' : `Améliorer niv. ${b.level + 2} (${cost})`}</button></div>
          <div class="hint">Niveau ${b.level + 1} : ${CONFIG.castle.production[b.level]} soldats/s, vision ${CONFIG.castle.vision[b.level]}.</div>`;
      }
    }
    if (b.kind === 'field' && mine) {
      body += b.growth < 1 ? `<div class="row"><span>Pousse</span><b>${Math.round(b.growth * 100)} %</b></div>` : `<div class="row"><span>Grain</span><b>+${b.income} or/s</b></div>`;
      if (b.fertility !== undefined && !b.resource) body += `<div class="row"><span>Fertilité</span><b>×${b.fertility}</b></div>`;
      if (b.grain !== undefined && b.resource !== 'fish' && b.resource !== 'pasture') body += `<div class="row"><span>Stock</span><b>${b.grain} or</b></div>`;
      if (b.supplied === false) body += '<div class="row err">Hors de votre zone : ne produit plus</div>';
    }
    if (mine && b.kind !== 'wall' && b.kind !== 'market') {
      const R = CONFIG.roads;
      body += `<div class="actions"><button data-action="route" data-id="${b.id}">🛤 Tracer une route [T]</button></div>
        <div class="hint">Cliquez ensuite sur un autre de vos bâtiments (ou d’un allié). Prix : ${R.base} + ${R.perUnit} or par unité. Les charrettes y vont ×${(CONFIG.carts.roadSpeed / CONFIG.carts.speed).toFixed(1)} plus vite, les armées ×${CONFIG.speed.road}, sans usure. Visible de tous.</div>`;
    }
    if (b.kind === 'market') {
      const T = CONFIG.trade;
      const routes = view.routes.filter((r) => r.a === b.id || r.b === b.id);
      for (const r of routes) {
        const other = r.a === b.id ? r.ownerB : r.ownerA;
        body += `<div class="row"><span>${r.cut ? '✂ ' : ''}Route ${r.near ? 'proche' : 'lointaine'}${other !== b.owner ? ` avec ${this.nameOf(other)}` : ''} · ${r.length} u</span><b>+${r.gold}/caravane</b>${mine ? ` <button data-action="delroute" data-id="${r.id}" title="Supprimer la route (sans remboursement)">✕</button>` : ''}</div>`;
      }
      if (mine) {
        body += `<div class="actions"><button data-action="route" data-id="${b.id}" ${routes.length >= T.maxPerMarket ? 'disabled' : ''}>⛺ Tracer une route [T]</button></div>
          <div class="hint">Cliquez ensuite sur un autre marché : le vôtre, celui d’un allié (immédiat) ou d’un autre joueur (il doit accepter, vous payez). Prix : ${T.routeBase} + ${T.routePerUnit} or par unité de longueur. Une caravane part toutes les ${T.caravanEvery} s ; chaque arrivée paie les deux bouts. Route proche (&lt; ${T.nearLength} u) : sûre, peu rentable. Lointaine : très rentable, mais une armée ennemie pille les caravanes et coupe la route si elle s’y arrête. Toute armée va plus vite sur une route.</div>`;
      }
    }
    if (b.kind === 'wall' && mine) body += `<div class="actions"><button data-action="gate" data-id="${b.id}">${b.gate ? 'Fermer la porte' : 'Ouvrir une porte'}</button></div>`;
    if (!mine && b.owner !== NEUTRAL && ['castle', 'village'].includes(b.kind)) {
      const m = CONFIG.mercs;
      const me2 = view.players.find((p) => p.id === me);
      const friend = me2 && (me2.allies.includes(b.owner) || (me2.overlord ?? me2.id) === (view.players.find((p) => p.id === b.owner)?.overlord ?? b.owner));
      if (!friend) {
        const offers = [m.minSoldiers, 100, m.maxSoldiers].map((n) => n * m.costPerSoldier);
        const wait = view.mercsIn;
        body += `<div class="actions">${offers.map((g) => `<button data-action="mercs" data-id="${b.id}" data-gold="${g}" ${wait !== 0 || view.me.gold < g ? 'disabled' : ''}>⚔ ${g / m.costPerSoldier} merc. (${g} or)</button>`).join('')}</div>
          <div class="hint">${wait === null ? `Mercenaires disponibles à partir de ${m.fromMinute} min.` : wait > 0 ? `Mercenaires de nouveau disponibles dans ${wait} s.` : `Ils arrivent du bord de carte le plus proche (la cible est prévenue) et repartent après ${m.lifetime} s.`}</div>`;
      }
    }
    if (mine && !['castle', 'hamlet', 'mine', 'city'].includes(b.kind)) body += `<div class="actions"><button data-action="demolish" data-id="${b.id}">Démolir (+${Math.round(CONFIG.economy.demolishRefund * 100)} %)</button></div>`;
    this.render(`b|${b.id}|${view.routes.filter((r) => r.a === b.id || r.b === b.id).map((r) => `${r.id}${r.cut}`).join()}|${b.hp}|${b.garrison}|${b.gate}|${b.level}|${this.ui.sendPercent}|${view.me.gold >= (CONFIG.castle.upgradeCost[b.level] ?? Infinity)}|${view.mercsIn}|${Math.floor(view.me.gold / 200)}`, `
      <h3>${def.name}${mine ? '' : b.owner === NEUTRAL ? ' (neutre)' : ` de ${this.nameOf(b.owner)}`}</h3>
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
