// Barre du haut (or, revenus, soldats, phase) et barre de construction.
import { BUILDABLE_KINDS, BUILDING_DEFS, CONFIG, type BuildableKind, type BuildingKind, type Command, type WorldView } from '@tdr/shared';
import { el, formatTime, setText } from './dom';
import type { Tool, UiState } from './state';
import { kingdomRanking } from './players';
import { upkeepText } from './panel';

export interface HudCallbacks {
  selectTool(tool: Tool): void;
  send(cmd: Command): void;
  nameOf(p: string): string;
  setSpeed?(speed: number): void;
  /** Le pourcentage d'envoi a changé (curseur). */
  setPercent?(pct: number): void;
  /** Ouvre le panneau d'un royaume. */
  openKingdom?: (p: string) => void;
}

const ICON: Partial<Record<BuildingKind, string>> = { castle: '♜', field: '▤', market: '⛺', tower: '♖', village: '⌂' };
const f2 = (v: number) => (Math.round(v * 100) / 100).toFixed(2);

export class Hud {
  private gold = el('b', 'gold');
  private goldCap = el('span', 'gold-cap');
  private income = el('span', 'income');
  private incomeTip = el('div', 'income-tip hidden');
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
  private legend = el('div', 'placement-legend hidden', '<span class="lg-forbid"></span> trop près d’un autre château ou d’une ville libre · <span class="lg-move"></span> zone où déplacer votre château · <span class="lg-res"></span> ressource (filon, poisson) : un champ posé dessus produit plus');
  private offers = el('div', 'offers hidden');
  private offersKey = '';
  private buttons = new Map<BuildingKind, HTMLButtonElement>();

  constructor(private cb: HudCallbacks, seed: number, spectate = false, opts: { speed?: number; mapName?: string } = {}) {
    const top = document.getElementById('topbar')!;
    const goldBox = el('span', 'stat gold-box', '<span class="label">Or</span> ');
    goldBox.append(this.gold, this.goldCap, ' ', this.income, this.incomeTip);
    goldBox.onmouseenter = () => this.incomeTip.classList.remove('hidden');
    goldBox.onmouseleave = () => this.incomeTip.classList.add('hidden');
    const solBox = el('span', 'stat reserve-box', '<span class="label">Réserve</span> ');
    solBox.append(this.reserve, ' ', this.reserveSub);
    solBox.title = `Réserve du royaume, hors carte. Chaque château en produit un peu ; chaque village en ajoute (un peu moins que le précédent) et relève le plafond. Au-dessus du plafond, rien n’est perdu mais la production s’arrête.`;
    const pctBox = el('label', 'stat pct-box', '<span class="label">Envoi</span> ');
    this.pct.type = 'range'; this.pct.min = '10'; this.pct.max = '100'; this.pct.step = '10'; this.pct.value = '50';
    this.pct.oninput = () => cb.setPercent?.(Number(this.pct.value));
    pctBox.append(this.pct, this.pctOut);
    pctBox.title = 'Part de la réserve envoyée quand vous donnez un ordre depuis un château (clic sur le château puis clic droit sur la cible). Touches 1 à 9 = 10 à 90 %, 0 = 100 %, ou Maj + molette.';
    this.offers.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('button, a');
      if (b?.dataset.from) cb.send({ t: 'answer', kind: b.dataset.kind as 'pact' | 'trade' | 'passage', from: b.dataset.from, accept: b.dataset.yes === '1' });
      else if (b?.dataset.open) cb.openKingdom?.(b.dataset.open);
    });
    document.body.appendChild(this.offers);
    document.body.appendChild(this.legend);
    if (spectate) top.append(el('span', 'stat spectator-tag', '👁 Spectateur · cliquez un royaume dans la liste'));
    top.append(goldBox, solBox, this.armies, pctBox, this.phase, el('span', 'spacer'), this.endgame, this.dom, this.alive, this.time, el('span', 'muted seed-tag', `${opts.mapName ? `${opts.mapName} · ` : ''}graine ${seed}`));
    if (cb.setSpeed) {
      const btns: HTMLButtonElement[] = [];
      for (const s of spectate ? [1, 2, 4, 8] : [1, 2, 4]) {
        const b = el('button', s === (opts.speed ?? 1) ? 'on' : '', `×${s}`);
        b.onclick = () => { cb.setSpeed!(s); btns.forEach((o) => o.classList.toggle('on', o === b)); };
        btns.push(b);
        top.appendChild(b);
      }
    }
    const bar = document.getElementById('buildbar')!;
    for (const kind of BUILDABLE_KINDS as readonly BuildingKind[]) {
      const def = BUILDING_DEFS[kind];
      const cost = kind === 'castle' ? '' : String(CONFIG.buildings[kind].cost);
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
    const treasuryFull = me.gold >= me.goldCap - 1;
    setText(this.goldCap, treasuryFull ? ` / ${me.goldCap} plein` : ` / ${me.goldCap}`);
    this.goldCap.classList.toggle('full', treasuryFull);
    const lost = me.goldLost > 0 ? `<div class="${treasuryFull ? 'warn' : 'muted'}">${treasuryFull ? 'Trésor plein : l’or gagné en plus est perdu. Dépensez-le (soldats, bâtiments) ou prenez des châteaux pour relever le plafond.' : 'Plafond du trésor : chaque château (et son niveau) le relève.'}<br>Or perdu depuis le début : ${me.goldLost}</div>` : `<div class="muted">Plafond du trésor : ${me.goldCap} (chaque château et son niveau le relèvent ; au-delà, l’or est perdu).</div>`;
    const tip = `<div class="t">Revenu net par seconde</div>${row('Château', b.castle)}${row('Champs (grain livré par convois)', b.fields)}${row('Sites, pêcheries', b.holdings)}${row('Commerce (moyenne des caravanes)', b.trade)}${row(`Entretien des ${me.soldiers} soldats`, b.upkeep, -1)}${row('Recrutement (réserve qui se remplit)', b.recruit, -1)}<div class="r tot"><span>Net</span><b class="${me.income < 0 ? 'neg' : ''}">${f2(me.income)}</b></div>${lost}`;
    if (this.incomeTip.innerHTML !== tip) this.incomeTip.innerHTML = tip;
    setText(this.reserve, String(me.reserve));
    setText(this.reserveSub, `/ ${me.reserveCap} · ${me.reserve >= me.reserveCap ? 'plafond atteint' : `+${me.production.toFixed(1)}/s`}`);
    this.reserveSub.classList.toggle('full', me.reserve >= me.reserveCap);
    const full = me.campaign >= me.maxArmies;
    setText(this.armies, `Armées : ${me.campaign}/${me.maxArmies}`);
    this.armies.classList.toggle('urgent', full);
    this.armies.title = `${CONFIG.army.perCastle} armée en campagne par château (${CONFIG.army.maxCampaign} au plus). Rappelez une armée [R], ou faites clic droit sur une de vos armées pour la renforcer : le renfort ne compte pas. Une armée en campagne coûte ${CONFIG.economy.armyUpkeepMult} fois plus d’entretien qu’en réserve.`;
    if (this.pct.value !== String(ui.sendPercent) && document.activeElement !== this.pct) this.pct.value = String(ui.sendPercent);
    const sendN = me.reserve > 0 ? Math.min(me.reserve, Math.max(1, Math.round(me.reserve * ui.sendPercent / 100))) : 0;
    setText(this.pctOut, `${ui.sendPercent} %${sendN > 0 ? ` (${sendN}) · Entretien : ${upkeepText(sendN * CONFIG.economy.upkeep * CONFIG.economy.armyUpkeepMult)}` : ''}`);
    const sec = Math.ceil(view.placementLeft / CONFIG.tickRate);
    setText(this.phase, view.phase === 'placement'
      ? (view.me.castleId === null ? `Posez votre château n'importe où — ${sec} s` : view.me.home ? `Placement — ${sec} s (déplacez votre château dans le cercle bleu)` : `Château posé (cliquez ailleurs pour le déplacer) — ${sec} s`)
      : view.phase === 'over' ? 'Partie terminée' : '');
    this.phase.classList.toggle('urgent', view.phase === 'placement');
    this.legend.classList.toggle('hidden', view.phase !== 'placement');
    setText(this.time, formatTime(view.tick, CONFIG.tickRate));
    setText(this.alive, `${view.players.filter((p) => p.alive).length} en vie · ${view.kingdoms} royaume${view.kingdoms > 1 ? 's' : ''}`);
    // Domination : où en est mon royaume, et qui en est le plus proche ; rang de puissance de mon royaume
    const d = view.domination;
    const ranking = kingdomRanking(view);
    const myLord = me.id;
    const myRow = ranking.find((r) => r.lord.id === myLord);
    const myRank = ranking.findIndex((r) => r.lord.id === myLord) + 1;
    let domTxt = '';
    if (view.phase === 'play' && me.alive && myRow) {
      const mine = 1 + (view.players.find((p) => p.id === me.id)?.allies.length ?? 0);
      domTxt = `Domination : alliance ${mine} / ${d.needed} joueurs nécessaires`;
      if (d.lord && d.lord !== myLord && d.members > mine) domTxt += ` · ${this.cb.nameOf(d.lord)} : ${d.members}`;
      domTxt += ` · ${myRank === 1 ? '1er' : `${myRank}e`} en puissance`;
    } else if (view.phase === 'play' && d.lord && d.members > 1) domTxt = `Domination : ${this.cb.nameOf(d.lord)} ${d.members} / ${d.needed} joueurs nécessaires`;
    setText(this.dom, domTxt);
    this.dom.classList.toggle('urgent', d.members >= d.needed - 2);
    this.dom.title = `But du jeu : réunir dans votre alliance (vous et vos alliés de pacte, ${CONFIG.pacts.maxMembers} au plus) ${Math.round((view.kingdoms <= CONFIG.domination.lateKingdoms ? CONFIG.domination.lateShare : CONFIG.domination.share) * 100)} % des joueurs en vie, soit ${d.needed} aujourd’hui. Comme une alliance compte au plus ${CONFIG.pacts.maxMembers} royaumes, la domination n’arrive qu’en fin de partie ; détruire tous les châteaux d’un joueur l’élimine.\n`
      + `Si personne n’y arrive, à ${CONFIG.score.at} min le royaume le plus puissant gagne. Puissance = soldats + revenu + niveau des châteaux, la même que dans le classement.`;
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
    // Propositions reçues : pacte, échange commercial, droit de passage (Accepter / Refuser)
    const offers = view.me.offers;
    const key = offers.map((f) => `${f.kind}${f.from}`).join();
    if (key !== this.offersKey) {
      this.offersKey = key;
      const what = { pact: 'propose un pacte (pas d’attaque, terres ouvertes, vision partagée)', trade: 'propose un échange commercial (caravanes entre vos marchés)', passage: 'demande le droit de passage sur vos terres' };
      this.offers.innerHTML = offers.map((f) => `<div class="offer ${f.kind}"><a data-open="${f.from}" class="who">${this.cb.nameOf(f.from)}</a> ${what[f.kind]} <span class="actions"><button data-kind="${f.kind}" data-from="${f.from}" data-yes="1">Accepter</button><button data-kind="${f.kind}" data-from="${f.from}" data-yes="0">Refuser</button></span></div>`).join('');
      this.offers.classList.toggle('hidden', offers.length === 0);
    }
    for (const [kind, b] of this.buttons) {
      const placement = view.phase === 'placement';
      const usable = kind === 'castle' ? placement || view.me.castles > 0 : !placement;
      const price = kind === 'castle' ? (placement ? 0 : view.me.nextCastle) : kind === 'field' ? view.me.fieldCost : CONFIG.buildings[kind].cost;
      const affordable = view.me.gold >= price;
      setText(b.querySelector('.cost') as HTMLElement, kind === 'castle' && placement ? 'placement' : String(price));
      if (kind === 'castle') b.title = placement ? 'Posez votre premier château.' : `Château supplémentaire : ${price} or (le suivant coûtera ×${CONFIG.castles.growth}). Dans votre zone, à ${CONFIG.castles.minDistance} u au moins de vos autres châteaux.`;
      b.disabled = !usable;
      b.classList.toggle('poor', !affordable);
      b.classList.toggle('active', ui.tool.type === 'build' && ui.tool.kind === kind);
    }
  }
}
