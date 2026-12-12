// Refonte « Lieux » (étapes 2 et 3), passage UI : panneau de droite, sous « Mes liens ». Garnison avec sa barre, le calcul
// des recrues et de la défense ; chaque aménagement possible avec son coût, sa durée, son effet, et pourquoi il est
// grisé, écrit sous le bouton ; l'engin de siège avec sa touche E.
// Avant le passage UI : panneau de droite. Ses lieux choisis (sources d'envoi : hommes, part, ce qui
// partirait ; un seul : ses aménagements, avec les boutons pour en bâtir), ou l'élément cliqué : un lieu (garnison,
// plafond, production, défense, aménagements) ou une colonne (maître, effectif, cible).
import { BUILDING_DEFS, CONFIG, NEUTRAL, STRUCTURE_KINDS, castleReach, caserneMult, followsInfluence, engineError, engineWaitView, maxLevel, rempartsMult, structureCost, type BuildingView, type Command, type PlayerId, type StructureKind, type WorldView } from '@tdr/shared';
import type { UiState } from './state';
import { deName, mmss } from './relations';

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
  if (kind === 'caserne') return `recrues +${Math.round((S.caserne.production - 1) * 100)} %`;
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
  /** Secondes de trêve restantes. */
  private truce = 0;
  /** Prix d'un nouveau château, attente après une perte (s), châteaux perdus (D2). */
  private nextCastle = 0;
  private raiseIn = 0;
  private lost = 0;

  /** `openLord` : ouvrir la fiche du maître d'un lieu ou d'une colonne. */
  constructor(private ui: UiState, private send: (cmd: Command) => void, private nameOf: (p: string) => string, private openLord: (p: PlayerId) => void = () => {}) {
    // boutons : au pointerdown (le panneau se redessine souvent, un clic pourrait tomber entre deux)
    this.root.addEventListener('pointerdown', (e) => {
      const t = e.target as HTMLElement;
      const lord = t.closest<HTMLElement>('[data-lord]');
      if (lord) { e.preventDefault(); this.openLord(lord.dataset.lord!); return; }
      const rc = t.closest<HTMLButtonElement>('button[data-raise]');
      if (rc && !rc.disabled) { e.preventDefault(); this.send({ t: 'raiseCastle', at: Number(rc.dataset.raise) }); return; }
      const eng = t.closest<HTMLButtonElement>('button[data-engine]');
      if (eng && !eng.disabled) { e.preventDefault(); this.send({ t: 'engine', at: Number(eng.dataset.engine) }); return; }
      const btn = t.closest<HTMLButtonElement>('button[data-kind]');
      if (!btn || btn.disabled) return;
      e.preventDefault();
      this.send({ t: 'structure', at: Number(btn.dataset.at), slot: Number(btn.dataset.slot), kind: btn.dataset.kind as StructureKind });
    });
  }

  update(view: WorldView) {
    const me = view.me.id;
    this.wait = engineWaitView(view);
    this.truce = view.truce;
    this.nextCastle = view.me.nextCastle;
    this.raiseIn = view.me.raiseIn ?? 0;
    this.lost = view.me.castlesLost ?? 0;
    const picked = view.buildings.filter((b) => this.ui.picked.includes(b.id) && b.owner === me);
    if (picked.length !== this.ui.picked.length) this.ui.picked = picked.map((b) => b.id);
    if (picked.length > 1 || (picked.length === 1 && this.ui.selected?.id === picked[0].id && this.ui.selected.t === 'building')) {
      const pct = this.ui.sendPercent;
      const free = picked.filter((b) => b.battle === undefined);
      const men = picked.reduce((s, b) => s + b.garrison, 0);
      const cap = picked.reduce((s, b) => s + (b.cap ?? 0), 0);
      const out = free.reduce((s, b) => s + Math.floor((b.garrison * pct) / 100), 0);
      const prod = free.filter((b) => b.garrison < (b.cap ?? Infinity)).reduce((s, b) => s + (b.production ?? 0), 0);
      const one = picked.length === 1 ? picked[0] : null;
      const title = one ? `${BUILDING_DEFS[one.kind].name}<span class="who">à vous</span>` : `${picked.length} lieux choisis`;
      let body = one ? this.lieuRows(one, view.me.lieux) + this.works(one, true) : `${bar('Hommes', men, cap, 'Garnisons des lieux choisis, face à la somme de leurs plafonds.')}<div class="row" title="Recrues par seconde des lieux choisis (un lieu plein ou en bataille ne recrute pas)."><span>Recrues</span><b>+${f1(prod)}/s</b></div>`;
      body += `<div class="send"><div class="row big" title="Hommes qui partiront à la prochaine levée (clic droit sur une cible)."><span>Levée ${pct} % de chacun</span><b>${out} homme${out > 1 ? 's' : ''}</b></div>`;
      if (free.length < picked.length) body += `<div class="row err">${picked.length - free.length} en bataille : ${picked.length - free.length > 1 ? 'ils ne lèvent' : 'il ne lève'} pas</div>`;
      body += `<div class="hint"><b>Clic droit</b> sur un lieu pour l’attaquer (le vôtre : renfort), sur une colonne ennemie pour l’intercepter. Part : <span class="kc">1</span>–<span class="kc">4</span> ou Maj + molette.</div></div>`;
      return this.render(`p|${picked.map((b) => `${b.id}:${b.garrison}:${b.battle}:${b.build}:${JSON.stringify(b.structures)}:${b.engine}:${b.encircled?.left}`).join()}|${pct}|${this.wait}|${this.ui.withEngine}|${view.me.lieux}`, `<h3>${title}</h3>${body}`);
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
      const who = mine ? '<span class="who">à vous</span>' : `<span class="who link" data-lord="${a.owner}" title="Ouvrir la fiche de son royaume">${deName(this.nameOf(a.owner))} ›</span>`;
      return this.render(`a|${a.id}|${a.count}|${state}|${goal}|${a.ban?.left}`, `<h3>Colonne · ${a.approx ? '~' : ''}${a.count}${who}</h3>
        <div class="row">${state}</div>${goal ? `<div class="row"><span>Ordre</span><b>${goal}</b></div>` : ''}${a.engine ? '<div class="row warn">Emmène un engin de siège</div>' : ''}${a.ban ? `<div class="row warn">⚑ Ban : se disperse dans ${a.ban.left} s</div>` : ''}
        ${mine ? `<div class="hint">${a.battle !== undefined ? 'Elle se bat : pas de nouvel ordre avant la fin de la bataille.' : '<b>Clic droit</b> sur un lieu ou une colonne ennemie : nouvel ordre, elle part de là où elle est.'} Elle ne se bat qu’à l’arrivée ou contre la colonne qu’elle vise ; deux colonnes ennemies qui se croisent passent.</div>` : ''}`);
    }
    const b = view.buildings.find((o) => o.id === sel.id);
    if (!b || !(b.kind in CONFIG.lieux.kinds)) { this.ui.selected = null; return this.hide(); }
    const who = b.owner === me ? '<span class="who">à vous</span>' : b.owner === NEUTRAL ? '<span class="who">neutre</span>' : `<span class="who link" data-lord="${b.owner}" title="Ouvrir la fiche de son royaume">${deName(this.nameOf(b.owner))} ›</span>`;
    const ownerLieux = view.players.find((p) => p.id === b.owner)?.lieux ?? 0;
    this.render(`b|${b.id}|${b.owner}|${b.garrison}|${b.battle}|${b.build}|${JSON.stringify(b.structures)}|${b.engine}|${this.wait}|${this.ui.withEngine}|${ownerLieux}|${b.encircled?.by}:${b.encircled?.left}|${b.rally?.to}:${b.rally?.left}`, `<h3>${BUILDING_DEFS[b.kind].name}${who}</h3>${this.lieuRows(b, ownerLieux)}${this.works(b, b.owner === me)}
      ${b.owner !== me && this.ui.picked.length === 0 ? '<div class="hint">Choisissez un ou plusieurs de vos lieux, puis <b>clic droit</b> ici pour l’attaquer.</div>' : ''}`);
  }

  private lieuRows(b: WorldView['buildings'][number], ownerLieux: number): string {
    const k = CONFIG.lieux.kinds[b.kind as keyof typeof CONFIG.lieux.kinds];
    const name = BUILDING_DEFS[b.kind].name.toLowerCase();
    let s = '';
    if (b.garrison >= 0) s += bar('Garnison', b.garrison, b.cap ?? 0, `Hommes dans ce lieu${b.cap ? `, face à son plafond (${b.cap}) : plein, il ne recrute plus ; un renfort peut le dépasser, mais les hommes en trop désertent (${Math.round(CONFIG.lieux.desertion.perSecond * 100)} % par seconde)` : ''}.`);
    else s += `<div class="row" title="Hors de votre vue : la garnison n’est pas connue."><span>Garnison</span><b>?${b.cap ? ` / ${b.cap}` : ''}</b></div>`;
    const terres = b.prodMult ?? 1, cas = caserneMult(b);
    const prodParts = `${name} ${f2(k.production)}${cas !== 1 ? ` × caserne ${f2(cas)}` : ''} × terres ${f2(terres)}`;
    if (b.owner !== NEUTRAL) {
      const full = b.garrison >= (b.cap ?? Infinity), fight = b.battle !== undefined;
      const desert = !fight && b.cap !== undefined && b.garrison > b.cap ? (b.garrison - b.cap) * CONFIG.lieux.desertion.perSecond : 0;
      if (desert > 0) s += `<div class="row" title="Au-dessus du plafond, ${Math.round(CONFIG.lieux.desertion.perSecond * 100)} % des hommes en trop désertent chaque seconde (pas pendant une bataille)."><span>Désertion</span><b class="err">−${f1(desert)}/s</b></div><div class="calc">${Math.floor(b.garrison - b.cap!)} en trop × ${Math.round(CONFIG.lieux.desertion.perSecond * 100)} %</div>`;
      s += `<div class="row" title="Recrues par seconde : production de la sorte de lieu × caserne × fertilité des terres. Un lieu plein ou en bataille ne recrute pas."><span>Recrues</span><b>${b.production ? `+${f1(b.production)}/s` : '—'}${full ? ' <span class="warn">(plein)</span>' : fight ? ' <span class="err">(bataille)</span>' : ''}</b></div><div class="calc">${prodParts}</div>`;
    } else s += `<div class="row" title="Recrues par seconde une fois pris."><span>Une fois pris</span><b>+${f1(k.production * terres)}/s</b></div><div class="calc">${prodParts}</div>`;
    const def = b.defense ?? k.defense, rem = rempartsMult(b), cap = CONFIG.lieux.defenseCap;
    const defParts = b.build ? 'fortin en chantier : ×1' : `${name} ${f2(k.defense)}${rem !== 1 ? ` × remparts ${f2(rem)}` : ''} · au plus ×${f1(cap)}`;
    s += `<div class="row" title="Chaque homme de la garnison compte pour autant d’attaquants : défense de la sorte de lieu × remparts, ×${f1(cap)} au plus."><span>Défense</span><b>×${f2(def)}</b></div><div class="calc">${defParts}</div>`;
    if (b.kind === 'castle' && b.owner !== NEUTRAL) {
      // jouabilité 1b : l'influence du château suit le nombre de lieux de son maître
      const C = CONFIG.lieux.castleInfluence, max = CONFIG.lieux.kinds.castle.influence, r = castleReach(ownerLieux);
      s += `<div class="row" title="Portée de la zone du château sur le terrain : ${C.base} u + ${C.perLieu} u par lieu de son royaume, ${max} u au plus. Plus le royaume s’étend, plus ses châteaux couvrent loin."><span>Influence</span><b>${r} u</b></div><div class="calc">${C.base} + ${C.perLieu} × ${ownerLieux} lieu${ownerLieux > 1 ? 'x' : ''}${r >= max ? ` · au plus ${max}` : ''}</div>`;
    }
    if (b.encircled) {
      // jouabilité 2a : encerclé
      const E = CONFIG.lieux.encircle, left = b.encircled.left;
      s += `<div class="row err" title="Sa zone ne touche que des terres ennemies (ni eau, ni terre libre, ni terre à son royaume ou à un allié). Il ne recrute plus, perd un homme toutes les ${E.lossEvery} s, et les colonnes de son maître n’y entrent plus. Vide, il passe sans bataille à ${this.nameOf(b.encircled.by)}. Pour le libérer : reprendre un lieu voisin.">⛓ Encerclé par ${this.nameOf(b.encircled.by)}</div><div class="calc">ne recrute plus · −1 homme / ${E.lossEvery} s · plus de renforts${left !== undefined ? ` · passe à lui dans ${mmss(left)}` : ''}</div>`;
    }
    if (followsInfluence(b)) {
      // villages qui suivent leur seigneur (`lieux.rally`)
      const tip = `Un village d’un royaume ne se prend pas en bataille. Il appartient au royaume dont un bourg, une ville, un château ou un fortin a l’influence la plus forte sur lui (par le terrain). Si un royaume qui n’est ni allié ni en paix avec son maître l’emporte pendant ${CONFIG.lieux.rally.delay} s, il passe à lui, vide, et sa garnison rentre au plus proche des lieux de son ancien maître.`;
      s += `<div class="row" title="${tip}">⚑ Suit son seigneur</div><div class="calc">ne se prend pas en bataille${b.rally ? ` · <span class="err">passe à ${this.nameOf(b.rally.to)} dans ${mmss(b.rally.left)}</span>` : ''}</div>`;
    }
    if (b.build) s += `<div class="row warn">Fortin en chantier : encore ${b.build} s (défense ×1, pas de terres)</div>`;
    if (b.battle !== undefined) s += '<div class="row err">⚔ En bataille : ne recrute plus, ne lève pas</div>';
    if (b.stale) s += '<div class="row"><span class="muted">Hors de votre vue : garnison inconnue</span></div>';
    return s;
  }

  /** Aménagements d'un lieu ; les siens avec, pour chacun, un bouton (coût, durée, effet) et la raison d'un refus. */
  private works(b: BuildingView, mine: boolean): string {
    const slots = b.structures;
    if (!slots || !slots.length) return this.engine(b, mine) + this.raise(b, mine);
    let s = `<div class="works"><div class="sub" title="Un aménagement par emplacement. Payé en hommes de la garnison ; actif après ${CONFIG.lieux.structures.buildSeconds} s de chantier. Lieu pris : chacun perd un niveau.">Aménagements · ${slots.length} emplacement${slots.length > 1 ? 's' : ''}</div>`;
    slots.forEach((cur, i) => { s += `<div class="slot">${slots.length > 1 ? `${i + 1}. ` : ''}${slotText(cur)}</div>`; });
    if (mine && !b.build) for (const kind of STRUCTURE_KINDS) s += this.workRow(b, kind);
    return s + '</div>' + this.engine(b, mine) + this.raise(b, mine);
  }

  /** Bourg ou ville : l'élever en château (après la trêve, cher). Sans château, un royaume tombe. */
  private raise(b: BuildingView, mine: boolean): string {
    const R = CONFIG.lieux.raise;
    if (!R.kinds.includes(b.kind as never)) return '';
    if (b.raise !== undefined) return `<div class="works"><div class="sub">Nouveau château <span class="warn">chantier ${mmss(b.raise)}</span></div></div>`;
    if (!mine) return '';
    const cost = this.nextCastle;
    let why = '';
    if (this.truce > 0) why = `après la trêve (encore ${mmss(this.truce)})`;
    else if (this.raiseIn > 0) why = `château perdu il y a moins de ${R.lostWait} s (encore ${mmss(this.raiseIn)})`;
    else if (b.encircled) why = 'lieu encerclé';
    else if (b.battle !== undefined) why = 'lieu en bataille';
    else if (b.garrison < cost) why = `il faut ${cost} hommes dans le lieu (il y en a ${b.garrison})`;
    const tip = `Élever en château : ${cost} hommes de la garnison, ${R.buildSeconds} s de chantier (perdu si le lieu est pris avant). Un royaume qui perd son dernier château tombe, et ses lieux passent à celui qui l’a pris : un second château protège vos arrières. Coût : ${R.cost} hommes, plus ${R.perCastle} par château tenu en plus du premier, plus ${R.perLost} par château perdu depuis le début (${this.lost} perdu${this.lost > 1 ? 's' : ''}) ; impossible pendant ${R.lostWait} s après une perte.`;
    return `<div class="works"><div class="sub" title="${tip}">Nouveau château</div><div class="wrow"><button class="btn work wide" data-raise="${b.id}" title="${tip}" ${why ? 'disabled' : ''}><span class="wn">Élever en château</span><span class="wc">${cost} hommes · ${R.buildSeconds} s</span></button>`
      + `<div class="${why ? 'why-under' : 'eff'}">${why ? `Grisé : ${why}.` : 'votre royaume tient tant qu’il lui reste un château'}</div></div></div>`;
  }

  /** Une ligne d'aménagement : le bouton (nom, coût, durée), son effet ou la raison du refus. */
  private workRow(b: BuildingView, kind: StructureKind): string {
    if (kind === 'caserne' && b.kind === 'fortin') return '';
    const slots = b.structures!, secs = CONFIG.lieux.structures.buildSeconds;
    const sameAt = slots.findIndex((o) => o?.kind === kind);
    const same = sameAt >= 0 ? slots[sameAt]! : null;
    if (same && (same.level >= maxLevel(kind) || same.next >= maxLevel(kind))) return '';
    const level = same ? Math.max(same.level, same.next) + 1 : 1;
    const cost = structureCost(kind, level);
    const empty = slots.findIndex((o) => !o);
    const targets = same ? [sameAt] : empty >= 0 ? [empty] : slots.map((_, j) => j);
    let why = '';
    if (same && same.next > 0) why = 'Déjà en chantier';
    else if (b.battle !== undefined) why = 'Lieu en bataille : on n’y bâtit pas';
    else if (b.garrison < cost) why = `Il faut ${cost} hommes dans le lieu (il y en a ${b.garrison})`;
    const name = structureName(kind, level);
    const eff = kind === 'remparts' && level > 1 ? `défense ×${f2(CONFIG.lieux.structures.remparts.defense[level - 1])} au lieu de ×${f2(CONFIG.lieux.structures.remparts.defense[level - 2])}` : structureEffect(kind, level);
    const tip = `${name} : ${eff}. ${cost} hommes de la garnison, ${secs} s de chantier.`;
    const label = `<span class="wn">${name}</span><span class="wc">${cost} hommes · ${secs} s</span>`;
    if (targets.length === 1) {
      const j = targets[0], cur = slots[j];
      const repl = cur && !same ? ` · <span class="repl">remplacerait ${structureName(cur.kind, cur.level || cur.next).replace('Remparts', 'les remparts').replace('Caserne', 'la caserne').replace('Tour de guet', 'la tour de guet')} (emplacement ${j + 1})</span>` : '';
      return `<div class="wrow"><button class="btn work wide" data-at="${b.id}" data-slot="${j}" data-kind="${kind}" title="${tip}" ${why ? 'disabled' : ''}>${label}</button>`
        + `<div class="${why ? 'why-under' : 'eff'}">${why ? `Grisé : ${why}.` : `${eff}${repl}`}</div></div>`;
    }
    // tous les emplacements pris par autre chose : on choisit lequel remplacer
    const opts = targets.map((j) => { const cur = slots[j]!; return `<button class="btn work small" data-at="${b.id}" data-slot="${j}" data-kind="${kind}" title="${tip} Remplace ${structureName(cur.kind, cur.level || cur.next)} (emplacement ${j + 1})." ${why ? 'disabled' : ''}>à la place ${cur.kind === 'remparts' ? 'des remparts' : cur.kind === 'caserne' ? 'de la caserne' : 'de la tour'}</button>`; }).join('');
    return `<div class="wrow"><div class="wline" title="${tip}">${label}</div><div class="btns">${opts}</div><div class="${why ? 'why-under' : 'eff'}">${why ? `Grisé : ${why}.` : eff}</div></div>`;
  }

  /** Engin de siège d'un château : son état, le bouton pour le bâtir (le sien) et la touche E. */
  private engine(b: BuildingView, mine: boolean): string {
    if (b.kind !== 'castle') return '';
    const E = CONFIG.lieux.engine;
    if (!mine && b.engine === undefined) return '';
    const state = b.engine === undefined ? '' : b.engine > 0 ? `<span class="warn">chantier ${b.engine} s</span>` : this.ui.withEngine ? '<b class="ok">part avec la levée</b>' : '<b class="ok">prêt</b>';
    let s = `<div class="works"><div class="sub eng" title="Engin de siège : bâti dans un château à partir de la minute ${Math.round(E.from / 60)}. Il part avec une levée de ce château (touche E) : la colonne marche ×${f1(E.slow)}, vue de tous ; à l’arrivée il abat les remparts et tue ${Math.round(E.kill * 100)} % de la garnison avant la bataille.">Engin de siège <span class="kc">E</span> ${state}</div>`;
    if (mine) {
      if (b.engine === 0) s += `<div class="eff">${this.ui.withEngine ? 'Il partira avec la prochaine levée vers un lieu (clic droit). <span class="kc">E</span> pour ne pas l’emmener.' : 'Prêt → <span class="kc">E</span> pour l’emmener avec la prochaine levée de ce château.'}</div>`;
      else if (b.engine === undefined) {
        const why = engineError({ ...b, engine: null }, b.owner, this.wait, b.battle !== undefined);
        s += `<div class="wrow"><button class="btn work wide" data-engine="${b.id}" title="Bâtir un engin de siège : ${E.cost} hommes de la garnison, ${E.buildSeconds} s de chantier." ${why ? 'disabled' : ''}><span class="wn">Bâtir</span><span class="wc">${E.cost} hommes · ${E.buildSeconds} s</span></button>`
          + `<div class="${why ? 'why-under' : 'eff'}">${why ? `Grisé : ${this.wait > 0 ? `à partir de la minute ${Math.round(E.from / 60)} (encore ${mmss(this.wait)})` : why.charAt(0).toLowerCase() + why.slice(1)}.` : `abat les remparts et tue ${Math.round(E.kill * 100)} % de la garnison du lieu qu’il atteint`}</div></div>`;
        if (why && this.wait > 0) s += `<div class="eff">Puis : prêt → <span class="kc">E</span> pour l’emmener avec la prochaine levée.</div>`;
      } else s += `<div class="eff">Prêt dans ${b.engine} s, puis <span class="kc">E</span> pour l’emmener avec la prochaine levée.</div>`;
    }
    return s + '</div>';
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

/** Ligne avec une barre : valeur face à un plafond. */
function bar(label: string, v: number, cap: number, tip: string): string {
  const w = cap ? Math.min(100, (100 * v) / cap) : 0;
  return `<div class="row" title="${tip}"><span>${label}</span><b>${v}${cap ? ` / ${cap}` : ''}</b></div>${cap ? `<div class="gbar ${v >= cap ? 'full' : ''}" title="${tip}"><i style="width:${w.toFixed(1)}%"></i></div>` : ''}`;
}
