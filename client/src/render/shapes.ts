// Formes géométriques des tourelles et monstres (coordonnées en pixels).
import type { Graphics } from 'pixi.js';
import { MONSTER_DEFS, TURRET_DEFS, type MonsterKind, type TurretKind } from '@tdr/shared';

export function regularPoly(cx: number, cy: number, r: number, sides: number, rot = -Math.PI / 2): number[] {
  const pts: number[] = [];
  for (let i = 0; i < sides; i++) {
    const a = rot + (i * Math.PI * 2) / sides;
    pts.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  return pts;
}

/** Dessine une tourelle centrée en (cx, cy) dans une case de taille `s`. `aim` = angle du canon. */
export function drawTurret(g: Graphics, kind: TurretKind, cx: number, cy: number, s: number, level: number, aim = -Math.PI / 2) {
  const color = TURRET_DEFS[kind].color;
  const h = s * 0.42;
  g.roundRect(cx - h, cy - h, h * 2, h * 2, s * 0.08).fill(0x252b47).stroke({ width: Math.max(1, s * 0.03), color: 0x3a4270 });
  const r = s * 0.27;
  const barrel = (len: number, w: number, offset = 0) => {
    const ox = Math.cos(aim + Math.PI / 2) * offset;
    const oy = Math.sin(aim + Math.PI / 2) * offset;
    g.moveTo(cx + ox, cy + oy).lineTo(cx + ox + Math.cos(aim) * len, cy + oy + Math.sin(aim) * len).stroke({ width: w, color, cap: 'round' });
  };
  switch (kind) {
    case 'cannon':
      barrel(s * 0.42, s * 0.12);
      g.circle(cx, cy, r).fill(color);
      break;
    case 'ice':
      g.poly(regularPoly(cx, cy, r * 1.15, 6)).fill(color);
      g.poly(regularPoly(cx, cy, r * 0.5, 6)).fill(0xffffff);
      break;
    case 'mortar':
      g.poly(regularPoly(cx, cy, r * 1.15, 8, Math.PI / 8)).fill(color);
      g.circle(cx, cy, r * 0.55).fill(0x2a1a0c);
      break;
    case 'laser':
      barrel(s * 0.44, s * 0.07);
      g.poly(regularPoly(cx, cy, r * 1.15, 3, aim)).fill(color);
      g.circle(cx, cy, r * 0.3).fill(0xffffff);
      break;
    case 'antiair':
      barrel(s * 0.42, s * 0.07, -s * 0.09);
      barrel(s * 0.42, s * 0.07, s * 0.09);
      g.poly(regularPoly(cx, cy, r, 4, Math.PI / 4)).fill(color);
      break;
    case 'bank':
      g.circle(cx, cy, r * 1.1).fill(color);
      g.circle(cx, cy, r * 0.7).stroke({ width: s * 0.05, color: 0x8a6d00 });
      g.rect(cx - s * 0.03, cy - r * 0.55, s * 0.06, r * 1.1).fill(0x8a6d00);
      break;
  }
  // niveau : 1 à 3 pastilles
  for (let i = 0; i <= level; i++) {
    g.circle(cx - h + s * 0.12 + i * s * 0.14, cy + h - s * 0.1, s * 0.05).fill(0xffffff);
  }
}

/** Dessine un monstre centré en (x, y). */
export function drawMonster(g: Graphics, kind: MonsterKind, x: number, y: number, s: number) {
  const def = MONSTER_DEFS[kind];
  const r = def.size * s;
  const c = def.color;
  const outline = { width: Math.max(1, s * 0.03), color: 0x000000, alpha: 0.6 };
  switch (kind) {
    case 'basic':
      g.circle(x, y, r).fill(c).stroke(outline);
      break;
    case 'swarm':
      g.circle(x, y, r).fill(c).stroke(outline);
      break;
    case 'tank':
      g.roundRect(x - r, y - r, r * 2, r * 2, r * 0.25).fill(c).stroke(outline);
      g.rect(x - r * 0.5, y - r * 0.5, r, r).fill({ color: 0x000000, alpha: 0.25 });
      break;
    case 'flyer':
      g.ellipse(x, y + s * 0.28, r * 0.9, r * 0.35).fill({ color: 0x000000, alpha: 0.35 });
      g.poly([x, y - r * 1.1, x + r * 1.1, y + r * 0.7, x, y + r * 0.25, x - r * 1.1, y + r * 0.7]).fill(c).stroke(outline);
      break;
    case 'shield':
      g.poly(regularPoly(x, y, r, 6)).fill(c).stroke(outline);
      g.poly(regularPoly(x, y, r * 0.5, 6)).fill({ color: 0xffffff, alpha: 0.5 });
      break;
    case 'saboteur':
      g.poly([x, y - r * 1.2, x + r, y, x, y + r * 1.2, x - r, y]).fill(c).stroke(outline);
      g.circle(x, y, r * 0.3).fill(0x222222);
      break;
  }
}

/** Petit éclair (Saboteur / tourelle désactivée). */
export function drawBolt(g: Graphics, x: number, y: number, s: number, color = 0xf5e050) {
  g.poly([x + s * 0.1, y - s * 0.5, x - s * 0.25, y + s * 0.05, x, y + s * 0.05, x - s * 0.1, y + s * 0.5, x + s * 0.25, y - s * 0.05, x, y - s * 0.05]).fill(color);
}
