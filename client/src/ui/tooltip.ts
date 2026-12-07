// Infobulle au survol : bâtiment, armée, terrain, aperçu de rendement d'un champ.
import {
  BUILDING_DEFS, CONFIG, NEUTRAL, T, TERRAIN_NAMES, fertilityAt, typeAt, type ArmyView, type BuildingView, type ResourceKind, type Terrain,
} from '@tdr/shared';

const pct = (m: number) => `+${Math.round((m - 1) * 100)} %`;
const TERRAIN_HINTS = ['', 'ralentit, cache les armées', `lente, ${pct(CONFIG.defense.mountain)} en défense`, 'infranchissable', 'franchissable aux gués', 'passage de la rivière', 'infranchissable'];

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
  building(b: BuildingView, ghost: boolean, me: string, broke = false, reserve = 0): string {
    const owner = b.owner === me ? 'à vous' : b.owner === NEUTRAL ? '(neutre)' : `de ${this.nameOf(b.owner)}`;
    let s = `<b>${BUILDING_DEFS[b.kind].name}</b> ${owner}${ghost ? ' <i>(vu plus tôt)</i>' : ''}`;
    if (b.stale) s += `<br><span class="muted">Hors de vue : garnison et PV inconnus${b.garrison >= 0 ? ` (garnison vue : ${b.garrison})` : ''}</span>`;
    else {
      s += `<br>PV ${b.hp} / ${b.maxHp}`;
      if (['castle', 'village', 'camp', 'site'].includes(b.kind)) s += `<br>Garnison : ${b.garrison}`;
    }
    if (b.owner === me && b.leviable !== undefined && !b.stale) {
      s += b.levy ? `<br><b>Levée en cours</b> : ${b.levy.total - b.levy.left} / ${b.levy.total}`
        : `<br>Levée possible : <b>${b.leviable}</b> hommes <span class="muted">(réserve du royaume : ${reserve})</span>`;
    }
    s += this.defenseLine(b);
    if (b.pasture) s += `<br><span class="ok">🐑 Pâturage : +${b.pasture} % de production de soldats</span>`;
    if (broke && b.owner === me && (b.kind === 'castle' || b.kind === 'village')) s += '<br><span class="err">Caisse vide : production de soldats arrêtée</span>';
    if (b.owner === NEUTRAL) s += `<br><span class="muted">${BUILDING_DEFS[b.kind].description}</span>`;
    if (b.kind === 'field' && b.growth < 1) s += `<br>Pousse : ${Math.round(b.growth * 100)} %`;
    if (b.kind === 'field') {
      const R = CONFIG.resources;
      if (b.resource === 'gold') s += `<br><b>Filon d’or</b> : +${R.gold.yield} or/s de minerai`;
      else if (b.resource === 'fish') s += `<br><b>Pêcherie</b> : +${R.fish.income} or/s en continu`;
      else if (b.resource === 'pasture') s += `<br><b>Pâturage</b> : +${Math.round(R.pasture.production * 100)} % de production de soldats pour votre château ou village le plus proche`;
      else if (b.fertility !== undefined) s += `<br>Fertilité du sol ×${b.fertility}`;
      if (b.income) s += ` · +${b.income} or/s de grain`;
      if (b.grain !== undefined && b.resource !== 'fish' && b.resource !== 'pasture') s += `<br>Grain stocké : ${b.grain} or <span class="muted">(un convoi part à ${CONFIG.carts.capacity * (b.resource === 'gold' ? R.gold.cartLoad : 1)})</span>`;
      if (b.supplied === false) s += '<br><span class="err">Hors de votre zone : ne produit plus</span>';
    }
    if (b.kind === 'tower') {
      const tw = CONFIG.tower;
      s += `<br>Vision ${CONFIG.buildings.tower.vision} · alerte quand une troupe ennemie passe<br>Tir : ${tw.damage} soldat toutes les ${tw.shotEvery} s, portée ${tw.range}, ignore les groupes de moins de ${tw.minTarget}`;
    }
    if (b.kind === 'market') s += '<br><span class="muted">Sélectionnez-le pour tracer une route commerciale</span>';
    return s;
  }

  /** Bonus défensif de base d'une garnison (bâtiment), 0 s'il n'en a pas. */
  private defenseBase(b: BuildingView): number {
    const N = CONFIG.neutrals;
    if (b.owner === NEUTRAL && ['camp', 'site'].includes(b.kind)) return N.defense;
    if (b.kind === 'castle') return CONFIG.castle.defense[b.level];
    if (b.kind === 'village') return CONFIG.village.defense;
    if (b.kind === 'site') return b.level > 0 ? N.richSite.defense : N.site.defense;
    return 0;
  }

  /** Bonus défensif complet (base, montagne, plafond ; sans mur). */
  defenseMult(b: BuildingView): number {
    const D = CONFIG.defense;
    let m = this.defenseBase(b);
    if (!m) return 0;
    if (typeAt(this.terrain, b.x, b.y) === T.mountain) m *= D.mountain;
    return Math.min(m, D.cap);
  }

  /** Force d'une cible face à une armée sélectionnée : défense ≈ garnison × bonus, et verdict. */
  attackLine(b: BuildingView, force: number, mine: boolean): string {
    const m = this.defenseMult(b);
    if (!m || b.garrison < 0) return b.stale ? '<br><span class="muted">Garnison inconnue hors de vue : impossible d’estimer la défense.</span>' : '';
    const def = Math.round(b.garrison * m);
    if (force < CONFIG.army.minAttack) return `<hr><span class="err">${force} soldats : il en faut au moins ${CONFIG.army.minAttack} pour attaquer.</span>`;
    const v = force >= def * 1.3 ? '<span class="ok">favorable</span>' : force > def ? '<span class="warn">risquée</span>' : '<span class="err">perdue d’avance</span>';
    return `<hr><b>Défense ≈ ${def}</b> (garnison ${b.garrison} × bonus ${m.toFixed(2).replace('.', ',')}) → ${v}`
      + `<br><span class="muted">${mine ? 'Votre armée' : 'Envoi'} : ${force} soldats. La garnison grossit pendant la marche ; les engins de siège annulent peu à peu le bonus.</span>`;
  }

  /** Bonus défensif d'une garnison : base du bâtiment, terrain, mur (affichés pour comprendre un siège). */
  private defenseLine(b: BuildingView): string {
    const D = CONFIG.defense;
    const base = this.defenseBase(b);
    if (!base) return '';
    const parts = [`base ×${base}`];
    let m = base;
    if (typeAt(this.terrain, b.x, b.y) === T.mountain) { parts.push(`montagne ${pct(D.mountain)}`); m *= D.mountain; }
    return `<br><span class="muted">Défense ×${Math.min(m, D.cap).toFixed(2)} (${parts.join(', ')} ; derrière un mur allié ${pct(D.behindWall)} ; plafond ×${D.cap}). Les engins de siège l’annulent peu à peu.</span>`;
  }

  army(a: ArmyView, me: string): string {
    const state = a.sieging !== null ? ` — assiège${a.assault ? ` (engins de siège : ${Math.round(a.assault * 100)} %)` : ' (engins en préparation)'}` : a.holding ? ' — à l’arrêt' : '';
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

  /** Risque d'incendie d'un groupe de champs reliés par la propagation du feu. */
  fireRisk(group: number, immune: boolean): string {
    if (immune) return '<br><span class="muted">Risque d’incendie : nul</span>';
    const word = group <= 1 ? '<span class="ok">faible</span>' : group <= 3 ? '<span class="warn">moyen</span>' : '<span class="err">élevé</span>';
    return `<br>Risque d’incendie : ${word}${group > 1 ? ` — un champ pillé prend feu et le feu gagnerait ${group} champs voisins en quelques secondes` : ' (champ isolé)'}`;
  }

  resource(kind: ResourceKind): string {
    const R = CONFIG.resources;
    const txt = {
      gold: `<b>Filon d’or</b> : posez un champ dessus (dans votre zone) : +${R.gold.yield} or/s, gros convois à protéger`,
      fish: `<b>Pêcherie</b> : posez un champ dessus (dans votre zone) : +${R.fish.income} or/s en continu, sans convoi`,
      pasture: `<b>Pâturage</b> : posez un champ dessus (dans votre zone) : +${Math.round(R.pasture.production * 100)} % de production de soldats pour votre château ou village le plus proche`,
    };
    return txt[kind] + '<br><span class="muted">Ressource unique, disputée</span>';
  }
}
