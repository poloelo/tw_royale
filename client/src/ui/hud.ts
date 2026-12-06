// Barre du haut (or, revenus, soldats, phase) et barre de construction.
import { BUILDABLE_KINDS, BUILDING_DEFS, CONFIG, WIND_NAMES, type BuildableKind, type BuildingKind, type Command, type WorldView } from '@tdr/shared';
import { el, formatTime, setText } from './dom';
import type { Tool, UiState } from './state';

export interface HudCallbacks {
  selectTool(tool: Tool): void;
  send(cmd: Command): void;
  nameOf(p: string): string;
  setSpeed?(speed: number): void;
}

const ICON: Partial<Record<BuildingKind, string>> = { castle: '♜', field: '▤', market: '⛺', tower: '♖', wall: '▬', village: '⌂' };
const f2 = (v: number) => (Math.round(v * 100) / 100).toFixed(2);

export class Hud {
  private gold = el('b', 'gold');
  private income = el('span', 'income');
  private incomeTip = el('div', 'income-tip hidden');
  private vassal = el('span', 'vassal hidden');
  private rebel = el('button', 'rebel hidden', 'Se rebeller');
  private soldiers = el('b');
  private phase = el('span', 'phase');
  private time = el('span', 'muted');
  private alive = el('span', 'muted');
  private endgame = el('span', 'crown hidden');
  private dom = el('span', 'stat dom');
  private wind = el('span', 'stat wind', '<span class="vane">➤</span>');
  private mercs = el('span', 'muted mercs hidden');
  private offers = el('div', 'offers hidden');
  private offersKey = '';
  private coal = el('span', 'stat coal hidden');
  private buttons = new Map<BuildingKind, HTMLButtonElement>();

  constructor(private cb: HudCallbacks, seed: number) {
    const top = document.getElementById('topbar')!;
    const goldBox = el('span', 'stat gold-box', '<span class="label">Or</span> ');
    goldBox.append(this.gold, ' ', this.income, this.incomeTip);
    goldBox.onmouseenter = () => this.incomeTip.classList.remove('hidden');
    goldBox.onmouseleave = () => this.incomeTip.classList.add('hidden');
    this.rebel.title = `Rompre la vassalité : plus de tribut, mais votre seigneur est prévenu et pourra vous attaquer. Possible ${CONFIG.rebellion.lockSeconds / 60} min après être devenu vassal, si votre armée atteint ${Math.round(CONFIG.rebellion.minArmyShare * 100)} % de celle de votre seigneur. Un rebelle dont le château retombe est éliminé.`;
    this.rebel.onclick = () => { if (confirm('Se rebeller contre votre seigneur ? Il sera prévenu.')) cb.send({ t: 'rebel' }); };
    const solBox = el('span', 'stat', '<span class="label">Soldats</span> ');
    solBox.append(this.soldiers);
    this.offers.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (b?.dataset.from) cb.send({ t: 'acceptFealty', from: b.dataset.from });
      if (b?.dataset.pact) cb.send({ t: 'acceptPact', from: b.dataset.pact });
      if (b?.dataset.route) cb.send({ t: 'acceptRoute', from: b.dataset.route });
    });
    document.body.appendChild(this.offers);
    top.append(goldBox, solBox, this.vassal, this.rebel, this.phase, el('span', 'spacer'), this.endgame, this.coal, this.mercs, this.wind, this.dom, this.alive, this.time, el('span', 'muted', `graine ${seed}`));
    if (cb.setSpeed) {
      const btns: HTMLButtonElement[] = [];
      for (const s of [1, 2, 4]) {
        const b = el('button', s === 1 ? 'on' : '', `×${s}`);
        b.onclick = () => { cb.setSpeed!(s); btns.forEach((o) => o.classList.toggle('on', o === b)); };
        btns.push(b);
        top.appendChild(b);
      }
    }
    const bar = document.getElementById('buildbar')!;
    for (const kind of ['castle', ...BUILDABLE_KINDS] as BuildingKind[]) {
      const def = BUILDING_DEFS[kind];
      const cost = kind === 'castle' ? 'placement' : kind === 'wall' ? `${CONFIG.wall.costPerUnit}/unité` : String(CONFIG.buildings[kind].cost);
      const b = el('button', 'btn', `<span class="key">${def.key}</span><span class="icon">${ICON[kind]}</span><span class="name">${def.name}</span><span class="cost">${cost}</span>`);
      b.title = def.description;
      b.onclick = () => this.cb.selectTool({ type: 'build', kind: kind as 'castle' | BuildableKind });
      bar.appendChild(b);
      this.buttons.set(kind, b);
    }
  }

  update(view: WorldView, ui: UiState) {
    setText(this.gold, String(view.me.gold));
    const me = view.me;
    setText(this.income, `${me.income >= 0 ? '+' : ''}${f2(me.income)}/s`);
    this.income.classList.toggle('neg', me.income < 0);
    const b = me.breakdown;
    const row = (label: string, v: number, sign = 1) => v ? `<div class="r"><span>${label}</span><b class="${sign < 0 ? 'neg' : ''}">${sign < 0 ? '−' : '+'}${f2(v)}</b></div>` : '';
    const tip = `<div class="t">Revenu net par seconde</div>${row('Château', b.castle)}${row('Champs (grain livré par charrettes)', b.fields)}${row('Sites, pêcheries', b.holdings)}${row('Tribut reçu', b.tributeIn)}${row('Tribut versé', b.tributeOut, -1)}${row('Commerce (moyenne des caravanes)', b.trade)}${row(`Entretien (${me.soldiers} soldats)`, b.upkeep, -1)}<div class="r tot"><span>Net</span><b>${f2(me.income)}</b></div>${me.gold <= 0 ? '<div class="warn">Caisse vide : l’entretien n’est plus payé, plus aucun soldat n’est produit.</div>' : ''}`;
    if (this.incomeTip.innerHTML !== tip) this.incomeTip.innerHTML = tip;
    this.vassal.classList.toggle('hidden', !me.overlord);
    this.rebel.classList.toggle('hidden', !me.overlord || !me.alive);
    if (me.overlord) setText(this.vassal, `Vassal de ${this.cb.nameOf(me.overlord)} (tribut ${Math.round(CONFIG.conquest.tribute * 100)} %)`);
    this.vassal.title = this.rebel.title;
    setText(this.soldiers, String(view.me.soldiers));
    const sec = Math.ceil(view.placementLeft / CONFIG.tickRate);
    setText(this.phase, view.phase === 'placement'
      ? (view.me.castleId === null ? `Posez votre château n'importe où — ${sec} s` : `Château posé (cliquez ailleurs pour le déplacer) — ${sec} s`)
      : view.phase === 'over' ? 'Partie terminée' : '');
    this.phase.classList.toggle('urgent', view.phase === 'placement');
    setText(this.time, formatTime(view.tick, CONFIG.tickRate));
    setText(this.alive, `${view.players.filter((p) => p.alive).length} en vie · ${view.kingdoms} royaume${view.kingdoms > 1 ? 's' : ''}`);
    // Domination : le plus grand royaume et le seuil de victoire
    const d = view.domination;
    setText(this.dom, d.lord ? `Plus grand royaume : ${this.cb.nameOf(d.lord)} — ${d.members} / ${d.needed}` : '');
    this.dom.classList.toggle('urgent', d.members >= d.needed - 2);
    this.dom.title = `Un royaume (seigneur et vassaux) qui rassemble ${Math.round(CONFIG.domination.share * 100)} % des joueurs en vie gagne. À ${CONFIG.score.at} min, le royaume le plus puissant l'emporte au score.`;
    // Girouette : direction vers laquelle souffle le vent (0 = est, sens horaire)
    const vane = this.wind.firstElementChild as HTMLElement;
    vane.style.transform = `rotate(${view.wind.dir * 45}deg)`;
    this.wind.title = `Vent vers ${WIND_NAMES[view.wind.dir]} — tournera vers ${WIND_NAMES[view.wind.next]} dans ${view.wind.inSec} s. Le feu se propage dans le sens du vent.`;
    if (this.wind.childNodes.length < 2) this.wind.append(el('span', 'wind-txt'));
    setText(this.wind.lastElementChild as HTMLElement, view.wind.inSec <= 20 ? `→ ${WIND_NAMES[view.wind.next]} dans ${view.wind.inSec} s` : WIND_NAMES[view.wind.dir]);
    // Mercenaires
    const mi = view.mercsIn;
    setText(this.mercs, mi === null ? '' : mi > 0 ? `Mercenaires dans ${mi} s` : 'Mercenaires disponibles');
    this.mercs.classList.toggle('hidden', mi === null || view.phase !== 'play');
    this.mercs.title = `Sélectionnez un château ou village ennemi pour engager des mercenaires (${CONFIG.mercs.costPerSoldier} or par soldat).`;
    // Fin de partie : la production augmente ; score à la minute N
    const playSec = view.phase === 'play' ? (view.tick - (CONFIG.placement.duration * CONFIG.tickRate)) / CONFIG.tickRate : 0;
    let endTxt = '';
    if (view.phase === 'play' && playSec >= CONFIG.endgame.from * 60) {
      const k = Math.min(1, (playSec / 60 - CONFIG.endgame.from) / (CONFIG.endgame.full - CONFIG.endgame.from));
      endTxt = `⚔ Fin de partie : production +${Math.round(k * CONFIG.endgame.productionBoost * 100)} % · score à ${CONFIG.score.at} min`;
    }
    setText(this.endgame, endTxt);
    this.endgame.classList.toggle('hidden', endTxt === '');
    this.endgame.title = `Dès ${CONFIG.endgame.from} min, la production de soldats augmente (jusqu’à +${Math.round(CONFIG.endgame.productionBoost * 100)} % à ${CONFIG.endgame.full} min). À ${CONFIG.score.at} min, le royaume le plus puissant l'emporte.`;
    // Royaume dominant : plus personne ne peut lui prêter allégeance
    const dm = view.dominant;
    setText(this.coal, dm.lord ? `👑 ${this.cb.nameOf(dm.lord)} domine (${Math.round(dm.share * 100)} % de la puissance) : plus d’allégeance possible` : '');
    this.coal.classList.toggle('hidden', !dm.lord);
    this.coal.title = `Un royaume qui dépasse ${Math.round(CONFIG.dominant.share * 100)} % de la puissance totale devient dominant : plus personne ne peut lui prêter allégeance. Il perd ce statut sous ${Math.round(CONFIG.dominant.endShare * 100)} %. Les pactes (🤝, ${CONFIG.pacts.maxMembers} seigneurs au plus) permettent de lui tenir tête.`;
    // Offres reçues : allégeance, pacte, route commerciale
    const incoming = view.players.filter((p) => p.alive && p.fealtyTo === me.id);
    const pacts = view.players.filter((p) => p.alive && p.pactTo === me.id);
    const routes = view.players.filter((p) => p.alive && p.routeOffer?.to === me.id);
    const key = incoming.map((p) => p.id).join() + '|' + pacts.map((p) => p.id).join() + '|' + routes.map((p) => p.id).join();
    if (key !== this.offersKey) {
      this.offersKey = key;
      this.offers.innerHTML = incoming.map((p) => `<div class="offer">${p.name} vous propose son allégeance <button data-from="${p.id}">Accepter</button></div>`).join('')
        + pacts.map((p) => `<div class="offer pact">${p.name} propose un pacte (pas d’attaque, portes ouvertes, vision partagée) <button data-pact="${p.id}">Accepter</button></div>`).join('')
        + routes.map((p) => `<div class="offer route">${p.name} propose une route commerciale (${p.routeOffer!.length} u, +${p.routeOffer!.gold} or par caravane pour chacun, payée par lui) <button data-route="${p.id}">Accepter</button></div>`).join('');
      this.offers.classList.toggle('hidden', incoming.length + pacts.length + routes.length === 0);
    }
    for (const [kind, b] of this.buttons) {
      const placement = view.phase === 'placement';
      const usable = kind === 'castle' ? placement : !placement;
      const price = kind === 'field' ? view.me.fieldCost : kind === 'tower' ? view.me.towerCost : CONFIG.buildings[kind].cost;
      const affordable = kind === 'castle' || kind === 'wall' || view.me.gold >= price;
      if (kind === 'field' || kind === 'tower') setText(b.querySelector('.cost') as HTMLElement, String(price));
      b.disabled = !usable;
      b.classList.toggle('poor', !affordable);
      b.classList.toggle('active', ui.tool.type === 'build' && ui.tool.kind === kind);
    }
  }
}
