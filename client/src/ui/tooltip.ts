// Infobulle au survol : bâtiment, armée, terrain, aperçu de rendement d'un champ.
import {
  BUILDING_DEFS, CONFIG, rempartsMult, NEUTRAL, T, TOWN_DEFS, approxGarrison, TERRAIN_NAMES, fertilityAt, positionMods, positionMult, siegeDuration, siegeFullArmy, siegeSeconds, typeAt, type ArmyView, type BuildingView, type PositionMod, type ResourceKind, type Terrain,
} from '@tdr/shared';
import { modLabel } from './dom';
import { slotText } from './panel';

const pct = (m: number) => `+${Math.round((m - 1) * 100)} %`;
/** Verdict d'une attaque : force effective contre force effective. */
const verdict = (eff: number, def: number) => (eff >= def * 1.3 ? '<span class="ok">favorable</span>' : eff > def ? '<span class="warn">risquée</span>' : '<span class="err">perdue d’avance</span>');
const TERRAIN_HINTS = ['', 'ralentit, cache les armées', `lente, ${pct(CONFIG.defense.mountain)} en défense`, 'infranchissable', 'franchissable aux gués', `passage de la rivière ; on s’y bat moins bien (×${String(CONFIG.battle.fordMult).replace('.', ',')})`, 'infranchissable'];

/** Légende du « ~ » (effectifs arrondis). */
const APPROX_LEGEND = '<br><span class="muted"><b>~</b> = effectif arrondi (~20, ~50, ~100…) : la colonne est hors de votre vision, repérée de loin. Approchez un de vos lieux ou une colonne pour voir le chiffre exact.</span>';

export class Tooltip {
  private root = document.getElementById('tooltip')!;

  constructor(private terrain: Terrain, private nameOf: (p: string) => string) {}

  hide() { this.root.classList.add('hidden'); }

  show(sx: number, sy: number, html: string) {
    this.root.innerHTML = html;
    this.root.classList.remove('hidden');
    // sous le curseur, sinon au-dessus ou à gauche : jamais sur la barre du bas ni hors de l'écran
    const r = this.root.getBoundingClientRect();
    const bottom = window.innerHeight - (document.getElementById('buildbar')?.offsetHeight ?? 0);
    const x = sx + 16 + r.width > window.innerWidth ? sx - 16 - r.width : sx + 16;
    const y = sy + 16 + r.height > bottom ? sy - 16 - r.height : sy + 16;
    this.root.style.left = `${Math.max(0, x)}px`;
    this.root.style.top = `${Math.max(0, y)}px`;
  }

  /** `broke` : le joueur n'a plus d'or (production arrêtée). */
  building(b: BuildingView, ghost: boolean, me: string, reserve = 0): string {
    const owner = b.owner === me ? 'à vous' : b.owner === NEUTRAL ? '(neutre)' : `de ${this.nameOf(b.owner)}`;
    const title = b.kind === 'town' && b.town ? `${TOWN_DEFS[b.town].name}</b> <span class="muted">ville libre</span><b>` : BUILDING_DEFS[b.kind].name;
    let s = `<b>${title}</b> ${owner}${ghost ? ' <i>(vu plus tôt)</i>' : ''}`;
    if (b.kind === 'town' && b.town) s += this.townLines(b);
    else if (b.town && b.owner !== NEUTRAL) s += `<br>Ancienne ville libre (${TOWN_DEFS[b.town].name.toLowerCase()}) : <b>+${CONFIG.towns.kinds[b.town].income} or/s</b>`;
    if (b.siege) s += `<br><span class="err">⚔ Assiégé par ${this.nameOf(b.siege.by)} : ${Math.round(b.siege.p * 100)} %${b.siege.left !== null ? ` · ≈ ${b.siege.left} s` : ' · arrêté, redescend'}</span>`;
    if (b.raided) s += '<br><span class="err">🔥 Pillé : bloqué tant qu’une armée ennemie est dessus</span>';
    if (b.blocked) s += `<br><span class="err">🔒 Assiégé : aucune armée ne peut en sortir${b.owner === me ? ' (défendez-le avec vos armées dehors ou depuis un autre château)' : ''}</span>`;
    if (b.kind === 'castle' && b.owner === me) s += `<br>Réserve du royaume : <b>${reserve}</b>${b.blocked ? '' : ' · clic puis clic droit pour envoyer une armée'}`;
    if (b.kind === 'castle' && b.owner !== NEUTRAL) s += `<br><span class="muted">Tire sur les armées ennemies à ${CONFIG.castleDefense.range} u : ${CONFIG.castleDefense.perSecond} hommes/s</span>`;
    s += this.defenseLine(b);
    if (b.owner === NEUTRAL && b.kind !== 'town') s += `<br><span class="muted">${BUILDING_DEFS[b.kind].description}</span>`;
    if (b.kind === 'field' && b.growth < 1) s += `<br>Pousse : ${Math.round(b.growth * 100)} %`;
    if (b.kind === 'field') {
      const R = CONFIG.resources;
      if (b.resource === 'gold') s += `<br><b>Filon d’or</b> : +${R.gold.yield} or/s de minerai`;
      else if (b.resource === 'fish') s += `<br><b>Pêcherie</b> : +${R.fish.income} or/s en continu`;
      else if (b.fertility !== undefined) s += `<br>Fertilité du sol ×${b.fertility}`;
      if (b.income) s += ` · +${b.income} or/s de grain`;
      if (b.grain !== undefined && b.resource !== 'fish') s += `<br>Grain stocké : ${b.grain} or <span class="muted">(un convoi part à ${CONFIG.carts.capacity * (b.resource === 'gold' ? R.gold.cartLoad : 1)})</span>`;
      if (b.supplied === false) s += '<br><span class="err">Hors de votre zone : ne produit plus</span>';
    }
    if (b.kind === 'market') s += '<br><span class="muted">Commerce avec les marchés voisins des royaumes où il est ouvert des deux côtés (⚖)</span>';
    if (b.kind === 'village' && b.production !== undefined) s += `<br>Production réelle : <b>+${b.production} soldat/s</b> <span class="muted">(×${b.distanceFactor ?? 1} selon la distance au château)</span>`;
    if (b.kind === 'village') s += `<br><span class="muted">+ production et plafond de la réserve · siège de ${CONFIG.siege.seconds.village} s avec ${CONFIG.siege.fullArmy.village} hommes (plus long avec moins)</span>`;
    if (b.kind === 'village' && b.owner === NEUTRAL) s += `<br><span class="muted">Le prendre compte dans la limite de ${CONFIG.villages.perCastle} villages par château.</span>`;
    return s;
  }

  /** Ville libre : défense (arrondie, exacte avec une armée sélectionnée), valeur, ce qu'elle devient une fois prise. */
  private townLines(b: BuildingView): string {
    const k = CONFIG.towns.kinds[b.town!], G = CONFIG.towns.growth;
    let s = `<br>Défense : <b>~${approxGarrison(b.garrison)}</b> soldats <span class="muted">(chiffre exact au survol avec une armée sélectionnée)</span>`;
    s += `<br>Valeur : <b>+${k.income} or/s</b>${b.town === 'fertile' ? ' de grain' : ''} · butin ${k.loot} or`;
    s += b.town === 'riche' ? ' · devient un <b>château</b>' : ` · devient un village (+${CONFIG.villages.production} soldat/s)`;
    if (b.town === 'passage') s += `<br>Tient le passage : zone de ${CONFIG.towns.passage.zone} u`;
    s += `<br><span class="muted">${TOWN_DEFS[b.town!].description} Sa garnison grossit de ${Math.round(G.perMinute * 100)} % par minute tant que personne ne la prend (×${G.max} au plus). ${b.town === 'riche' ? '' : `Compte dans la limite de ${CONFIG.villages.perCastle} villages par château.`}</span>`;
    return s;
  }

  /** Bonus défensif de base d'une garnison neutre (ville libre), 0 sinon. */
  private defenseBase(b: BuildingView): number {
    if (b.owner !== NEUTRAL || b.kind !== 'town' || !b.town) return 0;
    return CONFIG.towns.kinds[b.town].defense;
  }

  /** Bonus défensif complet (base, montagne, plafond). */
  defenseMult(b: BuildingView): number {
    const D = CONFIG.defense;
    let m = this.defenseBase(b);
    if (!m) return 0;
    if (typeAt(this.terrain, b.x, b.y) === T.mountain) m *= D.mountain;
    return Math.min(m, D.cap);
  }

  /** Cible face à une armée sélectionnée (ou à un envoi) : durée du siège, feu du château, garnison neutre. */
  attackLine(b: BuildingView, force: number, mine: boolean, mods: PositionMod[] = []): string {
    const secs = Math.round(siegeDuration(b.kind, force));
    const who = mine ? 'Votre armée' : 'Envoi';
    if (b.kind === 'field' && b.owner !== NEUTRAL) return `<hr>${who} : ${force} hommes → <b>pillage</b> : le champ ne produit plus tant qu’elle reste dessus.`;
    let s = `<hr>Siège : <b>≈ ${secs} s</b> avec ${force} hommes (${siegeSeconds(b.kind)} s à ${siegeFullArmy(b.kind)} hommes ou plus). Il progresse tant que l’armée reste dessus, même attaquée ; il redescend lentement si elle repart.`;
    if (b.kind === 'castle') {
      const fire = CONFIG.castleDefense.perSecond * Math.min(secs, siegeSeconds(b.kind) * 2);
      const v = force >= fire * 1.5 ? '<span class="ok">tient le siège</span>' : force > fire ? '<span class="warn">juste</span>' : '<span class="err">fondra sous le feu</span>';
      s += `<br>Feu du château : ≈ <b>${Math.round(fire)}</b> hommes perdus pendant le siège → ${who.toLowerCase()} de ${force} : ${v}<br><span class="muted">Sans compter les armées que le défenseur enverra.</span>`;
    }
    // effets de position de l'attaquant là où il arrivera (montagne, gué)
    const eff = Math.round(force * positionMult(1, mods));
    if (mods.length) s += `<br>${who} arrivera ${mods.map((q) => `${q.kind === 'ford' ? 'sur un gué' : 'en montagne'} (${modLabel(q)})`).join(', ')} : force <b>${eff}</b> au lieu de ${force}`;
    const m = this.defenseMult(b);
    if (m && b.garrison >= 0) {
      const def = Math.round(b.garrison * m);
      const v = verdict(eff, def);
      const here = positionMods(this.terrain, b.x, b.y);
      s += `<br>Défense exacte : <b>${b.garrison}</b> soldats × ${m.toFixed(2).replace('.', ',')}${here.length ? ` (dont ${here.map(modLabel).join(', ')})` : ''} = force <b>${def}</b> à battre d’abord → ${v}`;
    }
    return s;
  }

  /** Armée ennemie face à une armée sélectionnée (ou à un envoi) : effets de position de la bataille probable
   *  (montagne, gué), seulement quand il y en a. */
  armyAttackLine(t: ArmyView, force: number, mine: boolean, myMods: PositionMod[], theirMods: PositionMod[]): string {
    if (!myMods.length && !theirMods.length) return '';
    const who = mine ? 'Votre armée' : 'Envoi';
    const eff = Math.round(force * positionMult(1, myMods)), theirs = Math.round(t.count * positionMult(1, theirMods));
    const where = [...myMods, ...theirMods].some((q) => q.kind === 'ford') ? 'sur un gué' : 'en montagne';
    const part = (mods: PositionMod[]) => (mods.length ? mods.map(modLabel).join(', ') : 'aucun effet');
    return `<hr>Bataille probable ${where} : ${who.toLowerCase()} ${part(myMods)}, elle ${part(theirMods)}<br>Force <b>${eff}</b> contre <b>${t.approx ? '~' : ''}${theirs}</b> → ${verdict(eff, theirs)}<br><span class="muted">Effets pris à l’entrée en bataille : sur un gué, on se bat moins bien (×${String(CONFIG.battle.fordMult).replace('.', ',')}) ; en montagne, mieux (×${String(CONFIG.defense.mountain).replace('.', ',')}) ; plafond ×${String(CONFIG.defense.cap).replace('.', ',')}.</span>`;
  }

  /** Bonus défensif d'une garnison : base du bâtiment, terrain (affichés pour comprendre un siège). */
  private defenseLine(b: BuildingView): string {
    const D = CONFIG.defense;
    const base = this.defenseBase(b);
    if (!base) return '';
    const parts = [`base ×${base}`];
    let m = base;
    if (typeAt(this.terrain, b.x, b.y) === T.mountain) { parts.push(`montagne ${pct(D.mountain)}`); m *= D.mountain; }
    return `<br><span class="muted">Défense ×${Math.min(m, D.cap).toFixed(2)} (${parts.join(', ')} ; plafond ×${D.cap}).</span>`;
  }

  /** Refonte « Lieux » : un lieu (sorte, maître, garnison et plafond, production, défense). `last` : dernière garnison
   *  vue, pour un lieu hors de vue. */
  lieu(b: BuildingView, me: string, last: number | null): string {
    const k = CONFIG.lieux.kinds[b.kind as keyof typeof CONFIG.lieux.kinds];
    if (!k) return this.building(b, false, me);
    const owner = b.owner === me ? 'à vous' : b.owner === NEUTRAL ? 'neutre' : `de ${this.nameOf(b.owner)}`;
    const f = (v: number) => String(Math.round(v * 100) / 100).replace('.', ',');
    let s = `<b>${BUILDING_DEFS[b.kind].name}</b> ${owner}`;
    if (b.garrison >= 0) s += `<br>Garnison : <b>${b.garrison}</b> / ${b.cap ?? k.cap}`;
    else s += `<br>Garnison : <b>?</b> <span class="muted">(hors de vue${last !== null ? ` ; vue la dernière fois : ${last}` : ''})</span>`;
    if (b.owner === NEUTRAL) s += `<br>Une fois pris : +${f(k.production * (b.prodMult ?? 1))} homme/s, plafond ${k.cap}`;
    else s += `<br>Recrues : <b>+${f(b.production ?? k.production * (b.prodMult ?? 1))}/s</b>${b.garrison >= (b.cap ?? k.cap) ? ' <span class="muted">(plafond atteint : plus de recrues)</span>' : ''}`;
    const walls = rempartsMult(b);
    const parts = walls > 1 ? ` <span class="muted">(${f(k.defense)} × remparts ${f(walls)}${k.defense * walls > CONFIG.lieux.defenseCap ? `, plafond ×${f(CONFIG.lieux.defenseCap)}` : ''})</span>` : '';
    s += `<br>Défense : ×${f(b.defense ?? k.defense)}${parts} <span class="muted">· terres ×${f(b.prodMult ?? 1)}</span>`;
    const built = (b.structures ?? []).filter((x) => x);
    if (built.length) s += built.map((x) => `<br>${slotText(x)}`).join('');
    if (b.kind === 'castle' && b.engine !== undefined) s += `<br><b>Engin de siège</b> ${b.engine > 0 ? `<span class="warn">en chantier : ${b.engine} s</span>` : 'prêt à partir'}`;
    if (b.battle !== undefined) s += '<br><span class="err">⚔ En bataille : ne produit plus et ne lève pas</span>';
    if (b.waiting) s += '<br><span class="warn">Son fort est plein : il ne produit plus, sa charrette attend</span>';
    if (b.join) s += `<br>Se rallie à ${this.nameOf(b.join.to)}, maître du fort de son fief : ${Math.round(b.join.f * 100)} %${b.join.paused ? ' — arrêté, une armée d’un autre royaume y est postée' : ''}`;
    if (b.deserting) s += `<br><span class="err">Au-dessus du plafond : ${f(b.deserting)} homme/s désertent</span>`;
    return s;
  }

  /** Estimation d'une levée vers un lieu : renfort, ou force envoyée contre la défense (garnison × défense, plus ce
   *  qu'il produit pendant la marche). `garrison` : connue, ou dernière vue (null si inconnue). */
  levyLine(b: BuildingView, me: string, sent: number, sources: number, travel: number, garrison: number | null, mods: PositionMod[], engine = false): string {
    const k = CONFIG.lieux.kinds[b.kind as keyof typeof CONFIG.lieux.kinds];
    if (!k || sent < 1) return '';
    const cols = `${sources} colonne${sources > 1 ? 's' : ''}`;
    if (b.owner === me) return `<hr>Renfort : <b>+${sent}</b> hommes (${cols}, ≈ ${Math.round(travel)} s)`;
    const grow = b.owner === NEUTRAL || b.battle ? 0 : (b.production ?? k.production) * travel;
    // avec l'engin de siège : remparts abattus (défense de la sorte seule) et une part de la garnison tuée à l'arrivée
    const E = CONFIG.lieux.engine;
    const def = engine ? Math.min(CONFIG.lieux.defenseCap, k.defense) : (b.defense ?? k.defense);
    const eff = Math.round(sent * positionMult(1, mods));
    let s = `<hr>Envoi : <b>${sent}</b> hommes (${cols}, ≈ ${Math.round(travel)} s de marche)`;
    if (mods.length) s += `<br>À l’arrivée ${mods.map((q) => `${q.kind === 'ford' ? 'sur un gué' : 'en montagne'} (${modLabel(q)})`).join(', ')} : force ${eff}`;
    if (garrison === null) return s + '<br><span class="muted">Garnison inconnue : approchez-vous pour la voir.</span>';
    const g0 = Math.min(b.cap ?? k.cap, garrison + grow);
    const g = engine ? g0 - Math.floor(g0 * E.kill) : g0;
    if (engine) s += `<br>Avec l’engin : remparts abattus, ${Math.floor(g0 * E.kill)} hommes tués avant la bataille ; marche ×${String(E.slow).replace('.', ',')}, vue de tous`;
    const force = Math.round(g * def);
    s += `<br>Défense : ${Math.round(g)}${grow >= 1 ? ` (dont +${Math.round(grow)} produits en route)` : ''} × ${String(def).replace('.', ',')} = <b>${force}</b> → ${verdict(eff, force)}`;
    return s;
  }

  /** Colonne ennemie visée : interception. */
  interceptLine(t: ArmyView, sent: number, sources: number): string {
    if (sent < 1) return '';
    return `<hr>Interception : <b>${sent}</b> hommes (${sources} colonne${sources > 1 ? 's' : ''}) contre ${t.approx ? '~' : ''}${t.count} → ${verdict(sent, t.count)}<br><span class="muted">Vos colonnes lui coupent la route ; les plus grosses marchent moins vite.</span>`;
  }

  /** Colonne (refonte) : maître, effectif, état. */
  column(a: ArmyView, me: string): string {
    if (a.approx) return `<b>Colonne</b> de ${this.nameOf(a.owner)} : <b>~${a.count}</b> hommes${APPROX_LEGEND}${this.engineNote(a)}${this.banNote(a)}`;
    const state = a.battle !== undefined ? ' — en bataille' : a.sieging !== null ? ' — attend devant un lieu en bataille' : a.breach ? ' — ouvre une brèche dans un mur' : a.wallStop !== undefined ? ` — arrêtée au pied d’un mur : brèche de ${a.wallStop} hommes, trop pour elle` : '';
    const sup = a.supply !== undefined ? " — renfort en route vers une armée" : "";
    return `<b>Colonne</b> ${a.owner === me ? "à vous" : `de ${this.nameOf(a.owner)}`} : <b>${a.count}</b> hommes${sup}${state}${this.engineNote(a)}${this.banNote(a)}`;
  }

  /** Colonne du ban : ce qu'elle est, quand elle se disperse. */
  private banNote(a: ArmyView): string {
    if (!a.ban) return '';
    return `<br><span class="warn">⚑ Ban</span> <span class="muted">: vu de tous ; il ne sert qu’à attaquer et se disperse dans ${a.ban.left} s (${CONFIG.lieux.ban.afterArrival} s après son arrivée au plus). S’il prend le lieu, ses survivants y restent.</span>`;
  }

  /** Une colonne qui emmène un engin de siège : ce qu'il fera, et pourquoi tout le monde la voit. */
  private engineNote(a: ArmyView): string {
    if (!a.engine) return '';
    const E = CONFIG.lieux.engine;
    return `<br><span class="err">Engin de siège</span> <span class="muted">: vu de tous, marche ×${String(E.slow).replace('.', ',')} ; à l’arrivée, il abat les remparts et tue ${Math.round(E.kill * 100)} % de la garnison. Détruit si sa colonne périt : interceptez-la.</span>`;
  }

  army(a: ArmyView, me: string): string {
    const state = a.sieging !== null ? ' — assiège' : a.holding ? ' — à l’arrêt' : '';
    if (a.approx) return `<b>Armée</b> de ${this.nameOf(a.owner)} : <b>~${a.count}</b> soldats${APPROX_LEGEND}`;
    return `<b>Armée</b> ${a.owner === me ? 'à vous' : `de ${this.nameOf(a.owner)}`} : <b>${a.count}</b> soldats${state}`;
  }

  terrainAt(x: number, y: number, fertility: boolean): string {
    const t = typeAt(this.terrain, x, y);
    let s = `${TERRAIN_NAMES[t]}${TERRAIN_HINTS[t] ? ` <span class="muted">— ${TERRAIN_HINTS[t]}</span>` : ''}`;
    if (fertility) s += `<br>Fertilité des sols ici : ×${fertilityAt(this.terrain, x, y).toFixed(2)} <span class="muted">(touche F : calque)</span>`;
    return s;
  }

  /** Grande armée en marche, signalée hors de vue (flèche). */
  march(m: { owner: string; count: number }): string {
    return `<b>Grande armée en marche</b> de ${this.nameOf(m.owner)} : <b>~${m.count}</b> soldats<br><span class="muted">Toute grosse armée qui part attaquer est annoncée à tous ; la flèche montre sa destination.</span>${APPROX_LEGEND}`;
  }

  resource(kind: ResourceKind): string {
    const R = CONFIG.resources;
    const txt = {
      gold: `<b>Filon d’or</b> : posez un champ dessus (dans votre zone) : +${R.gold.yield} or/s, gros convois à protéger`,
      fish: `<b>Pêcherie</b> : posez un champ dessus (dans votre zone) : +${R.fish.income} or/s en continu, sans convoi`,
    };
    return txt[kind] + '<br><span class="muted">Ressource unique, disputée</span>';
  }
}
