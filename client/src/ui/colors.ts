// Couleurs affichées : chaque seigneur a sa teinte ; ses vassaux en sont des nuances (plus claires, plus sombres),
// pour qu'un royaume se lise d'une seule couleur.
import type { PlayerId, PlayerView } from '@tdr/shared';
import { darken, lighten } from '../render/shapes';

const SHADES: ((c: number) => number)[] = [(c) => lighten(c, 0.42), (c) => darken(c, 0.62), (c) => lighten(c, 0.65), (c) => darken(c, 0.45), (c) => lighten(c, 0.25), (c) => darken(c, 0.78)];

/** Couleur affichée de chaque joueur (vassaux en nuance de leur seigneur). */
export function displayColors(players: readonly PlayerView[]): Map<PlayerId, number> {
  const byId = new Map(players.map((p) => [p.id, p]));
  const out = new Map<PlayerId, number>();
  for (const p of players) out.set(p.id, p.color);
  const vassals = new Map<PlayerId, PlayerView[]>();
  for (const p of players) {
    if (!p.alive || !p.overlord || !byId.get(p.overlord)?.alive) continue;
    (vassals.get(p.overlord) ?? vassals.set(p.overlord, []).get(p.overlord)!).push(p);
  }
  for (const [lord, vs] of vassals) {
    const base = byId.get(lord)!.color;
    vs.sort((a, b) => (a.id < b.id ? -1 : 1)).forEach((v, i) => out.set(v.id, SHADES[i % SHADES.length](base)));
  }
  return out;
}
