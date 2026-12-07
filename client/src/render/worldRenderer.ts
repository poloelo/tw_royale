// Rendu de la carte : terrain, bâtiments, armées, trajets, brouillard, aperçu de construction.
import { Container, Graphics, Sprite, Text } from 'pixi.js';
import {
  BUILDING_DEFS, CONFIG, NEUTRAL, PERSONALITY_NAMES, type BuildingView, type PlayerId, type Terrain, type Vec, type WorldView,
} from '@tdr/shared';
import type { UiState } from '../ui/state';
import type { Camera } from './camera';
import { Effects } from './effects';
import { Fog } from './fog';
import { Labels, type Box } from './labels';
import { darken, drawArmy, drawBuilding, hpBar, INK, lighten, type ArmyDisplay } from './shapes';
import { TerrainMesh } from './terrainShader';
import { contours, PoliticalMap } from './politics';
import { fertilitySprite } from './fertility';

export interface Scene {
  view: WorldView;
  armies: ArmyDisplay[];
  ghosts: BuildingView[];
  /** Étiquette de débogage (personnalité des bots). */
  debugLabels: boolean;
  me: PlayerId;
  colorOf(p: PlayerId): number;
  nameOf(p: PlayerId): string;
  /** Résultat de la vérification de l'aperçu de construction (null = ok). */
  previewError: string | null;
  previewPos: Vec | null;
  /** Tracé d'une route commerciale en cours : trajet prévu, marché de départ. */
  routePreview: Vec[] | null;
  routeFrom: number | null;
  /** L'aperçu de route relie deux marchés (route commerciale) ou non (route simple). */
  routePreviewTrade: boolean;
  /** Calque de fertilité forcé (touche F). */
  showFertility: boolean;
}

const RES_COLORS = { gold: 0xf2c230, fish: 0x3f8fd8, pasture: 0x7cc457 } as const;
export const RES_NAMES = { gold: 'Filon d’or', fish: 'Pêcherie', pasture: 'Pâturage' } as const;

export class WorldRenderer {
  readonly world = new Container();
  readonly labels = new Labels();
  readonly fog = new Fog();
  readonly effects: Effects;
  readonly terrain: TerrainMesh;
  private zone = new Graphics();
  private ghostsG = new Graphics();
  /** Routes commerciales (sous les bâtiments) et caravanes (au niveau des armées). */
  private routesG = new Graphics();
  private caravansG = new Graphics();
  private buildingsG = new Graphics();
  private armiesG = new Graphics();
  private pathsG = new Graphics();
  private fxG = new Graphics();
  private previewG = new Graphics();
  private ashG = new Graphics();
  private flamesG = new Graphics();
  private smokeG = new Graphics();
  /** Au-dessus du brouillard : flèches des grandes marches, lignes diplomatiques (Tab). */
  private overG = new Graphics();
  readonly politics = new PoliticalMap();
  private politicsSprite: Sprite;
  /** Frontières des royaumes (contour net de la couleur du royaume), redessinées au changement de territoire ou de zoom. */
  private bordersG = new Graphics();
  private bordersKey = '';
  /** Noms des royaumes (écran, sous les étiquettes). */
  private names = new Container();
  private namePool: Text[] = [];
  private fxTexts = new Container();
  private fertility: Sprite;
  /** Ressources spéciales, batailles en cours (poussière, barre d'équilibre). */
  private resourcesG = new Graphics();
  private battlesG = new Graphics();
  /** Contour de sa zone constructible (recalculé à chaque nouvelle version du territoire). */
  private ownZone = new Graphics();
  private ownZoneVersion = -1;

  constructor(terrain: Terrain, private cam: Camera) {
    this.terrain = new TerrainMesh(terrain);
    // cendres sous les bâtiments, flammes au-dessus ; la fumée passe au-dessus du brouillard (visible de tous)
    this.politicsSprite = new Sprite(this.politics.texture);
    this.politicsSprite.width = this.politicsSprite.height = this.politics.n * CONFIG.territory.cell;
    this.fertility = fertilitySprite(terrain);
    this.world.addChild(this.terrain.mesh, this.fertility, this.politicsSprite, this.bordersG, this.ashG, this.zone, this.ownZone, this.routesG, this.resourcesG, this.ghostsG, this.buildingsG, this.flamesG, this.pathsG, this.caravansG, this.armiesG, this.battlesG, this.fxG, this.fog.sprite, this.smokeG, this.overG, this.previewG);
    this.effects = new Effects(this.fxG, this.fxTexts, cam);
    this.labels.root.addChild(this.fxTexts);
    this.labels.root.addChildAt(this.names, 0);
  }

  /** Frontières : liseré de la couleur du royaume à l'intérieur de sa zone, posé sur un trait sombre fin qui suit
   *  la frontière exacte ; deux voisins se lisent donc côte à côte. Les vassaux ont un liseré fin en nuance du seigneur. */
  private drawBorders(show: boolean, myLord: string | null) {
    const z = this.cam.zoom, P = CONFIG.politics;
    const zq = Math.round(Math.log2(z) * 6);
    const key = show ? `${this.politics.version}:${zq}:${myLord}` : 'off';
    if (key === this.bordersKey) return;
    this.bordersKey = key;
    const g = this.bordersG;
    g.clear();
    if (!show) return;
    const px = 1 / Math.pow(2, zq / 6); // un pixel écran, en unités du monde
    const inner = (hole: boolean) => (hole ? 0 : 1); // liseré du côté de la zone (enclave : de l'autre côté du polygone)
    // limites intérieures des vassaux : seulement de près (de loin, un royaume = une couleur)
    for (const b of this.politics.borders) {
      if (!b.vassal || z < CONFIG.politics.vassalBorderZoom) continue;
      for (const l of b.loops) g.poly(l.pts, true).stroke({ width: P.vassalBorderPx * px, color: b.color, alpha: 0.85, alignment: inner(l.hole), join: 'round' });
    }
    for (const b of this.politics.borders) {
      if (b.vassal) continue;
      for (const l of b.loops) g.poly(l.pts, true).stroke({ width: P.borderPx * px, color: b.color, alpha: 0.95, alignment: inner(l.hole), join: 'round' });
    }
    for (const b of this.politics.borders) {
      if (b.vassal) continue;
      for (const l of b.loops) g.poly(l.pts, true).stroke({ width: P.inkPx * px, color: INK, alpha: 0.55, join: 'round' });
    }
    // mon royaume : un liseré blanc à l'intérieur, contre ma couleur
    for (const b of this.politics.borders) {
      if (b.vassal || b.id !== myLord) continue;
      for (const l of b.loops) g.poly(l.pts, true).stroke({ width: 1.4 * px, color: 0xffffff, alpha: 0.9, alignment: inner(l.hole), join: 'round' });
    }
  }

  render(s: Scene, ui: UiState, now: number) {
    const z = this.cam.zoom;
    const { view } = s;
    this.terrain.update(now / 1000);
    this.fog.sprite.visible = view.phase !== 'placement' && view.me.alive;
    this.drawZone(s, ui);
    // carte politique : nette de loin, discrète de près (le détail prime)
    this.politicsSprite.alpha = z < 0.3 ? 1 : Math.max(0.3, 1 - (z - 0.3) * 1.6);
    this.drawBorders(view.phase !== 'placement', view.me.overlord ?? view.me.id);

    this.ghostsG.clear();
    for (const b of s.ghosts) drawBuilding(this.ghostsG, b, darken(s.colorOf(b.owner), 0.8), 0.5);

    const g = this.buildingsG;
    g.clear();
    const sel = ui.selected;
    for (const b of view.buildings) {
      // les miens : un contour blanc sous le bâtiment (ma couleur se repère d'un coup d'œil)
      if (b.owner === s.me && b.kind !== 'wall' && b.kind !== 'field') g.circle(b.x, b.y, b.r + 4).fill({ color: 0xffffff, alpha: 0.28 }).stroke({ width: 2.2 / z, color: 0xffffff, alpha: 0.95 });
      drawBuilding(g, b, s.colorOf(b.owner), 1, now / 100);
      if (b.kind !== 'wall' && b.hp < b.maxHp) hpBar(g, b.x, b.y - b.r - 12 / z, Math.max(b.r * 1.6, 30), b.hp / b.maxHp, z);
      const selected = sel?.t === 'building' && sel.id === b.id;
      if (selected) {
        if (b.kind === 'wall') g.moveTo(b.x, b.y).lineTo(b.x2, b.y2).stroke({ width: CONFIG.wall.thickness + 10, color: 0xffffff, alpha: 0.35, cap: 'round' });
        else g.circle(b.x, b.y, b.r + 8).stroke({ width: 3 / z, color: 0xfff6d8 }).circle(b.x, b.y, b.r + 8 + 2.5 / z).stroke({ width: 1.5 / z, color: INK, alpha: 0.6 });
      }
      if (b.kind === 'tower' && (selected || this.hovered(ui, b))) {
        // vision (grande, en pointillé clair) et portée de tir (petite, rouge)
        g.circle(b.x, b.y, CONFIG.buildings.tower.vision).stroke({ width: 1.5 / z, color: 0xfff1c8, alpha: 0.6 });
        g.circle(b.x, b.y, CONFIG.tower.range).fill({ color: 0xff5050, alpha: 0.06 }).stroke({ width: 2 / z, color: 0xff7070, alpha: 0.7 });
      }
    }
    // engins de siège : jauge autour du bâtiment assiégé (le bonus défensif de la garnison tombe à mesure qu'elle se remplit)
    for (const a of view.armies) {
      if (a.sieging === null || a.assault === undefined) continue;
      const b = view.buildings.find((o) => o.id === a.sieging);
      if (!b || b.kind === 'wall') continue;
      const R = b.r + 16 / Math.max(z, 0.4);
      g.circle(b.x, b.y, R).stroke({ width: 5 / z, color: INK, alpha: 0.35 });
      // préparation : arc gris qui se remplit pendant le délai, puis l'arc orange de l'effet des engins
      const prep = a.siegeIn ?? 0;
      // moveTo au départ de l'arc : sinon Pixi le relie au dernier point (le coin de la carte), d'où de longues lignes
      const top = { x: b.x, y: b.y - R };
      if (prep > 0) g.moveTo(top.x, top.y).arc(b.x, b.y, R, -Math.PI / 2, -Math.PI / 2 + (1 - prep / CONFIG.siege.assaultDelay) * Math.PI * 2).stroke({ width: 3 / z, color: 0xd8d0c0, alpha: 0.8, cap: 'round' });
      if (a.assault > 0) g.moveTo(top.x, top.y).arc(b.x, b.y, R, -Math.PI / 2, -Math.PI / 2 + a.assault * Math.PI * 2).stroke({ width: 5 / z, color: a.assault >= 1 ? 0xff4a2a : 0xf0a020, alpha: 0.95, cap: 'round' });
    }
    this.drawRoutes(s, now);
    this.drawResources(s, ui);

    this.drawFire(s, now);

    const ag = this.armiesG;
    ag.clear();
    for (const a of s.armies) {
      if (a.owner === s.me) ag.circle(a.x, a.y, a.r + 3).fill({ color: 0xffffff, alpha: 0.25 }).stroke({ width: 2 / z, color: 0xffffff, alpha: 0.9 });
      drawArmy(ag, a, s.colorOf(a.owner), a.approx ? 0.55 : 1, now / 1000);
      if (a.merc) ag.circle(a.x, a.y, a.r + 5).stroke({ width: 2.5 / z, color: 0xd9a520, alpha: 0.9 }).circle(a.x, a.y, a.r + 9).stroke({ width: 1.2 / z, color: 0xd9a520, alpha: 0.5 });
      if (sel?.t === 'army' && sel.id === a.id) ag.circle(a.x, a.y, a.r + 7).stroke({ width: 3 / z, color: 0xfff6d8 }).circle(a.x, a.y, a.r + 7 + 2.5 / z).stroke({ width: 1.5 / z, color: INK, alpha: 0.6 });
      if (a.sieging !== null) ag.circle(a.x, a.y, a.r + 4 + 3 * Math.sin(now / 90)).stroke({ width: 3 / z, color: 0xd9302a, alpha: 0.9 });
    }
    this.drawBattles(s, now);

    this.drawPaths(s, ui);
    this.drawOver(s);
    this.effects.draw(now);
    this.drawPreview(s, ui);
    this.drawLabels(s, ui);
    this.drawNames(s);
  }

  /**
   * Routes commerciales façon voie ferrée : ballast sombre, traverses, rail aux couleurs des deux bouts.
   * Convois de marchandises aux couleurs de leur propriétaire.
   */
  private drawRoutes(s: Scene, now: number) {
    const g = this.routesG, cg = this.caravansG, z = this.cam.zoom;
    g.clear(); cg.clear();
    const w = Math.max(5, 3 / z);
    const rail = (path: Vec[], colA: number, colB: number, alpha = 1) => {
      if (path.length < 2) return;
      g.moveTo(path[0].x, path[0].y);
      for (let i = 1; i < path.length; i++) g.lineTo(path[i].x, path[i].y);
      g.stroke({ width: w * 2.2, color: 0x3a2a1a, alpha: 0.55 * alpha, join: 'round', cap: 'round' });
      // traverses (vue rapprochée seulement)
      if (z > 0.22) {
        for (let i = 1; i < path.length; i++) {
          const u = path[i - 1], v = path[i], d = Math.hypot(v.x - u.x, v.y - u.y);
          if (d < 1) continue;
          const nx = -(v.y - u.y) / d, ny = (v.x - u.x) / d;
          for (let t = 9; t < d; t += 18) {
            const x = u.x + ((v.x - u.x) * t) / d, y = u.y + ((v.y - u.y) * t) / d;
            g.moveTo(x - nx * w * 1.3, y - ny * w * 1.3).lineTo(x + nx * w * 1.3, y + ny * w * 1.3);
          }
        }
        g.stroke({ width: Math.max(1.5, 1.2 / z), color: 0x5a3e22, alpha: 0.7 * alpha });
      }
      // rail : couleur du marché a sur la première moitié, du marché b sur la seconde
      let total = 0;
      for (let i = 1; i < path.length; i++) total += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
      let acc = 0, half = false;
      g.moveTo(path[0].x, path[0].y);
      for (let i = 1; i < path.length; i++) {
        const u = path[i - 1], v = path[i], d = Math.hypot(v.x - u.x, v.y - u.y);
        if (!half && acc + d >= total / 2) {
          const t = (total / 2 - acc) / Math.max(1e-6, d), mx = u.x + (v.x - u.x) * t, my = u.y + (v.y - u.y) * t;
          g.lineTo(mx, my).stroke({ width: w * 0.8, color: colA, alpha });
          g.moveTo(mx, my);
          half = true;
        }
        g.lineTo(v.x, v.y);
        acc += d;
      }
      g.stroke({ width: w * 0.8, color: half ? colB : colA, alpha });
    };
    // routes simples : chemin de terre clair bordé d'encre (charrettes et armées y vont vite)
    // pavées : plus larges, gris pierre
    const road = (path: Vec[], col: number, alpha = 1, paved = false) => {
      if (path.length < 2) return;
      const line = () => { g.moveTo(path[0].x, path[0].y); for (let i = 1; i < path.length; i++) g.lineTo(path[i].x, path[i].y); };
      line(); g.stroke({ width: w * (paved ? 2.3 : 1.9), color: 0x3a2a1a, alpha: 0.5 * alpha, join: 'round', cap: 'round' });
      line(); g.stroke({ width: w * (paved ? 1.7 : 1.3), color: paved ? 0xb4ada0 : 0xd8c08a, alpha: 0.95 * alpha, join: 'round', cap: 'round' });
      line(); g.stroke({ width: Math.max(1.2, w * 0.25), color: col, alpha: 0.7 * alpha, join: 'round' });
    };
    for (const r of s.view.routes) {
      if (r.kind === 'road') road(r.path, s.colorOf(r.ownerA), 1, r.paved);
      else rail(r.path, s.colorOf(r.ownerA), s.colorOf(r.ownerB));
    }
    if (s.routePreview) {
      const c = s.colorOf(s.me);
      if (s.routePreviewTrade) rail(s.routePreview, c, c, 0.5); else road(s.routePreview, c, 0.55);
    }
    // caravanes : chariot + bœuf (deux petits rectangles), contour d'encre
    const sz = Math.max(6, 5 / z);
    for (const k of s.view.caravans) {
      const col = s.colorOf(k.owner);
      cg.roundRect(k.x - sz, k.y - sz * 0.6, sz * 1.4, sz * 1.2, sz * 0.25).fill({ color: 0xf2e2b8 }).stroke({ width: Math.max(1.2, 1 / z), color: INK, alpha: 0.85 });
      cg.circle(k.x + sz * 0.9, k.y, sz * 0.45).fill({ color: col }).stroke({ width: Math.max(1, 0.8 / z), color: INK, alpha: 0.8 });
      cg.rect(k.x - sz * 0.8, k.y - sz * 0.35, sz, sz * 0.7).fill({ color: col, alpha: 0.9 });
    }
    // charrettes de grain : caisse de bois, tas de blé doré si chargée
    const cs = Math.max(4, 3.6 / z, z < 0.35 ? 6.5 / z : 0); // de loin : icône de 13 px au moins
    for (const c of s.view.carts) {
      cg.roundRect(c.x - cs, c.y - cs * 0.6, cs * 2, cs * 1.2, cs * 0.2).fill({ color: 0x8a5a2b }).stroke({ width: Math.max(1, 0.8 / z), color: INK, alpha: 0.85 });
      if (c.loaded) cg.ellipse(c.x, c.y - cs * 0.6, cs * 0.85, cs * 0.55).fill({ color: 0xf0c64a }).stroke({ width: Math.max(0.8, 0.6 / z), color: INK, alpha: 0.6 });
      cg.circle(c.x - cs * 0.6, c.y + cs * 0.7, cs * 0.35).fill({ color: s.colorOf(c.owner) }).circle(c.x + cs * 0.6, c.y + cs * 0.7, cs * 0.35).fill({ color: s.colorOf(c.owner) });
    }
  }

  /** Ressources spéciales : pastille colorée et pictogramme (filon, poisson, mouton), visibles de tous dès le départ. */
  private drawResources(s: Scene, ui: UiState) {
    const g = this.resourcesG, z = this.cam.zoom;
    g.clear();
    const k = Math.max(1, 0.45 / Math.max(z, 0.05)) * (s.view.phase === 'placement' ? 1.6 : 1); // lisible de loin, plus gros au placement
    const R = (CONFIG.resources.snap + 6) * Math.min(k, 3);
    const fieldTool = ui.tool.type === 'build' && ui.tool.kind === 'field';
    for (const r of s.view.resources) {
      const col = RES_COLORS[r.kind];
      const taken = s.view.buildings.some((b) => b.kind === 'field' && Math.hypot(b.x - r.x, b.y - r.y) <= CONFIG.resources.snap);
      g.circle(r.x, r.y, R).fill({ color: col, alpha: taken ? 0.12 : 0.28 }).stroke({ width: (fieldTool ? 3 : 2) / z, color: col, alpha: taken ? 0.5 : 0.95 });
      if (taken) continue;
      const q = 9 * Math.min(k, 3);
      if (r.kind === 'gold') g.poly([r.x, r.y - q * 1.3, r.x + q, r.y, r.x, r.y + q * 1.3, r.x - q, r.y]).fill({ color: 0xffe27a }).stroke({ width: 1.5 / z, color: INK, alpha: 0.8 });
      else if (r.kind === 'fish') g.ellipse(r.x - 2, r.y, q * 1.1, q * 0.6).fill({ color: 0xbfe0ff }).stroke({ width: 1.5 / z, color: INK, alpha: 0.8 }).poly([r.x + q * 0.8, r.y, r.x + q * 1.6, r.y - q * 0.6, r.x + q * 1.6, r.y + q * 0.6]).fill({ color: 0xbfe0ff }).stroke({ width: 1.5 / z, color: INK, alpha: 0.8 });
      else g.ellipse(r.x, r.y, q * 1.1, q * 0.75).fill({ color: 0xf4f1e6 }).stroke({ width: 1.5 / z, color: INK, alpha: 0.8 }).circle(r.x + q * 1.05, r.y - q * 0.25, q * 0.42).fill({ color: 0x3a3028 });
    }
  }

  /** Batailles en cours : nuage de poussière, soldats qui tombent, barre d'équilibre et compteurs. */
  private drawBattles(s: Scene, now: number) {
    const g = this.battlesG, z = this.cam.zoom, t = now / 1000;
    g.clear();
    for (const b of s.view.battles) {
      const total = Math.max(1, b.a.count + b.b.count), R = 26 + Math.sqrt(total) * 2.2;
      for (let q = 0; q < 7; q++) {
        const ph = (t * 0.6 + q / 7) % 1, ang = q * 2.4 + t * 0.7;
        g.circle(b.x + Math.cos(ang) * R * 0.6 * ph, b.y + Math.sin(ang) * R * 0.45 * ph - ph * 12, 14 + ph * R * 0.7).fill({ color: 0xd8c49a, alpha: 0.5 * (1 - ph) });
      }
      // soldats qui tombent : petites croix qui apparaissent et s'effacent
      for (let q = 0; q < 6; q++) {
        const ph = (t * 1.4 + q / 6) % 1, h = ((b.id * 7919 + q * 104729 + Math.floor(t * 1.4 + q / 6) * 31) >>> 0) % 1000;
        const x = b.x + ((h % 100) / 100 - 0.5) * R * 1.4, y = b.y + (Math.floor(h / 100) / 10 - 0.5) * R;
        const k = 3.5 / Math.max(z, 0.4);
        g.moveTo(x - k, y - k).lineTo(x + k, y + k).moveTo(x + k, y - k).lineTo(x - k, y + k).stroke({ width: 1.6 / z, color: q % 2 ? s.colorOf(b.a.owner) : s.colorOf(b.b.owner), alpha: 1 - ph });
      }
      // barre d'équilibre : part de chaque camp
      const W = Math.max(70, 60 / z), H = Math.max(7, 6 / z), x0 = b.x - W / 2, y0 = b.y - R - 26 / Math.max(z, 0.4);
      const ka = b.a.count / total;
      g.rect(x0 - 1.5 / z, y0 - 1.5 / z, W + 3 / z, H + 3 / z).fill({ color: INK, alpha: 0.75 });
      g.rect(x0, y0, W * ka, H).fill({ color: s.colorOf(b.a.owner) });
      g.rect(x0 + W * ka, y0, W * (1 - ka), H).fill({ color: s.colorOf(b.b.owner) });
      g.moveTo(b.x, y0 - 2 / z).lineTo(b.x, y0 + H + 2 / z).stroke({ width: 1.5 / z, color: 0xffffff, alpha: 0.8 });
    }
  }

  /** Incendies : cases brûlées (cendres), flammes animées, panaches de fumée au-dessus du brouillard. */
  private drawFire(s: Scene, now: number) {
    const cell = CONFIG.fire.cell, n = Math.ceil(CONFIG.world.size / cell);
    const ash = this.ashG, fl = this.flamesG, sm = this.smokeG;
    ash.clear(); fl.clear(); sm.clear();
    const { burning, bare } = s.view.fire;
    const v = this.cam.view;
    const vis = (x: number, y: number, m: number) => x > v.x - m && y > v.y - m && x < v.x + v.w + m && y < v.y + v.h + m;
    for (const k of bare) {
      const x = (k % n) * cell, y = Math.floor(k / n) * cell;
      if (vis(x, y, cell)) ash.rect(x, y, cell, cell);
    }
    if (bare.length) ash.fill({ color: 0x2a2420, alpha: 0.55 });
    const t = now / 1000;
    const wx = 0.3, wy = -0.95; // la fumée monte
    for (const k of burning) {
      const i = k % n, j = Math.floor(k / n);
      const cx = (i + 0.5) * cell, cy = (j + 0.5) * cell;
      const h = ((i * 73856093) ^ (j * 19349663)) >>> 0;
      // fumée : panache visible même sous le brouillard
      if (vis(cx, cy, 400)) {
        for (let q = 0; q < 3; q++) {
          const ph = ((t * 0.35 + q / 3 + (h % 97) / 97) % 1);
          const d = 20 + ph * 150;
          sm.circle(cx + wx * d + Math.sin(t + q + h) * 8, cy + wy * d - ph * 40, 14 + ph * 30).fill({ color: 0x45403a, alpha: 0.5 * (1 - ph) });
        }
      }
      if (!vis(cx, cy, cell)) continue;
      ash.rect(i * cell, j * cell, cell, cell).fill({ color: 0x5a1a08, alpha: 0.5 });
      for (let q = 0; q < 4; q++) {
        const ox = ((h >> (q * 4)) % 30) - 15, oy = ((h >> (q * 4 + 2)) % 30) - 15;
        const f = 0.6 + 0.4 * Math.sin(t * 9 + q * 1.7 + (h % 13));
        const r = 7 + 5 * f;
        fl.circle(cx + ox, cy + oy, r).fill({ color: 0xff6a14, alpha: 0.75 });
        fl.circle(cx + ox + wx * 3, cy + oy - 3 + wy * 3, r * 0.55).fill({ color: 0xffd34d, alpha: 0.9 });
      }
    }
  }

  /** Flèches des grandes armées en marche (visibles de tous) et, Tab maintenu, lignes diplomatiques. */
  private drawOver(s: Scene) {
    const g = this.overG, z = this.cam.zoom;
    g.clear();
    if (s.view.phase === 'placement') return;
    for (const m of s.view.marches) {
      const col = s.colorOf(m.owner);
      const dx = m.tx - m.x, dy = m.ty - m.y, d = Math.hypot(dx, dy);
      if (d < 40) continue;
      const ux = dx / d, uy = dy / d, w = Math.max(3, 2 + Math.sqrt(m.count) * 0.25) / z;
      const hx = m.tx - ux * 18 / z, hy = m.ty - uy * 18 / z;
      g.moveTo(m.x, m.y).lineTo(hx, hy).stroke({ width: w + 3 / z, color: INK, alpha: 0.5, cap: 'round' });
      g.moveTo(m.x, m.y).lineTo(hx, hy).stroke({ width: w, color: col, alpha: 0.85, cap: 'round' });
      const hw = w * 2.2 + 6 / z, hl = 26 / z + w * 2;
      g.poly([m.tx, m.ty, hx - ux * hl * 0.3 - uy * hw, hy - uy * hl * 0.3 + ux * hw, hx - ux * hl * 0.3 + uy * hw, hy - uy * hl * 0.3 - ux * hw]).fill({ color: col, alpha: 0.95 }).stroke({ width: 1.5 / z, color: INK, alpha: 0.7 });
    }
    if (!this.labels.showAll) return;
    // lignes diplomatiques : vassalité (pleine, vers le seigneur), alliances (pointillés clairs)
    const seat = new Map<PlayerId, BuildingView>();
    for (const b of [...s.view.buildings, ...s.ghosts]) if (b.kind === 'castle' || (b.kind === 'camp' && !seat.has(b.owner))) seat.set(b.owner, b);
    const done = new Set<string>();
    for (const p of s.view.players) {
      if (!p.alive) continue;
      const a = seat.get(p.id);
      if (!a) continue;
      if (p.overlord) {
        const l = seat.get(p.overlord);
        if (l) g.moveTo(a.x, a.y).lineTo(l.x, l.y).stroke({ width: 3 / z, color: s.colorOf(p.overlord), alpha: 0.9 }).circle(l.x, l.y, 10 / z).fill({ color: s.colorOf(p.overlord) });
      }
      for (const o of p.allies) {
        const key = [p.id, o].sort().join();
        const b = seat.get(o);
        if (!b || done.has(key)) continue;
        done.add(key);
        const d = Math.hypot(b.x - a.x, b.y - a.y), steps = Math.max(1, Math.floor(d / (40 / z)));
        for (let i = 0; i < steps; i += 2) {
          const t0 = i / steps, t1 = Math.min(1, (i + 1) / steps);
          g.moveTo(a.x + (b.x - a.x) * t0, a.y + (b.y - a.y) * t0).lineTo(a.x + (b.x - a.x) * t1, a.y + (b.y - a.y) * t1);
        }
        g.stroke({ width: 3 / z, color: 0xfff1c8, alpha: 0.9 });
      }
    }
  }

  /** Nom de chaque royaume au centre de sa zone, taille selon sa puissance (style carte ancienne). */
  private drawNames(s: Scene) {
    const P = CONFIG.politics, z = this.cam.zoom;
    let used = 0;
    if (s.view.phase !== 'placement' && z < P.nameHideZoom) {
      const power = new Map<PlayerId, number>();
      const byId = new Map(s.view.players.map((p) => [p.id, p]));
      for (const p of s.view.players) if (p.alive) power.set(p.overlord ?? p.id, (power.get(p.overlord ?? p.id) ?? 0) + p.power);
      const max = Math.max(1, ...power.values());
      const fade = Math.min(1, (P.nameHideZoom - z) / 0.15);
      const placed: { x0: number; y0: number; x1: number; y1: number }[] = [];
      const areas = [...this.politics.areas].sort((a, b) => (power.get(b.lord) ?? 0) - (power.get(a.lord) ?? 0));
      for (const a of areas) {
        const lord = byId.get(a.lord);
        if (!lord || a.cells < 4) continue;
        const k = (power.get(a.lord) ?? 0) / max;
        const px = P.nameMinPx + (P.nameMaxPx - P.nameMinPx) * k;
        if (px < 15 && z < 0.12) continue;
        const sp = this.cam.toScreen(a.x, a.y);
        // anti-chevauchement : le royaume le plus puissant garde sa place
        const hw = lord.name.length * px * 0.5 + 6, hh = px * 0.6;
        const hit = (b: Box, list: Box[]) => list.some((o) => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0);
        // le nom se décale pour ne toucher aucune étiquette (château, garnison, armée) ; sinon il est masqué
        let box: Box | null = null;
        for (const dy of [0, -1.3, 1.3]) { // petit décalage seulement : le nom reste dans son royaume
          const y = sp.y + dy * px, b = { x0: sp.x - hw, y0: y - hh, x1: sp.x + hw, y1: y + hh };
          if (!hit(b, placed) && !hit(b, this.labels.placed)) { box = b; sp.y = y; break; }
        }
        if (!box) continue;
        placed.push(box);
        let t = this.namePool[used];
        if (!t) {
          t = new Text({ text: '', style: { fontFamily: 'Georgia, "Times New Roman", serif', fontStyle: 'italic', fontWeight: 'bold', fill: 0xffffff, stroke: { color: 0x1d140c, width: 4 }, letterSpacing: 3 } });
          t.anchor.set(0.5);
          this.names.addChild(t);
          this.namePool.push(t);
        }
        used++;
        const label = lord.name.toUpperCase();
        if (t.text !== label) t.text = label;
        t.style.fontSize = Math.round(px);
        t.style.letterSpacing = Math.round(px * 0.18);
        t.style.fill = lighten(s.colorOf(a.lord), 0.45);
        t.position.set(sp.x, sp.y);
        t.alpha = 0.85 * fade;
        t.visible = true;
      }
    }
    for (let i = used; i < this.namePool.length; i++) this.namePool[i].visible = false;
  }

  private hovered(ui: UiState, b: BuildingView) {
    return !!ui.hover && Math.hypot(ui.hover.x - b.x, ui.hover.y - b.y) <= b.r + 6;
  }

  private drawZone(s: Scene, ui: UiState) {
    const g = this.zone;
    g.clear();
    this.updateOwnZone(s);
    this.ownZone.visible = false;
    this.fertility.visible = s.showFertility || (ui.tool.type === 'build' && ui.tool.kind === 'field');
    if (ui.tool.type !== 'build') return;
    if (ui.tool.kind === 'castle') {
      // pendant le placement : les zones interdites autour des autres châteaux
      for (const b of s.view.buildings) {
        // disques neutres (gris, légende en bas d'écran) : on ne les confond ni avec un royaume ni avec une alerte
        const z = this.cam.zoom;
        if (b.kind === 'castle' && b.owner !== s.me) g.circle(b.x, b.y, CONFIG.placement.minCastleDistance).fill({ color: 0x3c3c46, alpha: 0.2 }).stroke({ width: 1.5 / z, color: 0xe8e8f0, alpha: 0.55 });
        if (b.owner === NEUTRAL) g.circle(b.x, b.y, CONFIG.placement.neutralClearance).fill({ color: 0x3c3c46, alpha: 0.2 }).stroke({ width: 1.5 / z, color: 0xe8e8f0, alpha: 0.55 });
      }
      return;
    }
    // sa zone constructible : son propre territoire (contour clair)
    this.ownZone.visible = true;
    // tours : distance minimale entre deux de ses tours
    if (ui.tool.kind === 'tower') {
      for (const b of s.view.buildings) if (b.kind === 'tower' && b.owner === s.me) g.circle(b.x, b.y, CONFIG.tower.minSpacing).fill({ color: 0xc0392b, alpha: 0.1 }).stroke({ width: 2 / this.cam.zoom, color: 0xc0392b, alpha: 0.6 });
    }
    // champs : portée de propagation du feu autour de ses champs (l'entassement se paie)
    if (ui.tool.kind === 'field' && CONFIG.fire.enabled) {
      for (const b of s.view.buildings) if (b.kind === 'field' && b.owner === s.me && b.resource !== 'fish') g.circle(b.x, b.y, CONFIG.fire.fieldSpread).stroke({ width: 1.5 / this.cam.zoom, color: 0xff7a1a, alpha: 0.45 });
    }
  }

  private updateOwnZone(s: Scene) {
    const t = s.view.territory;
    if (!t || t.version === this.ownZoneVersion) return;
    this.ownZoneVersion = t.version;
    const g = this.ownZone, n = t.n, c = t.cell, me = t.ids.indexOf(s.me);
    g.clear();
    if (me < 0) return;
    // contour lissé (le même tracé que la carte politique) : plus de créneaux le long des rivières
    const loops = contours(n, c, (k) => t.owner[k] === me);
    for (const l of loops) if (!l.hole) g.poly(l.pts, true).fill({ color: 0xfff8e0, alpha: 0.1 });
    for (const l of loops) g.poly(l.pts, true);
    g.stroke({ width: 4, color: 0xfff1c8, alpha: 0.7 });
  }

  private drawPaths(s: Scene, ui: UiState) {
    const g = this.pathsG;
    const z = this.cam.zoom;
    g.clear();
    const polyline = (pts: Vec[], color: number, alpha: number, dashed: boolean) => {
      if (pts.length < 2) return;
      if (!dashed) {
        g.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
        g.stroke({ width: 3 / z, color, alpha, join: 'round' });
      } else {
        const dash = 14 / z;
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1], b = pts[i];
          const len = Math.hypot(b.x - a.x, b.y - a.y);
          for (let d = 0; d < len; d += dash * 2) {
            const e = Math.min(len, d + dash);
            g.moveTo(a.x + ((b.x - a.x) * d) / len, a.y + ((b.y - a.y) * d) / len).lineTo(a.x + ((b.x - a.x) * e) / len, a.y + ((b.y - a.y) * e) / len);
          }
        }
        g.stroke({ width: 3 / z, color, alpha });
      }
      const end = pts[pts.length - 1];
      g.circle(end.x, end.y, 6 / z).fill({ color, alpha });
    };
    // trajets en cours de mes armées (fins), celui de l'armée sélectionnée en évidence
    for (const a of s.armies) {
      if (a.owner !== s.me || !a.path || a.path.length === 0) continue;
      const selected = ui.selected?.t === 'army' && ui.selected.id === a.id;
      polyline([{ x: a.x, y: a.y }, ...a.path], INK, selected ? 0.75 : 0.25, false);
    }
    if (ui.plannedPath) polyline(ui.plannedPath, 0x8a2b1a, 0.9, true);
  }

  private drawPreview(s: Scene, ui: UiState) {
    const g = this.previewG;
    const z = this.cam.zoom;
    g.clear();
    if (ui.tool.type !== 'build' || !s.previewPos) return;
    const kind = ui.tool.kind;
    const ok = s.previewError === null;
    const color = ok ? 0x5bd17a : 0xff4d4d;
    const p = s.previewPos;
    if (kind === 'wall') {
      if (!ui.wallStart) {
        g.circle(p.x, p.y, 8).fill({ color, alpha: 0.8 });
        return;
      }
      const fake: BuildingView = { id: -1, owner: s.me, kind, x: ui.wallStart.x, y: ui.wallStart.y, x2: p.x, y2: p.y, r: 0, hp: 1, maxHp: 1, level: 0, garrison: 0, income: 0, growth: 1 };
      drawBuilding(g, fake, s.colorOf(s.me), 0.6);
      g.moveTo(fake.x, fake.y).lineTo(p.x, p.y).stroke({ width: 4 / z, color, alpha: 0.9 });
      return;
    }
    const fake: BuildingView = { id: -1, owner: s.me, kind, x: p.x, y: p.y, x2: p.x, y2: p.y, r: CONFIG.buildings[kind].radius, hp: 1, maxHp: 1, level: 0, garrison: 0, income: 0, growth: 1 };
    drawBuilding(g, fake, s.colorOf(s.me), 0.65);
    g.circle(p.x, p.y, fake.r + 6).stroke({ width: 3 / z, color });
    const tr = CONFIG.territory.radius[kind] ?? 0;
    if (tr > 0) g.circle(p.x, p.y, tr).stroke({ width: 2 / z, color: 0xffffff, alpha: 0.5 });
    if (kind === 'tower') {
      g.circle(p.x, p.y, CONFIG.tower.range).stroke({ width: 2 / z, color: 0xff7070, alpha: 0.6 });
      g.circle(p.x, p.y, CONFIG.tower.minSpacing).stroke({ width: 1.5 / z, color: 0xc0392b, alpha: 0.5 });
    }
    if (kind === 'field' && CONFIG.fire.enabled) g.circle(p.x, p.y, CONFIG.fire.fieldSpread).stroke({ width: 1.5 / z, color: 0xff7a1a, alpha: 0.6 });
  }

  /**
   * Étiquettes : garnisons en pastilles (couleur du propriétaire), armées en gros chiffres.
   * Niveau de détail selon le zoom, priorité en cas de chevauchement ; Tab maintenu : tout afficher.
   */
  private drawLabels(s: Scene, ui: UiState) {
    const L = this.labels;
    const cam = this.cam;
    const z = cam.zoom;
    const v = cam.view;
    const all = L.showAll;
    const inView = (x: number, y: number) => x > v.x - 50 && y > v.y - 50 && x < v.x + v.w + 50 && y < v.y + v.h + 50;
    const players = new Map(s.view.players.map((p) => [p.id, p]));
    const sel = ui.selected;
    // seuils de zoom : très loin (châteaux, sites riches, grosses armées), moyen (+ armées), proche (tout : villages, neutres)
    const far = z < 0.2 && !all, mid = z < 0.4 && !all;
    L.begin();
    const garrisoned = new Set(['castle', 'village', 'camp', 'site']);
    for (const b of s.view.buildings) {
      if (!garrisoned.has(b.kind) || !inView(b.x, b.y)) continue;
      const focus = (sel?.t === 'building' && sel.id === b.id) || this.hovered(ui, b);
      const neutral = b.owner === NEUTRAL;
      const mine = b.owner === s.me;
      const castle = b.kind === 'castle';
      const rich = b.kind === 'site' && b.level > 0;
      if (!focus && far && !castle && !rich) continue;
      if (!focus && mid && !castle && !rich) continue;
      const p = cam.toScreen(b.x, b.y);
      const small = !castle && !focus;
      const prio = focus ? 100 : castle ? (mine ? 75 : 70) : rich ? 45 : neutral ? 30 : mine ? 50 : 40;
      const badge = neutral ? 0x6d5a45 : darken(s.colorOf(b.owner), 0.8);
      if (b.garrison >= 0 && !b.stale) L.add(String(b.garrison), p.x, p.y + b.r * z + (small ? 9 : 11), 0xffffff, small ? 11 : 13, prio, badge);
      if (far && !focus) continue;
      // pâturage : bonus de production affiché sur le bâtiment qui en profite
      if (b.pasture) L.add(`🐑 +${b.pasture} % soldats`, p.x, p.y + b.r * z + (small ? 25 : 29), 0xa8e07a, 11, prio - 5);
      if (castle) {
        const o = players.get(b.owner);
        const lord = o?.overlord ? players.get(o.overlord) : null;
        L.add(s.nameOf(b.owner) + (lord ? ` (vassal de ${lord.name})` : ''), p.x, p.y - b.r * 1.75 * z - 16, lighten(s.colorOf(b.owner), 0.25), 13, focus ? 99 : 35);
        if (o?.traitor) L.add('Traître', p.x, p.y - b.r * 1.75 * z - 30, 0xe0605a, 12, focus ? 98 : 58);
        if (s.debugLabels && o?.personality && !mid) L.add(PERSONALITY_NAMES[o.personality], p.x, p.y - b.r * 1.75 * z - 32, 0xd8ccb0, 11, 10);
      } else if (neutral && (!mid || focus)) {
        L.add(BUILDING_DEFS[b.kind].name, p.x, p.y - b.r * z - 14, 0xf0e2c0, 12, focus ? 99 : 20);
      }
    }
    // sièges : où en sont les engins (le bonus défensif de la garnison tombe à mesure que la jauge se remplit)
    for (const a of s.view.armies) {
      if (a.sieging === null || a.assault === undefined) continue;
      const b = s.view.buildings.find((o) => o.id === a.sieging);
      if (!b || b.kind === 'wall' || !inView(b.x, b.y)) continue;
      const involved = a.owner === s.me || b.owner === s.me;
      if (far && !involved) continue;
      const p = cam.toScreen(b.x, b.y);
      const prep = a.siegeIn ?? 0;
      const txt = prep > 0 ? `⚙ Engins de siège dans ${prep} s` : a.assault >= 1 ? '⚙ Bonus défensif annulé' : `⚙ Bonus défensif −${Math.round(a.assault * 100)} %`;
      L.add(txt, p.x, p.y + b.r * z + 44, a.assault >= 1 ? 0xff7a5a : 0xf0c060, 11, involved ? 96 : 50);
    }
    for (const a of s.armies) {
      if (!inView(a.x, a.y)) continue;
      const focus = sel?.t === 'army' && sel.id === a.id;
      const mine = a.owner === s.me;
      if (far && !focus && a.count < (mine ? 30 : 100)) continue;
      // de loin, seules les grosses troupes estimées gardent leur chiffre (le macro visible, le micro caché)
      if (a.approx && !focus && ((far && a.count < 100) || (mid && a.count < 50))) continue;
      const p = cam.toScreen(a.x, a.y);
      const prio = focus ? 110 : (mine ? 90 : 80) + Math.min(9, a.count / 50);
      // armée = bannière à la couleur de son camp (une garnison = une pastille)
      L.add(a.approx ? `~${a.count}` : String(a.count), p.x + 4, p.y - a.r * z - 14, 0xffffff, a.count >= 100 ? 15 : 13, a.approx ? prio - 10 : prio, darken(s.colorOf(a.owner), a.approx ? 0.55 : 0.78), 'banner');
    }
    // batailles : compteurs en direct au-dessus de la barre d'équilibre
    for (const b of s.view.battles) {
      if (!inView(b.x, b.y)) continue;
      const total = Math.max(1, b.a.count + b.b.count), R = 26 + Math.sqrt(total) * 2.2;
      const p = cam.toScreen(b.x, b.y - R);
      L.add(`${b.a.count} ⚔ ${b.b.count}`, p.x, p.y - 40, 0xfff1c8, 15, 105);
    }
    // grandes marches hors de vue : effectif arrondi au départ de la flèche
    const shown = new Set(s.armies.map((a) => a.id));
    for (const m of s.view.marches) {
      if (shown.has(m.id) || !inView(m.x, m.y)) continue;
      const p = cam.toScreen(m.x, m.y);
      L.add(`~${m.count}`, p.x + 4, p.y - 16, 0xffffff, 15, 70, darken(s.colorOf(m.owner), 0.55), 'banner');
    }
    L.end();
  }
}
