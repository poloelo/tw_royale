// Alertes regroupées : les alertes de même nature arrivées à moins de `siege.alertGroupSeconds` s d'intervalle
// donnent un seul message (« ⚠ 3 villages assiégés par Lancelot, Urraca »), mis à jour à chaque nouvelle alerte.
// Un siège mené par une toute petite armée donne une alerte discrète.
import { BUILDING_DEFS, CONFIG, type BuildingKind } from '@tdr/shared';
import type { Toasts } from './toasts';

export interface AlertItem { kind: BuildingKind; by: string; x: number; y: number; id?: number; count?: number }
type Group = 'siege' | 'smallSiege' | 'raid' | 'assault';

const plural = (n: number, kind: BuildingKind) => {
  const name = BUILDING_DEFS[kind].name.toLowerCase();
  if (n === 1) return kind === 'castle' ? 'ton château' : kind === 'village' ? 'ton village' : kind === 'ville' ? 'ta ville' : `ton ${name}`;
  return `${n} ${name}${name.endsWith('s') || name.endsWith('x') ? '' : 's'}`;
};

export class Alerts {
  private groups = new Map<Group, { at: number; items: AlertItem[] }>();

  constructor(private toasts: Toasts, private nameOf: (p: string) => string, private goTo: (x: number, y: number, id?: number) => void,
    private blason: (p: string) => string = () => '', private openLord: (p: string) => void = () => {}) {}

  siege(item: AlertItem) {
    this.push((item.count ?? Infinity) < CONFIG.siege.smallAlert ? 'smallSiege' : 'siege', item);
  }

  raid(item: AlertItem) { this.push('raid', item); }

  /** Refonte « Lieux » : une colonne ennemie attaque un de mes lieux. */
  assault(item: AlertItem) { this.push('assault', item); }

  private push(group: Group, item: AlertItem) {
    const now = performance.now();
    let g = this.groups.get(group);
    if (!g || now - g.at > CONFIG.siege.alertGroupSeconds * 1000) g = { at: now, items: [] };
    g.at = now;
    // une même cible ne compte qu'une fois (alerte répétée du même siège)
    g.items = g.items.filter((o) => !(o.id !== undefined && o.id === item.id) && !(o.x === item.x && o.y === item.y));
    g.items.push(item);
    this.groups.set(group, g);
    const items = g.items;
    const byKind = new Map<BuildingKind, number>();
    for (const o of items) byKind.set(o.kind, (byKind.get(o.kind) ?? 0) + 1);
    const what = [...byKind].sort((a, b) => (a[0] === 'castle' ? -1 : b[0] === 'castle' ? 1 : b[1] - a[1])).map(([k, n]) => plural(n, k)).join(' et ');
    const many = items.length > 1;
    const who = [...new Set(items.map((o) => this.nameOf(o.by)))].slice(0, 3).join(', ');
    const last = item;
    const go = () => this.goTo(last.x, last.y, last.id);
    // château assiégé : rappel du blocage (plus aucune armée n'en sort)
    const castles = byKind.get('castle') ?? 0;
    const locked = CONFIG.siege.blocksSending && castles > 0
      ? ` — ${castles > 1 ? 'ces châteaux ne peuvent' : many ? 'le château ne peut' : 'il ne peut'} plus faire sortir d’armée : défends avec tes armées dehors ou un autre château`
      : '';
    if (group === 'assault') {
      const n = items.reduce((s, o) => s + (o.count ?? 0), 0);
      const fem = items.length === 1 && last.kind === 'ville';
      // passage UI : annonce avec le blason de l'attaquant, « Y aller » et « Sa fiche »
      const by = last.by;
      const lieu = cap(what.replace(/\bton\b/, 'votre').replace(/\bta\b/, 'votre'));
      this.toasts.rich(`${this.blason(by)}⚔ <b>${who}</b> : ${lieu} ${many ? 'sont attaqués' : fem ? 'est attaquée' : 'est attaqué'} (${n} homme${n > 1 ? 's' : ''})`, 'error war', 7000,
        [{ label: 'Y aller', fn: go, tip: 'Centrer la carte sur le lieu attaqué' }, { label: 'Sa fiche', fn: () => this.openLord(by), tip: 'Ouvrir la fiche de l’attaquant' }], 'alert-assault');
    } else if (group === 'siege') {
      this.toasts.show(`⚠ ${cap(what)} ${many ? 'sont assiégés' : 'est assiégé'} par ${who}${locked} — cliquer pour y aller`, 'error big', 6000, go, 'alert-siege');
    } else if (group === 'smallSiege') {
      const n = items.reduce((s, o) => s + (o.count ?? 0), 0);
      this.toasts.show(`Petite troupe (${n} soldat${n > 1 ? 's' : ''}) sur ${what} — siège lent${locked}`, castles > 0 && locked ? 'error' : 'quiet', 3500, go, 'alert-small');
    } else {
      this.toasts.show(`⚠ ${items.length > 1 ? `${items.length} pillages de champs` : 'Tes champs sont pillés'} par ${who} — cliquer pour y aller`, 'error', 5000, go, 'alert-raid');
    }
  }
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
