// Infobulle au survol : bâtiment, armée, terrain, aperçu de rendement d'un champ.
import {
  BUILDING_DEFS, CONFIG, NEUTRAL, T, TOWN_DEFS, approxGarrison, TERRAIN_NAMES, fertilityAt, positionMods, positionMult, siegeDuration, siegeFullArmy, siegeSeconds, typeAt, type ArmyView, type BuildingView, type PositionMod, type ResourceKind, type Terrain,
} from '@tdr/shared';
import { modLabel } from './dom';

const pct = (m: number) => `+${Math.round((m - 1) * 100)} %`;
/** Verdict d'une attaque : force effective contre force effective. */
const verdict = (eff: number, def: number) => (eff >= def * 1.3 ? '<span class="ok">favorable</span>' : eff > def ? '<span class="warn">risquée</span>' : '<span class="err">perdue d’avance</span>');
const TERRAIN_HINTS = ['', 'ralentit, cache les armées', `lente, ${pct(CONFIG.defense.mountain)} en défense`, 'infranchissable', 'franchissable aux gués', `passage de la rivière ; on s’y bat moins bien (×${String(CONFIG.battle.fordMult).replace('.', ',')})`, 'infranchissable'];

/** Légende du « ~ » (effectifs arrondis). */
const APPROX_LEGEND = '<br><span class="muted"><b>~</b> = effectif arrondi (~20, ~50, ~100…) : l’armée est hors de votre vision, repérée de loin. Approchez une armée, une tour ou un bâtiment pour voir le chiffre exact.</span>';

export class Tooltip {
  private root = document.getElementById('tooltip')!;

  constructor(private terrain: Terrain, private nameOf: (p: string) => string) {}

  hide() { this.root.classList.add('hidden'); }

  show(sx: number, sy: number, html: string) {
    this.root.innerHTML = html;
    this.root.classList.remove('hidden');
    this.root.style.left = `${sx + 16}px`;
    this.root.style.top = `${sy + 16}px`;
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
    if (b.kind === 'tower') {
      const tw = CONFIG.tower;
      s += `<br>Tour de guet : vision ${CONFIG.buildings.tower.vision} u · alerte quand une troupe ennemie passe<br>Ralentit les ennemis à ${tw.slowRange} u (−${Math.round((1 - tw.slow) * 100)} %, non cumulable)<br><span class="muted">Presque aucune défense : ${tw.damage} soldat toutes les ${tw.shotEvery} s, jamais sous ${tw.spare} hommes</span>`;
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
