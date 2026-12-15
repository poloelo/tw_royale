// Flèches des forts et des châteaux (rework « routes et régiments », étape 2 ; docs/rework-routes.md §4 et
// docs/prototypes/routes.html). Un fort ou un château d'un royaume, avec une garnison, tire sur les hommes des armées
// ennemies à portée : min(`max`, `base` + garnison / `perMen`) flèches par seconde, chacune sur un homme tiré au sort
// parmi ceux à portée. Une flèche vole `flight` s et tue l'homme si elle touche (`hit`). Pas pendant la trêve, ni sur un
// royaume en paix ; les forts neutres ne tirent pas.
import { CONFIG } from '../config';
import { NEUTRAL } from '../types';
import { creditKills, setCount } from './armies';
import { truceLeft } from './endgame';
import { bodyLength, bodyLine, onRoads } from './roadMove';
import { allied, type Army, type World } from './state';
import { atPeace } from './treaties';

/** Points du corps d'une armée, un par rang (tête comprise), avec le nombre d'hommes de chaque rang. */
function rows(a: Army): { x: number; y: number; men: number }[] {
  const line = bodyLine(a), gap = CONFIG.routes.body.rowGap;
  const n = Math.max(1, Math.round(bodyLength(a.count) / gap));
  const men = a.count / n, out: { x: number; y: number; men: number }[] = [];
  let i = 1, acc = 0, px = line[0].x, py = line[0].y;
  out.push({ x: px, y: py, men });
  for (let r = 1; r < n && i < line.length; r++) {
    let want = gap;
    while (i < line.length) {
      const d = Math.hypot(line[i].x - px, line[i].y - py);
      if (acc + d >= want) { const u = (want - acc) / d; px += (line[i].x - px) * u; py += (line[i].y - py) * u; acc = 0; break; }
      acc += d; px = line[i].x; py = line[i].y; i++;
    }
    if (i >= line.length) break;
    out.push({ x: px, y: py, men });
    want = gap;
  }
  return out;
}

export function stepArrows(world: World, dt: number) {
  if (!onRoads(world)) return;
  const A = CONFIG.routes.combat.arrows;
  // les flèches qui tombent
  if (world.arrows.length) {
    world.arrows = world.arrows.filter((ar) => {
      if (world.tick < ar.land) return true;
      const a = world.armies.get(ar.army);
      if (ar.hit && a && !a.dead && a.count > 0) {
        setCount(a, a.count - 1);
        creditKills(world, ar.owner, 1);
        world.stats.arrowKills = (world.stats.arrowKills ?? 0) + 1;
      }
      return false;
    });
  }
  if (truceLeft(world) > 0) return;
  const flight = Math.max(1, Math.round(A.flight * CONFIG.tickRate));
  for (const b of world.buildings.values()) {
    const range = A.range[b.kind as keyof typeof A.range];
    if (range === undefined || b.owner === NEUTRAL || b.garrison < 1) continue;
    const targets: { a: Army; x: number; y: number; men: number }[] = [];
    let total = 0;
    for (const a of world.armies.values()) {
      if (a.dead || a.count < 1 || allied(world, a.owner, b.owner) || atPeace(world, a.owner, b.owner)) continue;
      if (Math.hypot(a.x - b.x, a.y - b.y) > range + bodyLength(a.count)) continue;
      for (const r of rows(a)) {
        if (Math.hypot(r.x - b.x, r.y - b.y) > range) continue;
        targets.push({ a, x: r.x, y: r.y, men: r.men });
        total += r.men;
      }
    }
    if (!targets.length) { b.shotAcc = 0; continue; }
    b.shotAcc += Math.min(A.max, A.base + b.garrison / A.perMen) * dt;
    while (b.shotAcc >= 1) {
      b.shotAcc -= 1;
      let pick = world.rng.next() * total, t = targets[0];
      for (const q of targets) { pick -= q.men; if (pick <= 0) { t = q; break; } }
      world.arrows.push({ from: b.id, owner: b.owner, army: t.a.id, x0: b.x, y0: b.y, dx: t.x - t.a.x, dy: t.y - t.a.y, shot: world.tick, land: world.tick + flight, hit: world.rng.chance(A.hit) });
      world.stats.arrowsShot = (world.stats.arrowsShot ?? 0) + 1;
    }
  }
}
