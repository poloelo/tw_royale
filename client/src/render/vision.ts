import { CONFIG, hasTower, visionOf, type ArmyView, type BuildingView, type PlayerId, type VisionCircle } from '@tdr/shared';

/** Cercles de vision connus du client (ses entités et celles de ses alliés). */
export function visionCircles(buildings: BuildingView[], armies: ArmyView[], isFriend: (p: PlayerId) => boolean): VisionCircle[] {
  const out: VisionCircle[] = [];
  for (const b of buildings) {
    if (!isFriend(b.owner)) continue;
    // tour de guet : le lieu voit plus loin
    out.push({ x: b.x, y: b.y, r: hasTower(b) ? Math.max(visionOf(b), CONFIG.lieux.structures.tour.vision) : visionOf(b) });
  }
  for (const a of armies) if (isFriend(a.owner)) out.push({ x: a.x, y: a.y, r: CONFIG.army.vision });
  return out;
}

export function insideAny(circles: VisionCircle[], x: number, y: number, margin = 0): boolean {
  for (const c of circles) if ((c.x - x) ** 2 + (c.y - y) ** 2 <= (c.r - margin) ** 2) return true;
  return false;
}
