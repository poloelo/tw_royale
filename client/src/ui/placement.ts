// Placement (jouabilité, point 1) : bandeau en haut (consigne, temps restant, mon choix) et fiche de l'emplacement
// survolé (qui l'a pris, fertilité, lieux autour, eau et gué). Le rendu des écus est dans worldRenderer (drawSpots).
import { CONFIG, fertilityFactor, type PlayerId, type SpotView, type WorldView } from '@tdr/shared';
import { el } from './dom';

const n2 = (v: number) => v.toFixed(2).replace('.', ',');
const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

export class PlacementUi {
  private bar = el('div', 'placement hidden');
  private card = el('div', 'spotcard hidden');

  constructor(private nameOf: (p: PlayerId) => string, private blasonOf: (p: PlayerId) => string) {
    document.body.append(this.bar, this.card);
  }

  /** Bandeau du placement ; caché ensuite. */
  update(view: WorldView, me: PlayerId) {
    if (view.phase !== 'placement') { this.bar.classList.add('hidden'); this.card.classList.add('hidden'); return; }
    const left = Math.ceil(view.placementLeft / CONFIG.tickRate);
    const mine = view.spots.findIndex((s) => s.by === me);
    const free = view.spots.filter((s) => s.by === null).length;
    const choice = view.spectator ? 'Les seigneurs choisissent leur château'
      : mine >= 0 ? '<b>Votre château est choisi.</b> Cliquez sur un autre écu vide pour changer d’avis.'
      : 'Cliquez sur un <b>écu vide</b> pour y bâtir votre château. Sans choix, vous recevrez le meilleur qui reste.';
    const html = `<div class="ttl">Choisissez votre château <span class="clock">0:${String(left).padStart(2, '0')}</span></div>`
      + `<div class="sub">${choice}</div><div class="sub dim">${plural(free, 'emplacement libre', 'emplacements libres')} · trêve de ${CONFIG.lieux.truce} s ensuite</div>`;
    if (this.bar.innerHTML !== html) this.bar.innerHTML = html;
    this.bar.classList.remove('hidden');
  }

  /** Fiche de l'emplacement survolé, près de la souris (null : cachée). */
  hover(spot: SpotView | null, me: PlayerId, screen: { x: number; y: number } | null) {
    if (!spot || !screen) { this.card.classList.add('hidden'); return; }
    const P = CONFIG.lieux.placement, L = spot.lieux;
    const who = spot.by === null ? '<b>Emplacement libre</b>'
      : spot.by === me ? '<b>Votre château</b>'
      : `${this.blasonOf(spot.by)} <b>Pris par ${this.nameOf(spot.by)}</b>`;
    const around = [L.village && plural(L.village, 'village', 'villages'), L.bourg && plural(L.bourg, 'bourg', 'bourgs'), L.ville && plural(L.ville, 'ville', 'villes')].filter(Boolean).join(', ') || 'aucun lieu';
    const far = (d: number) => (d >= P.infoReach ? `plus de ${P.infoReach} u` : `${d} u`);
    const html = `<div>${who}</div>`
      + `<div>Fertilité : recrues ×${n2(fertilityFactor(spot.fertility))}</div>`
      + `<div>À moins de ${P.near} u : ${around}</div>`
      + `<div>Eau à ${far(spot.water)} · gué à ${far(spot.ford)}</div>`
      + (spot.by === null ? '<div class="dim">Clic : choisir cet emplacement</div>' : '');
    if (this.card.innerHTML !== html) this.card.innerHTML = html;
    this.card.style.left = `${screen.x + 18}px`;
    this.card.style.top = `${screen.y + 18}px`;
    this.card.classList.remove('hidden');
  }
}
