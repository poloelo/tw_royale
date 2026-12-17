// Interface de la partie B (maquette validée par Paul, 2026-12-16, docs/maquettes/interface-b.html) : écran vide par
// défaut, panneaux de parchemin bordés de bois.
// - haut gauche : carte du royaume (blason, nom, rang, hommes, forts, villages, recrues, pactes) et mâts (une place
//   d'armée par fort ou château : bannière = armée à la maison, mât vide = armée dehors ; clic = caméra sur elle) ;
// - haut droite : horloge, pause et vitesses, son, journal, menu ; classement compact (3 premiers + moi, leader en or) ;
// - bas centre : panneau contextuel, seulement avec une sélection (indicateur de la quantité courante, grosses actions ;
//   la quantité se règle au clic droit maintenu + molette, `ui/gauge.ts`).
import { CONFIG, NEUTRAL, type EntityId, type PlayerId, type WorldView } from '@tdr/shared';
import { sfx } from '../audio/sfx';
import { blasonSvg } from '../render/blason';
import { el, formatTime, setText } from './dom';
import { menStats } from './hud';
import { mmss } from './relations';
import { soundControl } from './soundControl';
import type { UiState } from './state';
import { kindPctOf, outOf } from './sendPlan';

export interface HudBCallbacks {
  /** Clic sur mon blason : caméra sur mon château. */
  onHome(): void;
  /** Clic sur un mât : caméra sur l'armée dehors (et la choisir), sinon sur le fort ou le château (et le choisir). */
  onMast(hold: EntityId, army: EntityId | null): void;
  /** Ouvrir la fiche d'un royaume (classement, pactes). */
  onLord(p: PlayerId): void;
  setPercent(p: number): void;
  stepPercent(dir: number): void;
  /** Panneau contextuel : armer l'embuscade (prochain clic droit sur un carrefour). */
  onAmbush(): void;
  /** Rappeler les armées choisies dans leur fort ou château. */
  onRecall(): void;
  /** Tout lâcher. */
  onClear(): void;
  setSpeed?(s: number): void;
  journal?(): void;
  menu?(): void;
}

const f1 = (v: number) => String(Math.round(v * 10) / 10).replace('.', ',');
const H = () => CONFIG.hud;

/** Forts et château de `me`, château d'abord, et l'armée dehors de chacun. */
export function mastsOf(view: WorldView, me: PlayerId) {
  const holds = view.buildings.filter((b) => b.owner === me && (b.kind === 'fort' || b.kind === 'castle'))
    .sort((a, b) => (a.kind === 'castle' ? -1 : b.kind === 'castle' ? 1 : a.id - b.id));
  let fort = 0;
  return holds.map((h) => ({
    hold: h, label: h.kind === 'castle' ? 'Château' : `Fort ${++fort}`,
    army: view.armies.find((a) => a.owner === me && a.home === h.id && !a.supply) ?? null,
  }));
}

/** Classement compact : les `rankTop` premiers par lieux, plus moi si je n'y suis pas. */
export function rankRows(view: WorldView, me: PlayerId, top = CONFIG.hud.rankTop) {
  const alive = view.players.filter((p) => p.alive).sort((a, b) => b.lieux - a.lieux || a.name.localeCompare(b.name));
  const rows = alive.slice(0, top).map((p, i) => ({ p, rank: i + 1 }));
  const mine = alive.findIndex((p) => p.id === me);
  const gap = mine >= top;
  if (gap) rows.push({ p: alive[mine], rank: mine + 1 });
  return { rows, gap, alive: alive.length };
}

export class HudB {
  private realm = el('div', 'hb-panel hb-realm');
  private masts = el('div', 'hb-panel hb-masts');
  private sys = el('div', 'hb-panel hb-sys');
  private rank = el('div', 'hb-panel hb-rank');
  private ctx = el('div', 'hb-panel hb-ctx hidden');
  private clock = el('span', 'hb-clock');
  private rankOpen = true;
  private keys = { realm: '', masts: '', rank: '', ctx: '' };
  private ring!: SVGSVGElement;
  private ringOut!: SVGTextElement;
  private ringPct!: SVGTextElement;
  private ringArc!: SVGCircleElement;
  private ringCur = 0;
  private ctxTitle = el('div', 'hb-title');
  private ctxHint = el('div', 'hb-hint');
  private ctxActs = el('div', 'hb-acts');
  /** Alertes permanentes en tête des alertes du haut : trêves, marque du traître. */
  private phase = el('div', 'hb-phase hidden');
  private traitor = el('div', 'hb-phase traitor hidden');

  constructor(private cb: HudBCallbacks, private me: PlayerId, private spectate: boolean, opts: { speed?: number; speeds?: number[]; mapName?: string; seed?: number } = {}) {
    document.body.classList.add('hud-b');
    document.body.append(this.realm, this.masts, this.sys, this.rank, this.ctx);
    document.getElementById('toasts')?.prepend(this.phase, this.traitor);
    if (spectate) { this.realm.classList.add('hidden'); this.masts.classList.add('hidden'); }
    this.buildSys(opts);
    this.buildCtx();
    this.rank.addEventListener('click', (e) => {
      const t = (e.target as HTMLElement).closest<HTMLElement>('[data-lord],[data-fold]');
      if (!t) return;
      if (t.dataset.fold !== undefined) { this.rankOpen = !this.rankOpen; this.keys.rank = ''; return; }
      this.cb.onLord(t.dataset.lord!);
    });
    this.realm.addEventListener('click', (e) => {
      const t = (e.target as HTMLElement).closest<HTMLElement>('[data-lord],[data-home]');
      if (!t) return;
      if (t.dataset.lord) this.cb.onLord(t.dataset.lord); else this.cb.onHome();
    });
    this.masts.addEventListener('click', (e) => {
      const t = (e.target as HTMLElement).closest<HTMLElement>('[data-hold]');
      if (!t) return;
      sfx.play('ui_select_unit');
      this.cb.onMast(Number(t.dataset.hold), t.dataset.army ? Number(t.dataset.army) : null);
    });
  }

  /** Le panneau contextuel (ou une autre boîte de l'interface) est-il sous ce point de la page ? */
  covers(x: number, y: number): boolean {
    return [this.realm, this.masts, this.sys, this.rank, this.ctx].some((e) => {
      if (e.classList.contains('hidden')) return false;
      const r = e.getBoundingClientRect();
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    });
  }

  private buildSys(opts: { speed?: number; speeds?: number[]; mapName?: string; seed?: number }) {
    this.clock.title = 'Temps de jeu';
    this.sys.append(this.clock);
    if (this.cb.setSpeed) {
      const speeds = opts.speeds ?? H().speeds;
      const btns: HTMLButtonElement[] = [];
      let current = opts.speed ?? 1;
      for (const s of speeds) {
        const b = el('button', `hb-ic${s === current ? ' on' : ''}`, s === 0 ? '❚❚' : `×${s}`);
        b.title = s === 0 ? 'Pause' : `Vitesse ×${s}`;
        b.onclick = () => { current = s; this.cb.setSpeed!(s); btns.forEach((o) => o.classList.toggle('on', o === b)); };
        btns.push(b);
        this.sys.append(b);
      }
    }
    // son : le bouton coupe ou remet, le curseur de volume apparaît au survol
    const snd = soundControl();
    snd.classList.add('hb-sound');
    this.sys.append(snd);
    if (this.cb.journal) {
      const j = el('button', 'hb-ic', '📜');
      j.title = 'Télécharger le journal de la partie jusqu’ici';
      j.onclick = () => this.cb.journal!();
      this.sys.append(j);
    }
    const menu = el('button', 'hb-ic', '☰');
    const pop = el('div', 'hb-pop hidden');
    pop.append(el('div', 'muted', `${opts.mapName ? `${opts.mapName} · ` : ''}graine ${opts.seed ?? '?'}`));
    if (this.cb.menu) { const q = el('button', 'hb-btn', 'Quitter vers le menu'); q.onclick = () => this.cb.menu!(); pop.append(q); }
    menu.title = 'Menu';
    menu.onclick = (e) => { e.stopPropagation(); pop.classList.toggle('hidden'); };
    document.addEventListener('pointerdown', (e) => { if (!pop.contains(e.target as Node) && e.target !== menu) pop.classList.add('hidden'); });
    this.sys.append(menu, pop);
  }

  private buildCtx() {
    // indicateur de la quantité courante (Paul, 2026-12-17) : arc de la part, hommes au centre ; un clic passe à la
    // part suivante de `hud.ring.pcts`, la molette au-dessus la règle (le moyen principal est la jauge au clic droit)
    const NS = 'http://www.w3.org/2000/svg';
    const R = H().ring, r = R.outer - R.width / 2;
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `${-R.outer - 2} ${-R.outer - 2} ${2 * R.outer + 4} ${2 * R.outer + 4}`);
    svg.classList.add('hb-ring');
    const circle = (cls: string) => {
      const c = document.createElementNS(NS, 'circle');
      c.setAttribute('r', String(r));
      c.setAttribute('stroke-width', String(R.width));
      c.setAttribute('transform', 'rotate(-90)');
      c.classList.add(cls);
      return c;
    };
    const track = circle('hb-ring-track');
    this.ringArc = circle('hb-ring-arc');
    this.ringArc.setAttribute('stroke-dasharray', `0 ${2 * Math.PI * r}`);
    this.ringOut = document.createElementNS(NS, 'text');
    this.ringOut.setAttribute('y', '4');
    this.ringOut.classList.add('hb-ring-n');
    this.ringPct = document.createElementNS(NS, 'text');
    this.ringPct.setAttribute('y', '19');
    this.ringPct.classList.add('hb-ring-s');
    svg.append(track, this.ringArc, this.ringOut, this.ringPct);
    svg.addEventListener('click', () => {
      const P = R.pcts, cur = this.ringCur;
      this.cb.setPercent(P.find((p) => p > cur) ?? P[0]);
      sfx.play('ui_click');
    });
    svg.addEventListener('wheel', (e) => { e.preventDefault(); this.cb.stepPercent(e.deltaY < 0 ? 1 : -1); }, { passive: false });
    this.ring = svg;
    const info = el('div', 'hb-info');
    info.append(this.ctxTitle, this.ctxHint, this.ctxActs);
    this.ctx.append(svg, info);
    this.ctxActs.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
      if (!b) return;
      const a = b.dataset.act;
      if (a === 'ambush') this.cb.onAmbush();
      else if (a === 'recall') this.cb.onRecall();
      else if (a === 'clear') this.cb.onClear();
      else if (a === 'army') this.cb.onMast(Number(b.dataset.hold), Number(b.dataset.army));
    });
  }

  update(view: WorldView, ui: UiState, nameOf: (p: PlayerId) => string, ambushArmed: boolean) {
    const me = this.me;
    setText(this.clock, view.phase === 'placement' ? 'placement' : formatTime(view.tick, CONFIG.tickRate));
    if (!this.spectate) { this.updateRealm(view, nameOf); this.updateMasts(view); }
    this.updateRank(view, me);
    this.updateCtx(view, ui, ambushArmed);
    this.updatePhase(view);
  }

  private updatePhase(view: WorldView) {
    const truce = view.phase === 'play' && view.truce > 0, castles = view.phase === 'play' && !truce && (view.castleTruce ?? 0) > 0;
    setText(this.phase, truce ? `🕊 Trêve : seuls les neutres sont attaquables · ${formatTime(view.truce, 1)}`
      : castles ? `🏰 Trêve des châteaux : aucun château n’est attaquable · ${formatTime(view.castleTruce ?? 0, 1)}` : '');
    this.phase.classList.toggle('hidden', !truce && !castles);
    this.phase.title = truce
      ? `Pendant les ${CONFIG.lieux.truce} premières secondes, personne ne peut attaquer un lieu ou une armée d’un autre royaume : prenez les villages neutres autour de vous.`
      : `Jusqu’à ${Math.round(CONFIG.lieux.castleTruce / 60)} min de partie, aucun château ne peut être attaqué ; les forts et villages des autres royaumes, oui.`;
    const left = view.players.find((p) => p.id === this.me)?.traitorLeft ?? 0;
    const B = CONFIG.lieux.betrayal;
    setText(this.traitor, left > 0 ? `🗡 Marque du traître : vos recrues ×${f1(B.recruitMult)} encore ${mmss(left)}` : '');
    this.traitor.classList.toggle('hidden', !(left > 0) || this.spectate);
  }

  private updateRealm(view: WorldView, nameOf: (p: PlayerId) => string) {
    const me = view.players.find((p) => p.id === this.me);
    if (!me) return;
    const st = menStats(view);
    const forts = view.buildings.filter((b) => b.owner === this.me && b.kind === 'fort').length;
    const villages = view.buildings.filter((b) => b.owner === this.me && b.kind === 'village').length;
    const { alive } = rankRows(view, this.me, 0);
    const sorted = view.players.filter((p) => p.alive).sort((a, b) => b.lieux - a.lieux);
    const rank = sorted.findIndex((p) => p.id === this.me) + 1;
    const pacts = view.players.filter((p) => p.id !== this.me && p.alive && (p.nap ?? 0) > 0);
    const key = `${me.color}|${me.pattern}|${st.men}|${forts}|${villages}|${f1(st.rate)}|${rank}|${alive}|${view.me.alive}|${pacts.map((p) => `${p.id}:${p.nap}`).join()}`;
    if (key === this.keys.realm) return;
    this.keys.realm = key;
    const stat = (l: string, v: string, cls = '') => `<div><div class="hb-lbl">${l}</div><div class="hb-num ${cls}">${v}</div></div>`;
    this.realm.innerHTML = `<div class="hb-head"><span class="hb-shield" data-home title="Caméra sur votre château (Espace)">${blasonSvg(me.color, me.pattern, 34)}</span>`
      + `<div><div class="hb-big">Royaume de ${esc(me.name)}</div><div class="muted">${view.me.alive ? `${rank}<sup>${rank === 1 ? 'er' : 'e'}</sup> sur ${alive}` : 'tombé'}</div></div></div>`
      + `<div class="hb-stats">${stat('Hommes', String(st.men))}${stat('Forts', String(forts))}${stat('Villages', String(villages))}${stat('Recrues', `+${f1(st.rate)}/s`, st.rate > 0 ? 'ok' : 'off')}</div>`
      + (pacts.length ? `<div class="hb-pacts">Pactes : ${pacts.map((p) => `<span class="hb-pact" data-lord="${p.id}" title="Pacte de non-agression avec ${esc(nameOf(p.id))} : encore ${mmss(p.nap!)}. Clic : sa fiche.">${blasonSvg(p.color, p.pattern, 18)} ${esc(p.name)} ${mmss(p.nap!)}</span>`).join('')}</div>` : '');
    this.realm.title = `Vos hommes (garnisons et armées), vos forts et villages, vos recrues par seconde. Rang : par nombre de lieux.`;
  }

  private updateMasts(view: WorldView) {
    const list = mastsOf(view, this.me);
    const key = list.map((m) => `${m.hold.id}:${Math.floor(m.hold.garrison)}:${m.army?.id ?? ''}:${m.army?.count ?? ''}`).join('|');
    if (key === this.keys.masts) return;
    this.keys.masts = key;
    const me = view.players.find((p) => p.id === this.me);
    const c = me ? `#${me.color.toString(16).padStart(6, '0')}` : '#3a6fd8';
    this.masts.classList.toggle('hidden', !list.length);
    this.masts.innerHTML = list.map((m) => {
      const flag = m.army
        ? `<circle cx="34" cy="30" r="11" fill="${c}" stroke="#3b2d20" stroke-width="2"/><text x="34" y="35" class="hb-mast-n">${m.army.count}</text>`
        : `<path d="M13,6 H46 L38,17 L46,28 H13 Z" fill="${c}" stroke="#3b2d20" stroke-width="2"/>`;
      const tip = m.army
        ? `${m.label} : son armée est dehors (${m.army.count} hommes). Clic : caméra sur elle.`
        : `${m.label} : son armée est à la maison (${Math.floor(m.hold.garrison)} hommes). Clic : le choisir.`;
      return `<div class="hb-mast${m.army ? ' out' : ''}" data-hold="${m.hold.id}"${m.army ? ` data-army="${m.army.id}"` : ''} title="${tip}">`
        + `<svg viewBox="0 0 54 64"><path d="M12,4 V62" stroke="#5a4028" stroke-width="3"/><rect x="4" y="56" width="16" height="6" fill="#7a5530"/>${flag}</svg>`
        + `<b>${m.army ? 'dehors' : Math.floor(m.hold.garrison)}</b>${m.label}</div>`;
    }).join('');
  }

  private updateRank(view: WorldView, me: PlayerId) {
    const { rows, gap, alive } = rankRows(view, me);
    const key = `${this.rankOpen}|${alive}|${rows.map((r) => `${r.p.id}:${r.p.lieux}:${r.rank}`).join()}`;
    if (key === this.keys.rank) return;
    this.keys.rank = key;
    const row = (r: { p: (typeof rows)[number]['p']; rank: number }) =>
      `<div class="hb-row${r.rank === 1 ? ' leader' : ''}${r.p.id === me ? ' mine' : ''}" data-lord="${r.p.id}" title="Clic : sa fiche">`
      + `${blasonSvg(r.p.color, r.p.pattern, 18)}${r.rank === 1 ? '👑 ' : ''}${r.p.id === me ? '<b>Vous</b>' : esc(r.p.name)}<span class="n">${r.p.lieux}</span></div>`;
    const top = rows.slice(0, gap ? rows.length - 1 : rows.length).map(row).join('');
    this.rank.innerHTML = `<div class="hb-lbl hb-fold" data-fold title="Replier ou déplier">Royaumes · ${alive} <span>${this.rankOpen ? '▾' : '▸'}</span></div>`
      + (this.rankOpen ? top + (gap ? `<div class="hb-sep">⋮</div>${row(rows[rows.length - 1])}` : '') : '');
  }

  private updateCtx(view: WorldView, ui: UiState, ambushArmed: boolean) {
    const holds = view.buildings.filter((b) => ui.picked.includes(b.id) && b.owner === this.me);
    const cols = view.armies.filter((a) => ui.columns.includes(a.id) && a.owner === this.me);
    const show = !this.spectate && (holds.length > 0 || cols.length > 0);
    this.ctx.classList.toggle('hidden', !show);
    if (!show) { this.keys.ctx = ''; return; }
    const free = holds.filter((b) => b.battle === undefined);
    const out = free.reduce((s, b) => s + outOf(b.garrison, kindPctOf(ui, b.kind)), 0) + cols.filter((a) => a.battle === undefined).reduce((s, a) => s + a.count, 0);
    const masts = mastsOf(view, this.me);
    const outArmy = holds.length === 1 ? masts.find((m) => m.hold.id === holds[0].id)?.army ?? null : null;
    const key = `${holds.map((b) => `${b.id}:${Math.floor(b.garrison)}:${b.battle ?? ''}`).join()}|${cols.map((a) => `${a.id}:${a.count}:${a.battle ?? ''}`).join()}|${ui.sendPercent}|${out}|${ambushArmed}|${outArmy?.id ?? ''}`;
    if (key === this.keys.ctx) return;
    this.keys.ctx = key;
    this.ring.classList.toggle('hidden', !holds.length);
    const R = H().ring, len = 2 * Math.PI * (R.outer - R.width / 2);
    this.ringCur = ui.sendPercent;
    this.ringArc.setAttribute('stroke-dasharray', `${(len * ui.sendPercent) / 100} ${len}`);
    this.ringOut.textContent = String(out);
    this.ringPct.textContent = `${ui.sendPercent} %`;
    this.ring.querySelector('title')?.remove();
    const tt = document.createElementNS('http://www.w3.org/2000/svg', 'title');
    tt.textContent = `${ui.sendPercent} % des hommes partent. Pour choisir la quantité : clic droit maintenu sur la cible + molette. Clic ici : ${R.pcts.join(' / ')} %.`;
    this.ring.append(tt);
    let title: string, hint: string;
    if (holds.length === 1 && !cols.length) {
      const b = holds[0], cap = b.cap ?? 0, name = b.kind === 'castle' ? 'Château' : b.kind === 'fort' ? 'Fort' : 'Village';
      title = `<span class="hb-big">${name}</span><span class="muted">${Math.floor(b.garrison)} / ${cap} hommes${b.garrison >= cap && cap ? ' · plein' : ''}${b.battle !== undefined ? ' · en bataille' : ''}</span>`;
      hint = `Clic droit sur une cible : envoyer ${ui.sendPercent} % (${out} homme${out > 1 ? 's' : ''}). Clic droit maintenu + molette : choisir la quantité. Clic droit sur une de vos armées : la renforcer.`;
    } else if (cols.length === 1 && !holds.length) {
      const a = cols[0];
      title = `<span class="hb-big">Armée</span><span class="muted">${a.count} hommes${a.battle !== undefined ? ' · en bataille' : ''}</span>`;
      hint = 'Clic droit : la déplacer, attaquer, ou rejoindre une autre de vos armées. Clic droit maintenu sur un carrefour : embuscade et autres ordres.';
    } else {
      const parts = [holds.length ? `${holds.length} lieu${holds.length > 1 ? 'x' : ''}` : '', cols.length ? `${cols.length} armée${cols.length > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ');
      title = `<span class="hb-big">${parts}</span><span class="muted">${out} hommes partiront</span>`;
      hint = 'Clic droit sur la carte : les envoyer. Clic droit maintenu sur un carrefour : embuscade et autres ordres.';
    }
    if (ambushArmed) hint = '<b>Embuscade</b> : clic droit sur un carrefour pour s’y poster. Clic droit ailleurs ou Échap : annuler.';
    this.ctxTitle.innerHTML = title;
    this.ctxHint.innerHTML = hint;
    const btn = (act: string, icon: string, label: string, tip: string, extra = '', on = false) =>
      `<button class="hb-btn${on ? ' on' : ''}" data-act="${act}" ${extra} title="${tip}"><span class="i">${icon}</span>${label}</button>`;
    const acts = [btn('ambush', '🌿', 'Embuscade', 'Puis clic droit sur un carrefour : vos hommes s’y postent au bord de la route et chargent le milieu de la prochaine colonne ennemie (raccourci : G + clic droit).', '', ambushArmed)];
    if (cols.length) acts.push(btn('recall', '↩', 'Rentrer', 'Les armées choisies rentrent dans leur fort ou château.'));
    if (outArmy) acts.push(btn('army', '🎯', 'Voir son armée', `Caméra sur l’armée de ce lieu (${outArmy.count} hommes).`, `data-hold="${holds[0].id}" data-army="${outArmy.id}"`));
    acts.push(btn('clear', '✕', 'Lâcher', 'Ne plus rien choisir (clic gauche dans le vide, ou Échap).'));
    this.ctxActs.innerHTML = acts.join('');
  }
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
void NEUTRAL;
