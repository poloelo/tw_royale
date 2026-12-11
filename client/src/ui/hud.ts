// Refonte « Lieux » (étape 2) : barre du haut (lieux, hommes, trêve, temps, joueurs en vie, vitesse) et barre du bas
// (part envoyée par une levée : 25, 50, 75 ou 100 %, et l'aide des commandes). Plus d'or, de réserve ni de construction.
import { CONFIG, fortinRoomView, type Command, type WorldView } from '@tdr/shared';
import { el, formatTime, setText } from './dom';
import type { Tool, UiState } from './state';

export interface HudCallbacks {
  /** Outil : placement d'un fortin (bouton de la barre du bas), ou aucun. */
  selectTool(tool: Tool): void;
  send(cmd: Command): void;
  nameOf(p: string): string;
  setSpeed?(speed: number): void;
  /** Part d'envoi choisie (bouton de la barre du bas). */
  setPercent?(pct: number): void;
  /** Emmener l'engin de siège avec la prochaine levée (bouton de la barre du bas, touche E). */
  toggleEngine?(): void;
  /** Ancien panneau d'un royaume (débranché jusqu'à l'étape 4). */
  openKingdom?: (p: string) => void;
}

export class Hud {
  private lieux = el('b', 'lieux-n');
  private men = el('b', 'men-n');
  private rank = el('span', 'muted');
  private truce = el('span', 'crown hidden');
  private time = el('span', 'muted');
  private alive = el('span', 'muted');
  private pcts = new Map<number, HTMLButtonElement>();
  private selInfo = el('span', 'sel-info');
  private fortinBtn = el('button', 'btn fortin-btn');
  private engineBtn = el('button', 'btn fortin-btn engine-btn hidden', '<span class="key">E</span><span class="name">Avec l’engin</span>');

  constructor(cb: HudCallbacks, seed: number, spectate = false, opts: { speed?: number; mapName?: string } = {}) {
    const top = document.getElementById('topbar')!;
    const lieuxBox = el('span', 'stat', '<span class="label">Lieux</span> ');
    lieuxBox.append(this.lieux);
    lieuxBox.title = 'Vos lieux : villages, bourgs, villes et châteaux. Chacun produit des hommes jusqu’à son plafond.';
    const menBox = el('span', 'stat', '<span class="label">Hommes</span> ');
    menBox.append(this.men);
    menBox.title = 'Vos hommes : dans vos lieux (garnisons) et en colonnes.';
    if (spectate) top.append(el('span', 'stat spectator-tag', '👁 Spectateur · cliquez un royaume dans la liste'));
    else top.append(lieuxBox, menBox, this.rank);
    top.append(el('span', 'spacer'), this.truce, this.alive, this.time, el('span', 'muted seed-tag', `${opts.mapName ? `${opts.mapName} · ` : ''}graine ${seed}`));
    if (cb.setSpeed) {
      const btns: HTMLButtonElement[] = [];
      for (const s of spectate ? [1, 2, 4, 8] : [1, 2, 4]) {
        const b = el('button', s === (opts.speed ?? 1) ? 'on' : '', `×${s}`);
        b.onclick = () => { cb.setSpeed!(s); btns.forEach((o) => o.classList.toggle('on', o === b)); };
        btns.push(b);
        top.appendChild(b);
      }
    }
    // barre du bas : part envoyée et rappel des commandes
    const bar = document.getElementById('buildbar')!;
    bar.classList.add('sendbar');
    if (spectate) { bar.append(el('span', 'muted', 'Glisser au clic droit : déplacer la carte · molette : zoom')); return; }
    bar.append(el('span', 'label', 'Envoyer'));
    CONFIG.lieux.sendPercents.forEach((p, i) => {
      const b = el('button', 'btn pct', `<span class="key">${i + 1}</span><span class="name">${p} %</span>`);
      b.title = `Chaque lieu choisi envoie ${p} % de ses hommes (touche ${i + 1}).`;
      b.onclick = () => cb.setPercent?.(p);
      bar.appendChild(b);
      this.pcts.set(p, b);
    });
    this.fortinBtn.onclick = () => cb.selectTool({ type: 'fortin' });
    this.engineBtn.onclick = () => cb.toggleEngine?.();
    this.engineBtn.title = `La prochaine levée vers un lieu emmène l’engin de siège prêt d’un château choisi (touche E) : la colonne marche moins vite (×${String(CONFIG.lieux.engine.slow).replace('.', ',')}) et tout le monde la voit venir. À l’arrivée, l’engin abat les remparts et tue ${Math.round(CONFIG.lieux.engine.kill * 100)} % de la garnison avant la bataille.`;
    bar.append(this.fortinBtn, this.engineBtn, this.selInfo, el('span', 'muted help', 'Clic : un lieu ou une colonne · Maj + clic ou cadre : plusieurs · <b>clic droit</b> sur un lieu ou une colonne : envoyer · glisser au clic droit : carte'));
  }

  update(view: WorldView, ui: UiState) {
    const me = view.me;
    setText(this.lieux, String(me.lieux));
    setText(this.men, String(me.men));
    const alive = view.players.filter((p) => p.alive).sort((a, b) => b.lieux - a.lieux);
    const rank = alive.findIndex((p) => p.id === me.id);
    setText(this.rank, me.alive && rank >= 0 ? `${rank === 0 ? '1er' : `${rank + 1}e`} sur ${alive.length}` : '');
    const truce = view.phase === 'play' && view.truce > 0;
    setText(this.truce, truce ? `🕊 Trêve : seuls les neutres sont attaquables encore ${formatTime(view.truce, 1)}` : '');
    this.truce.classList.toggle('hidden', !truce);
    this.truce.title = `Pendant les ${CONFIG.lieux.truce} premières secondes, personne ne peut attaquer un lieu ou une colonne d’un autre royaume : prenez les lieux neutres autour de vous.`;
    setText(this.time, formatTime(view.tick, CONFIG.tickRate));
    setText(this.alive, `${alive.length} royaume${alive.length > 1 ? 's' : ''} en vie`);
    for (const [p, b] of this.pcts) b.classList.toggle('active', ui.sendPercent === p);
    // lieux choisis : combien partiraient
    const picked = view.buildings.filter((b) => ui.picked.includes(b.id) && b.owner === me.id);
    const free = picked.filter((b) => b.battle === undefined);
    const n = free.reduce((s, b) => s + Math.floor((b.garrison * ui.sendPercent) / 100), 0);
    const cols = view.armies.filter((a) => ui.columns.includes(a.id) && a.owner === me.id);
    const cn = cols.filter((a) => a.battle === undefined).reduce((s, a) => s + a.count, 0);
    const parts = [
      picked.length ? `${picked.length} lieu${picked.length > 1 ? 'x' : ''} choisi${picked.length > 1 ? 's' : ''} → ${n} homme${n > 1 ? 's' : ''}${free.length < picked.length ? ` (${picked.length - free.length} en bataille, ne lève pas)` : ''}` : '',
      cols.length ? `${cols.length} colonne${cols.length > 1 ? 's' : ''} (${cn} homme${cn > 1 ? 's' : ''})` : '',
    ].filter(Boolean);
    const engines = picked.filter((b) => b.kind === 'castle' && b.engine === 0).length;
    if (engines && ui.withEngine) parts.push(`avec l’engin de siège`);
    setText(this.selInfo, parts.join(' · '));
    this.engineBtn.classList.toggle('hidden', engines === 0);
    this.engineBtn.classList.toggle('active', ui.withEngine && engines > 0);
    const room = fortinRoomView(view);
    const F = CONFIG.lieux.fortin;
    const html = `<span class="key">B</span><span class="name">Fortin</span><span class="cost">${room.have}/${room.max}</span>`;
    if (this.fortinBtn.innerHTML !== html) this.fortinBtn.innerHTML = html;
    this.fortinBtn.classList.toggle('active', ui.tool.type === 'fortin');
    this.fortinBtn.title = `Bâtir un fortin dans votre territoire (touche B) : une colonne de ${F.cost} hommes au moins y va, ${F.buildSeconds} s de chantier. Défense ×${String(CONFIG.lieux.kinds.fortin.defense).replace('.', ',')}, ${CONFIG.lieux.kinds.fortin.cap} hommes au plus, ne produit rien. Un fortin pour ${F.per} lieux : ${room.have} sur ${room.max}.`;
  }
}
