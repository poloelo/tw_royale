// Barre du haut et barre du bas. Passage UI : la barre du haut dit d'un regard ce que j'ai (mon blason et mon rang,
// mes lieux et châteaux, mes hommes face à mon plafond avec une barre, mes recrues par seconde, où sont mes hommes) ;
// la barre du bas ce que je peux faire (part envoyée 1–4, engin E, ban V, chacun avec sa touche en petite case, son
// état et une infobulle), et le résumé de ce qui partirait.
import { CONFIG, engineWaitView, isLieuKind, wallCellHp, wallCost, type Command, type CustomChange, type WorldView } from '@tdr/shared';
import { blasonSvg } from '../render/blason';
import { el, formatTime, setText } from './dom';
import { mmss } from './relations';
import type { UiState } from './state';
import { kindPctOf, mixedPct, outOf } from './sendPlan';

export interface HudCallbacks {
  send(cmd: Command): void;
  nameOf(p: string): string;
  setSpeed?(speed: number): void;
  /** Part d'envoi choisie (bouton ou curseur de la barre du bas), de 1 à 100 %. */
  setPercent?(pct: number): void;
  /** Choisir tous ses lieux d'une sorte (`lieux.send.groups`) ; `add` : l'ajouter au choix (ou l'en retirer). */
  pickKinds?(kinds: readonly string[], add: boolean): void;
  /** Bouton de l'engin de siège (touche E) : l'emmener avec la prochaine levée, ou dire pourquoi on ne peut pas. */
  toggleEngine?(): void;
  /** Bouton du ban (touche V) : choisir sa cible (clic droit sur un lieu), ou dire pourquoi on ne peut pas. */
  toggleBan?(): void;
  /** Mur (touche P). */
  toggleWall?(): void;
  /** Ancien panneau d'un royaume (débranché). */
  openKingdom?: (p: string) => void;
}

const f1 = (v: number) => String(Math.round(v * 10) / 10).replace('.', ',');
const key = (k: string) => `<span class="kc">${k}</span>`;

/** Mes hommes et mes recrues, tels qu'affichés dans la barre du haut. */
export function menStats(view: WorldView) {
  let inLieux = 0, cap = 0, rate = 0, castles = 0, full = 0, fighting = 0, desert = 0;
  for (const b of view.buildings) {
    if (b.owner !== view.me.id || !isLieuKind(b.kind)) continue;
    inLieux += Math.max(0, b.garrison);
    cap += b.cap ?? 0;
    if (b.kind === 'castle') castles++;
    if (b.battle !== undefined) { fighting++; continue; }
    if (b.garrison >= (b.cap ?? Infinity)) { full++; desert += (b.garrison - b.cap!) * CONFIG.lieux.desertion.perSecond; continue; }
    rate += b.production ?? 0;
  }
  return { inLieux, inArmies: view.me.inArmies, men: view.me.men, cap, rate, castles, full, fighting, desert };
}

/** État de l'engin de siège, pour le bouton (touche E) et le panneau d'un château. */
export function engineState(view: WorldView, ui: UiState): { ready: number; picked: number; sub: string; why: string } {
  const mine = view.buildings.filter((b) => b.owner === view.me.id && b.kind === 'castle');
  const ready = mine.filter((b) => b.engine === 0);
  const picked = ready.filter((b) => ui.picked.includes(b.id)).length;
  const building = mine.filter((b) => (b.engine ?? 0) > 0).sort((a, b) => a.engine! - b.engine!);
  const wait = engineWaitView(view);
  if (!mine.length) return { ready: 0, picked: 0, sub: 'sans château', why: 'Un engin de siège se bâtit dans un château : vous n’en avez plus.' };
  if (picked) return { ready: ready.length, picked, sub: ui.withEngine ? 'part avec la levée' : 'prêt', why: '' };
  if (ready.length) return { ready: ready.length, picked: 0, sub: 'prêt · choisir le château', why: 'Un engin est prêt : choisissez d’abord le château qui l’a (clic), puis E.' };
  if (building.length) return { ready: 0, picked: 0, sub: `chantier ${building[0].engine} s`, why: `Engin en chantier : prêt dans ${building[0].engine} s.` };
  if (wait > 0) return { ready: 0, picked: 0, sub: `dans ${mmss(wait)}`, why: `Pas encore : on le bâtit dans un château à partir de la minute ${Math.round(CONFIG.lieux.engine.from / 60)} (encore ${mmss(wait)}).` };
  return { ready: 0, picked: 0, sub: 'à bâtir', why: `Aucun engin : bâtissez-le dans un de vos châteaux (choisissez-le, bouton « Engin de siège » du panneau, ${CONFIG.lieux.engine.cost} hommes, ${CONFIG.lieux.engine.buildSeconds} s).` };
}

/** État du ban (jouabilité 2b), pour le bouton (touche V). */
export function banState(view: WorldView): { ready: boolean; sub: string; why: string } {
  const B = CONFIG.lieux.ban;
  const castles = view.buildings.filter((b) => b.owner === view.me.id && b.kind === 'castle');
  if (!castles.length) return { ready: false, sub: 'sans château', why: 'Le ban part d’un de vos châteaux : vous n’en avez plus.' };
  const left = view.me.banIn ?? 0;
  if (left > 0) return { ready: false, sub: `dans ${mmss(left)}`, why: view.truce > 0 ? `Le premier ban est prêt à la fin de la trêve (encore ${mmss(left)}).` : `Prochain ban dans ${mmss(left)} (un toutes les ${B.every / 60} min).` };
  if (!castles.some((b) => b.battle === undefined && !b.encircled)) return { ready: false, sub: 'châteaux pris', why: 'Vos châteaux se battent ou sont encerclés : le ban ne peut pas partir.' };
  return { ready: true, sub: 'prêt', why: '' };
}

export class Hud {
  private blason = el('span', 'me-blason');
  private rank = el('span', 'muted rank');
  private lieux = el('b', 'lieux-n');
  private castles = el('span', 'muted');
  private men = el('b', 'men-n');
  private cap = el('span', 'muted');
  private rate = el('span', 'rate');
  private capBar = el('span', 'capbar', '<i></i>');
  private where = el('span', 'muted where');
  private truce = el('span', 'crown hidden');
  private time = el('span', 'muted');
  private alive = el('span', 'muted');
  private pcts = new Map<number, HTMLButtonElement>();
  private slider = document.createElement('input');
  private pctOut = el('b', 'pct-out');
  private groups: { kinds: readonly string[]; b: HTMLButtonElement }[] = [];
  private selInfo = el('span', 'sel-info');
  private engineBtn = el('button', 'btn tool-btn engine-btn');
  private banBtn = el('button', 'btn tool-btn ban-btn');
  private wallBtn = el('button', 'btn tool-btn');
  private menBox = el('span', 'stat men-box');
  /** Rework « routes » : armées en campagne / limite (forts + 2). */
  private armies = el('span', 'stat');
  /** Pause ou reprise (touche Pause, observation d'une partie personnalisée) ; sans effet sans bouton de pause. */
  togglePause: () => void = () => {};

  constructor(cb: HudCallbacks, seed: number, spectate = false, opts: { speed?: number; mapName?: string; custom?: { name?: string; changes: CustomChange[] }; speeds?: number[] } = {}) {
    const top = document.getElementById('topbar')!;
    const meBox = el('span', 'stat me-box');
    meBox.append(this.blason, el('span', 'me-name', 'Votre royaume'), this.rank);
    meBox.title = 'Votre royaume et son rang (classement par nombre de lieux). Le dernier royaume debout gagne.';
    const lieuxBox = el('span', 'stat', '<span class="label">Lieux</span> ');
    lieuxBox.append(this.lieux, ' ', this.castles);
    lieuxBox.title = 'Vos lieux : villages, bourgs, villes et châteaux. Chacun recrute des hommes jusqu’à son plafond. Entre parenthèses : vos châteaux.';
    const line = el('span', 'menline', '<span class="label">Hommes</span> ');
    line.append(this.men, ' ', this.cap, el('span', 'spacer-s'), this.rate);
    this.menBox.append(line, this.capBar);
    if (spectate) top.append(el('span', 'stat spectator-tag', '👁 Spectateur · cliquez un royaume dans la liste'));
    else top.append(meBox, lieuxBox, this.menBox, this.armies, this.where);
    top.append(el('span', 'spacer'), this.truce, this.alive, this.time, el('span', 'muted seed-tag', `${opts.mapName ? `${opts.mapName} · ` : ''}graine ${seed}`));
    if (opts.custom) {
      // partie personnalisée : marquée dans le bandeau, les options changées dans l'infobulle
      const c = opts.custom;
      const tag = el('span', 'custom-tag', `⚙ Perso.${c.changes.length ? ` (${c.changes.length})` : ''}`);
      tag.title = `Partie personnalisée${c.name ? ` « ${c.name} »` : ''} : ${c.changes.length ? c.changes.map((x) => `\n· ${x.label} : ${x.value} (normal ${x.def})`).join('') : 'aucune option changée.'}`;
      top.appendChild(tag);
    }
    this.time.title = 'Temps de jeu';
    this.alive.title = 'Royaumes encore en vie (avec au moins un lieu ou une colonne)';
    if (cb.setSpeed) {
      const btns: HTMLButtonElement[] = [];
      const speeds = opts.speeds ?? (spectate ? [1, 2, 4, 8] : [1, 2, 4]);
      let current = opts.speed ?? 1, before = current || 1;
      const box = el('span', 'speeds');
      top.appendChild(box);
      for (const s of speeds) {
        const b = el('button', s === (opts.speed ?? 1) ? 'on' : '', s === 0 ? '❚❚' : `×${s}`);
        b.title = s === 0 ? 'Pause (observation)' : `Vitesse de la partie ×${s}`;
        b.onclick = () => { if (current) before = current; current = s; cb.setSpeed!(s); btns.forEach((o) => o.classList.toggle('on', o === b)); };
        btns.push(b);
        box.appendChild(b);
      }
      // touche Pause (observation) : pause, puis la vitesse d'avant
      if (speeds.includes(0)) this.togglePause = () => btns[speeds.indexOf(current === 0 ? (speeds.includes(before) ? before : 1) : 0)]?.click();
    }
    // barre du bas : part envoyée, outils et rappel des commandes
    const bar = document.getElementById('buildbar')!;
    bar.classList.add('sendbar');
    if (spectate) { bar.append(el('span', 'muted', 'Glisser au clic droit : déplacer la carte · molette : zoom')); return; }
    const lever = el('span', 'label', 'Lever');
    lever.title = 'Part des hommes de chaque lieu choisi qui part à la prochaine levée (clic droit sur une cible).';
    bar.append(lever);
    CONFIG.lieux.sendPercents.forEach((p, i) => {
      const b = el('button', 'btn pct', `${key(String(i + 1))}<span class="name">${p} %</span>`);
      b.title = `Chaque lieu choisi envoie ${p} % de ses hommes (touche ${i + 1} ; Maj + molette pour changer).`;
      b.onclick = () => cb.setPercent?.(p);
      bar.appendChild(b);
      this.pcts.set(p, b);
    });
    // curseur : toute part de 1 à 100 %
    const sl = this.slider;
    sl.type = 'range'; sl.min = '1'; sl.max = '100'; sl.step = '1'; sl.className = 'pct-slider';
    sl.title = `Part envoyée, de 1 à 100 % (Maj + molette : ±${CONFIG.lieux.send.wheelStep} %).`;
    sl.oninput = () => cb.setPercent?.(Number(sl.value));
    const slBox = el('span', 'pct-box');
    slBox.append(sl, this.pctOut);
    bar.append(slBox, el('span', 'sep'));
    // choix par sorte : tous mes villages, toutes mes villes, tous mes châteaux (Maj : ajouter, ou retirer)
    const pick = el('span', 'label', 'Choisir');
    pick.title = 'Choisir d’un coup tous vos lieux d’une sorte. Maj + clic (ou Maj + touche) : ajouter cette sorte au choix, ou l’en retirer.';
    bar.append(pick);
    for (const g of CONFIG.lieux.send.groups) {
      const b = el('button', 'btn kind-pick', `${key(g.key.replace(/^Key/, ''))}<span class="name">${g.name}</span>`);
      b.title = `Choisir tous vos ${g.name.toLowerCase()} (touche ${g.key.replace(/^Key/, '')}). Maj : les ajouter au choix, ou les en retirer.`;
      b.onclick = (e) => cb.pickKinds?.(g.kinds, e.shiftKey);
      bar.appendChild(b);
      this.groups.push({ kinds: g.kinds, b });
    }
    this.engineBtn.onclick = () => cb.toggleEngine?.();
    this.banBtn.onclick = () => cb.toggleBan?.();
    this.wallBtn.onclick = () => cb.toggleWall?.();
    bar.append(el('span', 'sep'), this.wallBtn, this.engineBtn, this.banBtn, el('span', 'sep'));
    const sel = el('span', 'sel-box');
    sel.append(this.selInfo, el('span', 'muted help', CONFIG.routes.enabled ? `<b>clic droit</b> sur un lieu : envoyer (le vôtre : renfort) · sur une armée ennemie : l’intercepter · sur un carrefour : s’y poster · ailleurs : hors route (${CONFIG.routes.offroadMax} hommes au plus) · glisser au clic droit : carte` : '<b>clic droit</b> sur un lieu : envoyer (le vôtre : renfort) · sur une colonne ennemie : l’intercepter · glisser au clic droit : carte'));
    bar.append(sel);
  }

  update(view: WorldView, ui: UiState) {
    const me = view.me;
    const mine = view.players.find((p) => p.id === me.id);
    if (mine) { const svg = blasonSvg(mine.color, mine.pattern, 18); if (this.blason.innerHTML !== svg) this.blason.innerHTML = svg; }
    const st = menStats(view);
    setText(this.lieux, String(me.lieux));
    setText(this.castles, `(${st.castles} château${st.castles > 1 ? 'x' : ''})`);
    setText(this.men, String(st.men));
    setText(this.cap, `/ ${st.cap} plafond`);
    setText(this.rate, st.rate > 0 ? `+${f1(st.rate)}/s` : '+0/s');
    this.rate.classList.toggle('zero', st.rate <= 0);
    (this.capBar.firstChild as HTMLElement).style.width = `${Math.min(100, st.cap ? (100 * st.inLieux) / st.cap : 0).toFixed(1)}%`;
    this.menBox.title = `Hommes : tous vos hommes, dans vos lieux (${st.inLieux}) et en colonnes (${st.inArmies}). Plafond : la somme des plafonds de vos lieux (${st.cap}) ; la barre montre vos garnisons face à lui. Un lieu plein ne recrute plus. +${f1(st.rate)}/s : vos recrues par seconde${st.full ? ` (${st.full} lieu${st.full > 1 ? 'x' : ''} plein${st.full > 1 ? 's' : ''} : 0)` : ''}${st.fighting ? ` (${st.fighting} en bataille : 0)` : ''}.${st.desert >= 0.05 ? ` Désertion : −${f1(st.desert)}/s (hommes au-dessus du plafond de leur lieu, ${Math.round(CONFIG.lieux.desertion.perSecond * 100)} % par seconde).` : ''}`;
    if (me.maxArmies > 0) {
      setText(this.armies, `Armées ${me.campaign} / ${me.maxArmies}`);
      this.armies.classList.toggle('neg', me.campaign >= me.maxArmies);
      this.armies.title = `Vos armées dehors, et leur limite : une par fort et une pour le château (la bannière quitte son mât). Une armée compte au moins ${CONFIG.routes.minArmy} hommes ; au-dessus de ${CONFIG.routes.offroadMax}, elle suit les routes ; en dessous, elle peut couper à travers champs, plus lentement.`;
    } else setText(this.armies, '');
    setText(this.where, `dans vos lieux ${st.inLieux} · en colonnes ${st.inArmies}${st.full ? ` · ${st.full} plein${st.full > 1 ? 's' : ''}` : ''}`);
    this.where.title = 'Où sont vos hommes. Un lieu plein (à son plafond) ne recrute plus : levez-en des hommes.';
    const alive = view.players.filter((p) => p.alive).sort((a, b) => b.lieux - a.lieux);
    const rank = alive.findIndex((p) => p.id === me.id);
    this.rank.innerHTML = me.alive && rank >= 0 && view.phase !== 'placement' ? `· ${rank + 1}<sup>${rank === 0 ? 'er' : 'e'}</sup> sur ${alive.length}` : '';
    const truce = view.phase === 'play' && view.truce > 0, castles = view.phase === 'play' && !truce && (view.castleTruce ?? 0) > 0;
    setText(this.truce, truce ? `🕊 Trêve : seuls les neutres sont attaquables encore ${formatTime(view.truce, 1)}`
      : castles ? `🏰 Trêve des châteaux : aucun château n’est attaquable encore ${formatTime(view.castleTruce ?? 0, 1)}` : '');
    this.truce.classList.toggle('hidden', !truce && !castles);
    this.truce.title = truce
      ? `Pendant les ${CONFIG.lieux.truce} premières secondes, personne ne peut attaquer un lieu ou une colonne d’un autre royaume : prenez les lieux neutres autour de vous. Les châteaux restent inattaquables jusqu’à ${Math.round(CONFIG.lieux.castleTruce / 60)} min.`
      : `Jusqu’à ${Math.round(CONFIG.lieux.castleTruce / 60)} min de partie, aucun château ne peut être attaqué : les villages et villes des autres royaumes, oui. Remplissez votre château avant la fin.`;
    setText(this.time, view.phase === 'placement' ? 'placement' : formatTime(view.tick, CONFIG.tickRate));
    setText(this.alive, `${alive.length} royaume${alive.length > 1 ? 's' : ''}`);
    for (const [p, b] of this.pcts) b.classList.toggle('active', ui.sendPercent === p);
    if (document.activeElement !== this.slider && this.slider.value !== String(ui.sendPercent)) this.slider.value = String(ui.sendPercent);
    setText(this.pctOut, `${ui.sendPercent} %`);
    // lieux choisis : combien partiraient
    const picked = view.buildings.filter((b) => ui.picked.includes(b.id) && b.owner === me.id);
    const free = picked.filter((b) => b.battle === undefined);
    const n = free.reduce((s, b) => s + outOf(b.garrison, kindPctOf(ui, b.kind)), 0);
    const pctText = mixedPct(ui) ? 'parts par sorte' : `à ${ui.sendPercent} %`;
    // sortes dont tous mes lieux sont choisis : bouton allumé
    for (const g of this.groups) {
      const all = view.buildings.filter((b) => b.owner === me.id && g.kinds.includes(b.kind));
      g.b.classList.toggle('active', all.length > 0 && all.every((b) => ui.picked.includes(b.id)));
    }
    const cols = view.armies.filter((a) => ui.columns.includes(a.id) && a.owner === me.id);
    const cn = cols.filter((a) => a.battle === undefined).reduce((s, a) => s + a.count, 0);
    const parts = [
      picked.length ? `<b class="total">${n}</b> homme${n > 1 ? 's' : ''} partiront <span class="muted">· ${picked.length} lieu${picked.length > 1 ? 'x' : ''} ${pctText}</span>${free.length < picked.length ? ` <span class="err">${picked.length - free.length} en bataille, ne lève pas</span>` : ''}` : '',
      cols.length ? `${cols.length} colonne${cols.length > 1 ? 's' : ''} (<b>${cn}</b> homme${cn > 1 ? 's' : ''})` : '',
    ].filter(Boolean);
    const eng = engineState(view, ui);
    if (eng.picked && ui.withEngine) parts.push('avec l’engin de siège');
    const selHtml = parts.length ? parts.join(' · ') : '<span class="muted">Choisissez vos lieux : clic, Maj + clic ou cadre</span>';
    if (this.selInfo.innerHTML !== selHtml) this.selInfo.innerHTML = selHtml;
    // engin de siège
    const eh = `${key('E')}<span class="name">Engin</span><span class="sub ${eng.picked ? 'ok' : eng.ready ? '' : 'off'}">${eng.sub}</span>`;
    if (this.engineBtn.innerHTML !== eh) this.engineBtn.innerHTML = eh;
    this.engineBtn.classList.toggle('active', ui.withEngine && eng.picked > 0);
    this.engineBtn.classList.toggle('dim', eng.picked === 0);
    const E = CONFIG.lieux.engine;
    // ban
    const ban = banState(view), B = CONFIG.lieux.ban;
    const bh = `${key('V')}<span class="name">Ban</span><span class="sub ${ban.ready ? 'ok' : 'off'}">${ui.tool.type === 'ban' ? 'visez un lieu' : ban.sub}</span>`;
    if (this.banBtn.innerHTML !== bh) this.banBtn.innerHTML = bh;
    this.banBtn.classList.toggle('active', ui.tool.type === 'ban');
    this.banBtn.classList.toggle('dim', !ban.ready);
    this.banBtn.title = `Ban (touche V, puis clic droit sur un lieu neutre ou ennemi) : ${B.men} hommes qui ne sortent d’aucune garnison partent d’un de vos châteaux libres (celui choisi, sinon le plus proche). Il ne sert qu’à attaquer : il se disperse ${B.afterArrival} s après son arrivée devant le lieu, ou ${B.lifeMax} s après son départ ; s’il prend le lieu, ses survivants y restent. Tout le monde le voit venir. Un toutes les ${B.every / 60} min, le premier à la fin de la trêve.${ban.why ? ` — ${ban.why}` : ''}`;
    // mur
    const tc = view.territory?.cell ?? 50, P = CONFIG.lieux.wall, cells = view.walls.filter((w) => w.owner === view.me.id).reduce((n, w) => n + w.cells.length, 0);
    const ph = `${key('P')}<span class="name">Mur</span><span class="sub">${ui.tool.type === 'wall' ? (ui.tool.stroke ? `${ui.tool.stroke.length * P.menPerCell} hommes` : 'peignez votre frontière') : cells ? `${cells * tc} u` : 'aucun'}</span>`;
    if (this.wallBtn.innerHTML !== ph) this.wallBtn.innerHTML = ph;
    this.wallBtn.classList.toggle('active', ui.tool.type === 'wall');
    this.wallBtn.title = `Mur (touche P, puis glissez le long de votre frontière) : la muraille suit votre frontière, ${P.menPerCell} hommes par tranche de ${tc} u (jusqu’à ${P.maxCells * tc} u, ${wallCost(P.maxCells)} hommes), payés par vos lieux les plus proches, ${P.buildSeconds} s de chantier. Achevé, personne ne passe, ni vous ni l’ennemi, et l’influence ennemie s’y arrête : les villages derrière restent à vous. L’ennemi peut y ouvrir une brèche, en y laissant ${wallCellHp()} hommes par tranche ; une colonne trop petite pour le percer le contourne. P puis clic sur un de vos murs : le raser.`;
    this.engineBtn.title = `Engin de siège (touche E) : la prochaine levée vers un lieu l’emmène depuis le château choisi qui en a un de prêt. La colonne marche moins vite (×${String(E.slow).replace('.', ',')}) et tout le monde la voit venir ; à l’arrivée, l’engin abat les remparts et tue ${Math.round(E.kill * 100)} % de la garnison avant la bataille.${eng.why ? ` — ${eng.why}` : ''}`;
  }
}
