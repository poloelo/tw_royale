// Refonte « Lieux » (étape 2) : panneau de droite. Ses lieux choisis (sources d'envoi : hommes, part, ce qui partirait),
// ou l'élément cliqué : un lieu (garnison, plafond, production, défense) ou une colonne (maître, effectif, cible).
import { BUILDING_DEFS, CONFIG, NEUTRAL, type Command, type WorldView } from '@tdr/shared';
import type { UiState } from './state';

/** Ancien calcul (réserve) : gardé pour les fichiers débranchés. */
export const upkeepText = (v: number) => `${v >= 10 ? Math.round(v) : v.toFixed(v >= 1 ? 1 : 2)} or/s`;
export const sendCount = (reserve: number, pct: number) => Math.min(Math.floor(reserve), Math.max(1, Math.round((reserve * pct) / 100)));

const f1 = (v: number) => String(Math.round(v * 10) / 10).replace('.', ',');

export class SelectionPanel {
  private root = document.getElementById('panel')!;
  private key = '';

  constructor(private ui: UiState, _send: (cmd: Command) => void, private nameOf: (p: string) => string) {}

  update(view: WorldView) {
    const me = view.me.id;
    const picked = view.buildings.filter((b) => this.ui.picked.includes(b.id) && b.owner === me);
    if (picked.length !== this.ui.picked.length) this.ui.picked = picked.map((b) => b.id);
    if (picked.length > 1 || (picked.length === 1 && this.ui.selected?.id === picked[0].id && this.ui.selected.t === 'building')) {
      const pct = this.ui.sendPercent;
      const free = picked.filter((b) => b.battle === undefined);
      const men = picked.reduce((s, b) => s + b.garrison, 0);
      const out = free.reduce((s, b) => s + Math.floor((b.garrison * pct) / 100), 0);
      const prod = picked.reduce((s, b) => s + (b.production ?? 0), 0);
      const one = picked.length === 1 ? picked[0] : null;
      const title = one ? `${BUILDING_DEFS[one.kind].name} · à vous` : `${picked.length} lieux choisis`;
      let body = one ? this.lieuRows(one) : `<div class="row"><span>Hommes</span><b>${men}</b></div><div class="row"><span>Production</span><b>+${f1(prod)}/s</b></div>`;
      body += `<div class="send"><div class="row"><span>Envoi ${pct} % de chacun</span><b>${out} homme${out > 1 ? 's' : ''}</b></div>`;
      if (free.length < picked.length) body += `<div class="row err">${picked.length - free.length} en bataille : ${picked.length - free.length > 1 ? 'ils ne lèvent' : 'il ne lève'} pas</div>`;
      body += `<div class="hint"><b>Clic droit</b> sur un lieu pour l’attaquer (le vôtre : renfort), sur une colonne ennemie pour l’intercepter. Une colonne part de chaque lieu. Part : <b>1</b>–<b>4</b> ou Maj + molette.</div></div>`;
      return this.render(`p|${picked.map((b) => `${b.id}:${b.garrison}:${b.battle}`).join()}|${pct}`, `<h3>${title}</h3>${body}`);
    }
    const sel = this.ui.selected;
    if (!sel) return this.hide();
    if (sel.t === 'army') {
      const a = view.armies.find((o) => o.id === sel.id);
      if (!a) { this.ui.selected = null; return this.hide(); }
      const mine = a.owner === me;
      const target = a.target?.t === 'building' ? view.buildings.find((b) => b.id === a.target!.id) : undefined;
      const prey = a.target?.t === 'army' ? view.armies.find((o) => o.id === a.target!.id) : undefined;
      const state = a.battle !== undefined ? 'en bataille' : a.sieging !== null ? 'attend devant un lieu en bataille' : a.holding ? 'à l’arrêt' : 'en marche';
      const goal = target ? `${target.owner === me ? 'renfort de' : 'attaque'} ${BUILDING_DEFS[target.kind].name.toLowerCase()}${target.owner !== me && target.owner !== NEUTRAL ? ` de ${this.nameOf(target.owner)}` : target.owner === NEUTRAL ? ' neutre' : ''}`
        : prey ? `intercepte une colonne de ${this.nameOf(prey.owner)}` : '';
      return this.render(`a|${a.id}|${a.count}|${state}|${goal}`, `<h3>Colonne${mine ? '' : ` de ${this.nameOf(a.owner)}`} · ${a.approx ? '~' : ''}${a.count}</h3>
        <div class="row">${state}</div>${goal ? `<div class="row"><span>Ordre</span><b>${goal}</b></div>` : ''}
        ${mine ? `<div class="hint">${a.battle !== undefined ? 'Elle se bat : pas de nouvel ordre avant la fin de la bataille.' : '<b>Clic droit</b> sur un lieu ou une colonne ennemie : nouvel ordre, elle part de là où elle est.'} Elle ne se bat qu’à l’arrivée ou contre la colonne qu’elle vise ; deux colonnes ennemies qui se croisent passent.</div>` : ''}`);
    }
    const b = view.buildings.find((o) => o.id === sel.id);
    if (!b || !(b.kind in CONFIG.lieux.kinds)) { this.ui.selected = null; return this.hide(); }
    const who = b.owner === me ? 'à vous' : b.owner === NEUTRAL ? 'neutre' : `de ${this.nameOf(b.owner)}`;
    this.render(`b|${b.id}|${b.owner}|${b.garrison}|${b.battle}`, `<h3>${BUILDING_DEFS[b.kind].name} · ${who}</h3>${this.lieuRows(b)}
      ${b.owner !== me && this.ui.picked.length === 0 ? '<div class="hint">Choisissez un ou plusieurs de vos lieux, puis <b>clic droit</b> ici pour l’attaquer.</div>' : ''}`);
  }

  private lieuRows(b: WorldView['buildings'][number]): string {
    const k = CONFIG.lieux.kinds[b.kind as keyof typeof CONFIG.lieux.kinds];
    let s = '';
    s += `<div class="row"><span>Garnison</span><b>${b.garrison >= 0 ? b.garrison : '?'}${b.cap ? ` / ${b.cap}` : ''}</b></div>`;
    if (b.owner !== NEUTRAL) s += `<div class="row"><span>Production</span><b>${b.production ? `+${f1(b.production)}/s` : '—'}${b.garrison >= (b.cap ?? Infinity) ? ' (plafond)' : ''}</b></div>`;
    else s += `<div class="row"><span>Une fois pris</span><b>+${f1(k.production * (b.prodMult ?? 1))}/s</b></div>`;
    s += `<div class="row"><span>Défense</span><b>×${f1(b.defense ?? k.defense)}</b></div>`;
    if (b.prodMult !== undefined) s += `<div class="row"><span>Terres</span><b>×${f1(b.prodMult)}</b></div>`;
    if (b.battle !== undefined) s += '<div class="row err">⚔ En bataille : ne produit plus, ne lève pas</div>';
    if (b.stale) s += '<div class="row"><span class="muted">Hors de votre vue : garnison inconnue</span></div>';
    return s;
  }

  private render(key: string, html: string) {
    this.root.classList.remove('hidden');
    if (key === this.key) return;
    this.key = key;
    this.root.innerHTML = html;
  }

  private hide() {
    this.root.classList.add('hidden');
    this.key = '';
  }
}
