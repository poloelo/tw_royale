// Lieux dessinés (assets de Paul, `public/lieux/`) : château (selon son aménagement le plus visible), village, bourg,
// ville. Tant que les images ne sont pas chargées, ou pour une sorte sans image (fortin), le dessin vectoriel reste.
import { Assets, Container, Sprite, type Texture } from 'pixi.js';
import { CONFIG, INK_COLOR, type BuildingView, type StructureKind } from '@tdr/shared';

const FILES = ['chateau_base', 'chateau_remparts', 'chateau_caserne', 'chateau_tour_guet', 'village_hameau', 'village_ville'] as const;
type Key = (typeof FILES)[number];

/** Aménagement achevé montré par l'image du château, par ordre de priorité. */
const CASTLE_VARIANT: [StructureKind, Key][] = [['remparts', 'chateau_remparts'], ['caserne', 'chateau_caserne'], ['tour', 'chateau_tour_guet']];

export class LieuSprites {
  readonly container = new Container({ sortableChildren: true });
  private tex = new Map<Key, Texture>();
  private sprites = new Map<number, { img: Sprite; halo: Sprite }>();
  private frame = 0;
  private seen = new Map<number, number>();

  constructor() {
    const base = import.meta.env.BASE_URL ?? '/';
    Promise.all(FILES.map((f) => Assets.load<Texture>(`${base}lieux/${f}.png`).then((t) => this.tex.set(f, t)))).catch(() => this.tex.clear());
  }

  /** Image d'un lieu, et l'aménagement qu'elle montre déjà (null : aucun) ; undefined : pas d'image, dessin vectoriel. */
  pick(b: BuildingView): { key: Key; shows: StructureKind | null } | undefined {
    if (this.tex.size < FILES.length) return undefined;
    const shape = b.town && b.kind !== 'castle' ? b.town : b.kind;
    if (shape === 'castle') {
      for (const [kind, key] of CASTLE_VARIANT) if (b.structures?.some((s) => s && s.kind === kind && s.level > 0)) return { key, shows: kind };
      return { key: 'chateau_base', shows: null };
    }
    if (shape === 'village') return { key: 'village_hameau', shows: null };
    if (shape === 'bourg' || shape === 'ville' || shape === 'riche') return { key: 'village_ville', shows: null };
    return undefined;
  }

  update(buildings: readonly BuildingView[], alphaOf: (b: BuildingView) => number) {
    const S = CONFIG.lieux.sprites;
    this.frame++;
    for (const b of buildings) {
      const p = this.pick(b);
      if (!p) continue;
      const shape = b.town && b.kind !== 'castle' ? b.town : b.kind;
      const t = this.tex.get(p.key)!;
      let s = this.sprites.get(b.id);
      if (!s) {
        // Halo d'encre : la même image, teinte encre et un peu plus grande, dessous, pour détacher le lieu du terrain.
        const halo = new Sprite({ texture: t, anchor: { x: 0.5, y: S.anchorY }, tint: INK_COLOR });
        const img = new Sprite({ texture: t, anchor: { x: 0.5, y: S.anchorY } });
        s = { img, halo };
        this.sprites.set(b.id, s);
        this.container.addChild(halo, img);
      }
      s.img.texture = t;
      s.halo.texture = t;
      const size = b.r * (shape === 'castle' ? S.castle : shape === 'village' ? S.village : shape === 'ville' || shape === 'riche' ? S.ville : S.bourg);
      const k = size / Math.max(t.width, t.height);
      s.img.scale.set(k);
      s.halo.scale.set(k * S.haloScale);
      s.img.position.set(b.x, b.y);
      s.halo.position.set(b.x, b.y + size * S.haloDrop);
      s.img.zIndex = b.y + 0.01;
      s.halo.zIndex = b.y;
      const a = alphaOf(b);
      s.img.alpha = a;
      s.halo.alpha = a * S.haloAlpha;
      this.seen.set(b.id, this.frame);
    }
    for (const [id, s] of this.sprites) {
      if (this.seen.get(id) === this.frame) continue;
      s.img.destroy();
      s.halo.destroy();
      this.sprites.delete(id);
      this.seen.delete(id);
    }
  }
}
