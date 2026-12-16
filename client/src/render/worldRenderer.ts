// Rendu de la carte : terrain, bâtiments, armées, trajets, brouillard, aperçu de construction.
import { lapper } from '../perf';
import { Container, Graphics, Sprite, Text } from 'pixi.js';
import {
  BUILDING_DEFS, CONFIG, NEUTRAL, PERSONALITY_NAMES, TOWN_DEFS, approxGarrison, previewCells, territoryCosts, territoryRadius, type BuildingView, type EntityId, type PlayerId, type Terrain, type TerritoryCosts, type Vec, type WorldView,
  roadLines, wallCellHp, type RoadNet, type WagonView,
} from '@tdr/shared';
import type { UiState } from '../ui/state';
import { formatTime, modColor, modLabel } from '../ui/dom';
import type { Camera } from './camera';
import { Effects } from './effects';
import { Fog } from './fog';
import { InkFlow } from './inkFlow';
import { Crowds, drawFlag } from './crowd';
import { LieuSprites } from './lieuSprites';
import { Labels, type Box } from './labels';
import { darken, drawBuilding, drawEngine, drawStructures, INK, lighten, setHoldMasts, type ArmyDisplay } from './shapes';
import { holdMastFoot } from './lieuInk';
import { TerrainMesh } from './terrainShader';
import { drawWallLines, wallLines, type WallLine } from './walls';
import { contours, PoliticalMap, type BorderLoop, type NamePlace } from './politics';
import { fertilitySprite } from './fertility';
import { drawBlason, shieldPoly } from './blason';
import { threatLabel, type Threat } from '../ui/threats';
import { deName } from '../ui/relations';

export interface Scene {
  view: WorldView;
  armies: ArmyDisplay[];
  ghosts: BuildingView[];
  /** Étiquette de débogage (personnalité des bots). */
  debugLabels: boolean;
  me: PlayerId;
  colorOf(p: PlayerId): number;
  /** Motif du blason d'un royaume (−1 : aucun, neutres). */
  patternOf(p: PlayerId): number;
  nameOf(p: PlayerId): string;
  /** Résultat de la vérification de l'aperçu de construction (null = ok). */
  previewError: string | null;
  previewPos: Vec | null;
  /** Mur en cours de pose (touche P) : cases peintes, validité, cases de ma frontière où l'on peut peindre. */
  wallPreview?: { cells: number[]; ok: boolean; front: number[] } | null;
  /** Calque de fertilité forcé (touche F). */
  showFertility: boolean;
  /** Passage UI : relation d'un royaume avec moi, pour le liseré de relation sur la carte. */
  relationOf?(p: PlayerId): string;
  /** Menaces sur mes lieux (colonnes ennemies vues qui les attaquent ou marchent vers eux). */
  threats?: Map<EntityId, Threat>;
  /** Tick affiché, fractionnaire (flèches en vol). */
  tick?: number;
  /** Charrettes de recrues interpolées (rework « routes », étape 3). */
  wagons?: WagonView[];
}

/** Menaces sur mes lieux : anneau vermillon, bord de l'étiquette (rouge sombre ; plus vif si elles dépassent sa défense). */
const THREAT_RING = 0xd8402a;
const THREAT_BG = 0x5a2414;
const THREAT_STRONG = 0x9a1c10;

/** Couleurs des sortes de villes libres (mêmes que l'aperçu du menu). */
/** Mur : pierre. */
const WALL_STONE = CONFIG.wallLook.stone;
/** Ban (jouabilité 2b) : or de sa bannière et de sa flèche d'annonce. */
const BAN_GOLD = 0xe0b040;
const TOWN_COLORS: Record<string, number> = { bourg: 0xc8bca8, fertile: 0x8fd06a, passage: 0xb07a48, riche: 0xf2c84a };
const RES_COLORS = { gold: 0xf2c230, fish: 0x3f8fd8 } as const;
/** Routes : terre battue, nettement plus sombre que le sable des rives (écart OKLab avec le sable, une fois posée
 *  sur lui : 0,23 pavée, 0,19 moyenne, 0,12 qui s'efface ; l'ancien ocre clair 0xd9c08a n'en était qu'à 0,04). */
const ROAD_COLOR = 0xa87a48;
export const RES_NAMES = { gold: 'Filon d’or', fish: 'Pêcherie' } as const;

export class WorldRenderer {
  readonly world = new Container();
  readonly labels = new Labels();
  readonly fog = new Fog();
  readonly effects: Effects;
  readonly terrain: TerrainMesh;
  private zone = new Graphics();
  /** Hors-carte : ombre portée sous la carte et filet d'encre sur son bord (redessinés au changement de zoom). */
  private shadowG = new Graphics();
  private frameG = new Graphics();
  private frameZoom = -1;
  private ghostsG = new Graphics();
  /** Routes commerciales (sous les bâtiments) et caravanes (au niveau des armées). */
  private routesG = new Graphics();
  private caravansG = new Graphics();
  private buildingsG = new Graphics();
  /** Deux dessins par lieu, gardés tant que leur clé ne change pas : le corps (lieu, aménagements ; retracé
   *  rarement) puis ses anneaux (garnison, menace, choix…), dans cet ordre ; les sièges de l'ancien jeu par-dessus. */
  private lieuxC = new Container();
  private lieuCache = new Map<EntityId, { g: Graphics; key: string; o: Graphics; okey: string }>();
  private siegesG = new Graphics();
  private armiesG = new Graphics();
  private wallsG = new Graphics();
  private wallGeo = new Map<number, { key: string; lines: WallLine[] }>();
  private frontKey = '';
  private frontLines: WallLine[] = [];
  private crowds = new Crowds();
  /** Fusion de deux armées : les gélules de l'absorbée rejoignent l'autre régiment. */
  absorbArmy(from: number, into: number) { this.crowds.absorb(from, into); }
  private lieuSprites = new LieuSprites();
  private lastFrame = 0;
  private pathsG = new Graphics();
  /** Cibles notées pour un envoi partagé (point 3) : anneau et numéro. */
  private targetsC = new Container();
  private targetTexts: Text[] = [];
  private fxG = new Graphics();
  private previewG = new Graphics();
  /** Placement : emplacements de départ (écus vides ou pris). */
  private spotsG = new Graphics();
  /** Aperçu de construction : cases que le bâtiment gagnerait (même propagation que le territoire), recalculées au
   *  plus toutes les `politics.previewEvery` s quand la souris bouge. */
  private costs: TerritoryCosts;
  private previewKey = '';
  private previewAt = 0;
  private previewLoops: { pts: number[]; hole: boolean }[] = [];
  /** Au-dessus du brouillard : flèches des grandes marches, lignes diplomatiques (Tab). */
  private overG = new Graphics();
  readonly politics = new PoliticalMap();
  private ink: InkFlow;
  /** Frontières des royaumes (contour net de la couleur du royaume), redessinées au changement de territoire ou de zoom. */
  /** Frontières : sous-frontières, puis une passe par trait (relations, liserés, encre, filigrane), un dessin par
   *  royaume dans chaque passe. */
  private bordersC = new Container();
  private subBordersG = new Graphics();
  private subBordersKey = '';
  private relC = new Container();
  private colC = new Container();
  private inkC = new Container();
  private filC = new Container();
  private relCache = new Map<string, { g: Graphics; key: string }>();
  private colCache = new Map<string, { g: Graphics; key: string }>();
  private inkCache = new Map<string, { g: Graphics; key: string }>();
  private filCache = new Map<string, { g: Graphics; key: string }>();
  /** Survol d'un château ou d'un village : ce qui partirait avec lui (redessiné au changement de cible ou de zoom). */
  private takeawayG = new Graphics();
  private takeawayKey = '';
  /** Noms des royaumes (écran, sous les étiquettes). */
  private names = new Container();
  private namePool: Text[] = [];
  private fxTexts = new Container();
  private fertility: Sprite;
  /** Ressources spéciales, batailles en cours (poussière, barre d'équilibre). */
  private resourcesG = new Graphics();
  private battlesG = new Graphics();
  /** Rework « routes » : flèches, villages en feu, réticule sur mes lieux visés, portée et fief d'un fort choisi. */
  private routeFxG = new Graphics();
  /** Rework « routes » (étape 3) : ponts brûlés et charrettes, sous les armées ; compte à rebours des ponts. */
  private wagonsG = new Graphics();
  private bridgeC = new Container();
  private bridgeTexts: Text[] = [];
  /** Contour de sa zone constructible (recalculé à chaque nouvelle version du territoire). */
  private ownZone = new Graphics();
  private ownZoneVersion = -1;

  /** Dernière garnison vue de chaque lieu (affichée « 40? » quand il passe hors de vue). */
  private lastSeen = new Map<number, number>();
  private navW: number;
  private navCell: number;
  private navH: number;

  constructor(terrain: Terrain, private cam: Camera, private readonly net: RoadNet | null = null) {
    setHoldMasts(!!net);
    this.costs = territoryCosts(terrain);
    this.navW = terrain.w;
    this.navCell = terrain.cell;
    this.navH = terrain.h;
    this.terrain = new TerrainMesh(terrain);
    // gués (les armées ne traversent l'eau que là) : dessinés par le shader du terrain, exactement sur les cases de gué
    this.ink = new InkFlow(this.politics);
    this.fertility = fertilitySprite(terrain);
    this.world.addChild(this.shadowG, this.terrain.mesh, this.fertility, this.ink.mesh, this.bordersC, this.takeawayG, this.zone, this.ownZone, this.routesG, this.resourcesG, this.ghostsG, this.lieuSprites.container, this.buildingsG, this.lieuxC, this.siegesG, this.wallsG, this.pathsG, this.targetsC, this.caravansG, this.wagonsG, this.bridgeC, this.crowds.container, this.armiesG, this.battlesG, this.routeFxG, this.fxG, this.fog.sprite, this.frameG, this.overG, this.previewG, this.spotsG);
    if (net) drawRoadNet(this.routesG, net);
    this.effects = new Effects(this.fxG, this.fxTexts, cam);
    this.bordersC.addChild(this.subBordersG, this.relC, this.colC, this.inkC, this.filC);
    this.labels.root.addChild(this.fxTexts);
    this.labels.root.addChildAt(this.names, 0);
  }

  /** Frontières : liseré de la couleur du royaume à l'intérieur de sa zone, posé sur un trait sombre fin qui suit
   *  la frontière exacte ; deux voisins se lisent donc côte à côte. */
  private drawBorders(show: boolean, myLord: string | null, rel: (p: PlayerId) => string = () => '', myColor = 0xffffff) {
    const z = this.cam.zoom, P = CONFIG.politics, U = CONFIG.lieux.ui;
    const zq = Math.round(Math.log2(z) * 6);
    this.bordersC.visible = show;
    if (!show) return;
    // frontières qui changent : l'ancienne s'efface et la nouvelle apparaît pendant que l'encre coule
    const now = performance.now() / 1000;
    const items: { id: PlayerId; key: string; color: number; loops: BorderLoop[]; a: number }[] = [];
    for (const b of this.politics.borders) items.push({ ...b, key: `${b.id}`, a: Math.sqrt(this.politics.fadeOf(b.id, now)) });
    for (const [id, f] of this.politics.fades) {
      const t = this.politics.fadeOf(id, now);
      if (t < 1) items.push({ id, key: `${id}~`, color: f.color, loops: f.old, a: 1 - t });
    }
    const px = 1 / Math.pow(2, zq / 6); // un pixel écran, en unités du monde
    // un dessin par royaume et par passe, retracé seulement si sa frontière, le zoom ou sa relation change ; le fondu
    // passe par l'opacité du dessin (aucun retraçage pendant que l'encre coule). Les passes gardent l'ordre : relations,
    // liserés, traits d'encre, filigrane, chacune royaume après royaume.
    const pass = (c: Container, cache: Map<string, { g: Graphics; key: string }>, draw: ((g: Graphics, it: (typeof items)[number]) => void) | null, key: (it: (typeof items)[number]) => string) => {
      const seen = new Set<string>();
      let idx = 0;
      for (const it of items) {
        const k = draw ? key(it) : '';
        if (!draw || !k) continue;
        seen.add(it.key);
        let e = cache.get(it.key);
        if (!e) { e = { g: new Graphics(), key: '' }; cache.set(it.key, e); }
        if (c.children[idx] !== e.g) c.addChildAt(e.g, idx);
        idx++;
        e.g.alpha = it.a;
        if (e.key === k) continue;
        e.key = k;
        e.g.clear();
        draw(e.g, it);
      }
      for (const [k, e] of cache) if (!seen.has(k)) { e.g.destroy(); cache.delete(k); }
    };
    const geo = (it: (typeof items)[number]) => `${zq}:${this.loopSig(it.loops)}`;
    // sous-frontières entre châteaux d'un même royaume : pointillé d'encre fin, sous les frontières des royaumes
    const subKey = z >= P.subBorderMinZoom && this.politics.subBorders.length ? `${this.politics.version}:${zq}` : '';
    if (subKey !== this.subBordersKey) {
      this.subBordersKey = subKey;
      this.subBordersG.clear();
      if (subKey) {
        for (const line of this.politics.subBorders) dashedLine(this.subBordersG, line, P.subBorderDash * px, P.subBorderGap * px);
        this.subBordersG.stroke({ width: P.subBorderPx * px, color: INK, alpha: P.subBorderAlpha });
      }
    }
    const inner = (hole: boolean) => (hole ? 0 : 1); // liseré du côté de la zone (enclave : de l'autre côté du polygone)
    // passage UI : liseré de relation, juste à l'intérieur du liseré du royaume. Allié : ma couleur, plein ; en guerre :
    // rouge, en tirets ; pacte : bleu ciel, en pointillé ; neutre : rien.
    const W = (P.borderPx + U.relationPx) * px;
    pass(this.relC, this.relCache, (g, b) => {
      const r = rel(b.id);
      const color = r === 'ally' ? myColor : r === 'war' ? REL_WAR : REL_PACT;
      for (const l of b.loops) {
        if (r === 'ally') { g.poly(l.pts, true).stroke({ width: W, color, alpha: 0.95, alignment: inner(l.hole), join: 'round' }); continue; }
        // guerre : des hachures vermillon en travers de la frontière, comme un front sur une carte de campagne
        if (r === 'war') {
          ticks(g, [...l.pts, l.pts[0], l.pts[1]], U.warTickGap * px, U.warTickLen * px);
          g.stroke({ width: U.warTickPx * px, color, alpha: 0.95, cap: 'round' });
          continue;
        }
        // pacte : des points ronds (tiret quasi nul, bouts ronds)
        dashedLine(g, [...l.pts, l.pts[0], l.pts[1]], 0.5 * px, (U.relationGap + W / px) * px);
        g.stroke({ width: W, color, alpha: 0.95, alignment: inner(l.hole), cap: 'round' });
      }
    }, (b) => { const r = rel(b.id); return r === 'ally' || r === 'war' || r === 'pact' ? `${geo(b)}:${r}:${r === 'ally' ? myColor : ''}` : ''; });
    pass(this.colC, this.colCache, (g, b) => {
      for (const l of b.loops) g.poly(l.pts, true).stroke({ width: P.borderPx * px, color: b.color, alpha: 0.95, alignment: inner(l.hole), join: 'round' });
    }, (b) => `${geo(b)}:${b.color}`);
    pass(this.inkC, this.inkCache, (g, b) => {
      for (const l of b.loops) g.poly(l.pts, true).stroke({ width: P.inkPx * px, color: INK, alpha: P.inkAlpha, join: 'round' });
    }, geo);
    // mon royaume : le filigrane des copistes, juste à l'intérieur de la frontière (tirets vermillon, puis points bleus)
    const F = P.filigree;
    pass(this.filC, this.filCache, (g, b) => {
      for (const l of b.loops) {
        const red = inset(l.pts, F.redInsetPx * px, l.hole), blue = inset(l.pts, F.blueInsetPx * px, l.hole);
        dashedLine(g, [...red, red[0], red[1]], F.redDashPx * px, F.redGapPx * px);
        g.stroke({ width: F.redPx * px, color: F.red, alpha: 0.95, cap: 'round' });
        dashedLine(g, [...blue, blue[0], blue[1]], 0.5 * px, F.blueGapPx * px);
        g.stroke({ width: F.bluePx * px, color: F.blue, alpha: 0.95, cap: 'round' });
      }
    }, (b) => (b.id === myLord ? geo(b) : ''));
  }

  /** Signature d'un tracé de frontière (même contenu → même signature), pour ne pas le retracer à chaque version du
   *  territoire quand ce royaume n'a pas changé. */
  private loopSig(loops: BorderLoop[]): string {
    const known = this.sigs.get(loops);
    if (known !== undefined) return known;
    let n = 0, h1 = 0, h2 = 0;
    for (const l of loops) {
      n += l.pts.length + (l.hole ? 1e6 : 0);
      for (let i = 0; i < l.pts.length; i++) { const v = l.pts[i]; h1 = (h1 + v * (i + 1)) % 1e12; h2 = (h2 * 31 + Math.round(v * 1000)) % 2147483647; }
    }
    const sig = `${loops.length}.${n}.${h1}.${h2}`;
    this.sigs.set(loops, sig);
    return sig;
  }
  private sigs = new WeakMap<BorderLoop[], string>();

  /** Bord de la carte : ombre douce sur le hors-carte (quelques bandes de plus en plus claires) et filet d'encre. */
  private drawFrame(z: number) {
    const C = CONFIG.camera, S = CONFIG.world.size, steps = 6;
    this.frameZoom = z;
    const sh = this.shadowG.clear();
    for (let i = steps; i >= 1; i--) {
      const r = (C.shadowPx / z) * i / steps;
      sh.roundRect(-r, -r, S + 2 * r, S + 2 * r, r).fill({ color: 0x000000, alpha: C.shadowAlpha / steps });
    }
    this.frameG.clear().rect(0, 0, S, S).stroke({ width: C.framePx / z, color: C.frameColor, alpha: C.frameAlpha, alignment: 0 });
  }

  /** Observation (partie personnalisée) : vision totale, pas de voile hors de vue. */
  revealAll = false;

  /** Contour d'une colonne à l'écran : la nuée dessinée (`render/crowd.ts`), au moins son cercle ; centre vertical
   *  `cy` (la nuée monte au-dessus de son centre), demi-axes `rx`, `ry` (unités du monde). */
  armyShape(a: { id: number; x: number; y: number; r: number }): { cy: number; rx: number; ry: number } {
    const e = this.crowds.extent(a.id);
    if (!e) return { cy: a.y, rx: a.r, ry: a.r };
    return { cy: a.y - (e.top - e.bottom) / 2, rx: Math.max(a.r, e.rx), ry: Math.max(a.r, (e.top + e.bottom) / 2) };
  }

  render(s: Scene, ui: UiState, now: number) {
    const z = this.cam.zoom;
    const { view } = s;
    const lap = lapper();
    this.terrain.update(now / 1000);
    if (z !== this.frameZoom) this.drawFrame(z);
    this.fog.sprite.visible = view.phase !== 'placement' && view.me.alive && !this.revealAll;
    this.drawZone(s, ui);
    // carte politique : nette de loin, discrète de près (le détail prime)
    const zf = CONFIG.politics.zoomFade;
    this.ink.update(z < zf.fromZoom ? 1 : Math.max(zf.min, 1 - (z - zf.fromZoom) * zf.perZoom));
    this.drawBorders(view.phase !== 'placement', view.me.id, s.relationOf, s.colorOf(s.me));
    this.drawTakeaway(s, ui);
    lap('rendu : carte (terrain, encre, frontières)');

    this.ghostsG.clear();
    for (const b of s.ghosts) drawBuilding(this.ghostsG, b, darken(s.colorOf(b.owner), 0.8), 0.5);

    for (const b of view.buildings) if (b.garrison >= 0) this.lastSeen.set(b.id, b.garrison);
    const g = this.buildingsG;
    g.clear();
    const sel = ui.selected;
    // villages qui suivent leur seigneur (`lieux.rally`) : ceux que tient le lieu survolé ou choisi sont entourés d'or
    const holder = view.buildings.find((o) => this.hovered(ui, o))?.id ?? (sel?.t === 'building' ? sel.id : undefined);
    // lieux en images (assets de Paul, débranchés par `lieux.sprites.enabled`) ; sinon dessin à l'encre
    const pics = CONFIG.lieux.sprites.enabled;
    if (pics) this.lieuSprites.update(view.buildings, (b) => (b.build ? 0.45 : 1));
    this.lieuSprites.container.visible = pics;
    // réservoirs (`lieux.reservoir`) : sous chacun de mes lieux, une tache de ma couleur qui grandit avec sa garnison,
    // dessinée avant tous les lieux pour ne jamais en recouvrir un
    const RV = CONFIG.lieux.reservoir;
    for (const b of view.buildings) {
      if (b.owner !== s.me || !b.cap || b.garrison < RV.markFrom) continue;
      const R = b.r * (b.kind === 'castle' ? 1.5 : 1) + Math.min(RV.markMax, RV.markPer * Math.sqrt(b.garrison));
      const c = s.colorOf(b.owner);
      g.circle(b.x, b.y, R).fill({ color: c, alpha: RV.markAlpha }).stroke({ width: 1.5 / Math.max(z, 0.3), color: darken(c, 0.7), alpha: 0.6 });
    }
    // un dessin par lieu, refait seulement quand ce qu'il montre change (`lieuKey`) : reconstruire tous les lieux à
    // chaque image coûtait 7 à 14 ms (mesure du 2026-12-14) ; l'ordre et le tracé restent ceux d'avant
    const seen = new Set<EntityId>();
    const kids = this.lieuxC.children;
    view.buildings.forEach((b, idx) => {
      seen.add(b.id);
      let e = this.lieuCache.get(b.id);
      if (!e) { e = { g: new Graphics(), key: '', o: new Graphics(), okey: '' }; this.lieuCache.set(b.id, e); }
      if (kids[2 * idx] !== e.g) this.lieuxC.addChildAt(e.g, 2 * idx);
      if (kids[2 * idx + 1] !== e.o) this.lieuxC.addChildAt(e.o, 2 * idx + 1);
      const [key, okey] = this.lieuKey(b, s, ui, now, z, holder, pics);
      if (key !== e.key) {
        e.key = key;
        const g = e.g;
        g.clear();
        const pic = pics ? this.lieuSprites.pick(b) : undefined;
        if (pic) {
          // les miens : un anneau blanc (le disque clair masquerait l'image) ; un château porte le blason de son maître
          if (b.owner === s.me) g.circle(b.x, b.y, b.r + 4).stroke({ width: 2.2 / z, color: 0xffffff, alpha: 0.95 });
          if (b.kind === 'castle' && b.owner !== NEUTRAL) drawBlason(g, b.x, b.y + b.r * 0.35, Math.max(10, b.r * 0.6), s.colorOf(b.owner), s.patternOf(b.owner), b.build ? 0.45 : 1);
          // aménagements : celui que montre l'image n'est pas redessiné, les autres (et les chantiers) restent
          drawStructures(g, pic.shows ? { ...b, structures: b.structures?.map((st) => (st && st.kind === pic.shows && st.next === 0 ? null : st)) } : b, z);
        } else {
          // les miens : un contour blanc sous le bâtiment (ma couleur se repère d'un coup d'œil)
          if (b.owner === s.me && b.kind !== 'field') g.circle(b.x, b.y, b.r + 4).fill({ color: 0xffffff, alpha: 0.28 }).stroke({ width: 2.2 / z, color: 0xffffff, alpha: 0.95 });
          // village neutre qui se rallie (`routes.villageJoin`) : sa couleur gagne peu à peu celle du royaume
          const color = b.join ? mixColor(s.colorOf(b.owner), s.colorOf(b.join.to), b.join.f) : s.colorOf(b.owner);
          drawBuilding(g, b, color, b.build ? 0.45 : 1, now / 100, s.patternOf(b.owner), z);
          drawStructures(g, b, z);
        }
        if (b.build) {
          // chantier (château de l'ancien jeu) : échafaudage (anneau en pointillés) et avancement des travaux
          const R = b.r + 6, done = 1 - b.build / CONFIG.castles.buildSeconds;
          for (let k = 0; k < 12; k++) {
            const a0 = (k / 12) * Math.PI * 2;
            g.moveTo(b.x + Math.cos(a0) * R, b.y + Math.sin(a0) * R).arc(b.x, b.y, R, a0, a0 + Math.PI / 12).stroke({ width: 2.5 / z, color: 0x6b4a2a, alpha: 0.9 });
          }
          g.moveTo(b.x, b.y - R - 4 / z).arc(b.x, b.y, R + 4 / z, -Math.PI / 2, -Math.PI / 2 + Math.max(0.02, done) * Math.PI * 2).stroke({ width: 3 / z, color: 0xf0c060, alpha: 0.95 });
        }
      }
      if (okey === e.okey) return;
      e.okey = okey;
      const g = e.o;
      g.clear();
      if (b.cap && b.garrison >= 0 && b.owner !== NEUTRAL) {
        // garnison / plafond : anneau qui se remplit (couleur du maître), plein = production arrêtée
        const R = b.r + 5, f = Math.min(1, b.garrison / b.cap);
        g.circle(b.x, b.y, R).stroke({ width: 4 / z, color: INK, alpha: 0.35 });
        if (f > 0) g.moveTo(b.x, b.y - R).arc(b.x, b.y, R, -Math.PI / 2, -Math.PI / 2 + Math.max(0.02, f) * Math.PI * 2).stroke({ width: 3 / z, color: f >= 1 ? 0xfff1c8 : lighten(s.colorOf(b.owner), 0.2), alpha: 0.95 });
      }
      const threat = b.owner === s.me ? s.threats?.get(b.id) : undefined;
      if (threat) {
        // menacé : anneau vermillon qui bat, plus épais si les ennemis dépassent sa défense
        const R = b.r * (b.kind === 'castle' ? 1.5 : 1) + 12, pulse = 0.75 + 0.25 * Math.sin(now / 180);
        g.circle(b.x, b.y, R).stroke({ width: (threat.strong ? 5 : 3.5) / Math.max(z, 0.5), color: THREAT_RING, alpha: pulse });
      }
      if (holder !== undefined && (b.heldBy === holder || (b.id === holder && b.heldBy !== undefined))) {
        // village tenu par le lieu survolé (ou lieu qui tient le village survolé) : anneau d'or en pointillé
        const R = b.r + 8, n = 14;
        for (let k = 0; k < n; k++) { const a0 = (k / n) * Math.PI * 2; g.moveTo(b.x + Math.cos(a0) * R, b.y + Math.sin(a0) * R).arc(b.x, b.y, R, a0, a0 + Math.PI / n); }
        g.stroke({ width: 2.6 / Math.max(z, 0.5), color: 0xf2c84a, alpha: 0.95 });
      }
      if (b.join) {
        // village neutre qui se rallie : arc fin de la couleur du royaume (en pointillé s'il est arrêté par une armée)
        const R = b.r + CONFIG.routes.look.joinRing, c = s.colorOf(b.join.to), w = 2 / Math.max(z, 0.5);
        if (b.join.paused) {
          for (let k = 0; k < 16; k++) { const a0 = (k / 16) * Math.PI * 2; g.moveTo(b.x + Math.cos(a0) * R, b.y + Math.sin(a0) * R).arc(b.x, b.y, R, a0, a0 + Math.PI / 16); }
          g.stroke({ width: w, color: c, alpha: 0.7 });
        } else g.moveTo(b.x, b.y - R).arc(b.x, b.y, R, -Math.PI / 2, -Math.PI / 2 + Math.max(0.03, b.join.f) * Math.PI * 2).stroke({ width: w, color: c, alpha: 0.9 });
      }
      if (b.rally) {
        // village qui va passer à un autre royaume : anneau de sa couleur qui se remplit jusqu'au passage
        const R = b.r + 12, f = 1 - b.rally.left / Math.max(1, CONFIG.lieux.rally.delay);
        g.circle(b.x, b.y, R).stroke({ width: 2 / Math.max(z, 0.5), color: INK, alpha: 0.35 });
        g.moveTo(b.x, b.y - R).arc(b.x, b.y, R, -Math.PI / 2, -Math.PI / 2 + Math.max(0.03, f) * Math.PI * 2).stroke({ width: 3.5 / Math.max(z, 0.5), color: s.colorOf(b.rally.to), alpha: 0.95 });
      }
      if (b.encircled) {
        // encerclé : une chaîne de maillons sombres autour du lieu
        const R = b.r + 9, n = 16;
        for (let k = 0; k < n; k++) {
          const a0 = (k / n) * Math.PI * 2, x = b.x + Math.cos(a0) * R, y = b.y + Math.sin(a0) * R;
          g.ellipse(x, y, (k % 2 ? 2.2 : 4.2) / Math.max(z, 0.5), (k % 2 ? 4.2 : 2.2) / Math.max(z, 0.5));
        }
        g.stroke({ width: 1.8 / Math.max(z, 0.5), color: 0x2a2420, alpha: 0.95 });
      }
      if (ui.picked.includes(b.id)) {
        // lieu choisi comme source d'envoi : double anneau clair
        g.circle(b.x, b.y, b.r + 11).stroke({ width: 3.5 / z, color: 0xfff6d8 }).circle(b.x, b.y, b.r + 11 + 3 / z).stroke({ width: 1.5 / z, color: INK, alpha: 0.7 });
      }
      if (ui.guide.includes(b.id)) {
        // guide du début : neutre facile, anneau doré qui pulse
        const R = b.r + 14 + 4 * Math.sin(now / 220);
        g.circle(b.x, b.y, R).stroke({ width: 3 / z, color: 0xf2c84a, alpha: 0.95 });
      }
      const selected = sel?.t === 'building' && sel.id === b.id && !ui.picked.includes(b.id);
      if (selected) {
        g.circle(b.x, b.y, b.r + 8).stroke({ width: 3 / z, color: 0xfff6d8 }).circle(b.x, b.y, b.r + 8 + 2.5 / z).stroke({ width: 1.5 / z, color: INK, alpha: 0.6 });
      }
        });
    for (const [id, e] of this.lieuCache) if (!seen.has(id)) { e.g.destroy(); e.o.destroy(); this.lieuCache.delete(id); }
    const sg = this.siegesG;
    sg.clear();
    // sièges (barre circulaire), pillage, portée de tir des châteaux
    for (const b of view.buildings) {
      const R = b.r + 16 / Math.max(z, 0.4), top = { x: b.x, y: b.y - R };
      if (b.siege) {
        // moveTo au départ de l'arc : sinon Pixi le relie au dernier point
        sg.circle(b.x, b.y, R).stroke({ width: 6 / z, color: INK, alpha: 0.45 });
        sg.moveTo(top.x, top.y).arc(b.x, b.y, R, -Math.PI / 2, -Math.PI / 2 + Math.max(0.02, b.siege.p) * Math.PI * 2)
          .stroke({ width: 5 / z, color: b.owner === s.me ? 0xff4a2a : 0xf0a020, alpha: 0.95, cap: 'round' });
        if (b.blocked) {
          // château bloqué (aucune armée ne sort) : quatre verrous d'encre barrent l'anneau de siège
          const w = 8 / z;
          for (let k = 0; k < 4; k++) {
            const ang = Math.PI / 4 + (k * Math.PI) / 2, c = Math.cos(ang), sn = Math.sin(ang);
            sg.moveTo(b.x + c * (R - w), b.y + sn * (R - w)).lineTo(b.x + c * (R + w), b.y + sn * (R + w));
          }
          sg.stroke({ width: 4 / z, color: INK, alpha: 0.95, cap: 'round' });
        }
      }
      if (b.raided) {
        const k = b.r * 0.7;
        sg.moveTo(b.x - k, b.y - k).lineTo(b.x + k, b.y + k).moveTo(b.x + k, b.y - k).lineTo(b.x - k, b.y + k).stroke({ width: 4 / z, color: 0xd9302a, alpha: 0.6 + 0.3 * Math.sin(now / 150) });
      }
    }
    lap('rendu : lieux');
    this.drawRoutes(s, now, ui);
    this.drawResources(s, ui);
    lap('rendu : routes');

    this.drawWalls(s);
    const ag = this.armiesG;
    ag.clear();
    // armées en nuée de chevaliers (`render/crowd.ts`) ; la bannière du royaume à côté
    lap('rendu : murs');
    this.crowds.update(s.armies, (a) => s.colorOf(a.owner), z, this.lastFrame ? now - this.lastFrame : 16, s.view.battles);
    this.lastFrame = now;
    lap('rendu : armées (nuée)');
    for (const a of s.armies) {
      // anneaux autour de la nuée dessinée (ellipse), au moins autour du cercle de la colonne
      const e = this.armyShape(a), ring = (d: number) => ag.ellipse(a.x, e.cy, e.rx + d, e.ry + d);
      drawBlason(ag, a.x - e.rx - 5, e.cy - e.ry * 0.35 - 10 / z, Math.max(9, 14 / z), s.colorOf(a.owner), s.patternOf(a.owner), a.approx ? 0.55 : 1);
      if (ui.columns.includes(a.id)) {
        // colonne choisie pour un nouvel ordre : double anneau clair, comme un lieu choisi
        ring(9).stroke({ width: 3.5 / z, color: 0xfff6d8 }); ring(9 + 3 / z).stroke({ width: 1.5 / z, color: INK, alpha: 0.7 });
      } else if (sel?.t === 'army' && sel.id === a.id) { ring(7).stroke({ width: 3 / z, color: 0xfff6d8 }); ring(7 + 2.5 / z).stroke({ width: 1.5 / z, color: INK, alpha: 0.6 }); }
      if (a.sieging !== null) ring(4 + 3 * Math.sin(now / 90)).stroke({ width: 3 / z, color: 0xd9302a, alpha: 0.9 });
      if (a.breach) {
        // ronge un mur : éclats de pierre qui battent autour de la colonne
        const R = a.r + 6 + 2 * Math.sin(now / 120);
        ag.circle(a.x, a.y, R).stroke({ width: 3 / z, color: WALL_STONE, alpha: 0.95 }).circle(a.x, a.y, R + 2.5 / z).stroke({ width: 1.2 / z, color: INK, alpha: 0.8 });
      }
      if (a.ban) {
        // ban : flèche d'annonce dorée vers le lieu visé (vue de tous) et une bannière au-dessus de la colonne
        const { tx, ty } = a.ban, dx = tx - a.x, dy = ty - a.y, d = Math.hypot(dx, dy), zz = Math.max(z, 0.15);
        if (d > a.r + 30 && a.battle === undefined) {
          const ux = dx / d, uy = dy / d, x0 = a.x + ux * (a.r + 14), y0 = a.y + uy * (a.r + 14), x1 = tx - ux * 34, y1 = ty - uy * 34;
          dashedLine(ag, [x0, y0, x1, y1], 18 / zz, 14 / zz);
          ag.stroke({ width: 3.5 / z, color: BAN_GOLD, alpha: 0.75, cap: 'round' });
          const hl = 18 / Math.max(z, 0.25), hw = 9 / Math.max(z, 0.25);
          ag.poly([x1 + ux * hl, y1 + uy * hl, x1 - uy * hw, y1 + ux * hw, x1 + uy * hw, y1 - ux * hw], true).fill({ color: BAN_GOLD, alpha: 0.85 }).stroke({ width: 1.5 / z, color: INK, alpha: 0.8 });
        }
        const k = Math.max(1, 0.8 / Math.max(z, 0.3)), px = a.x - a.r - 6 * k, py = a.y + a.r * 0.5, h = 34 * k, wv = 3 * Math.sin(now / 260);
        ag.moveTo(px, py).lineTo(px, py - h).stroke({ width: 2.2 * k, color: INK, alpha: 0.9, cap: 'round' });
        ag.poly([px, py - h, px - 20 * k, py - h + 6 * k + wv * k * 0.3, px, py - h + 13 * k], true).fill({ color: BAN_GOLD, alpha: a.approx ? 0.7 : 1 }).stroke({ width: 1.2 * k, color: INK, alpha: 0.85 });
        ag.circle(px - 7 * k, py - h + 6.5 * k, 2.6 * k).fill({ color: s.colorOf(a.owner) });
      }
      if (a.engine) {
        // engin de siège : flèche d'annonce rouge vers ce qu'il vise (vue de tous), et l'engin derrière la colonne
        const { tx, ty } = a.engine, dx = tx - a.x, dy = ty - a.y, d = Math.hypot(dx, dy);
        if (d > a.r + 30) {
          const ux = dx / d, uy = dy / d, x0 = a.x + ux * (a.r + 14), y0 = a.y + uy * (a.r + 14), x1 = tx - ux * 34, y1 = ty - uy * 34;
          const pulse = 0.65 + 0.3 * Math.sin(now / 220);
          dashedLine(ag, [x0, y0, x1, y1], 26 / Math.max(z, 0.15), 14 / Math.max(z, 0.15));
          ag.stroke({ width: 5 / z, color: 0xd94a2a, alpha: pulse, cap: 'round' });
          const hl = 22 / Math.max(z, 0.25), hw = 11 / Math.max(z, 0.25);
          ag.poly([x1 + ux * hl, y1 + uy * hl, x1 - uy * hw, y1 + ux * hw, x1 + uy * hw, y1 - ux * hw], true).fill({ color: 0xd94a2a, alpha: pulse }).stroke({ width: 1.5 / z, color: INK, alpha: 0.8 });
        }
        const hx = Math.cos(a.heading ?? 0), hy = Math.sin(a.heading ?? 0);
        drawEngine(ag, a.x - hx * (a.r + 16), a.y - hy * (a.r + 16) + 6, Math.max(1, 0.9 / Math.max(z, 0.3)), a.approx ? 0.7 : 1);
      }
    }
    lap('rendu : colonnes (blasons, flèches)');
    this.drawBattles(s, now);
    this.drawRouteFx(s, ui, now);
    this.drawWagons(s, now);
    lap('rendu : batailles');

    this.drawPaths(s, ui);
    this.drawOver(s);
    this.effects.draw(now);
    this.drawPreview(s, ui);
    this.drawSpots(s, ui);
    lap('rendu : chemins, effets, aperçus');
    this.drawLabels(s, ui);
    this.drawNames(s);
    lap('rendu : étiquettes et noms');
  }

  /** Placement : un écu par emplacement de départ. Libre : écu vide (parchemin, trait d'encre) ; pris : blason de qui
   *  l'a pris, plus pâle ; le mien : anneau blanc. Survolé : le cercle des lieux comptés autour et un trait vers chacun. */
  private drawSpots(s: Scene, ui: UiState) {
    const g = this.spotsG, z = this.cam.zoom, spots = s.view.spots;
    g.clear();
    if (s.view.phase !== 'placement' || !spots.length) return;
    const w = Math.max(44, 30 / z);
    const hov = spots[ui.spotHover];
    if (hov) {
      const R = CONFIG.lieux.placement.near;
      g.circle(hov.x, hov.y, R).fill({ color: 0xfff6d8, alpha: 0.08 }).stroke({ width: 2 / z, color: 0xfff6d8, alpha: 0.8 });
      for (const b of s.view.buildings) {
        if (b.owner !== NEUTRAL || Math.hypot(b.x - hov.x, b.y - hov.y) > R) continue;
        g.moveTo(hov.x, hov.y).lineTo(b.x, b.y);
      }
      g.stroke({ width: 1.5 / z, color: 0xfff6d8, alpha: 0.55 });
    }
    spots.forEach((sp, i) => {
      const mine = sp.by === s.me, over = i === ui.spotHover, k = over ? 1.15 : 1;
      if (mine) g.circle(sp.x, sp.y, w * 0.95).fill({ color: 0xffffff, alpha: 0.25 }).stroke({ width: 3 / z, color: 0xffffff });
      if (sp.by === null) {
        g.poly(shieldPoly(sp.x, sp.y, w * k)).fill({ color: 0xece0c6, alpha: over ? 0.95 : 0.75 }).stroke({ width: Math.max(2 / z, w * 0.07), color: INK, alpha: 0.95 });
        // une croix discrète : « à prendre »
        g.moveTo(sp.x, sp.y - w * 0.22).lineTo(sp.x, sp.y + w * 0.22).moveTo(sp.x - w * 0.18, sp.y - w * 0.02).lineTo(sp.x + w * 0.18, sp.y - w * 0.02).stroke({ width: Math.max(1.5 / z, w * 0.05), color: INK, alpha: 0.5 });
      } else drawBlason(g, sp.x, sp.y, w * k, s.colorOf(sp.by), s.patternOf(sp.by), mine ? 1 : 0.6);
    });
  }

  /** Routes émergentes (cellules reliées à leurs voisines, plus pâles en s'effaçant), caravanes et convois de grain. */
  private roadsKey: number[] | null = null;
  private roadsSum = 0;
  private drawRoutes(s: Scene, now: number, ui: UiState) {
    const g = this.routesG, cg = this.caravansG, z = this.cam.zoom;
    const roads = s.view.roads;
    // reconstruit seulement quand la liste change (une fois par seconde au plus) : axe des bandes de route, lissé
    // (roadLines : pas de points isolés, de triangles ni d'échelles)
    const sum = roads.reduce((h, r) => (h * 31 + r) | 0, roads.length);
    if (!this.net && roads !== this.roadsKey && sum !== this.roadsSum) {
      this.roadsSum = sum;
      g.clear();
      const c = this.navCell, lines = roadLines(roads, this.navW, this.navH, c, CONFIG.lieux.roadDraw.smooth, CONFIG.lieux.roadDraw.minCells, CONFIG.lieux.roadDraw.simplify);
      for (const level of [1, 2, 3]) {
        const width = c * (level === 3 ? 0.62 : level === 2 ? 0.5 : 0.38), alpha = level === 3 ? 0.95 : level === 2 ? 0.8 : 0.5;
        let any = false;
        for (const l of lines) {
          if (l.level !== level) continue;
          g.moveTo(l.pts[0].x, l.pts[0].y);
          for (let k = 1; k < l.pts.length; k++) g.lineTo(l.pts[k].x, l.pts[k].y);
          any = true;
        }
        if (any) g.stroke({ width, color: ROAD_COLOR, alpha, cap: 'round', join: 'round' });
      }
    }
    this.roadsKey = roads;
    cg.clear();
    // liens commerciaux du royaume sélectionné : lignes dorées entre marchés, plus épaisses et plus vives en mûrissant
    const k = ui.kingdom;
    if (k) {
      for (const r of s.view.routes) {
        if (r.ownerA !== k && r.ownerB !== k) continue;
        const w = (2 + r.mature * 5) / Math.max(0.4, z), pulse = r.mature >= 1 ? 0.15 * Math.sin(now / 300) : 0;
        cg.moveTo(r.ax, r.ay).lineTo(r.bx, r.by).stroke({ width: w + 3 / z, color: 0x3a2a10, alpha: 0.55 });
        cg.moveTo(r.ax, r.ay).lineTo(r.bx, r.by).stroke({ width: w, color: r.mature >= 1 ? 0xffd84a : 0xe0b040, alpha: 0.55 + r.mature * 0.3 + pulse, cap: 'round' });
        for (const [x, y] of [[r.ax, r.ay], [r.bx, r.by]]) cg.circle(x, y, 7 / Math.max(0.4, z)).fill({ color: 0xf2c230 }).stroke({ width: 1.5 / z, color: INK });
      }
    }
    // caravanes (or des marchés) : grand chariot bâché blanc, bande aux couleurs du marchand, losange doré
    const sz = Math.max(7, 6 / z, z < 0.35 ? 8 / z : 0);
    for (const k of s.view.caravans) {
      const col = s.colorOf(k.owner);
      cg.roundRect(k.x - sz * 1.2, k.y - sz * 0.15, sz * 2.4, sz * 0.8, sz * 0.15).fill({ color: 0x5a3a20 }).stroke({ width: Math.max(1, 0.8 / z), color: INK, alpha: 0.85 });
      cg.ellipse(k.x, k.y - sz * 0.2, sz * 1.1, sz * 0.75).fill({ color: 0xf6f0e2 }).stroke({ width: Math.max(1.2, 1 / z), color: INK, alpha: 0.85 });
      cg.rect(k.x - sz * 1.05, k.y - sz * 0.35, sz * 2.1, sz * 0.28).fill({ color: col });
      cg.poly([k.x, k.y - sz * 1.35, k.x + sz * 0.38, k.y - sz * 0.95, k.x, k.y - sz * 0.55, k.x - sz * 0.38, k.y - sz * 0.95]).fill({ color: 0xf2c230 }).stroke({ width: Math.max(0.8, 0.6 / z), color: INK, alpha: 0.8 });
    }
    // convois de grain : petite caisse de bois ouverte, tas de blé si chargée, roues aux couleurs du propriétaire
    const cs = Math.max(4, 3.6 / z, z < 0.35 ? 5.5 / z : 0);
    for (const c of s.view.carts) {
      cg.rect(c.x - cs, c.y - cs * 0.6, cs * 2, cs * 1.2).fill({ color: 0x8a5a2b }).stroke({ width: Math.max(1, 0.8 / z), color: INK, alpha: 0.85 });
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
    // villes libres : losange de la couleur de leur sorte (lisible de loin, comme dans l'aperçu du menu)
    for (const b of s.view.buildings) {
      if (b.kind !== 'town' || !b.town || b.owner !== NEUTRAL) continue;
      if (z > 0.3) continue; // de près, le dessin de la ville suffit
      const q = (b.town === 'riche' ? 7 : b.town === 'bourg' ? 4.5 : 6) / z, y = b.y;
      g.poly([b.x, y - q, b.x + q, y, b.x, y + q, b.x - q, y]).fill({ color: TOWN_COLORS[b.town], alpha: 0.95 }).stroke({ width: 1.5 / z, color: INK, alpha: 0.85 });
    }
  }

  /** Batailles en cours : nuage de poussière, soldats qui tombent, barre d'équilibre et compteurs. */
  /** Rework « routes » (étape 2, docs/prototypes/routes.html) : flèches en arc, villages pillés en feu, réticule rouge
   *  pulsé sur mes lieux visés par une armée ennemie vue, portée de tir et fief du fort ou château choisi. */
  private drawRouteFx(s: Scene, ui: UiState, now: number) {
    const g = this.routeFxG, z = this.cam.zoom, v = s.view, L = CONFIG.routes.look.fx;
    g.clear();
    if (!this.net) return;
    const px = (n: number) => n / Math.max(z, L.minZoom); // épaisseur en pixels à l'écran, bornée de loin
    // fort ou château choisi : sa portée de tir (pointillés) et les villages de son fief
    const sel = ui.selected?.t === 'building' ? v.buildings.find((b) => b.id === (ui.selected as { id: number }).id) : undefined;
    const range = sel ? CONFIG.routes.combat.arrows.range[sel.kind as 'fort' | 'castle'] : undefined;
    if (sel && range) {
      const n = 48;
      for (let k = 0; k < n; k += 2) g.moveTo(sel.x + Math.cos((k / n) * Math.PI * 2) * range, sel.y + Math.sin((k / n) * Math.PI * 2) * range).arc(sel.x, sel.y, range, (k / n) * Math.PI * 2, ((k + 1) / n) * Math.PI * 2);
      g.stroke({ width: px(1.5), color: L.range, alpha: 0.55 });
      for (const b of v.buildings) if (b.seat === sel.id) g.circle(b.x, b.y, b.r + 7).stroke({ width: px(2), color: L.fief, alpha: 0.9 });
    }
    // une armée par fort ou château (Paul, 2026-12-15) : la bannière flotte sur son mât quand son armée est à la
    // maison, le mât est vide quand elle est dehors ; une armée choisie montre sa maison, une maison choisie son armée
    const A = CONFIG.routes.look.army, u = 1 / Math.max(z, L.minZoom), tt = now / 1000, F = CONFIG.crowd.regiment.flag;
    const armyAt = new Map(s.armies.map((a) => [a.id, a] as const));
    const chosen = (a: { id: number }) => ui.columns.includes(a.id) || (ui.selected?.t === 'army' && ui.selected.id === a.id);
    const homes = new Set<number>();
    for (const a of s.armies) if (chosen(a) && a.home !== undefined) homes.add(a.home);
    for (const b of v.buildings) {
      if ((b.kind !== 'fort' && b.kind !== 'castle') || b.owner === NEUTRAL) continue;
      // au faîte du donjon, à la place du fanion du dessin (`holdMastFoot`)
      const m = holdMastFoot(b.kind, b.x, b.y, b.r), mx = m.x, foot = m.y, k = u * A.flagScale;
      if (b.out === undefined) drawFlag(g, mx - F.offsetPx * k, foot + F.footPx * k, s.colorOf(b.owner), k, tt, 1);
      else {
        g.moveTo(mx, foot).lineTo(mx, foot - F.polePx * k).stroke({ width: Math.max(0.5, k), color: 0x4a3a26, alpha: 0.9 });
        g.circle(mx, foot - F.polePx * k, 1.4 * k).fill({ color: 0x4a3a26 });
      }
      if (homes.has(b.id)) g.circle(b.x, b.y, b.r * (b.kind === 'castle' ? 1.5 : 1) + 10 * u).stroke({ width: px(3), color: L.fief, alpha: 0.95 });
    }
    // le lien entre une maison choisie et son armée (ou une armée choisie et sa maison) : pointillés dorés
    const link = (a: { x: number; y: number }, b: { x: number; y: number }) => {
      dashedLine(g, [a.x, a.y, b.x, b.y], 6 * u, 6 * u);
      g.stroke({ width: px(1.8), color: L.fief, alpha: 0.8 });
    };
    const out = sel?.out !== undefined ? armyAt.get(sel.out) : undefined;
    if (sel && out) { g.circle(out.x, out.y, 16 * u).stroke({ width: px(3), color: L.fief, alpha: 0.95 }); link(sel, out); }
    for (const a of s.armies) {
      if (a.home === undefined || !chosen(a)) continue;
      const h = v.buildings.find((b) => b.id === a.home);
      if (h) link(a, h);
    }
    // désertion : des hommes quittent le fort ou le château au-dessus de son plafond, et s'éloignent en s'effaçant
    this.stepDeserters(g, v.buildings, now, u);
    this.stepTraces(g, s.armies, now, u);
    // embuscade (`routes.ambush`) : une petite icône au-dessus de l'armée qui guette au bord de la route (un œil dans
    // un buisson), en pointillés tant qu'elle va à sa place
    const AM = CONFIG.crowd.regiment.ambush;
    for (const a of s.armies) {
      if (a.ambush === undefined) continue;
      const top = Math.max(a.r, this.crowds.extent(a.id)?.top ?? 0), R = AM.iconPx * u, x = a.x, y = a.y - top - R * 1.6;
      for (const [dx, dy, rr] of [[-0.55, 0.15, 0.62], [0.55, 0.15, 0.62], [0, -0.25, 0.75]] as const) g.circle(x + dx * R, y + dy * R, rr * R);
      g.fill({ color: AM.iconColor, alpha: a.ambush ? 0.95 : 0.5 }).stroke({ width: px(1.2), color: INK, alpha: 0.85 });
      g.ellipse(x, y, R * 0.55, R * 0.3).fill({ color: 0xf2e6c4, alpha: a.ambush ? 1 : 0.5 });
      g.circle(x, y, R * 0.18).fill({ color: INK });
    }
    // réticule : mes lieux qu'une armée ennemie vue a pour cible
    const targeted = new Set<number>();
    for (const a of v.armies) if (a.owner !== s.me && a.target?.t === 'building') targeted.add(a.target.id);
    for (const b of v.buildings) {
      if (b.owner !== s.me || !targeted.has(b.id)) continue;
      const R = b.r * (b.kind === 'castle' ? 1.5 : 1) + 14 + Math.sin(now / 160) * 3;
      g.circle(b.x, b.y, R).stroke({ width: px(3), color: L.reticle, alpha: 0.8 });
      for (let k = 0; k < 4; k++) {
        const c = Math.cos((k * Math.PI) / 2), sn = Math.sin((k * Math.PI) / 2);
        g.moveTo(b.x + c * (R - 6), b.y + sn * (R - 6)).lineTo(b.x + c * (R + 7), b.y + sn * (R + 7));
      }
      g.stroke({ width: px(2.5), color: L.reticle, alpha: 0.8 });
    }
    // villages pillés : flammes et fumée
    const t = now / 1000;
    for (const b of v.buildings) {
      if (!b.burning) continue;
      const k = b.r * 0.45;
      for (let i = 0; i < 3; i++) {
        const fx = b.x - k + i * k, fh = k * (0.9 + Math.abs(Math.sin(t * 8 + i + b.id)) * 0.9), y0 = b.y - k * 0.6;
        g.moveTo(fx - k * 0.4, y0).quadraticCurveTo(fx, y0 - fh * 2, fx + k * 0.4, y0).fill({ color: L.flame, alpha: 0.9 });
        g.circle(fx + Math.sin(t * 2 + i) * k * 0.4, y0 - fh * 2 - ((t * 9 + i * 7) % 14), k * 0.35).fill({ color: L.smoke, alpha: 0.25 });
      }
    }
    // flèches en vol : de la tour du fort à l'homme visé (qui suit son armée), en arc
    const tick = s.tick ?? v.tick, pos = new Map(s.armies.map((a) => [a.id, a]));
    for (const ar of v.arrows ?? []) {
      const u = (tick - ar.shot) / Math.max(1, ar.land - ar.shot), a = pos.get(ar.army);
      if (u < 0 || u >= 1 || !a) continue;
      const tx = a.x + ar.dx, ty = a.y + ar.dy - 4, y0 = ar.y0 - L.arrowTop;
      const f = (q: number) => [ar.x0 + (tx - ar.x0) * q, y0 + (ty - y0) * q - Math.sin(q * Math.PI) * L.arrowArc];
      const [x, y] = f(u), [x2, y2] = f(Math.max(0, u - 0.04)), dx = x - x2, dy = y - y2, l = Math.hypot(dx, dy) || 1;
      g.moveTo(x, y).lineTo(x - (dx / l) * L.arrowLen, y - (dy / l) * L.arrowLen);
    }
    g.stroke({ width: px(1.8), color: INK, alpha: 0.95 });
  }

  /** Déserteurs (`routes.desertion`) : autant de petites gélules grises par seconde que d'hommes qui partent ; chacune
   *  s'éloigne du lieu à pied et s'efface (`routes.look.army.desert`). */
  private deserters: { x: number; y: number; dx: number; dy: number; t: number }[] = [];
  private desertAcc = new Map<number, number>();
  private lastDesert = 0;
  private stepDeserters(g: Graphics, buildings: BuildingView[], now: number, u: number) {
    const D = CONFIG.routes.look.army.desert, dt = Math.min(0.2, Math.max(0, (now - (this.lastDesert || now)) / 1000));
    this.lastDesert = now;
    for (const b of buildings) {
      if (!b.deserting) { this.desertAcc.delete(b.id); continue; }
      let acc = (this.desertAcc.get(b.id) ?? 0) + b.deserting * dt;
      while (acc >= 1 && this.deserters.length < D.max) {
        acc -= 1;
        const ang = Math.random() * Math.PI * 2;
        this.deserters.push({ x: b.x + Math.cos(ang) * b.r, y: b.y + Math.sin(ang) * b.r * 0.6, dx: Math.cos(ang), dy: Math.sin(ang) * 0.6, t: now });
      }
      this.desertAcc.set(b.id, Math.min(acc, 3));
    }
    this.deserters = this.deserters.filter((d) => now - d.t < D.seconds * 1000);
    for (const d of this.deserters) {
      const age = (now - d.t) / 1000, k = 1 - age / D.seconds, x = d.x + d.dx * D.speed * age, y = d.y + d.dy * D.speed * age;
      const hop = Math.abs(Math.sin(age * 9 + d.t)) * 1.2 * u;
      g.roundRect(x - 2.2 * u, y - 7 * u - hop, 4.4 * u, 7 * u, 2.2 * u).fill({ color: D.color, alpha: 0.85 * k }).stroke({ width: 0.6 * u, color: INK, alpha: 0.6 * k });
    }
  }

  /** Traces des armées lentes (`ArmyView.slow`, `routes.look.army.trace`) : au gué, des ronds dans l'eau qui
   *  s'élargissent ; hors route, des empreintes de pas dans la terre ; posées derrière la tête, elles s'effacent. */
  private traces: { x: number; y: number; ang: number; k: 'ford' | 'off'; t: number }[] = [];
  private traceAt = new Map<number, number>();
  private stepTraces(g: Graphics, armies: ArmyDisplay[], now: number, u: number) {
    const T = CONFIG.routes.look.army.trace;
    for (const a of armies) {
      if (!a.slow || a.moving < 0.3 || a.battle !== undefined) { this.traceAt.delete(a.id); continue; }
      if (now - (this.traceAt.get(a.id) ?? 0) < T.every * 1000 || this.traces.length >= T.max) continue;
      this.traceAt.set(a.id, now);
      const side = (Math.random() - 0.5) * Math.min(18, a.r);
      const x = a.x - Math.cos(a.heading) * 6 - Math.sin(a.heading) * side, y = a.y - Math.sin(a.heading) * 6 + Math.cos(a.heading) * side;
      this.traces.push({ x, y, ang: a.heading, k: a.slow, t: now });
    }
    this.traces = this.traces.filter((d) => now - d.t < T.seconds * 1000);
    for (const d of this.traces) {
      const age = (now - d.t) / 1000, k = 1 - age / T.seconds;
      // en unités du monde (des marques au sol), jamais plus fines que `u` (de loin)
      const s = Math.max(1, u);
      if (d.k === 'ford') {
        const R = (3 + age * T.rippleSpeed) * s;
        g.ellipse(d.x, d.y, R, R * 0.5).stroke({ width: Math.max(1, 1.4 * u), color: T.ford, alpha: 0.85 * k });
      } else {
        const c = Math.cos(d.ang), sn = Math.sin(d.ang), w = 1.1 * s, l = 2 * s;
        for (const sd of [-1, 1]) {
          const px = d.x - sn * sd * 2.4 * s + c * sd * 2 * s, py = d.y + c * sd * 2.4 * s + sn * sd * 2 * s;
          g.ellipse(px, py, l, w).fill({ color: T.dust, alpha: 0.7 * k });
        }
      }
    }
  }

  /** Rework « routes » (étape 3) : ponts brûlés (tablier noirci, flammes, secondes restantes) et charrettes de recrues
   *  (docs/prototypes/routes.html). */
  private drawWagons(s: Scene, now: number) {
    const g = this.wagonsG, z = this.cam.zoom, v = s.view, L = CONFIG.routes.look, t = now / 1000;
    g.clear();
    let used = 0;
    if (this.net) {
      for (const b of v.bridges ?? []) {
        if (b.left <= 0) continue;
        const e = this.net.edges[b.edge];
        if (!e) continue;
        g.moveTo(e.pts[0].x, e.pts[0].y);
        for (let i = 1; i < e.pts.length; i++) g.lineTo(e.pts[i].x, e.pts[i].y);
        g.stroke({ width: L.bridgeWidth, color: L.burnt, alpha: 0.95, cap: 'butt', join: 'round' });
        // flammes le long du tablier
        let run = 0, i = 0;
        for (let k = 1; k < e.pts.length; k++) {
          const a = e.pts[k - 1], c = e.pts[k], d = Math.hypot(c.x - a.x, c.y - a.y);
          for (let u = (9 - (run % 9)) % 9; u < d; u += 9, i++) {
            const x = a.x + ((c.x - a.x) * u) / d, y = a.y + ((c.y - a.y) * u) / d, fh = 8 + Math.abs(Math.sin(t * 9 + i * 1.7)) * 9;
            g.moveTo(x - 4, y).quadraticCurveTo(x, y - fh * 1.6, x + 4, y).fill({ color: i % 2 ? L.fx.flame : 0xfac83c, alpha: 0.9 });
          }
          run += d;
        }
        const m = e.pts[Math.floor(e.pts.length / 2)];
        let txt = this.bridgeTexts[used];
        if (!txt) {
          txt = new Text({ text: '', style: { fontFamily: 'system-ui, sans-serif', fontWeight: 'bold', fontSize: 13, fill: 0x7a2a1a, stroke: { color: 0xf3ead2, width: 3 } } });
          txt.anchor.set(0.5, 0);
          this.bridgeC.addChild(txt);
          this.bridgeTexts.push(txt);
        }
        const label = `${b.left} s`;
        if (txt.text !== label) txt.text = label;
        txt.visible = true;
        txt.scale.set(Math.max(1, 0.6 / z));
        txt.position.set(m.x, m.y + L.bridgeWidth * 0.8);
        used++;
      }
    }
    for (let i = used; i < this.bridgeTexts.length; i++) this.bridgeTexts[i].visible = false;
    // charrettes : caisse de bois, bande à la couleur du seigneur, deux roues, cheval devant (sans rotation)
    const k = (L.cart / 14) * Math.max(1, 0.45 / Math.max(z, 0.05));
    for (const c of s.wagons ?? v.wagons ?? []) {
      const dir = c.dx >= 0 ? 1 : -1, X = (q: number) => c.x + q * k * dir, Y = (q: number) => c.y + q * k;
      g.ellipse(c.x, Y(2), 9 * k, 3 * k).fill({ color: 0x281e0f, alpha: 0.2 });
      const rect = (x0: number, y0: number, w: number, h: number) => g.rect(Math.min(X(x0), X(x0 + w)), Y(y0), w * k, h * k);
      rect(-7, -7, 10, 6).fill({ color: L.cartWood });
      rect(-7, -10, 10, 3).fill({ color: s.colorOf(c.owner) });
      g.circle(X(-5), Y(0), 2.2 * k).fill({ color: L.cartWheel }).circle(X(1.5), Y(0), 2.2 * k).fill({ color: L.cartWheel });
      g.ellipse(X(8), Y(-5), 3.6 * k, 2.4 * k).fill({ color: L.cartHorse });
      rect(10, -9, 2, 4).fill({ color: L.cartHorse });
    }
    // mes villages dont le fort est plein : une charrette arrêtée, sans cheval, à côté d'eux (A4)
    const W = L.waitCart;
    for (const b of v.buildings) {
      if (!b.waiting || b.owner !== s.me) continue;
      const kk = k * W.scale, x0 = b.x + b.r * W.dx, y0 = b.y + b.r * W.dy;
      const rect = (x: number, y: number, w: number, h: number) => g.rect(x0 + x * kk, y0 + y * kk, w * kk, h * kk);
      g.ellipse(x0, y0 + 2 * kk, 7 * kk, 2.5 * kk).fill({ color: 0x281e0f, alpha: 0.2 * W.alpha });
      rect(-5, -7, 10, 6).fill({ color: L.cartWood, alpha: W.alpha });
      rect(-5, -10, 10, 3).fill({ color: s.colorOf(b.owner), alpha: W.alpha });
      g.circle(x0 - 3 * kk, y0, 2.2 * kk).fill({ color: L.cartWheel, alpha: W.alpha }).circle(x0 + 3.5 * kk, y0, 2.2 * kk).fill({ color: L.cartWheel, alpha: W.alpha });
      rect(5, -2, 5, 1.2).fill({ color: L.cartWood, alpha: W.alpha }); // timon posé à terre
    }
  }

  private drawBattles(s: Scene, now: number) {
    const g = this.battlesG, z = this.cam.zoom, t = now / 1000;
    g.clear();
    for (const b of s.view.battles) {
      const total = Math.max(1, b.a.count + b.b.count), R = 26 + Math.sqrt(total) * 2.2;
      // plusieurs fronts : poussière plus légère, qu'on voie le camp encerclé se serrer
      const dust = b.fronts && b.fronts.length > 1 ? CONFIG.routes.look.fronts.dust : 0.5;
      for (let q = 0; q < 7; q++) {
        const ph = (t * 0.6 + q / 7) % 1, ang = q * 2.4 + t * 0.7;
        g.circle(b.x + Math.cos(ang) * R * 0.6 * ph, b.y + Math.sin(ang) * R * 0.45 * ph - ph * 12, 14 + ph * R * 0.7).fill({ color: 0xd8c49a, alpha: dust * (1 - ph) });
      }
      // soldats qui tombent : petites croix qui apparaissent et s'effacent
      for (let q = 0; q < 6; q++) {
        const ph = (t * 1.4 + q / 6) % 1, h = ((b.id * 7919 + q * 104729 + Math.floor(t * 1.4 + q / 6) * 31) >>> 0) % 1000;
        const x = b.x + ((h % 100) / 100 - 0.5) * R * 1.4, y = b.y + (Math.floor(h / 100) / 10 - 0.5) * R;
        const k = 3.5 / Math.max(z, 0.4);
        g.moveTo(x - k, y - k).lineTo(x + k, y + k).moveTo(x + k, y - k).lineTo(x - k, y + k).stroke({ width: 1.6 / z, color: q % 2 ? s.colorOf(b.a.owner) : s.colorOf(b.b.owner), alpha: 1 - ph });
      }
      // bataille à plusieurs fronts (Paul, 2026-12-15) : flèches discrètes qui convergent vers le camp attaqué, une
      // par front, à la couleur de l'attaquant ; elles battent doucement si le camp attaqué est encerclé
      if (b.fronts && b.fronts.length > 1) {
        const F = CONFIG.routes.look.fronts, col = s.colorOf(b.core === 'a' ? b.b.owner : b.a.owner);
        const pulse = b.encircled ? 1 + F.pulse * Math.sin(t * 4) : 1;
        for (const ang of b.fronts) {
          const ux = Math.cos(ang), uy = Math.sin(ang), r0 = (R + F.out / z) * pulse, r1 = R * F.in;
          const tx = b.x + ux * r1, ty = b.y + uy * r1, hl = F.head / z, hw = F.head * 0.55 / z;
          const bx = tx + ux * hl, by = ty + uy * hl;
          g.moveTo(b.x + ux * r0, b.y + uy * r0).lineTo(bx, by).stroke({ width: (F.width + 2) / z, color: INK, alpha: F.alpha * 0.8, cap: 'round' });
          g.moveTo(b.x + ux * r0, b.y + uy * r0).lineTo(bx, by).stroke({ width: F.width / z, color: col, alpha: F.alpha, cap: 'round' });
          g.poly([tx, ty, bx - uy * hw, by + ux * hw, bx + uy * hw, by - ux * hw]).fill({ color: col, alpha: F.alpha }).stroke({ width: 1 / z, color: INK, alpha: F.alpha * 0.7 });
        }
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
    // lignes diplomatiques : alliances (pointillés clairs)
    const seat = new Map<PlayerId, BuildingView>();
    for (const b of [...s.view.buildings, ...s.ghosts]) if (b.kind === 'castle') seat.set(b.owner, b);
    const done = new Set<string>();
    for (const p of s.view.players) {
      if (!p.alive) continue;
      const a = seat.get(p.id);
      if (!a) continue;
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

  /** Place du nom de chaque royaume (unités monde), recalculée quand le territoire ou la taille du nom change. */
  private nameAt = new Map<PlayerId, { key: string; scale: number; places: NamePlace[] }>();

  /** Nom de chaque royaume dans sa zone, taille selon sa puissance (style carte ancienne) ; toujours dans la carte. */
  private drawNames(s: Scene) {
    const P = CONFIG.politics, z = this.cam.zoom;
    let used = 0;
    if (s.view.phase !== 'placement' && z < P.nameHideZoom) {
      const power = new Map<PlayerId, number>();
      const byId = new Map(s.view.players.map((p) => [p.id, p]));
      for (const p of s.view.players) if (p.alive) power.set(p.id, p.power);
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
        let t = this.namePool[used];
        if (!t) {
          // B5 (maquette validée par Paul) : blanc cerné d'encre, une police lisible
          const N = CONFIG.hud.names;
          t = new Text({ text: '', style: { fontFamily: N.font, fontWeight: '800', fill: 0xffffff, stroke: { color: N.ink, width: N.strokePx, join: 'round' }, letterSpacing: 1 } });
          t.anchor.set(0.5);
          this.names.addChild(t);
          this.namePool.push(t);
        }
        const label = a.lord === s.me ? CONFIG.hud.names.mine : `Royaume ${deName(lord.name)}`;
        if (t.text !== label) t.text = label;
        // boîte mesurée sur le texte lui-même (lettres espacées, contour compris), ramenée à la taille `px`
        const cur = Number(t.style.fontSize) || px;
        const hw0 = (t.width / 2) * (px / cur) + 2, hh0 = px * 0.6;
        // dans sa zone si possible (un peu plus petit s'il le faut), toujours dans la carte ; recalculé quand le
        // territoire change ou au zoom
        const key = `${this.politics.version}:${Math.round(Math.log(hw0 / z) * 20)}:${Math.round(Math.log(hh0 / z) * 20)}`;
        let at = this.nameAt.get(a.lord);
        if (!at || at.key !== key) {
          for (const f of P.nameFit) {
            const places = this.politics.namePlaces(a, ((hw0 * f) / z) * 1.05, ((hh0 * f) / z) * 1.05);
            if (!at || at.key !== key || places[0].inside > at.places[0].inside) at = { key, scale: f, places };
            if (places[0].inside >= 1) break;
          }
          this.nameAt.set(a.lord, at!);
        }
        if (!at) continue;
        const fs = Math.round(px * at.scale), hw = hw0 * at.scale, hh = hh0 * at.scale;
        if (t.style.fontSize !== fs) t.style.fontSize = fs;
        t.style.letterSpacing = Math.round(fs * 0.04);
        const m0 = this.cam.toScreen(0, 0), m1 = this.cam.toScreen(CONFIG.world.size, CONFIG.world.size);
        // anti-chevauchement : le royaume le plus puissant garde sa place
        const hit = (b: Box, list: Box[]) => list.some((o) => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0);
        // le nom évite toute étiquette (château, garnison, armée) sans sortir de la carte : sa meilleure place, un petit
        // décalage, puis les places de repli ; sinon il est masqué
        let box: Box | null = null;
        const sp = { x: 0, y: 0 };
        for (const q of at.places) {
          const c = this.cam.toScreen(q.x, q.y);
          for (const dy of [0, -1.3, 1.3]) {
            const y = c.y + dy * px, b = { x0: c.x - hw, y0: y - hh, x1: c.x + hw, y1: y + hh };
            if (b.x0 < m0.x || b.y0 < m0.y || b.x1 > m1.x || b.y1 > m1.y) continue;
            if (!hit(b, placed) && !hit(b, this.labels.placed)) { box = b; sp.x = c.x; sp.y = y; break; }
          }
          if (box) break;
        }
        if (!box) continue;
        placed.push(box);
        used++;
        t.position.set(sp.x, sp.y);
        t.alpha = CONFIG.hud.names.alpha * fade;
        t.visible = true;
      }
    }
    for (let i = used; i < this.namePool.length; i++) this.namePool[i].visible = false;
  }

  /** Survol d'un château ou d'un village d'un joueur (le sien ou un autre, visible) : la surface qui partirait avec
   *  lui est mise en évidence, et chaque bâtiment concerné entouré (un chantier, détruit à la prise, en rouge). */
  private drawTakeaway(s: Scene, ui: UiState) {
    // B5 : la frontière du royaume survolé, soulignée de blanc cerné d'encre (l'ancien aperçu « ce qui part avec ce
    // lieu » ne sert plus depuis la refonte « Lieux »)
    const z = this.cam.zoom, lord = ui.hoverLord, N = CONFIG.hud.names;
    const border = lord ? this.politics.borders.find((o) => o.id === lord) : undefined;
    const key = border ? `${s.view.territory?.version}:${lord}:${Math.round(Math.log2(z) * 6)}` : '';
    if (key === this.takeawayKey) return;
    this.takeawayKey = key;
    const g = this.takeawayG;
    g.clear();
    if (!border) return;
    for (const l of border.loops) g.poly(l.pts, true);
    g.stroke({ width: (N.borderPx + 3) / z, color: N.ink, alpha: 0.55, join: 'round' });
    for (const l of border.loops) g.poly(l.pts, true);
    g.stroke({ width: N.borderPx / z, color: 0xffffff, alpha: 0.9, join: 'round' });
  }

  /** Tout ce que montrent les deux dessins d'un lieu (voir la boucle des lieux dans `render`) : le corps, puis les
   *  anneaux ; si une clé ne change pas, le dessin de l'image d'avant est gardé. Le zoom en fait partie (épaisseurs,
   *  détail fin) ; l'heure seulement pour les anneaux qui battent (menace, guide). */
  private lieuKey(b: BuildingView, s: Scene, ui: UiState, now: number, z: number, holder: EntityId | undefined, pics: boolean): [string, string] {
    const mine = b.owner === s.me, sel = ui.selected;
    const threat = mine ? s.threats?.get(b.id) : undefined;
    const guide = ui.guide.includes(b.id), picked = ui.picked.includes(b.id);
    const selected = sel?.t === 'building' && sel.id === b.id && !picked;
    const ring = b.cap && b.garrison >= 0 && b.owner !== NEUTRAL ? `${b.cap}/${b.garrison}/${s.colorOf(b.owner)}` : '';
    const held = holder !== undefined && (b.heldBy === holder || (b.id === holder && b.heldBy !== undefined));
    const st = b.structures?.map((x) => (x ? `${x.kind}${x.level}.${x.next}.${x.left}` : '-')).join(',') ?? '';
    const body = [z, pics ? 1 : 0, b.kind, b.town ?? '', b.x, b.y, b.r, b.owner, mine ? 1 : 0, s.colorOf(b.owner), s.patternOf(b.owner), b.level, b.build ?? '', b.growth ?? '', b.engine ?? '', st, b.join ? `${b.join.to}:${b.join.f}` : ''].join('|');
    const over = [
      z, threat || guide ? now : 0, b.x, b.y, b.r, b.kind, ring, threat ? (threat.strong ? 2 : 1) : 0, held ? 1 : 0,
      b.rally ? `${b.rally.to}:${b.rally.left}:${s.colorOf(b.rally.to)}` : '', b.join ? `${b.join.to}:${b.join.f}:${b.join.paused ? 1 : 0}` : '', b.encircled ? 1 : 0, picked ? 1 : 0, guide ? 1 : 0, selected ? 1 : 0,
    ].join('|');
    return [body, over];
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
      // pendant le placement : les zones interdites autour des autres châteaux (seulement près de notre cercle de
      // déplacement : ailleurs elles cacheraient la carte)
      const near = s.view.phase === 'placement' && s.view.me.home ? s.view.me.home : null;
      for (const b of s.view.buildings) {
        if (near && Math.hypot(b.x - near.x, b.y - near.y) > CONFIG.placement.moveRadius + CONFIG.placement.minCastleDistance) continue;
        // disques neutres (gris, légende en bas d'écran) : on ne les confond ni avec un royaume ni avec une alerte
        const z = this.cam.zoom;
        if (b.kind === 'castle' && b.owner !== s.me) g.circle(b.x, b.y, CONFIG.placement.minCastleDistance).fill({ color: 0x3c3c46, alpha: 0.2 }).stroke({ width: 1.5 / z, color: 0xe8e8f0, alpha: 0.55 });
        if (b.owner === NEUTRAL) g.circle(b.x, b.y, CONFIG.placement.neutralClearance).fill({ color: 0x3c3c46, alpha: 0.2 }).stroke({ width: 1.5 / z, color: 0xe8e8f0, alpha: 0.55 });
      }
      // placement : le château se déplace dans ce cercle autour de l'emplacement de départ
      const home = s.view.phase === 'placement' ? s.view.me.home : undefined;
      if (home) g.circle(home.x, home.y, CONFIG.placement.moveRadius).fill({ color: 0x2f6fe0, alpha: 0.08 }).stroke({ width: 2.5 / this.cam.zoom, color: 0x8fb8ff, alpha: 0.9 });
      // châteaux perdus récemment : pas de nouveau château dans ce disque pendant le délai
      for (const ban of s.view.me.castleBans) g.circle(ban.x, ban.y, CONFIG.castles.rebuildBan.radius).fill({ color: 0xa03020, alpha: 0.12 }).stroke({ width: 2 / this.cam.zoom, color: 0xff7050, alpha: 0.7 });
      if (s.view.phase !== 'play') return;
    } else return this.drawOwnZoneTools(s, ui);
    this.ownZone.visible = true;
  }

  private drawOwnZoneTools(_s: Scene, ui: UiState) {
    if (ui.tool.type !== 'build') return;
    // sa zone constructible : son propre territoire (contour clair)
    this.ownZone.visible = true;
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
    if (this.net) {
      // Partie B (B6, maquette validée par Paul) : le trajet restant de chaque armée vue, trait plein à sa couleur cerné
      // d'encre, chevrons clairs qui avancent vers la cible ; plus contrasté (cerne plus large et plus sombre, pointe de
      // flèche) quand il vise un de mes lieux, de sorte que plusieurs armées qui convergent sur lui se lisent d'un coup
      // d'œil ; le réticule sur le lieu visé reste. Un renfort (ravitaillement) garde son pointillé fin.
      const R = CONFIG.routes.look, B = CONFIG.hud.paths;
      const mine = s.view.buildings.filter((b) => b.owner === s.me);
      const phase = ((performance.now() / 1000) * B.chevronSpeed) % B.chevronGap;
      for (const a of s.armies) {
        if (!a.path || a.path.length === 0 || a.approx) continue;
        const chosen = ui.columns.includes(a.id) || (ui.selected?.t === 'army' && ui.selected.id === a.id);
        const color = s.colorOf(a.owner), al = chosen ? R.routeAlphaChosen : R.routeAlpha;
        const pts = [a.x, a.y, ...a.path.flatMap((p) => [p.x, p.y])];
        const end = a.path[a.path.length - 1];
        if (a.supply !== undefined) {
          dashedLine(g, pts, R.supplyDashPx / z, R.supplyGapPx / z);
          g.stroke({ width: (R.routeWidthPx * R.supplyWidth) / z, color, alpha: al, cap: 'round' });
          g.circle(end.x, end.y, R.routeDotPx / z).fill({ color, alpha: Math.min(1, al + 0.05) });
          continue;
        }
        // la vue ne donne pas la cible des armées des autres, seulement leur trajet : le bout du trajet sur un de mes lieux
        const threat = a.owner !== s.me && mine.some((b) => Math.hypot(b.x - end.x, b.y - end.y) <= b.r + B.threatReach);
        const w = (threat ? B.threatPx : B.widthPx) / z, alpha = threat ? 1 : Math.max(al, B.alpha);
        g.moveTo(pts[0], pts[1]);
        for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
        g.stroke({ width: w + (threat ? B.threatInkPx : B.inkPx) / z, color: INK, alpha: threat ? 0.75 : 0.4, cap: 'round', join: 'round' });
        g.moveTo(pts[0], pts[1]);
        for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
        g.stroke({ width: w, color, alpha, cap: 'round', join: 'round' });
        // chevrons qui avancent (pas d'écran constant)
        const gap = B.chevronGap / z, size = (w * 0.9);
        let run = gap - phase / z;
        for (let i = 2; i < pts.length; i += 2) {
          const x0 = pts[i - 2], y0 = pts[i - 1], dx = pts[i] - x0, dy = pts[i + 1] - y0, len = Math.hypot(dx, dy);
          if (len < 1e-6) continue;
          const ux = dx / len, uy = dy / len;
          while (run <= len) {
            const cx = x0 + ux * run, cy = y0 + uy * run;
            g.moveTo(cx - ux * size - uy * size, cy - uy * size + ux * size).lineTo(cx, cy).lineTo(cx - ux * size + uy * size, cy - uy * size - ux * size);
            run += gap;
          }
          run -= len;
        }
        g.stroke({ width: Math.max(1.2 / z, w * 0.32), color: B.chevron, alpha: 0.95, cap: 'round', join: 'round' });
        if (threat) {
          // pointe de flèche au bout : les armées qui convergent sur un de mes lieux s'y rejoignent en étoile
          const p0 = pts.length >= 4 ? { x: pts[pts.length - 4], y: pts[pts.length - 3] } : { x: a.x, y: a.y };
          const d = Math.hypot(end.x - p0.x, end.y - p0.y) || 1, ux = (end.x - p0.x) / d, uy = (end.y - p0.y) / d, h = B.arrowPx / z;
          const tip = { x: end.x - ux * B.arrowBack / z, y: end.y - uy * B.arrowBack / z };
          g.poly([tip.x, tip.y, tip.x - ux * h - uy * h * 0.6, tip.y - uy * h + ux * h * 0.6, tip.x - ux * h + uy * h * 0.6, tip.y - uy * h - ux * h * 0.6])
            .fill({ color, alpha: 1 }).stroke({ width: 2 / z, color: INK, alpha: 0.9, join: 'round' });
        } else g.circle(end.x, end.y, R.routeDotPx / z).fill({ color, alpha: Math.min(1, alpha + 0.05) }).stroke({ width: 1 / z, color: INK, alpha: 0.5 });
      }
      // aperçu d'un ordre : pointillés blancs plus larges
      for (const p of [...(ui.plannedPath ? [ui.plannedPath] : []), ...ui.plannedPaths]) {
        if (p.length < 2) continue;
        dashedLine(g, p.flatMap((q) => [q.x, q.y]), R.previewDashPx / z, R.previewGapPx / z);
        g.stroke({ width: (R.previewWidthPx + 2) / z, color: INK, alpha: 0.35, cap: 'round' });
        dashedLine(g, p.flatMap((q) => [q.x, q.y]), R.previewDashPx / z, R.previewGapPx / z);
        g.stroke({ width: R.previewWidthPx / z, color: 0xffffff, alpha: 0.85, cap: 'round' });
      }
    } else {
      // trajets en cours de mes armées (fins), celui de l'armée sélectionnée en évidence
      for (const a of s.armies) {
        if (a.owner !== s.me || !a.path || a.path.length === 0) continue;
        const selected = ui.selected?.t === 'army' && ui.selected.id === a.id;
        polyline([{ x: a.x, y: a.y }, ...a.path], INK, selected ? 0.75 : 0.25, false);
      }
      if (ui.plannedPath) polyline(ui.plannedPath, 0x8a2b1a, 0.9, true);
      for (const p of ui.plannedPaths) polyline(p, 0x8a2b1a, 0.9, true);
    }
    // cibles notées (Maj + clic droit) : double anneau vermillon et numéro (avec la part en répartition)
    const marks = ui.targetMarks;
    for (const m of marks) {
      const R = m.r + 10 / z;
      g.circle(m.x, m.y, R).stroke({ width: 3 / z, color: 0x8a2b1a, alpha: 0.95 });
      g.circle(m.x, m.y, R + 5 / z).stroke({ width: 1.5 / z, color: 0xfff1c8, alpha: 0.9 });
    }
    marks.forEach((m, i) => {
      let t = this.targetTexts[i];
      if (!t) {
        t = new Text({ text: '', style: { fontFamily: 'Georgia, "Times New Roman", serif', fontWeight: 'bold', fontSize: 15, fill: 0xfff1c8, stroke: { color: 0x8a2b1a, width: 4 } } });
        t.anchor.set(0.5, 1);
        this.targetsC.addChild(t);
        this.targetTexts.push(t);
      }
      if (t.text !== m.label) t.text = m.label;
      t.visible = true;
      t.scale.set(1 / z);
      t.position.set(m.x, m.y - m.r - 16 / z);
    });
    for (let i = marks.length; i < this.targetTexts.length; i++) this.targetTexts[i].visible = false;
  }

  /** Murs de frontière : une muraille à l'encre sur la frontière tracée de leur royaume (render/walls.ts). */
  private drawWalls(s: Scene) {
    const g = this.wallsG, z = this.cam.zoom, t = s.view.territory;
    g.clear();
    if (!t) return;
    const hpMax = wallCellHp(), seen = new Set<number>();
    for (const w of s.view.walls ?? []) {
      seen.add(w.id);
      const key = `${this.politics.version}:${w.cells.join('.')}`;
      let c = this.wallGeo.get(w.id);
      if (!c || c.key !== key) {
        const loops = this.politics.borders.find((b) => b.id === w.owner)?.loops ?? [];
        const o = t.ids.indexOf(w.owner);
        c = { key, lines: wallLines(loops, w.cells, t, (k) => t.owner[k] === o) };
        this.wallGeo.set(w.id, c);
      }
      const hp = new Map<number, number>();
      w.cells.forEach((k, i) => { if (w.hp[i] < hpMax) hp.set(k, w.hp[i] / hpMax); });
      drawWallLines(g, c.lines, { color: s.colorOf(w.owner), works: (w.build ?? 0) > 0, hp }, z);
    }
    for (const id of this.wallGeo.keys()) if (!seen.has(id)) this.wallGeo.delete(id);
  }

  /** Aperçu de la pose d'un mur : la frontière où l'on peut peindre (trait clair), puis les cases peintes. */
  private drawWallPreview(s: Scene, g: Graphics) {
    const p = s.wallPreview, t = s.view.territory, z = this.cam.zoom;
    if (!p || !t) return;
    const loops = this.politics.borders.find((b) => b.id === s.me)?.loops ?? [];
    const o = t.ids.indexOf(s.me), inside = (k: number) => t.owner[k] === o;
    const fkey = `${this.politics.version}:${p.front.length}:${p.front[0] ?? -1}`;
    if (fkey !== this.frontKey) { this.frontKey = fkey; this.frontLines = wallLines(loops, p.front, t, inside); }
    for (const ln of this.frontLines) {
      g.moveTo(ln.pts[0], ln.pts[1]);
      for (let k = 2; k < ln.pts.length; k += 2) g.lineTo(ln.pts[k], ln.pts[k + 1]);
      g.stroke({ width: Math.max(6, 5 / z), color: 0xfff1c8, alpha: 0.45, cap: 'round', join: 'round' });
    }
    if (p.cells.length) drawWallLines(g, wallLines(loops, p.cells, t, inside), { color: s.colorOf(s.me), ghost: p.ok ? 0x9be0a8 : 0xff8a7a }, z);
  }

  private drawPreview(s: Scene, ui: UiState) {
    const g = this.previewG;
    const z = this.cam.zoom;
    g.clear();
    if (s.wallPreview) { this.drawWallPreview(s, g); return; }
    if (ui.tool.type !== 'build' || !s.previewPos) return;
    // ancien outil de construction (débranché)
    const kind = ui.tool.kind;
    const ok = s.previewError === null;
    const color = ok ? 0x5bd17a : 0xff4d4d;
    const p = s.previewPos;
    const fake: BuildingView = { id: -1, owner: s.me, kind, x: p.x, y: p.y, r: CONFIG.buildings[kind].radius, level: 0, garrison: 0, income: 0, growth: 1 };
    drawBuilding(g, fake, s.colorOf(s.me), 0.65);
    g.circle(p.x, p.y, fake.r + 6).stroke({ width: 3 / z, color });
    // zone qu'il gagnerait : les cases calculées comme le territoire (le terrain et les zones voisines la limitent)
    const t = s.view.territory;
    if (t && territoryRadius({ kind, level: 0 }) > 0) {
      const key = `${t.version}:${kind}:${Math.round(p.x / 5)}:${Math.round(p.y / 5)}`, now = performance.now();
      if (key !== this.previewKey && now - this.previewAt >= CONFIG.politics.previewEvery * 1000) {
        this.previewKey = key;
        this.previewAt = now;
        const won = previewCells(t, this.costs, { kind, level: 0, x: p.x, y: p.y });
        this.previewLoops = contours(t.n, t.cell, (c) => won.has(c));
      }
      for (const l of this.previewLoops) if (!l.hole) g.poly(l.pts, true).fill({ color: 0xffffff, alpha: 0.07 });
      for (const l of this.previewLoops) g.poly(l.pts, true);
      g.stroke({ width: 2 / z, color: 0xffffff, alpha: 0.6, join: 'round' });
    }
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
    // seuils de zoom : très loin (châteaux, villes riches, grosses armées), moyen (+ armées), proche (tout : villages, neutres)
    const far = z < 0.2 && !all, mid = z < 0.4 && !all;
    L.begin();
    // rework « routes » : un village n'a pas de garnison
    const garrisoned = new Set(this.net ? ['castle', 'town', 'bourg', 'ville', 'fort'] : ['castle', 'village', 'town', 'bourg', 'ville', 'fort']);
    const lieu = (k: string) => k in CONFIG.lieux.kinds;
    // marque du traître (`lieux.betrayal`) : ses garnisons noircies tant qu'elle dure
    const traitors = new Set(s.view.players.filter((o) => o.traitorLeft).map((o) => o.id));
    for (const b of s.view.buildings) {
      if (!garrisoned.has(b.kind) || !inView(b.x, b.y)) continue;
      const focus = (sel?.t === 'building' && sel.id === b.id) || this.hovered(ui, b);
      const neutral = b.owner === NEUTRAL;
      const mine = b.owner === s.me;
      const castle = b.kind === 'castle';
      // villes riches et de passage : repères visibles de plus loin
      const rich = b.kind === 'town' && (b.town === 'riche' || b.town === 'passage');
      const plan = s.view.phase === 'placement' && b.kind === 'town'; // au placement : toutes les villes, pour choisir
      if (!focus && !plan && far && !castle && !rich && !(lieu(b.kind) && mine)) continue;
      if (!focus && !plan && mid && !castle && !rich && !lieu(b.kind)) continue;
      const p = cam.toScreen(b.x, b.y);
      const small = !castle && !focus;
      const prio = focus ? 100 : castle ? (mine ? 75 : 70) : rich ? 45 : neutral ? 30 : mine ? 50 : 40;
      const badge = neutral ? 0x6d5a45 : darken(s.colorOf(b.owner), 0.8);
      // seules les villes libres ont une garnison : arrondie (~30, ~200), exacte au survol avec une armée sélectionnée ;
      // dans un écusson sous la ville (une armée, elle, porte une bannière)
      const armed = sel?.t === 'army' || (sel?.t === 'building' && sel.id !== b.id);
      const shield = neutral && b.garrison >= 0 && !b.stale;
      if (lieu(b.kind)) {
        // refonte : la garnison de chaque lieu, en grand (écusson pour un neutre, pastille du maître sinon) ;
        // hors de vue, la dernière vue en pâle, ou « ? »
        const last = b.garrison >= 0 ? null : this.lastSeen.get(b.id);
        const txt = b.garrison >= 0 ? String(b.garrison) : last !== undefined && last !== null && last >= 0 ? `${last}?` : '?';
        const big = castle || focus || b.kind === 'ville' || b.kind === 'fort';
        // réservoirs : le chiffre grossit avec la garnison (`lieux.reservoir`), les gros se lisent de loin
        const RV = CONFIG.lieux.reservoir, grow = b.garrison >= 0 ? Math.min(RV.labelMax, Math.floor(b.garrison / RV.labelStep)) : 0;
        L.add(txt, p.x, p.y + b.r * z + (big ? 14 : 11) + grow, b.garrison >= 0 ? 0xffffff : 0xd8ccb0, (big ? 17 : 14) + grow, prio + (mine ? 5 + grow : 0), badge, neutral ? 'shield' : traitors.has(b.owner) ? 'traitor' : 'pill');
        // plein : garnison au plafond, il ne recrute plus (réglage de « Mes réservoirs »)
        // désertion (rework « routes », Paul, 2026-12-15) : au-dessus du plafond, les hommes en trop s'en vont
        if (b.deserting) L.add(`désertion −${b.deserting < 1 ? b.deserting.toFixed(1).replace('.', ',') : Math.round(b.deserting)}/s`, p.x, p.y - b.r * z * (castle ? 1.5 : 1) - 9, 0xffe1d6, 11, prio + 5, 0x8a2a1a, 'pill');
        else if (mine && ui.showFull && b.cap && b.garrison >= b.cap) L.add('plein', p.x, p.y - b.r * z * (castle ? 1.5 : 1) - 9, 0xfff1c8, 11, prio + 4, 0x7a5a1a, 'pill');
      } else if (shield) L.add(focus && armed ? String(b.garrison) : `~${approxGarrison(b.garrison)}`, p.x, p.y + b.r * z + (small ? 9 : 11), 0xffffff, small ? 11 : 13, prio, badge, 'shield');
      // encerclement (jouabilité 2a) : chaîne et temps avant qu'il passe à celui qui l'encercle
      if (b.encircled && (!far || mine || b.encircled.by === s.me)) {
        const left = b.encircled.left;
        L.add(`⛓ ${left !== undefined ? formatTime(left, 1) : 'encerclé'}`, p.x, p.y - b.r * z - (castle ? 30 : 14), mine ? 0xff9a7a : 0xe8d8c0, 12, mine ? 92 : 62, 0x2a2020);
      }
      // village qui passe à un autre royaume (`lieux.rally`) : à qui, et dans combien de temps
      if (b.rally && (!far || mine || b.rally.to === s.me)) L.add(`⚑ ${s.nameOf(b.rally.to)} · ${b.rally.left} s`, p.x, p.y - b.r * z - 14, lighten(s.colorOf(b.rally.to), 0.35), 12, mine ? 91 : b.rally.to === s.me ? 80 : 58, 0x2a2420);
      // menace sur un de mes lieux : hommes ennemis en vue et temps avant l'arrivée (rouge vif s'ils dépassent sa défense)
      const threat = mine ? s.threats?.get(b.id) : undefined;
      if (threat) L.add(threatLabel(threat), p.x, p.y - (castle ? b.r * 1.75 * z + 36 : b.r * z + 28), 0xffffff, 12, 94, threat.strong ? THREAT_STRONG : THREAT_BG);
      // siège : visible des deux camps (barre + pourcentage)
      if (b.build && !far) L.add(`Chantier · ${b.build} s`, p.x, p.y + b.r * z + 12, 0xf0c060, 12, focus ? 97 : 60, 0x3a2a14);
      // nouveau château en chantier (visible de tous : un château décide de la survie d'un royaume)
      if (b.raise !== undefined && (!far || mine)) L.add(`🏰 Château · ${formatTime(b.raise, 1)}`, p.x, p.y - b.r * z - 16, 0xf0c060, 12, focus ? 97 : mine ? 70 : 60, 0x3a2a14);
      // zone fraîchement conquise : rend la moitié pendant la consolidation (icône sur le château, sablier ailleurs)
      if (b.consolid && !b.siege && (castle || (!mid && !far))) L.add(castle ? `⏳ Consolidation · ${formatTime(b.consolid, 1)}` : '⏳', p.x, p.y + b.r * z + (castle ? 26 : 12), 0xe8d8a8, castle ? 12 : 11, castle ? (mine ? 74 : 52) : 20, 0x2a2418);
      if (b.siege) {
        const involved = b.owner === s.me || b.siege.by === s.me;
        // sous l'écusson de garnison s'il y en a un (sa pointe descend plus bas qu'une pastille)
        if (!far || involved) L.add(`${b.blocked ? '🔒 ' : ''}⚔ ${Math.round(b.siege.p * 100)} %${b.siege.left !== null ? ` · ${b.siege.left} s` : ' ↓'}`, p.x, p.y + b.r * z + (shield ? 38 : 26), b.owner === s.me ? 0xff7a5a : 0xffe0a0, 12, involved ? 96 : 55, 0x3a1a14);
      }
      if (far && !focus && !plan) continue;
      if (castle) {
        const o = players.get(b.owner);
        L.add(s.nameOf(b.owner), p.x, p.y - b.r * 1.75 * z - 16, 0xffffff, 13, focus ? 99 : 35);
        if (o?.traitor) L.add('Traître', p.x, p.y - b.r * 1.75 * z - 30, 0xe0605a, 12, focus ? 98 : 58);
        if (s.debugLabels && o?.personality && !mid) L.add(PERSONALITY_NAMES[o.personality], p.x, p.y - b.r * 1.75 * z - 32, 0xd8ccb0, 11, 10);
      } else if (neutral && (!mid || focus || plan)) {
        L.add(b.town ? TOWN_DEFS[b.town].name : BUILDING_DEFS[b.kind].name, p.x, p.y - b.r * z - 14, 0xf0e2c0, 12, focus ? 99 : 20);
      }
    }
    for (const a of s.armies) {
      if (!inView(a.x, a.y)) continue;
      const focus = sel?.t === 'army' && sel.id === a.id;
      const mine = a.owner === s.me;
      // très dézoomé, chaque colonne est un disque (`crowd.diskZoom`) : il porte toujours son nombre
      const disk = z < CONFIG.crowd.diskZoom;
      if (far && !focus && !disk && a.count < (mine ? 30 : 100)) continue;
      // de loin, seules les grosses troupes estimées gardent leur chiffre (le macro visible, le micro caché)
      if (a.approx && !focus && !disk && ((far && a.count < 100) || (mid && a.count < 50))) continue;
      const p = cam.toScreen(a.x, a.y);
      const prio = focus ? 110 : (mine ? 90 : 80) + Math.min(9, a.count / 50);
      // armée = bannière à la couleur de son camp (une garnison = une pastille)
      const top = Math.max(a.r, this.crowds.extent(a.id)?.top ?? 0);
      L.add(a.approx ? `~${a.count}` : String(a.count), p.x + 4, p.y - top * z - 14, 0xffffff, a.count >= 100 ? 15 : 13, a.approx ? prio - 10 : prio, darken(s.colorOf(a.owner), a.approx ? 0.55 : 0.78), 'banner');
    }
    // batailles : compteurs en direct au-dessus de la barre d'équilibre
    for (const b of s.view.battles) {
      if (!inView(b.x, b.y)) continue;
      const total = Math.max(1, b.a.count + b.b.count), R = 26 + Math.sqrt(total) * 2.2;
      const p = cam.toScreen(b.x, b.y - R), counter = `${b.a.count} ⚔ ${b.b.count}`;
      L.add(counter, p.x, p.y - 40, 0xfff1c8, 15, 105);
      // effets de position de chaque camp (montagne, gué), à côté de son compteur : à gauche pour le premier camp
      const half = (counter.length * 15 * 0.58 + 4) / 2;
      // défense d'une garnison (sorte du lieu × remparts, plafonnée) : « ♜ ×1,5 »
      for (const [side, dir] of [[b.a, -1], [b.b, 1]] as const) {
        let x = p.x + dir * (half + 4);
        const labels: [string, number][] = side.mods.map((q) => [modLabel(q), modColor(q)]);
        if (side.defense !== undefined && side.defense !== 1) labels.unshift([`♜ ×${String(Math.round(side.defense * 100) / 100).replace('.', ',')}`, side.defense > 1 ? 0xc9f2b0 : 0xffb9a3]);
        for (const [t, color] of labels) {
          const w = t.length * 12 * 0.58 + 4;
          L.add(t, x + (dir * w) / 2, p.y - 40, color, 12, 104);
          x += dir * (w + 6);
        }
      }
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

/** Ligne ouverte en pointillé (tirets de `dash`, vides de `gap`, en unités du monde), motif continu d'un segment à l'autre. */
/** Aire signée d'une boucle (x0 y0 x1 y1…). */
function loopArea(pts: number[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i += 2) {
    const j = (i + 2) % pts.length;
    a += pts[i] * pts[j + 1] - pts[j] * pts[i + 1];
  }
  return a / 2;
}

/** La boucle décalée de `d` vers l'intérieur du royaume (pour une enclave, vers l'extérieur de la boucle). */
function inset(pts: number[], d: number, hole: boolean): number[] {
  const m = pts.length, shift = (sign: number) => {
    const out = new Array<number>(m);
    for (let i = 0; i < m; i += 2) {
      const px0 = pts[(i - 2 + m) % m], py0 = pts[(i - 1 + m) % m], px1 = pts[(i + 2) % m], py1 = pts[(i + 3) % m];
      const tx = px1 - px0, ty = py1 - py0, len = Math.hypot(tx, ty) || 1;
      out[i] = pts[i] + (sign * -ty * d) / len;
      out[i + 1] = pts[i + 1] + (sign * tx * d) / len;
    }
    return out;
  };
  const plus = shift(1), shrinks = Math.abs(loopArea(plus)) < Math.abs(loopArea(pts));
  return shrinks !== hole ? plus : shift(-1);
}

/** Hachures en travers d'une ligne : un trait de `len` perpendiculaire à la ligne tous les `gap` (unités du monde). */
function ticks(g: Graphics, pts: number[], gap: number, len: number) {
  let left = gap / 2;
  for (let i = 2; i < pts.length; i += 2) {
    const x0 = pts[i - 2], y0 = pts[i - 1], x1 = pts[i], y1 = pts[i + 1];
    const seg = Math.hypot(x1 - x0, y1 - y0);
    if (seg === 0) continue;
    const nx = (-(y1 - y0) / seg) * len / 2, ny = ((x1 - x0) / seg) * len / 2;
    let d = left;
    while (d <= seg) {
      const x = x0 + ((x1 - x0) * d) / seg, y = y0 + ((y1 - y0) * d) / seg;
      g.moveTo(x - nx, y - ny).lineTo(x + nx, y + ny);
      d += gap;
    }
    left = d - seg;
  }
}

/** Liserés de relation (passage UI) : en guerre, pacte. */
const REL_WAR = 0xe0402a, REL_PACT = 0x9fd0ff;

function dashedLine(g: Graphics, pts: number[], dash: number, gap: number) {
  let on = true, left = dash;
  for (let i = 2; i < pts.length; i += 2) {
    let x = pts[i - 2], y = pts[i - 1];
    const x1 = pts[i], y1 = pts[i + 1];
    let len = Math.hypot(x1 - x, y1 - y);
    while (len > 0) {
      const step = Math.min(left, len), f = step / len;
      const nx = x + (x1 - x) * f, ny = y + (y1 - y) * f;
      if (on) g.moveTo(x, y).lineTo(nx, ny);
      x = nx; y = ny; len -= step; left -= step;
      if (left <= 0) { on = !on; left = on ? dash : gap; }
    }
  }
}

/** Réseau de routes (rework « routes », docs/prototypes/routes.html) : chaussée de terre claire bordée d'un trait
 *  sombre, pointillé au milieu ; ponts en planches, gués en pierres. Dessiné une fois (il ne change pas). */
function drawRoadNet(g: Graphics, net: RoadNet) {
  const L = CONFIG.routes.look;
  const line = (pts: Vec[]) => { g.moveTo(pts[0].x, pts[0].y); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y); };
  const roads = net.edges.filter((e) => e.kind === 'road');
  for (const e of roads) line(e.pts);
  g.stroke({ width: L.edgeWidth, color: L.edge, alpha: L.edgeAlpha, cap: 'round', join: 'round' });
  for (const e of roads) line(e.pts);
  g.stroke({ width: L.width, color: L.fill, alpha: 1, cap: 'round', join: 'round' });
  for (const e of roads) dashedLine(g, e.pts.flatMap((p) => [p.x, p.y]), L.dash, L.gap);
  g.stroke({ width: L.centerWidth, color: L.center, alpha: 0.9 });
  for (const e of net.edges) {
    const a = e.pts[0], b = e.pts[e.pts.length - 1], len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const ux = (b.x - a.x) / len, uy = (b.y - a.y) / len, nx = -uy, ny = ux;
    if (e.kind === 'ford') {
      line(e.pts);
      g.stroke({ width: L.fordWidth, color: L.fordBed, alpha: 0.6, cap: 'round' });
      for (let d = L.stoneEvery / 2; d < len; d += L.stoneEvery) {
        const x = a.x + ux * d + nx * ((d * 7) % 5 - 2), y = a.y + uy * d + ny * ((d * 13) % 5 - 2);
        g.ellipse(x, y, L.stone[0], L.stone[1]).fill({ color: L.stoneColor, alpha: 1 });
      }
      continue;
    }
    if (e.kind !== 'bridge') continue;
    // tablier : de la longueur du passage plus une marge sur chaque rive, planches en travers, garde-corps
    const half = len / 2 + L.bridgeOver, w = L.bridgeWidth / 2, cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
    const corner = (s: number, t: number) => [cx + ux * s + nx * t, cy + uy * s + ny * t];
    g.poly([...corner(-half, -w), ...corner(half, -w), ...corner(half, w), ...corner(-half, w)]).fill({ color: L.deck, alpha: 1 });
    for (let s = -half + L.plank; s < half; s += L.plank) g.moveTo(...(corner(s, -w) as [number, number])).lineTo(...(corner(s, w) as [number, number]));
    g.stroke({ width: 1, color: L.plankLine, alpha: 1 });
    for (const t of [-w, w]) g.moveTo(...(corner(-half, t) as [number, number])).lineTo(...(corner(half, t) as [number, number]));
    g.stroke({ width: 2.2, color: L.rail, alpha: 1 });
  }
}

/** Mélange de deux couleurs 0xRRGGBB (`f` de 0 : `a`, à 1 : `b`). */
function mixColor(a: number, b: number, f: number): number {
  const t = Math.max(0, Math.min(1, f));
  const ch = (s: number) => Math.round((((a >> s) & 255) * (1 - t)) + (((b >> s) & 255) * t));
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
