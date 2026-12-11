// Refonte « Lieux » (étapes 2 et 3) : panneau de droite. Ses lieux choisis (sources d'envoi : hommes, part, ce qui
// partirait ; un seul : ses aménagements, avec les boutons pour en bâtir), ou l'élément cliqué : un lieu (garnison,
// plafond, production, défense, aménagements) ou une colonne (maître, effectif, cible).
import { BUILDING_DEFS, CONFIG, NEUTRAL, STRUCTURE_KINDS, engineError, engineWaitView, maxLevel, structureCost, type BuildingView, type Command, type StructureKind, type WorldView } from '@tdr/shared';
import type { UiState } from './state';

/** Ancien calcul (réserve) : gardé pour les fichiers débranchés. */
export const upkeepText = (v: number) => `${v >= 10 ? Math.round(v) : v.toFixed(v >= 1 ? 1 : 2)} or/s`;
export const sendCount = (reserve: number, pct: number) => Math.min(Math.floor(reserve), Math.max(1, Math.round((reserve * pct) / 100)));

const f1 = (v: number) => String(Math.round(v * 10) / 10).replace('.', ',');
const f2 = (v: number) => String(Math.round(v * 100) / 100).replace('.', ',');

/** Nom d'un aménagement (avec son niveau pour les remparts). */
export const STRUCTURE_NAMES: Record<StructureKind, string> = { remparts: 'Remparts', caserne: 'Caserne', tour: 'Tour de guet' };
export const structureName = (kind: StructureKind, level: number) => `${STRUCTURE_NAMES[kind]}${kind === 'remparts' ? (level >= 2 ? ' II' : ' I') : ''}`;

/** Effet d'un aménagement, en une phrase. */
export function structureEffect(kind: StructureKind, level: number): string {
  const S = CONFIG.lieux.structures;
  if (kind === 'remparts') return `défense ×${f2(S.remparts.defense[Math.max(0, level - 1)])} (au plus ×${f1(CONFIG.lieux.defenseCap)} en tout)`;
  if (kind === 'caserne') return `production +${Math.round((S.caserne.production - 1) * 100)} %`;
  return `vue à ${S.tour.vision} u, alerte quand une colonne ennemie approche`;
}

/** Ligne d'état d'un emplacement : vide, aménagement actif, chantier. */
export function slotText(s: NonNullable<BuildingView['structures']>[number]): string {
  if (!s) return '<span class="muted">vide</span>';
  if (s.next > 0) return `${structureName(s.kind, s.next)} <span class="warn">· chantier ${s.left} s</span>${s.level > 0 ? ` <span class="muted">(${structureName(s.kind, s.level)} tient)</span>` : ''}`;
  return `<b>${structureName(s.kind, s.level)}</b> <span class="muted">· ${structureEffect(s.kind, s.level)}</span>`;
}

export class SelectionPanel {
  private root = document.getElementById('panel')!;
  private key = '';
  /** Secondes avant que l'engin de siège ne soit disponible. */
  private wait = 0;

  constructor(private ui: UiState, private send: (cmd: Command) => void, private nameOf: (p: string) => string) {
    // boutons d'aménagement : au pointerdown (le panneau se redessine souvent, un clic pourrait tomber entre deux)
    this.root.addEventListener('pointerdown', (e) => {
      const eng = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-engine]');
      if (eng && !eng.disabled) { e.preventDefault(); this.send({ t: 'engine', at: Number(eng.dataset.engine) }); return; }
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-kind]');
      if (!btn || btn.disabled) return;
      e.preventDefault();
      this.send({ t: 'structure', at: Number(btn.dataset.at), slot: Number(btn.dataset.slot), kind: btn.dataset.kind as StructureKind });
    });
  }

  update(view: WorldView) {
    const me = view.me.id;
    this.wait = engineWaitView(view);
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
      let body = one ? this.lieuRows(one) + this.works(one, true) : `<div class="row"><span>Hommes</span><b>${men}</b></div><div class="row"><span>Production</span><b>+${f1(prod)}/s</b></div>`;
      body += `<div class="send"><div class="row"><span>Envoi ${pct} % de chacun</span><b>${out} homme${out > 1 ? 's' : ''}</b></div>`;
      if (free.length < picked.length) body += `<div class="row err">${picked.length - free.length} en bataille : ${picked.length - free.length > 1 ? 'ils ne lèvent' : 'il ne lève'} pas</div>`;
      body += `<div class="hint"><b>Clic droit</b> sur un lieu pour l’attaquer (le vôtre : renfort), sur une colonne ennemie pour l’intercepter. Une colonne part de chaque lieu. Part : <b>1</b>–<b>4</b> ou Maj + molette.</div></div>`;
      return this.render(`p|${picked.map((b) => `${b.id}:${b.garrison}:${b.battle}:${b.build}:${JSON.stringify(b.structures)}:${b.engine}`).join()}|${pct}|${this.wait}`, `<h3>${title}</h3>${body}`);
    }
    const sel = this.ui.selected;
    if (!sel) return this.hide();
    if (sel.t === 'army') {
      const a = view.armies.find((o) => o.id === sel.id);
      if (!a) { this.ui.selected = null; return this.hide(); }
      const mine = a.owner === me;
      const t = a.target;
      const target = t?.t === 'building' ? view.buildings.find((b) => b.id === t.id) : undefined;
      const prey = t?.t === 'army' ? view.armies.find((o) => o.id === t.id) : undefined;
      const state = a.battle !== undefined ? 'en bataille' : a.sieging !== null ? 'attend devant un lieu en bataille' : a.holding ? 'à l’arrêt' : 'en marche';
      const goal = target ? `${target.owner === me ? 'renfort de' : 'attaque'} ${BUILDING_DEFS[target.kind].name.toLowerCase()}${target.owner !== me && target.owner !== NEUTRAL ? ` de ${this.nameOf(target.owner)}` : target.owner === NEUTRAL ? ' neutre' : ''}`
        : prey ? `intercepte une colonne de ${this.nameOf(prey.owner)}`
        : t?.t === 'site' ? (a.holding && a.count < CONFIG.lieux.fortin.cost ? `attend des renforts pour bâtir un fortin (${a.count} / ${CONFIG.lieux.fortin.cost})` : 'va bâtir un fortin') : '';
      return this.render(`a|${a.id}|${a.count}|${state}|${goal}`, `<h3>Colonne${mine ? '' : ` de ${this.nameOf(a.owner)}`} · ${a.approx ? '~' : ''}${a.count}</h3>
        <div class="row">${state}</div>${goal ? `<div class="row"><span>Ordre</span><b>${goal}</b></div>` : ''}
        ${mine ? `<div class="hint">${a.battle !== undefined ? 'Elle se bat : pas de nouvel ordre avant la fin de la bataille.' : '<b>Clic droit</b> sur un lieu ou une colonne ennemie : nouvel ordre, elle part de là où elle est.'} Elle ne se bat qu’à l’arrivée ou contre la colonne qu’elle vise ; deux colonnes ennemies qui se croisent passent.</div>` : ''}`);
    }
    const b = view.buildings.find((o) => o.id === sel.id);
    if (!b || !(b.kind in CONFIG.lieux.kinds)) { this.ui.selected = null; return this.hide(); }
    const who = b.owner === me ? 'à vous' : b.owner === NEUTRAL ? 'neutre' : `de ${this.nameOf(b.owner)}`;
    this.render(`b|${b.id}|${b.owner}|${b.garrison}|${b.battle}|${b.build}|${JSON.stringify(b.structures)}|${b.engine}|${this.wait}`, `<h3>${BUILDING_DEFS[b.kind].name} · ${who}</h3>${this.lieuRows(b)}${this.works(b, b.owner === me)}
      ${b.owner !== me && this.ui.picked.length === 0 ? '<div class="hint">Choisissez un ou plusieurs de vos lieux, puis <b>clic droit</b> ici pour l’attaquer.</div>' : ''}`);
  }

  private lieuRows(b: WorldView['buildings'][number]): string {
    const k = CONFIG.lieux.kinds[b.kind as keyof typeof CONFIG.lieux.kinds];
    let s = '';
    s += `<div class="row"><span>Garnison</span><b>${b.garrison >= 0 ? b.garrison : '?'}${b.cap ? ` / ${b.cap}` : ''}</b></div>`;
    if (b.owner !== NEUTRAL) s += `<div class="row"><span>Production</span><b>${b.production ? `+${f1(b.production)}/s` : '—'}${b.garrison >= (b.cap ?? Infinity) ? ' (plafond)' : ''}</b></div>`;
    else s += `<div class="row"><span>Une fois pris</span><b>+${f1(k.production * (b.prodMult ?? 1))}/s</b></div>`;
    s += `<div class="row"><span>Défense</span><b>×${String(Math.round((b.defense ?? k.defense) * 100) / 100).replace(".", ",")}</b></div>`;
    if (b.prodMult !== undefined) s += `<div class="row"><span>Terres</span><b>×${f1(b.prodMult)}</b></div>`;
    if (b.build) s += `<div class="row warn">Fortin en chantier : encore ${b.build} s (défense ×1, pas de terres)</div>`;
    if (b.battle !== undefined) s += '<div class="row err">⚔ En bataille : ne produit plus, ne lève pas</div>';
    if (b.stale) s += '<div class="row"><span class="muted">Hors de votre vue : garnison inconnue</span></div>';
    return s;
  }

  /** Aménagements d'un lieu ; les siens avec les boutons (coût, raison d'un refus en infobulle). */
  private works(b: BuildingView, mine: boolean): string {
    const slots = b.structures;
    if (!slots || !slots.length) return '';
    let s = `<div class="works"><div class="sub">Aménagements <span class="muted">(${slots.length} emplacement${slots.length > 1 ? 's' : ''})</span></div>`;
    slots.forEach((cur, i) => {
      s += `<div class="slot"><div class="row"><span>${slots.length > 1 ? `${i + 1}.` : ''}</span><span>${slotText(cur)}</span></div>`;
      if (mine && !b.build) s += `<div class="btns">${STRUCTURE_KINDS.map((k) => this.workButton(b, i, k)).filter(Boolean).join('')}</div>`;
      s += '</div>';
    });
    if (mine) s += `<div class="hint">Payé en hommes de la garnison ; actif après ${CONFIG.lieux.structures.buildSeconds} s de chantier. Un nouvel aménagement remplace celui de l’emplacement. Lieu pris : chacun perd un niveau.</div>`;
    return s + '</div>' + this.engine(b, mine);
  }

  /** Engin de siège d'un château : son état, et le bouton pour le bâtir (le sien). */
  private engine(b: BuildingView, mine: boolean): string {
    if (b.kind !== 'castle') return '';
    const E = CONFIG.lieux.engine;
    const state = b.engine === undefined ? '<span class="muted">aucun</span>' : b.engine > 0 ? `<span class="warn">chantier ${b.engine} s</span>` : '<b>prêt</b>';
    if (!mine && b.engine === undefined) return '';
    let s = `<div class="works"><div class="row"><span>Engin de siège</span><span>${state}</span></div>`;
    if (mine) {
      if (b.engine === 0) s += `<div class="hint">Il part avec la prochaine levée de ce château si vous choisissez <b>Avec l’engin</b> (touche <b>E</b>). Colonne ×${String(E.slow).replace('.', ',')}, vue de tous ; à l’arrivée, il abat les remparts et tue ${Math.round(E.kill * 100)} % de la garnison.</div>`;
      else if (b.engine === undefined) {
        const why = engineError({ ...b, engine: null }, b.owner, this.wait, b.battle !== undefined);
        s += `<div class="btns"><button class="btn work" data-engine="${b.id}" title="${why ?? `Engin de siège : ${E.buildSeconds} s de chantier ; abat les remparts et tue ${Math.round(E.kill * 100)} % de la garnison du lieu qu’il atteint`}" ${why ? 'disabled' : ''}>Engin de siège <span class="cost">${E.cost}</span></button></div>`;
        if (this.wait > 0) s += `<div class="hint">Disponible à la ${Math.round(E.from / 60)}e minute (encore ${Math.floor(this.wait / 60)}:${String(this.wait % 60).padStart(2, '0')}).</div>`;
      }
    }
    return s + '</div>';
  }

  private workButton(b: BuildingView, slot: number, kind: StructureKind): string {
    const slots = b.structures!, cur = slots[slot];
    if (kind === 'caserne' && b.kind === 'fortin') return '';
    const same = cur?.kind === kind;
    if (same && (cur!.level >= maxLevel(kind) || cur!.next >= maxLevel(kind))) return '';
    const level = same ? Math.max(cur!.level, cur!.next) + 1 : 1;
    const cost = structureCost(kind, level);
    let why = '';
    if (slots.some((o, j) => j !== slot && o?.kind === kind)) why = 'Déjà dans l’autre emplacement';
    else if (same && cur!.next > 0) why = 'Déjà en chantier';
    else if (b.battle !== undefined) why = 'Lieu en bataille';
    else if (b.garrison < cost) why = `Il faut ${cost} hommes dans le lieu`;
    const title = why || `${structureName(kind, level)} : ${structureEffect(kind, level)}${cur && !same ? ` — remplace ${structureName(cur.kind, cur.level || cur.next)}` : ''}`;
    return `<button class="btn work" data-at="${b.id}" data-slot="${slot}" data-kind="${kind}" title="${title}" ${why ? 'disabled' : ''}>${structureName(kind, level)} <span class="cost">${cost}</span></button>`;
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
