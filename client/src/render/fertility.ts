// Calque de fertilité : sols pauvres (ocre gris) à riches (vert franc), affiché avec l'outil Champ ou la touche F.
import { Sprite, Texture } from 'pixi.js';
import { CONFIG, type Terrain } from '@tdr/shared';

export function fertilityColor(f: number): [number, number, number] {
  const F = CONFIG.fertility;
  const k = Math.max(0, Math.min(1, (f - F.min) / (F.max - F.min)));
  // pauvre : ocre terne ; moyen : jaune paille ; riche : vert vif
  const stops: [number, [number, number, number]][] = [[0, [150, 110, 80]], [0.4, [214, 196, 92]], [1, [40, 170, 60]]];
  for (let i = 1; i < stops.length; i++) {
    if (k <= stops[i][0]) {
      const [k0, c0] = stops[i - 1], [k1, c1] = stops[i], t = (k - k0) / (k1 - k0);
      return [0, 1, 2].map((q) => Math.round(c0[q] + (c1[q] - c0[q]) * t)) as [number, number, number];
    }
  }
  return stops[stops.length - 1][1];
}

export function fertilitySprite(t: Terrain): Sprite {
  const n = t.fn, c = document.createElement('canvas');
  c.width = c.height = n;
  const ctx = c.getContext('2d')!, img = ctx.createImageData(n, n);
  for (let k = 0; k < n * n; k++) {
    const [r, g, b] = fertilityColor(t.fertility[k]);
    img.data.set([r, g, b, 150], k * 4);
  }
  ctx.putImageData(img, 0, 0);
  const tex = Texture.from(c);
  tex.source.scaleMode = 'linear';
  const s = new Sprite(tex);
  s.width = s.height = n * CONFIG.fertility.cell;
  s.visible = false;
  return s;
}
