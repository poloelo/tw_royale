// Infobulle au survol : bâtiment, armée, terrain, aperçu de rendement d'un champ.
import {
  BUILDING_DEFS, CONFIG, NEUTRAL, TERRAIN_NAMES, fieldWaterBonusAt, typeAt, type ArmyView, type BuildingView, type Terrain,
} from '@tdr/shared';

const TERRAIN_HINTS = ['', 'ralentit, cache les armées', 'lente, +30 % en défense', 'infranchissable', 'franchissable aux gués', 'passage de la rivière', 'infranchissable'];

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

  building(b: BuildingView, ghost: boolean, me: string): string {
    const owner = b.owner === me ? 'à vous' : b.owner === NEUTRAL ? '(neutre)' : `de ${this.nameOf(b.owner)}`;
    let s = `<b>${BUILDING_DEFS[b.kind].name}</b> ${owner}${ghost ? ' <i>(vu plus tôt)</i>' : ''}`;
    if (b.stale) s += `<br><span class="muted">Hors de vue : garnison et PV inconnus${b.garrison >= 0 ? ` (garnison vue : ${b.garrison})` : ''}</span>`;
    else {
      s += `<br>PV ${b.hp} / ${b.maxHp}`;
      if (['castle', 'village', 'camp', 'hamlet', 'mine', 'city'].includes(b.kind)) s += `<br>Garnison : ${b.garrison}`;
    }
    if (b.owner === NEUTRAL) s += `<br><span class="muted">${BUILDING_DEFS[b.kind].description}</span>`;
    if (b.kind === 'field' && b.growth < 1) s += `<br>Pousse : ${Math.round(b.growth * 100)} %`;
    if (b.kind === 'field' && b.income) s += `<br>+${b.income} or/s`;
    if (b.kind === 'tower') s += `<br>Portée ${CONFIG.tower.range}, tire ${CONFIG.tower.dps} soldats/s`;
    if (b.kind === 'wall' && b.gate) s += '<br>Porte';
    return s;
  }

  army(a: ArmyView, me: string): string {
    const state = a.sieging !== null ? ' — assiège' : a.holding ? ' — à l’arrêt' : '';
    if (a.approx) return `<b>Armée</b> de ${this.nameOf(a.owner)} : <b>~${a.count}</b> soldats <span class="muted">(vue de loin, effectif approximatif)</span>`;
    return `<b>Armée</b> ${a.owner === me ? 'à vous' : `de ${this.nameOf(a.owner)}`} : <b>${a.count}</b> soldats${state}`;
  }

  terrainAt(x: number, y: number, fieldPreview: boolean): string {
    const t = typeAt(this.terrain, x, y);
    let s = `${TERRAIN_NAMES[t]}${TERRAIN_HINTS[t] ? ` <span class="muted">— ${TERRAIN_HINTS[t]}</span>` : ''}`;
    if (fieldPreview) {
      const bonus = fieldWaterBonusAt({ terrain: this.terrain }, x, y);
      s += `<br>Champ ici : <b>+${(CONFIG.economy.fieldIncome * (1 + bonus)).toFixed(2)} or/s</b>${bonus > 0 ? ` (eau +${Math.round(bonus * 100)} %)` : ''}`;
    }
    return s;
  }
}
