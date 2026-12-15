// Charrettes de recrues et ponts brûlés (rework « routes et régiments », étape 3 ; docs/rework-routes.md §1, §4, §5).
// - Un village possédé amasse ses recrues (`Building.cartLoad`) et les envoie toutes les `routes.carts.every` s, en une
//   charrette, au fort ou au château de son seigneur le plus proche par la route (`Building.seat`). Arrivée chez son
//   maître, elle verse ses recrues dans la garnison ; sinon elle repart vers le fief actuel de son village, ou se perd.
// - Une armée ennemie (ni alliée, ni en paix, après la trêve) dont le corps passe sur la charrette la pille et garde
//   ses recrues.
// - Un pont brûlé (commande `burnBridge`, dans sa vision) est fermé `routes.bridges.burn` s : armées et charrettes dont
//   la route y passait la recalculent (`world.blockVersion`), et de nouveau quand il se rouvre.
import { CONFIG } from '../config';
import { NEUTRAL, type PlayerId } from '../types';
import type { RoadNet } from '../world/roadNet';
import { setCount } from './armies';
import { truceLeft } from './endgame';
import { lieuCap } from './lieux';
import { bodyHalfWidth, bodyLength, bodyLine, distToLine, onRoads, roadPath, type Leg } from './roadMove';
import { SpatialHash } from './spatial';
import { allied, type Army, type Building, type Wagon, type World } from './state';
import { atPeace } from './treaties';
import { computeVision } from './visibility';

const ticks = (s: number) => Math.round(s * CONFIG.tickRate);

/** Fort ou château où doit aller une charrette : celui de son village s'il est toujours à son maître, sinon rien. */
function destFor(world: World, w: Wagon): Building | null {
  const d = world.buildings.get(w.dest);
  if (d && d.owner === w.owner) return d;
  const v = world.buildings.get(w.from);
  const s = v && v.owner === w.owner && v.seat !== undefined ? world.buildings.get(v.seat) : undefined;
  return s && s.owner === w.owner ? s : null;
}

/** Recalcule la route d'une charrette vers son fort ; sans fort ni route, elle se perd (ses recrues avec). */
function rerouteWagon(world: World, w: Wagon) {
  w.blockSeen = world.blockVersion;
  const d = destFor(world, w);
  const p = d ? roadPath(world, w, d, w.owner) : null;
  if (!d || !p) { loseWagon(world, w); return; }
  w.dest = d.id;
  w.path = p.slice(1);
}

function loseWagon(world: World, w: Wagon) {
  world.wagons.delete(w.id);
  world.stats.cartsLost = (world.stats.cartsLost ?? 0) + 1;
}

/** Départs, marche, arrivées et pillage des charrettes. */
export function stepWagons(world: World, dt: number) {
  if (!onRoads(world)) return;
  const C = CONFIG.routes.carts;
  // départs
  for (const v of world.buildings.values()) {
    if (v.kind !== 'village' || v.owner === NEUTRAL || (v.cartLoad ?? 0) < 1 || world.tick < (v.cartAt ?? 0)) continue;
    const seat = v.seat !== undefined ? world.buildings.get(v.seat) : undefined;
    // fort plein : le village ne produit plus et garde ce qu'il a amassé (pas de charrette, il est grisé)
    if (!seat || seat.owner !== v.owner || seat.garrison >= lieuCap(seat)) continue;
    const path = roadPath(world, v, seat, v.owner);
    if (!path) continue;
    const men = Math.floor(v.cartLoad!);
    v.cartLoad! -= men;
    v.cartAt = world.tick + ticks(C.every);
    const w: Wagon = { id: world.nextId++, owner: v.owner, from: v.id, dest: seat.id, men, x: v.x, y: v.y, path: path.slice(1), blockSeen: world.blockVersion };
    world.wagons.set(w.id, w);
    world.stats.cartsSent = (world.stats.cartsSent ?? 0) + 1;
  }
  // marche et arrivée
  for (const w of [...world.wagons.values()]) {
    if (w.blockSeen !== world.blockVersion) rerouteWagon(world, w);
    if (!world.wagons.has(w.id)) continue;
    let time = dt;
    while (time > 1e-9 && w.path.length > 0) {
      const next = w.path[0] as Leg;
      const v = C.speed * (next.k === 'off' ? CONFIG.routes.speed.off : CONFIG.routes.speed[next.k ?? 'road']);
      const d = Math.hypot(next.x - w.x, next.y - w.y), step = Math.min(d, v * time);
      if (d > 0) { w.x += ((next.x - w.x) / d) * step; w.y += ((next.y - w.y) / d) * step; }
      time -= v > 0 ? step / v : time;
      if (step >= d - 1e-6) { w.x = next.x; w.y = next.y; w.path.shift(); }
    }
    if (w.path.length > 0) continue;
    const d = world.buildings.get(w.dest);
    if (d && d.owner === w.owner) {
      d.garrison += w.men;
      world.wagons.delete(w.id);
      world.stats.cartsArrived = (world.stats.cartsArrived ?? 0) + 1;
      const p = world.players.get(w.owner);
      if (p) p.stats.soldiersProduced += w.men;
    } else rerouteWagon(world, w);
  }
  pillageWagons(world);
}

/** Une armée ennemie dont le corps passe sur une charrette la pille : elle garde ses recrues. */
function pillageWagons(world: World) {
  if (world.wagons.size === 0 || truceLeft(world) > 0) return;
  const C = CONFIG.routes.carts;
  const hash = new SpatialHash<Army>(200);
  for (const a of world.armies.values()) if (!a.dead && a.count >= 1) hash.insert(a, a.x, a.y, bodyLength(a.count) + bodyHalfWidth(a.count) + C.pillage);
  for (const w of [...world.wagons.values()]) {
    for (const a of hash.query(w.x, w.y, C.pillage)) {
      if (a.dead || allied(world, a.owner, w.owner) || atPeace(world, a.owner, w.owner)) continue;
      if (distToLine(w.x, w.y, bodyLine(a)) > C.pillage + bodyHalfWidth(a.count)) continue;
      setCount(a, a.count + w.men);
      world.wagons.delete(w.id);
      world.stats.cartsPillaged = (world.stats.cartsPillaged ?? 0) + 1;
      world.stats.cartMenPillaged = (world.stats.cartMenPillaged ?? 0) + w.men;
      world.events.push({ e: 'cartPillaged', x: Math.round(w.x), y: Math.round(w.y), owner: w.owner, by: a.owner, men: w.men });
      break;
    }
  }
}

/** Un pont (arête `edge` du réseau) peut-il être brûlé par `pid` ? Renvoie un message de refus, ou null. */
export function burnRefusal(world: World, pid: PlayerId, edge: number): string | null {
  if (!onRoads(world)) return 'Ordre indisponible';
  if (!CONFIG.routes.bridges.enabled) return 'Les ponts ne brûlent plus';
  const e = Number.isInteger(edge) ? world.roadNet.edges[edge] : undefined;
  if (!e || e.kind !== 'bridge') return 'Ce n’est pas un pont';
  const p = world.players.get(pid);
  if (!p || !p.alive) return 'Ordre indisponible';
  if ((world.burnt.get(edge) ?? -1) > world.tick) return 'Ce pont brûle déjà';
  const cool = world.bridgeCool.get(edge) ?? -1;
  if (cool > world.tick) return `Ce pont ne peut pas encore brûler (encore ${Math.ceil((cool - world.tick) / CONFIG.tickRate)} s)`;
  if ((p.burnReadyAt ?? -1) > world.tick) return `Vous avez brûlé un pont il y a peu (encore ${Math.ceil((p.burnReadyAt! - world.tick) / CONFIG.tickRate)} s)`;
  const m = bridgeMid(world.roadNet, edge);
  if (!computeVision(world, pid).sees(m.x, m.y)) return 'Ce pont est hors de votre vue';
  return null;
}

/** Milieu d'un pont. */
export function bridgeMid(net: RoadNet, edge: number) {
  const pts = net.edges[edge].pts;
  return pts[Math.floor(pts.length / 2)];
}

/** Brûle un pont : fermé `bridges.burn` s, recharges du pont et du joueur. */
export function burnBridge(world: World, pid: PlayerId, edge: number): string | null {
  const no = burnRefusal(world, pid, edge);
  if (no) return no;
  const B = CONFIG.routes.bridges, p = world.players.get(pid)!;
  world.burnt.set(edge, world.tick + ticks(B.burn));
  world.bridgeCool.set(edge, world.tick + ticks(B.cooldown));
  p.burnReadyAt = world.tick + ticks(B.playerCooldown);
  world.blockVersion++;
  world.stats.bridgesBurnt = (world.stats.bridgesBurnt ?? 0) + 1;
  const m = bridgeMid(world.roadNet!, edge);
  world.events.push({ e: 'bridgeBurnt', edge, x: Math.round(m.x), y: Math.round(m.y), by: pid, seconds: B.burn });
  return null;
}

/** Ponts qui se rouvrent : les routes changent de nouveau. */
export function stepBridges(world: World) {
  for (const [edge, until] of world.burnt) {
    if (until > world.tick) continue;
    world.burnt.delete(edge);
    world.blockVersion++;
  }
}
