// Barre du haut (or, revenus, soldats, phase) et barre de construction.
import { BUILDABLE_KINDS, BUILDING_DEFS, CONFIG, type BuildableKind, type BuildingKind, type Command, type WorldView } from '@tdr/shared';
import { el, formatTime, setText } from './dom';
import type { Tool, UiState } from './state';
import { kingdomRanking } from './players';

export interface HudCallbacks {
  selectTool(tool: Tool): void;
  send(cmd: Command): void;
  nameOf(p: string): string;
  setSpeed?(speed: number): void;
  /** Le pourcentage d'envoi a changé (curseur). */
  setPercent?(pct: number): void;
}

const ICON: Partial<Record<BuildingKind, string>> = { castle: '♜', field: '▤', market: '⛺', tower: '♖', wall: '▬', village: '⌂' };
const f2 = (v: number) => (Math.round(v * 100) / 100).toFixed(2);

export class Hud {
  private gold = el('b', 'gold');
  private income = el('span', 'income');
  private incomeTip = el('div', 'income-tip hidden');
  private vassal = el('span', 'vassal hidden');
  private rebel = el('button', 'rebel hidden', 'Se rebeller');
  private reserve = el('b', 'reserve-n');
  private reserveSub = el('span', 'reserve-sub');
  private armies = el('span', 'stat armies');
  private pct = el('input', 'pct-slider') as HTMLInputElement;
  private pctOut = el('b', 'pct-out');
  private phase = el('span', 'phase');
  private time = el('span', 'muted');
  private alive = el('span', 'muted');
  private endgame = el('span', 'crown hidden');
  private dom = el('span', 'stat dom');
  private mercs = el('span', 'muted mercs hidden');
  private mercsKey = '-';
  private legend = el('div', 'placement-legend hidden', '<span class="lg-forbid"></span> trop près d’un autre château ou d’un camp neutre · <span class="lg-res"></span> ressource (filon, poisson, pâturage) : un champ posé dessus produit plus');
  private offers = el('div', 'offers hidden');
  private offersKey = '';
  private buttons = new Map<BuildingKind, HTMLButtonElement>();

  constructor(private cb: HudCallbacks, seed: number, spectate = false) {
    const top = document.getElementById('topbar')!;
    const goldBox = el('span', 'stat gold-box', '<span class="label">Or</span> ');
    goldBox.append(this.gold, ' ', this.income, this.incomeTip);
    goldBox.onmouseenter = () => this.incomeTip.classList.remove('hidden');
    goldBox.onmouseleave = () => this.incomeTip.classList.add('hidden');
    this.rebel.title = `Rompre la vassalité : plus de tribut, mais votre seigneur est prévenu et pourra vous attaquer. Possible ${CONFIG.rebellion.lockSeconds / 60} min après être devenu vassal, si votre armée atteint ${Math.round(CONFIG.rebellion.minArmyShare * 100)} % de celle de votre seigneur. Un rebelle dont le château retombe est éliminé.`;
    this.mercs.onclick = (e) => { const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-gold]'); if (b && !b.disabled) cb.selectTool({ type: 'mercs', gold: Number(b.dataset.gold) }); };
    this.rebel.onclick = () => { if (confirm('Se rebeller contre votre seigneur ? Il sera prévenu.')) cb.send({ t: 'rebel' }); };
    const solBox = el('span', 'stat reserve-box', '<span class="label">Réserve</span> ');
    solBox.append(this.reserve, ' ', this.reserveSub);
    solBox.title = `Réserve du royaume, hors carte. Chaque château en produit un peu ; chaque village en ajoute (un peu moins que le précédent) et relève le plafond. Au-dessus du plafond, rien n’est perdu mais la production s’arrête.`;
    const pctBox = el('label', 'stat pct-box', '<span class="label">Envoi</span> ');
    this.pct.type = 'range'; this.pct.min = '10'; this.pct.max = '100'; this.pct.step = '10'; this.pct.value = '50';
    this.pct.oninput = () => cb.setPercent?.(Number(this.pct.value));
    pctBox.append(this.pct, this.pctOut);
    pctBox.title = 'Part de la réserve envoyée quand vous donnez un ordre depuis un château (clic sur le château puis clic droit sur la cible). Touches 1 à 9 = 10 à 90 %, 0 = 100 %, ou Maj + molette.';
    this.offers.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (b?.dataset.from) cb.send({ t: 'acceptFealty', from: b.dataset.from });
      if (b?.dataset.pact) cb.send({ t: 'acceptPact', from: b.dataset.pact });
    });
    document.body.appendChild(this.offers);
    document.body.appendChild(this.legend);
    if (spectate) top.append(el('span', 'stat spectator-tag', '👁 Spectateur · cliquez un royaume dans la liste'));
    top.append(goldBox, solBox, this.armies, pctBox, this.vassal, this.rebel, this.phase, el('span', 'spacer'), this.endgame, this.mercs, this.dom, this.alive, this.time, el('span', 'muted', `graine ${seed}`));
    if (cb.setSpeed) {
      const btns: HTMLButtonElement[] = [];
      for (const s of spectate ? [1, 2, 4, 8] : [1, 2, 4]) {
        const b = el('button', s === 1 ? 'on' : '', `×${s}`);
        b.onclick = () => { cb.setSpeed!(s); btns.forEach((o) => o.classList.toggle('on', o === b)); };
        btns.push(b);
        top.appendChild(b);
      }
    }
    const bar = document.getElementById('buildbar')!;
    for (const kind of BUILDABLE_KINDS as readonly BuildingKind[]) {
      const def = BUILDING_DEFS[kind];
      const cost = kind === 'castle' ? '' : kind === 'wall' ? `${CONFIG.wall.costPerUnit}/unité` : String(CONFIG.buildings[kind].cost);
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
    const tip = `<div class="t">Revenu net par seconde</div>${row('Château', b.castle)}${row('Champs (grain livré par convois)', b.fields)}${row('Sites, pêcheries', b.holdings)}${row('Tribut reçu', b.tributeIn)}${row('Tribut versé', b.tributeOut, -1)}${row('Commerce (moyenne des caravanes)', b.trade)}<div class="r tot"><span>Net</span><b>${f2(me.income)}</b></div>`;
    if (this.incomeTip.innerHTML !== tip) this.incomeTip.innerHTML = tip;
    this.vassal.classList.toggle('hidden', !me.overlord);
    this.rebel.classList.toggle('hidden', !me.overlord || !me.alive);
    if (me.overlord) setText(this.vassal, `Vassal de ${this.cb.nameOf(me.overlord)} (tribut ${Math.round(CONFIG.conquest.tribute * 100)} %)`);
    this.vassal.title = this.rebel.title;
    // Rébellion : conditions visibles (délai, armée face au seuil)
    const rb = me.rebellion;
    if (rb) {
      const ok = rb.lockLeft === 0 && rb.army >= rb.needed;
      const cond = rb.lockLeft > 0 ? `possible dans ${formatTime(rb.lockLeft, 1)}` : rb.army >= rb.needed ? 'conditions réunies' : `armée ${rb.army} / ${rb.needed} nécessaires`;
      setText(this.rebel, `Se rebeller (${cond})`);
      this.rebel.disabled = !ok;
      this.rebel.classList.toggle('ready', ok);
      this.rebel.title = `Conditions : ${rb.lockLeft > 0 ? '✗' : '✓'} ${CONFIG.rebellion.lockSeconds / 60} min de vassalité écoulées${rb.lockLeft > 0 ? ` (encore ${formatTime(rb.lockLeft, 1)})` : ''}\n`
        + `${rb.army >= rb.needed ? '✓' : '✗'} votre armée (${rb.army}) dépasse ${Math.round(CONFIG.rebellion.minArmyShare * 100)} % de celle de votre seigneur (il faut ${rb.needed})\n`
        + `Effet : plus de tribut, mais votre seigneur est prévenu et pourra vous attaquer. Un rebelle dont le château retombe est éliminé.`;
    }
    setText(this.reserve, String(me.reserve));
    setText(this.reserveSub, `/ ${me.reserveCap} · ${me.reserve >= me.reserveCap ? 'plafond atteint' : `+${me.production.toFixed(1)}/s`}`);
    this.reserveSub.classList.toggle('full', me.reserve >= me.reserveCap);
    const full = me.campaign >= CONFIG.army.maxCampaign;
    setText(this.armies, `Armées : ${me.campaign}/${CONFIG.army.maxCampaign}${me.mercs ? ` + ${me.mercs} mercenaire${me.mercs > 1 ? 's' : ''}` : ''}`);
    this.armies.classList.toggle('urgent', full);
    this.armies.title = `Au plus ${CONFIG.army.maxCampaign} armées en campagne (les mercenaires ne comptent pas). Rappelez une armée [R] ou envoyez-en deux au même endroit pour qu’elles fusionnent.`;
    if (this.pct.value !== String(ui.sendPercent) && document.activeElement !== this.pct) this.pct.value = String(ui.sendPercent);
    setText(this.pctOut, `${ui.sendPercent} %${me.reserve > 0 ? ` (${Math.min(me.reserve, Math.max(1, Math.round(me.reserve * ui.sendPercent / 100)))})` : ''}`);
    const sec = Math.ceil(view.placementLeft / CONFIG.tickRate);
    setText(this.phase, view.phase === 'placement'
      ? (view.me.castleId === null ? `Posez votre château n'importe où — ${sec} s` : `Château posé (cliquez ailleurs pour le déplacer) — ${sec} s`)
      : view.phase === 'over' ? 'Partie terminée' : '');
    this.phase.classList.toggle('urgent', view.phase === 'placement');
    this.legend.classList.toggle('hidden', view.phase !== 'placement');
    setText(this.time, formatTime(view.tick, CONFIG.tickRate));
    setText(this.alive, `${view.players.filter((p) => p.alive).length} en vie · ${view.kingdoms} royaume${view.kingdoms > 1 ? 's' : ''}`);
    // Domination : où en est mon royaume, et qui en est le plus proche ; rang de puissance de mon royaume
    const d = view.domination;
    const ranking = kingdomRanking(view);
    const myLord = me.overlord ?? me.id;
    const myRow = ranking.find((r) => r.lord.id === myLord);
    const myRank = ranking.findIndex((r) => r.lord.id === myLord) + 1;
    let domTxt = '';
    if (view.phase === 'play' && me.alive && myRow) {
      domTxt = `Domination : ${myRow.members.length} / ${d.needed} joueurs nécessaires`;
      if (d.lord && d.lord !== myLord && d.members > myRow.members.length) domTxt += ` · ${this.cb.nameOf(d.lord)} : ${d.members}`;
      domTxt += me.overlord ? ` · Votre seigneur est ${myRank === 1 ? '1er' : `${myRank}e`} en puissance` : ` · ${myRank === 1 ? '1er' : `${myRank}e`} en puissance`;
    } else if (view.phase === 'play' && d.lord && d.members > 1) domTxt = `Domination : ${this.cb.nameOf(d.lord)} ${d.members} / ${d.needed} joueurs nécessaires`;
    setText(this.dom, domTxt);
    this.dom.classList.toggle('urgent', d.members >= d.needed - 2);
    this.dom.title = `But du jeu : réunir dans votre royaume (vous et vos vassaux) ${Math.round((view.kingdoms <= CONFIG.domination.lateKingdoms ? CONFIG.domination.lateShare : CONFIG.domination.share) * 100)} % des joueurs en vie, soit ${d.needed} aujourd’hui. On gagne des membres en recevant des allégeances ; détruire tous les châteaux d’un joueur l’élimine.\n`
      + `Si personne n’y arrive, à ${CONFIG.score.at} min le royaume le plus puissant gagne. Puissance = soldats + revenu + vassaux + niveau du château, la même que dans le classement.`
      + (me.overlord ? `\nVassal : votre seigneur gagne, vous gagnez avec lui.` : '');
    // Mercenaires
    // Mercenaires : trois tailles ici, puis clic sur un château ou village ennemi (plus de boutons dans son panneau)
    const mi = view.mercsIn, m = CONFIG.mercs;
    const mkey = mi === null ? '' : mi > 0 ? `w${mi}` : `ok${Math.floor(me.gold / 50)}`;
    if (mkey !== this.mercsKey) {
      this.mercsKey = mkey;
      this.mercs.innerHTML = mi === null ? '' : mi > 0 ? `Mercenaires dans ${mi} s`
        : `⚔ Mercenaires ${[m.minSoldiers, 100, m.maxSoldiers].map((n) => `<button data-gold="${n * m.costPerSoldier}" ${me.gold < n * m.costPerSoldier ? 'disabled' : ''} title="${n} mercenaires pour ${n * m.costPerSoldier} or : cliquez ensuite sur un château ou village ennemi">${n}</button>`).join('')}`;
    }
    this.mercs.classList.toggle('hidden', mi === null || view.phase !== 'play' || !me.alive);
    this.mercs.title = `Engager des mercenaires (${m.costPerSoldier} or par soldat) : choisissez une taille, puis cliquez sur la cible. Ils arrivent du bord de carte le plus proche (la cible est prévenue) et repartent après ${m.lifetime} s.`;
    // Trêve du début, puis annonce de la victoire au score
    const playSec = view.phase === 'play' ? (view.tick - (CONFIG.placement.duration * CONFIG.tickRate)) / CONFIG.tickRate : 0;
    let endTxt = '', endTitle = '';
    if (view.phase === 'play' && view.truce > 0) {
      endTxt = `🕊 Trêve : châteaux inattaquables encore ${formatTime(view.truce, 1)}`;
      endTitle = `Pendant les ${CONFIG.truce.seconds / 60} premières minutes, aucun château ne peut être attaqué. Les camps de bandits et les sites neutres, si.`;
    } else if (view.phase === 'play' && playSec >= CONFIG.score.announceFrom * 60) {
      endTxt = `⌛ Victoire au score à ${CONFIG.score.at} min`;
      endTitle = `À ${CONFIG.score.at} min, si personne n’a gagné par domination, le royaume le plus puissant l’emporte.`;
    }
    setText(this.endgame, endTxt);
    this.endgame.classList.toggle('hidden', endTxt === '');
    this.endgame.title = endTitle;
    // Offres reçues : allégeance, pacte, route commerciale
    const incoming = view.players.filter((p) => p.alive && p.fealtyTo === me.id);
    const pacts = view.players.filter((p) => p.alive && p.pactTo === me.id);
    const key = incoming.map((p) => p.id).join() + '|' + pacts.map((p) => p.id).join();
    if (key !== this.offersKey) {
      this.offersKey = key;
      this.offers.innerHTML = incoming.map((p) => `<div class="offer">${p.name} vous propose son allégeance <button data-from="${p.id}">Accepter</button></div>`).join('')
        + pacts.map((p) => `<div class="offer pact">${p.name} propose un pacte (pas d’attaque, portes ouvertes, vision partagée) <button data-pact="${p.id}">Accepter</button></div>`).join('');
      this.offers.classList.toggle('hidden', incoming.length + pacts.length === 0);
    }
    for (const [kind, b] of this.buttons) {
      const placement = view.phase === 'placement';
      const usable = kind === 'castle' ? placement || view.me.castles > 0 : !placement;
      const price = kind === 'castle' ? (placement ? 0 : view.me.nextCastle) : kind === 'field' ? view.me.fieldCost : CONFIG.buildings[kind].cost;
      const affordable = kind === 'wall' || view.me.gold >= price;
      setText(b.querySelector('.cost') as HTMLElement, kind === 'castle' && placement ? 'placement' : kind === 'wall' ? `${CONFIG.wall.costPerUnit}/unité` : String(price));
      if (kind === 'castle') b.title = placement ? 'Posez votre premier château.' : `Château supplémentaire : ${price} or (le suivant coûtera ×${CONFIG.castles.growth}). Dans votre zone, à ${CONFIG.castles.minDistance} u au moins de vos autres châteaux.`;
      b.disabled = !usable;
      b.classList.toggle('poor', !affordable);
      b.classList.toggle('active', ui.tool.type === 'build' && ui.tool.kind === kind);
    }
  }
}
