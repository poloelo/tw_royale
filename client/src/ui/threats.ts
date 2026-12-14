// Menaces sur mes lieux (affichage seulement, aucune règle ne change). La vue ne donne pas la cible des colonnes
// ennemies : on ne se sert que de ce qu'un joueur voit, leur position et leur cap. Une colonne ennemie vue menace un de
// mes lieux si elle l'attaque, si elle marche vers lui et l'atteint bientôt à son allure, ou si, arrêtée, elle est tout
// près (`CONFIG.lieux.threat`). Chaque colonne ne menace qu'un lieu : le premier sur sa route. Rien pendant la trêve,
// ni sur un château pendant la trêve des châteaux.
import { CONFIG, isLieuKind, NEUTRAL, type ArmyView, type BuildingView, type EntityId, type PlayerId, type WorldView } from '@tdr/shared';

export interface Threat {
  lieu: EntityId;
  /** Hommes ennemis qui le menacent (chiffres vus, arrondis s'ils sont vus de loin). */
  men: number;
  /** Secondes avant l'arrivée de la plus proche ; 0 : on l'attaque ; null : colonne arrêtée tout près. */
  eta: number | null;
  /** Plus d'hommes que la garnison connue × sa défense. */
  strong: boolean;
}

interface Sample { tick: number; x: number; y: number }

/** Vitesse vue des colonnes, mesurée sur les derniers états reçus. */
export class Headings {
  private seen = new Map<EntityId, Sample[]>();
  private lastTick = -Infinity;

  update(view: WorldView) {
    if (view.tick === this.lastTick) return;
    this.lastTick = view.tick;
    const keep = CONFIG.lieux.threat.headingSeconds * CONFIG.tickRate;
    const alive = new Set<EntityId>();
    for (const a of view.armies) {
      alive.add(a.id);
      const list = this.seen.get(a.id) ?? [];
      list.push({ tick: view.tick, x: a.x, y: a.y });
      while (list.length > 2 && view.tick - list[1].tick >= keep) list.shift();
      this.seen.set(a.id, list);
    }
    for (const id of this.seen.keys()) if (!alive.has(id)) this.seen.delete(id);
  }

  /** Vitesse (u/s) d'une colonne, ou null si on ne l'a pas vue assez longtemps. */
  velocity(id: EntityId): { vx: number; vy: number } | null {
    const list = this.seen.get(id);
    if (!list || list.length < 2) return null;
    const a = list[0], b = list[list.length - 1], dt = (b.tick - a.tick) / CONFIG.tickRate;
    return dt > 0 ? { vx: (b.x - a.x) / dt, vy: (b.y - a.y) / dt } : null;
  }
}

/** Menaces sur les lieux de `me`, par lieu. `foe` : peut m'attaquer (ni moi, ni allié, ni pacte). */
export function threatsOn(view: WorldView, me: PlayerId, headings: Pick<Headings, 'velocity'>, foe: (p: PlayerId) => boolean): Map<EntityId, Threat> {
  const T = CONFIG.lieux.threat;
  const cos = Math.cos((T.coneDeg * Math.PI) / 180);
  const out = new Map<EntityId, Threat>();
  // trêve : personne ne peut attaquer mes lieux ; trêve des châteaux : mes châteaux sont à l'abri
  if (view.truce > 0) return out;
  const mine = view.buildings.filter((b) => b.owner === me && isLieuKind(b.kind) && !(b.kind === 'castle' && (view.castleTruce ?? 0) > 0));
  const add = (b: BuildingView, a: ArmyView, eta: number | null) => {
    const t = out.get(b.id) ?? { lieu: b.id, men: 0, eta: null, strong: false };
    t.men += a.count;
    if (eta !== null && (t.eta === null || eta < t.eta)) t.eta = eta;
    out.set(b.id, t);
  };
  for (const a of view.armies) {
    if (a.owner === NEUTRAL || !foe(a.owner)) continue;
    // elle attaque un de mes lieux, ou attend devant lui
    const at = mine.find((b) => a.sieging === b.id || (b.battle !== undefined && a.battle === b.battle));
    if (at) { add(at, a, 0); continue; }
    const v = headings.velocity(a.id), speed = v ? Math.hypot(v.vx, v.vy) : 0;
    if (v && speed >= T.minSpeed && a.battle === undefined) {
      // en marche : le premier de mes lieux devant elle, à `seconds` s au plus
      let best: BuildingView | null = null, bestAlong = Infinity;
      for (const b of mine) {
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
        const along = (dx * v.vx + dy * v.vy) / speed;
        if (along <= 0 || along / speed > T.seconds) continue;
        const side = Math.abs(dx * v.vy - dy * v.vx) / speed;
        if (along < d * cos && side > b.r + a.r) continue;
        if (along < bestAlong) { bestAlong = along; best = b; }
      }
      if (best) add(best, a, Math.round(bestAlong / speed));
      continue;
    }
    // arrêtée (ou pas encore vue bouger) : tout près d'un de mes lieux
    let best: BuildingView | null = null, bd = T.near;
    for (const b of mine) {
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      if (d <= bd) { bd = d; best = b; }
    }
    if (best) add(best, a, null);
  }
  for (const b of mine) {
    const t = out.get(b.id);
    if (t && b.garrison >= 0) t.strong = t.men > b.garrison * (b.defense ?? 1);
  }
  return out;
}

/** Texte de l'étiquette sur la carte : « ⚔ 74 » (attaqué), « ⚠ 74 · 12 s » (en marche vers lui), « ⚠ 74 » (tout près). */
export const threatLabel = (t: Threat) => (t.eta === 0 ? `⚔ ${t.men}` : t.eta !== null ? `⚠ ${t.men} · ${t.eta} s` : `⚠ ${t.men}`);

/** Ligne de l'infobulle d'un de mes lieux : menacé, ou hors de danger (à ce qu'on voit). */
export function threatLine(t: Threat | undefined): string {
  if (!t) return '<span class="muted">Aucune colonne ennemie en vue ne marche vers lui : vous pouvez le vider.</span>';
  const what = t.eta === 0 ? `${t.men} ennemis l’attaquent` : t.eta !== null ? `${t.men} ennemis marchent vers lui (≈ ${t.eta} s)` : `${t.men} ennemis arrêtés tout près`;
  return `<span class="${t.strong ? 'err' : 'warn'}">${t.eta === 0 ? '⚔' : '⚠'} ${what}${t.strong ? ' : plus que sa défense' : ''}.</span>`;
}
