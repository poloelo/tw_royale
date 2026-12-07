// Contrôleur client : relie l'hôte (local ou réseau), le rendu et l'interface.
import { Container, Texture, type Application } from 'pixi.js';
import {
  BUILDING_DEFS, CONFIG, NEUTRAL, buildCheck, canSendFrom, fertilityAt, fieldGroup, type ArmyView, type BuildableKind, type BuildingView, type Command, type PlayerId,
  type TargetRef, type Terrain, type Vec, type WorldView,
} from '@tdr/shared';
import { ClientNav } from './net/clientNav';
import type { GameHost } from './net/host';
import { Camera } from './render/camera';
import { SnapshotBuffer } from './render/interp';
import { BuildingMemory } from './render/memory';
import { Minimap } from './render/minimap';
import { renderTerrain } from './render/terrainImage';
import { ArmyAnimator } from './render/armyAnimator';
import type { ArmyDisplay } from './render/shapes';
import { visionCircles } from './render/vision';
import { WorldRenderer, type Scene } from './render/worldRenderer';
import { showGameOver } from './ui/gameover';
import { MatchJournal } from './ui/journal';
import { displayColors } from './ui/colors';
import { Onboarding } from './ui/onboarding';
import { Hud, type HudCallbacks } from './ui/hud';
import { bindInput } from './ui/input';
import { sendCount, SelectionPanel } from './ui/panel';
import { PlayersPanel, kingdomRanking } from './ui/players';
import { KingdomPanel } from './ui/kingdom';
import { createUiState } from './ui/state';
import { Toasts } from './ui/toasts';
import { Tooltip } from './ui/tooltip';

type Pick = { t: 'army'; a: ArmyView } | { t: 'building'; b: BuildingView; ghost: boolean } | null;

export class GameClient {
  private ui = createUiState();
  private buffer = new SnapshotBuffer();
  private memory = new BuildingMemory();
  private cam: Camera;
  private renderer: WorldRenderer;
  private minimap: Minimap;
  private hud: Hud;
  private panel: SelectionPanel;
  private players: PlayersPanel;
  private kingdom = new KingdomPanel();
  private lastPolitics = 0;
  private animator = new ArmyAnimator();
  private displayed: ArmyDisplay[] = [];
  private debugLabels: boolean;
  private spectate = false;
  private tooltip: Tooltip;
  private toasts = new Toasts();
  private nav: ClientNav;
  private panKeys: (dt: number) => void;
  private me: PlayerId;
  private colors = new Map<PlayerId, number>();
  private names = new Map<PlayerId, string>();
  private lastFog = 0;
  private lastPathCalc = 0;
  private centered = false;
  private overShown = false;
  private endShown = false;
  private journal = new MatchJournal();
  private onboarding = new Onboarding();
  private lastTowerToast = 0;
  private wasPlacement = true;

  constructor(private app: Application, private host: GameHost, private terrain: Terrain, me: PlayerId, seed: number, extra: Partial<HudCallbacks> = {}, opts: { debugLabels?: boolean; spectate?: boolean } = {}) {
    this.me = me;
    this.spectate = !!opts.spectate;
    document.body.classList.toggle('spectate', this.spectate);
    this.debugLabels = opts.debugLabels ?? CONFIG.bots.debugLabels;
    this.players = new PlayersPanel(this.debugLabels, (cmd) => host.send(cmd));
    this.players.showAll = this.spectate;
    this.players.onPick = (lord) => {
      const c = this.buffer.latest?.buildings.find((b) => b.kind === 'castle' && b.owner === lord);
      if (c) { this.cam.centerOn(c.x, c.y, Math.max(this.cam.zoom, 0.35)); this.ui.selected = { t: 'building', id: c.id }; }
    };
    const worldLayer = new Container();
    this.cam = new Camera(worldLayer);
    this.renderer = new WorldRenderer(terrain, this.cam);
    worldLayer.addChild(this.renderer.world);
    const mini = Texture.from(renderTerrain(terrain));
    mini.source.scaleMode = 'linear';
    this.minimap = new Minimap(mini, this.renderer.fog.texture, this.cam, this.renderer.politics.flatTexture);
    app.stage.addChild(worldLayer, this.renderer.labels.root, this.minimap.root);
    this.nav = new ClientNav(terrain);
    this.tooltip = new Tooltip(terrain, (p) => this.nameOf(p));
    this.hud = new Hud({ selectTool: (tool) => { this.ui.tool = tool; this.ui.wallStart = null; }, send: (cmd) => host.send(cmd), nameOf: (p) => this.nameOf(p), setPercent: (p) => this.setPercent(p), ...extra }, seed, this.spectate);
    this.panel = new SelectionPanel(this.ui, (cmd) => host.send(cmd), (p) => this.nameOf(p));
    this.panKeys = bindInput(app.canvas, this.cam, {
      onLeftClick: (w, shift) => this.leftClick(w, shift),
      onRightClick: (w) => this.rightClick(w),
      onHover: (w, s) => { this.ui.hover = w; this.ui.hoverScreen = s; },
      onKey: (code, e) => this.key(code, e),
      onShiftWheel: (dy) => this.setPercent(this.ui.sendPercent + (dy < 0 ? 10 : -10)),
      blocked: (x, y) => this.minimap.contains(x, y),
    });
    host.onSnapshot = (v) => this.onSnapshot(v);
    window.addEventListener('keyup', (e) => { if (e.code === 'Tab') this.renderer.labels.showAll = false; });
    window.addEventListener('blur', () => (this.renderer.labels.showAll = false));
    app.renderer.on('resize', () => this.layout());
    this.layout();
    this.ui.tool = { type: 'build', kind: 'castle' };
    app.ticker.add((t) => this.frame(t.deltaMS));
    host.start();
  }

  private colorOf(p: PlayerId) { return p === NEUTRAL ? 0x8c8070 : this.colors.get(p) ?? 0x999999; }
  private nameOf(p: PlayerId) { return p === NEUTRAL ? 'neutre' : this.names.get(p) ?? p; }
  /** Même camp : allié de pacte ou même royaume (seigneur et vassaux). */
  private isFriend = (p: PlayerId) => {
    if (p === this.me) return true;
    const players = this.buffer.latest?.players;
    if (!players || p === NEUTRAL) return false;
    const mine = players.find((o) => o.id === this.me), other = players.find((o) => o.id === p);
    if (!mine || !other) return false;
    return mine.allies.includes(p) || (mine.overlord ?? mine.id) === (other.overlord ?? other.id);
  };

  private layout() {
    const { width, height } = this.app.screen;
    this.cam.resize(width, height);
    this.minimap.place(12, height - this.minimap.size - 12);
  }

  // ---- réception des états ------------------------------------------------

  private onSnapshot(view: WorldView) {
    for (const p of view.players) this.names.set(p.id, p.name);
    this.colors = displayColors(view.players);
    this.buffer.push(view);
    const circles = visionCircles(view.buildings, view.armies, this.isFriend);
    this.memory.update(view, circles);
    // fin du placement : l'outil « château » posé d'office se range (on peut ensuite bâtir d'autres châteaux)
    if (this.wasPlacement && view.phase !== 'placement' && this.ui.tool.type === 'build' && this.ui.tool.kind === 'castle') this.ui.tool = { type: 'none' };
    this.wasPlacement = view.phase === 'placement';
    if (view.phase !== 'placement' && !this.centered) {
      this.centered = true;
      const c = view.buildings.find((b) => b.id === view.me.castleId);
      if (c) this.cam.centerOn(c.x, c.y, 0.7);
      if (view.tick <= view.placementLeft + 40 * CONFIG.tickRate) this.toasts.show('Le brouillard tombe ! Développez-vous et protégez votre château.', 'big');
    }
    this.journal.observe(view);
    this.handleEvents(view);
    this.hud.update(view, this.ui);
    this.panel.update(view);
    this.onboarding.update(view, this.journal);
    this.players.update(view);
    this.kingdom.update(view);
    const now = performance.now();
    if (now - this.lastPolitics > CONFIG.politics.refresh * 1000) {
      this.lastPolitics = now;
      this.renderer.politics.update(view.phase === 'placement' ? null : view.territory, view.players, (p) => this.colorOf(p), true);
    }
    // éliminé : bilan tout de suite ; fin de partie : bilan complet (vainqueur, rangs finaux), même si on regardait la suite
    if ((!this.overShown && !view.me.alive && !view.spectator) || (!this.endShown && view.phase === 'over')) {
      this.overShown = true;
      if (view.phase === 'over') this.endShown = true;
      this.toasts.clear();
      showGameOver(view, this.journal, (p) => this.nameOf(p), () => {});
    }
  }

  private handleEvents(view: WorldView) {
    const fx = this.renderer.effects;
    for (const ev of view.events) {
      switch (ev.e) {
        case 'error': this.toasts.show(ev.msg, 'error'); break;
        case 'shot': fx.line(ev.x, ev.y, ev.tx, ev.ty, 0xffe08a, 180); break;
        case 'combat': {
          // bilan de la bataille, quelques secondes au-dessus du lieu
          const color = ev.winner ? this.colorOf(ev.winner) : 0xffffff;
          fx.ring(ev.x, ev.y, 10, 70, 0xffffff, 500);
          fx.text(ev.x, ev.y, `${ev.a.count} ⚔ ${ev.b.count} → ${ev.left} survivant${ev.left > 1 ? 's' : ''}`, color, 16, CONFIG.battle.summarySeconds * 1000);
          break;
        }
        case 'convoyLooted':
          fx.text(ev.x, ev.y, `Convoi pillé −${ev.gold}`, 0xd9a520, 14);
          if (ev.owner === this.me) this.toasts.show(`⚠ ${this.nameOf(ev.by)} a pillé un de vos convois (−${ev.gold} or)`, 'error', 3000);
          else if (ev.by === this.me) this.toasts.show(`Convoi de ${this.nameOf(ev.owner)} pillé : +${ev.gold} or`, '', 2500);
          break;
        case 'destroyed':
          fx.ring(ev.x, ev.y, 10, 90, 0xff5030, 800);
          fx.text(ev.x, ev.y, `${BUILDING_DEFS[ev.kind].name} détruit`, 0xff8060, 15);
          if (ev.owner === this.me && ev.kind !== 'castle') this.toasts.show(`Votre ${BUILDING_DEFS[ev.kind].name.toLowerCase()} a été détruit${ev.by ? ` par ${this.nameOf(ev.by)}` : ''}`, 'error');
          break;
        case 'captured':
          fx.ring(ev.x, ev.y, 10, 90, this.colorOf(ev.by), 800);
          if (ev.from === this.me) this.toasts.show(`${this.nameOf(ev.by)} a capturé votre village !`, 'error', 3000, () => this.goTo(ev.x, ev.y));
          if (ev.by === this.me) this.toasts.show('Village capturé !');
          break;
        case 'raided':
          fx.ring(ev.x, ev.y, 8, 70, 0xd9493a, 700);
          if (ev.gold) fx.text(ev.x, ev.y, `Pillé ! −${ev.gold} or`, 0xd9493a, 15);
          if (ev.owner === this.me) this.toasts.show(`⚠ Tes champs sont pillés par ${this.nameOf(ev.by)} — cliquer pour y aller`, 'error', 5000, () => this.goTo(ev.x, ev.y));
          if (ev.by === this.me && ev.gold) this.toasts.show(`Champ pillé : +${ev.gold} or`);
          break;
        case 'neutralTaken':
          fx.ring(ev.x, ev.y, 10, 90, this.colorOf(ev.by), 800);
          if (ev.gold) fx.text(ev.x, ev.y, `+${ev.gold} or`, 0xe8c04a, 16);
          if (ev.by === this.me) this.toasts.show(`${BUILDING_DEFS[ev.kind].name} pris${ev.gold ? ` : +${ev.gold} or` : ''} !`);
          break;
        case 'castleFell': {
          const msg = ev.owner === this.me
            ? (ev.left > 0 ? `Votre château a été détruit par ${this.nameOf(ev.by)} ! Il vous en reste ${ev.left}.` : 'Votre dernier château est tombé.')
            : ev.by === this.me ? `Château de ${this.nameOf(ev.owner)} détruit !${ev.left === 0 ? ' Royaume éliminé.' : ''}` : `${this.nameOf(ev.by)} a détruit un château de ${this.nameOf(ev.owner)}`;
          this.toasts.show(msg, ev.owner === this.me ? 'error big' : ev.by === this.me ? 'big' : '');
          if (ev.owner === this.me) this.centered = false;
          fx.ring(ev.x, ev.y, 20, 160, this.colorOf(ev.by), 1200);
          break;
        }
        case 'siegeAlert':
          if (ev.owner === this.me) this.toasts.show(`⚠ ${ev.kind === 'castle' ? 'Ton château est assiégé' : ev.kind === 'village' ? 'Ton village est assiégé' : `Ton ${BUILDING_DEFS[ev.kind].name.toLowerCase()} est assiégé`} par ${this.nameOf(ev.by)} — cliquer pour y aller`, 'error big', 6000, () => this.goTo(ev.x, ev.y, ev.id));
          break;
        case 'levied': {
          if (ev.owner === this.me || view.armies.some((o) => o.id === ev.army)) fx.file(ev.x, ev.y, () => this.displayed.find((o) => o.id === ev.army) ?? null, ev.count, this.colorOf(ev.owner));
          break;
        }
        case 'merged':
          fx.ring(ev.x, ev.y, 8, 50, 0xffffff, 600);
          if (ev.owner === this.me) fx.text(ev.x, ev.y, `Fusion : ${ev.count}`, 0xfff2c8, 14, 1500);
          break;
        case 'rebellion':
          if (ev.lord === this.me) this.toasts.show(`⚠ ${this.nameOf(ev.player)} se rebelle contre vous !`, 'error big');
          else if (ev.player === this.me) this.toasts.show('Vous êtes libre ! Votre ancien seigneur est prévenu.', 'big');
          else this.toasts.show(`${this.nameOf(ev.player)} se rebelle contre ${this.nameOf(ev.lord)}`);
          break;
        case 'eliminated':
          this.toasts.show(ev.player === this.me ? ev.cause : `${this.nameOf(ev.player)} est éliminé${ev.by ? ` par ${this.nameOf(ev.by)}` : ''}`, ev.player === this.me ? 'error big' : '');
          break;
        case 'pactOffer':
          if (ev.to === this.me) this.toasts.show(`${this.nameOf(ev.from)} vous propose un pacte (bandeau à droite pour accepter)`, 'big');
          break;
        case 'pact':
          this.toasts.show(ev.a === this.me || ev.b === this.me ? `🤝 Pacte conclu avec ${this.nameOf(ev.a === this.me ? ev.b : ev.a)}` : `🤝 ${this.nameOf(ev.a)} et ${this.nameOf(ev.b)} concluent un pacte`, ev.a === this.me || ev.b === this.me ? 'big' : '');
          break;
        case 'pactBroken':
          this.toasts.show(ev.player === this.me ? 'Vous avez rompu vos pactes : vous êtes « Traître » aux yeux de tous' : `✂ ${this.nameOf(ev.player)} rompt ses pactes : Traître !`, ev.player === this.me ? '' : 'error');
          break;
        case 'towerAlert':
          if (performance.now() - this.lastTowerToast > 8000) {
            this.lastTowerToast = performance.now();
            this.toasts.show(`♖ Tour de guet : ${ev.count} soldats de ${this.nameOf(ev.by)} en vue`, '', 3500);
          }
          fx.ring(ev.x, ev.y, 10, 60, 0xffd040, 900);
          break;
        case 'fealtyOffer':
          if (ev.to === this.me) this.toasts.show(`${this.nameOf(ev.from)} vous propose son allégeance (bandeau en haut pour accepter)`, 'big');
          break;
        case 'fealty':
          this.toasts.show(ev.vassal === this.me ? `Vous prêtez allégeance à ${this.nameOf(ev.lord)}` : ev.lord === this.me ? `${this.nameOf(ev.vassal)} devient votre vassal !` : `${this.nameOf(ev.vassal)} prête allégeance à ${this.nameOf(ev.lord)}`, ev.lord === this.me || ev.vassal === this.me ? 'big' : '');
          break;
        case 'vassalAttacked':
          if (ev.lord === this.me) { this.toasts.show(`⚠ Votre vassal ${this.nameOf(ev.vassal)} est attaqué par ${this.nameOf(ev.by)} !`, 'error'); fx.ring(ev.x, ev.y, 20, 140, 0xff5030, 1200); }
          break;
        case 'march':
          fx.text(ev.x, ev.y, `⚔ ${ev.count} en marche`, this.colorOf(ev.owner), 18);
          if (ev.owner !== this.me) this.toasts.show(`⚔ ${this.nameOf(ev.owner)} met en marche une armée de ${ev.count} soldats`, this.isFriend(ev.owner) ? '' : 'error');
          break;
        case 'mercs':
          if (ev.by === this.me) this.toasts.show(`Mercenaires engagés : ${ev.count} soldats contre ${this.nameOf(ev.owner)}, arrivée dans ~${ev.eta} s`);
          else this.toasts.show(`⚠ ${ev.count} mercenaires engagés par ${this.nameOf(ev.by)} contre ${ev.owner === this.me ? 'vous' : this.nameOf(ev.owner)} — arrivée dans ~${ev.eta} s`, 'error big', Math.min(30000, ev.eta * 1000));
          fx.ring(ev.x, ev.y, 20, 160, 0xd9a520, 1500);
          break;
        case 'mercsLeft':
          fx.text(ev.x, ev.y, 'Les mercenaires repartent', 0xd9a520, 15);
          break;
        case 'fire':
          fx.ring(ev.x, ev.y, 10, 120, 0xff7a1a, 1200);
          break;
        case 'victory':
          this.toasts.show(`${ev.how === 'domination' ? 'Domination — ' : ev.how === 'score' ? 'Au score — ' : ''}Victoire de ${ev.players.map((p) => this.nameOf(p)).join(', ')}`, 'big');
          break;
      }
    }
  }

  /** Centre la caméra sur un lieu (alerte cliquée) et le sélectionne. */
  private goTo(x: number, y: number, id?: number) {
    this.cam.centerOn(x, y, Math.max(this.cam.zoom, 0.6));
    if (id !== undefined) this.ui.selected = { t: 'building', id };
  }

  private setPercent(p: number) {
    this.ui.sendPercent = Math.max(10, Math.min(100, Math.round(p / 10) * 10));
  }

  // ---- image -------------------------------------------------------------

  private frame(dtMs: number) {
    this.panKeys(dtMs);
    const view = this.buffer.latest;
    if (!view) return;
    const now = performance.now();
    const armies = this.animator.update(this.buffer.armies(now), dtMs);
    this.displayed = armies;
    if (now - this.lastFog > 120) {
      this.lastFog = now;
      this.renderer.fog.update(visionCircles(view.buildings, armies, this.isFriend), view.phase === 'play' ? view.territory : null, this.isFriend);
    }
    this.updatePlannedPath(view, now);
    const preview = this.preview(view);
    const scene: Scene = {
      view, armies, ghosts: this.memory.ghosts(view), me: this.me, debugLabels: this.debugLabels,
      colorOf: (p) => this.colorOf(p), nameOf: (p) => this.nameOf(p),
      previewError: preview.error, previewPos: preview.pos, showFertility: this.ui.showFertility,
    };
    this.renderer.render(scene, this.ui, now);
    this.minimap.draw([...view.buildings, ...scene.ghosts], armies, (p) => this.colorOf(p), view.phase !== 'placement' && view.me.alive);
    this.updateTooltip(view, armies, preview.error);
  }

  private wallEnd(start: Vec, p: Vec): Vec {
    const d = Math.hypot(p.x - start.x, p.y - start.y);
    const max = CONFIG.wall.maxLength;
    return d <= max ? p : { x: start.x + ((p.x - start.x) / d) * max, y: start.y + ((p.y - start.y) / d) * max };
  }

  private knownBuildings(view: WorldView): BuildingView[] {
    return [...view.buildings, ...this.memory.ghosts(view)];
  }

  private preview(view: WorldView): { error: string | null; pos: Vec | null } {
    const tool = this.ui.tool;
    const h = this.ui.hover;
    if (tool.type !== 'build' || !h) return { error: null, pos: null };
    const ctx = { terrain: this.terrain, buildings: this.knownBuildings(view), territory: view.territory, resources: view.resources };
    if (tool.kind === 'castle' && view.phase === 'placement') {
      return { pos: h, error: buildCheck({ ...ctx, buildings: ctx.buildings.filter((b) => b.id !== view.me.castleId) }, this.me, 'castle', h.x, h.y) };
    }
    if (tool.kind === 'wall') {
      if (!this.ui.wallStart) return { pos: h, error: null };
      const end = this.wallEnd(this.ui.wallStart, h);
      const s = this.ui.wallStart;
      const err = buildCheck(ctx, this.me, 'wall', s.x, s.y, end.x, end.y);
      const cost = Math.ceil(Math.hypot(end.x - s.x, end.y - s.y) * CONFIG.wall.costPerUnit);
      return { pos: end, error: err ?? (view.me.gold < cost ? 'Pas assez d’or' : null) };
    }
    const pos = tool.kind === 'field' ? this.snapResource(view, h) : h;
    const err = buildCheck(ctx, this.me, tool.kind, pos.x, pos.y);
    const price = tool.kind === 'castle' ? view.me.nextCastle : tool.kind === 'field' ? view.me.fieldCost : CONFIG.buildings[tool.kind].cost;
    return { pos, error: err ?? (view.me.gold < price ? 'Pas assez d’or' : null) };
  }

  /** Un champ posé près d'une ressource spéciale libre s'y accroche. */
  private snapResource(view: WorldView, h: Vec): Vec {
    for (const r of view.resources) {
      if (Math.hypot(r.x - h.x, r.y - h.y) > CONFIG.resources.snap + 25) continue;
      if (view.buildings.some((b) => b.kind === 'field' && Math.hypot(b.x - r.x, b.y - r.y) <= CONFIG.resources.snap)) continue;
      return { x: r.x, y: r.y };
    }
    return h;
  }

  private selectedSource(view: WorldView): { x: number; y: number; owner: PlayerId } | null {
    const sel = this.ui.selected;
    if (!sel) return null;
    if (sel.t === 'army') return view.armies.find((a) => a.id === sel.id) ?? null;
    const b = view.buildings.find((o) => o.id === sel.id);
    return b && canSendFrom(b.kind) ? b : null;
  }

  private updatePlannedPath(view: WorldView, now: number) {
    const src = this.selectedSource(view);
    if (!src || src.owner !== this.me || !this.ui.hover || this.ui.tool.type !== 'none') { this.ui.plannedPath = null; return; }
    if (now - this.lastPathCalc < 120) return;
    this.lastPathCalc = now;
    this.nav.setWalls(this.knownBuildings(view).filter((b) => b.kind === 'wall'));
    this.ui.plannedPath = this.nav.path(src, this.ui.hover, this.me, this.isFriend);
  }

  private updateTooltip(view: WorldView, armies: ArmyView[], previewError: string | null) {
    const s = this.ui.hoverScreen, w = this.ui.hover;
    if (!s || !w) return this.tooltip.hide();
    const tool = this.ui.tool;
    if (tool.type === 'mercs') return this.tooltip.show(s.x, s.y, `<b>${tool.gold / CONFIG.mercs.costPerSoldier} mercenaires</b> (${tool.gold} or) : cliquez sur un château ou un village ennemi — clic droit : annuler`);
    if (tool.type === 'build') {
      let html = previewError ? `<span class="err">${previewError}</span>` : `<b>${BUILDING_DEFS[tool.kind].name}</b> : clic pour poser${tool.kind === 'wall' ? (this.ui.wallStart ? ' la fin' : ' le début') : ''}`;
      if (tool.kind === 'wall' && this.ui.wallStart) {
        const end = this.wallEnd(this.ui.wallStart, w);
        html += ` · coût ${Math.ceil(Math.hypot(end.x - this.ui.wallStart.x, end.y - this.ui.wallStart.y) * CONFIG.wall.costPerUnit)}`;
      }
      if (tool.kind === 'field') html += ` · coût ${view.me.fieldCost}<br>${this.fieldPreview(view, this.snapResource(view, w))}`;
      else if (tool.kind === 'village' || tool.kind === 'market') html += ` · coût ${CONFIG.buildings[tool.kind].cost}`;
      if (tool.kind === 'castle' && view.phase !== 'placement') html += ` · coût ${view.me.nextCastle} (le suivant ×${CONFIG.castles.growth}) · dans votre zone, à ${CONFIG.castles.minDistance} u de vos autres châteaux`;
      if (tool.kind === 'tower') html += ` · coût ${CONFIG.buildings.tower.cost} · au moins ${CONFIG.tower.minSpacing} u entre deux de vos tours`;
      html += `<br>${this.tooltip.terrainAt(w.x, w.y, tool.kind === 'castle')}`;
      return this.tooltip.show(s.x, s.y, html);
    }
    const pick = this.pick(view, armies, w);
    if (pick?.t === 'army') return this.tooltip.show(s.x, s.y, this.tooltip.army(pick.a, this.me) + this.battleLine(view, pick.a));
    const z = this.cam.zoom;
    const march = view.marches.find((m) => !armies.some((a) => a.id === m.id) && Math.hypot(m.x - w.x, m.y - w.y) <= 30 / z);
    if (march) return this.tooltip.show(s.x, s.y, this.tooltip.march(march));
    const res = view.resources.find((r) => Math.hypot(r.x - w.x, r.y - w.y) <= CONFIG.resources.snap + 6);
    if (res && pick?.t !== 'building') return this.tooltip.show(s.x, s.y, this.tooltip.resource(res.kind));
    if (pick?.t === 'building') {
      const b = pick.b;
      if (b.kind === 'field') {
        const mineF = view.buildings.filter((o) => o.kind === 'field' && o.owner === b.owner && o.resource !== 'fish');
        const group = b.resource === 'fish' ? 1 : fieldGroup(mineF, b.x, b.y).length;
        const risk = CONFIG.fire.enabled ? this.tooltip.fireRisk(group, b.resource === 'fish') : '';
        return this.tooltip.show(s.x, s.y, this.tooltip.building(b, pick.ghost, this.me, view.me.reserve) + risk + this.attackEstimate(view, b));
      }
      const card = b.kind === 'castle' && b.owner !== NEUTRAL ? `<hr>${this.kingdomCard(view, b.owner, b.level)}` : '';
      return this.tooltip.show(s.x, s.y, this.tooltip.building(b, pick.ghost, this.me, view.me.reserve) + this.attackEstimate(view, b) + card);
    }
    const zone = view.phase === 'play' ? this.renderer.politics.lordAt(w.x, w.y) : null;
    this.tooltip.show(s.x, s.y, (zone ? `${this.kingdomCard(view, zone, null)}<hr>` : '') + this.tooltip.terrainAt(w.x, w.y, false));
  }

  /** Survol d'une cible ennemie ou neutre avec une de vos armées (ou garnisons) sélectionnée : défense estimée et verdict. */
  private attackEstimate(view: WorldView, b: BuildingView): string {
    const sel = this.ui.selected;
    if (!sel || b.owner === this.me || view.players.find((p) => p.id === this.me)?.allies.includes(b.owner)) return '';
    if (b.owner !== NEUTRAL && view.players.find((p) => p.id === b.owner)?.overlord === this.me) return '';
    if (b.kind === 'castle' && view.truce > 0) return `<hr><span class="warn">🕊 Trêve : château inattaquable encore ${view.truce} s</span>`;
    if (sel.t === 'army') {
      const a = view.armies.find((o) => o.id === sel.id && o.owner === this.me);
      return a ? this.tooltip.attackLine(b, a.count, true) : '';
    }
    const from = view.buildings.find((o) => o.id === sel.id && o.owner === this.me);
    if (!from || !canSendFrom(from.kind) || view.me.reserve < 1) return '';
    return this.tooltip.attackLine(b, sendCount(view.me.reserve, this.ui.sendPercent), false);
  }

  private battleLine(view: WorldView, a: ArmyView): string {
    const b = a.battle !== undefined ? view.battles.find((o) => o.id === a.battle) : undefined;
    if (!b) return '';
    return `<br><b>Bataille</b> : ${b.a.count} (${this.nameOf(b.a.owner)}) ⚔ ${b.b.count} (${this.nameOf(b.b.owner)}) · ${b.since.toFixed(0)} s<br><span class="muted">Engagée : un ordre de marche est une retraite (−${Math.round(CONFIG.battle.retreatLoss * 100)} % de soldats). Des renforts peuvent la faire basculer.</span>`;
  }

  /** Aperçu d'un champ : rendement (fertilité ou ressource), trajet des convois (et risque d'incendie si le feu est activé). */
  private fieldPreview(view: WorldView, p: Vec): string {
    const res = view.resources.find((r) => Math.hypot(r.x - p.x, r.y - p.y) < 1);
    const R = CONFIG.resources;
    let html: string;
    if (res?.kind === 'gold') html = `<b>Filon d’or</b> : <b>+${R.gold.yield} or/s</b> de minerai (convois ×${R.gold.cartLoad})`;
    else if (res?.kind === 'fish') html = `<b>Pêcherie</b> : <b>+${R.fish.income} or/s</b> en continu, sans convoi`;
    else if (res?.kind === 'pasture') html = `<b>Pâturage</b> : +${Math.round(R.pasture.production * 100)} % de production de la réserve`;
    else {
      const f = fertilityAt(this.terrain, p.x, p.y);
      const word = f >= 1.4 ? 'riche' : f >= 0.9 ? 'correct' : f >= 0.6 ? 'pauvre' : 'très pauvre';
      html = `Sol ${word} (fertilité ×${f.toFixed(2)}) : <b>+${(CONFIG.economy.fieldIncome * f).toFixed(2)} or/s</b> de grain`;
    }
    const depots = view.buildings.filter((b) => b.owner === this.me && (b.kind === 'castle' || b.kind === 'village'));
    const d = depots.reduce((m, b) => Math.min(m, Math.hypot(b.x - p.x, b.y - p.y)), Infinity);
    if (res?.kind !== 'fish' && res?.kind !== 'pasture' && Number.isFinite(d)) html += `<br><span class="muted">Convoi jusqu’à la garnison la plus proche : ${Math.round(d)} u (≈ ${Math.round(d / CONFIG.carts.speed)} s ; ×${CONFIG.roads.speed} plus vite quand le passage a tracé une route)</span>`;
    if (res?.kind !== 'fish' && CONFIG.fire.enabled) {
      const mine = view.buildings.filter((b) => b.kind === 'field' && b.owner === this.me && b.resource !== 'fish');
      const group = fieldGroup([...mine, p], p.x, p.y).length;
      html += this.tooltip.fireRisk(group, false);
    }
    return html;
  }

  /** Fiche d'un joueur et de son royaume : seigneur, vassaux, alliés, puissance estimée, château, étiquettes. */
  private kingdomCard(view: WorldView, pid: PlayerId, castleLevel: number | null): string {
    const byId = new Map(view.players.map((p) => [p.id, p]));
    const p = byId.get(pid);
    if (!p) return '';
    const lordId = p.overlord ?? p.id;
    const ranking = kingdomRanking(view);
    const idx = ranking.findIndex((r) => r.lord.id === lordId);
    const row = ranking[idx];
    const lord = byId.get(lordId)!;
    const vassals = row ? row.members.filter((m) => m.id !== lordId) : [];
    const allies = [...new Set(row ? row.members.flatMap((m) => m.allies) : p.allies)].filter((a) => byId.get(a)?.alive && !row?.members.some((m) => m.id === a));
    const tags = (q: typeof p) => [q.traitor ? '<span class="traitor">Traître</span>' : ''].filter(Boolean).join(' ');
    const name = (id: string) => `<span style="color:#${this.colorOf(id).toString(16).padStart(6, '0')}">■</span> ${this.nameOf(id)}`;
    let html = `<div class="tip-k"><b>Royaume de ${lord.name}</b>${idx >= 0 ? ` <span class="muted">· ${idx + 1}e / ${ranking.length}</span>` : ''}`;
    if (pid !== lordId) html += `<br>${name(pid)} — vassal ${tags(p)}`;
    html += `<br>Seigneur : ${name(lordId)} ${tags(lord)}`;
    if (vassals.length) html += `<br>Vassaux (${vassals.length}) : ${vassals.slice(0, 6).map((v) => this.nameOf(v.id) + (v.traitor ? ' (traître)' : '')).join(', ')}${vassals.length > 6 ? '…' : ''}`;
    if (allies.length) html += `<br>Alliés : ${allies.map((a) => this.nameOf(a)).join(', ')}`;
    if (row) html += `<br>Puissance estimée : <b>≈ ${row.power}</b> (${row.members.length} membre${row.members.length > 1 ? 's' : ''})`;
    if (castleLevel !== null) html += `<br>Château niveau ${castleLevel + 1}`;
    return html + '</div>';
  }

  // ---- interactions ------------------------------------------------------

  private pick(view: WorldView, armies: ArmyView[], w: Vec, exclude?: { t: string; id: number }): Pick {
    const tol = 6 / this.cam.zoom;
    let best: Pick = null, bestD = Infinity;
    for (const a of armies) {
      if (exclude?.t === 'army' && exclude.id === a.id) continue;
      const d = Math.hypot(a.x - w.x, a.y - w.y) - a.r;
      if (d <= tol && d < bestD) { bestD = d; best = { t: 'army', a }; }
    }
    if (best) return best;
    const visible = new Set(view.buildings.map((b) => b.id));
    for (const b of this.knownBuildings(view)) {
      if (exclude?.t === 'building' && exclude.id === b.id) continue;
      const d = b.kind === 'wall' ? distSeg(w, b) - CONFIG.wall.thickness / 2 : Math.hypot(b.x - w.x, b.y - w.y) - b.r;
      if (d <= tol && d < bestD) { bestD = d; best = { t: 'building', b, ghost: !visible.has(b.id) }; }
    }
    return best;
  }

  private leftClick(w: Vec, shift: boolean) {
    const view = this.buffer.latest;
    if (!view || !view.me.alive) return;
    const tool = this.ui.tool;
    if (view.phase === 'placement') {
      this.host.send({ t: 'placeCastle', x: Math.round(w.x), y: Math.round(w.y) });
      return;
    }
    if (tool.type === 'build') {
      if (tool.kind === 'wall') {
        if (!this.ui.wallStart) { this.ui.wallStart = this.snapWall(view, w); return; }
        const s = this.ui.wallStart;
        const end = this.wallEnd(s, w);
        this.host.send({ t: 'build', kind: 'wall', x: Math.round(s.x), y: Math.round(s.y), x2: Math.round(end.x), y2: Math.round(end.y) });
        this.ui.wallStart = shift ? end : null;
        if (!shift) this.ui.tool = { type: 'none' };
        return;
      }
      const at = tool.kind === 'field' ? this.snapResource(view, w) : w;
      this.host.send({ t: 'build', kind: tool.kind, x: Math.round(at.x), y: Math.round(at.y) });
      if (!shift) this.ui.tool = { type: 'none' };
      return;
    }
    if (tool.type === 'mercs') {
      const p = this.pick(view, this.displayed, w);
      const b = p?.t === 'building' && !p.ghost ? p.b : undefined;
      if (b && (b.kind === 'castle' || b.kind === 'village') && b.owner !== this.me && b.owner !== NEUTRAL && !this.isFriend(b.owner)) this.host.send({ t: 'mercs', target: b.id, gold: tool.gold });
      else this.toasts.show('Cliquez sur un château ou un village ennemi', 'error');
      this.ui.tool = { type: 'none' };
      return;
    }
    const p = this.pick(view, this.displayed, w);
    this.ui.selected = p ? (p.t === 'army' ? { t: 'army', id: p.a.id } : { t: 'building', id: p.b.id }) : null;
  }

  /** Accroche le début d'un mur à l'extrémité d'un de mes murs proches. */
  private snapWall(view: WorldView, w: Vec): Vec {
    for (const b of view.buildings) {
      if (b.kind !== 'wall' || b.owner !== this.me) continue;
      for (const e of [{ x: b.x, y: b.y }, { x: b.x2, y: b.y2 }]) if (Math.hypot(e.x - w.x, e.y - w.y) < 25) return e;
    }
    return w;
  }

  private rightClick(w: Vec) {
    const view = this.buffer.latest;
    if (!view) return;
    if (this.ui.tool.type !== 'none' && view.phase !== 'placement') { this.ui.tool = { type: 'none' }; this.ui.wallStart = null; return; }
    const sel = this.ui.selected;
    if (!sel) return;
    const p = this.pick(view, this.displayed, w, sel);
    const target: TargetRef | undefined = p ? (p.t === 'army' ? { t: 'army', id: p.a.id } : { t: 'building', id: p.b.id }) : undefined;
    const dest = p ? (p.t === 'army' ? p.a : p.b) : w;
    const x = Math.round(dest.x), y = Math.round(dest.y);
    if (sel.t === 'army') {
      const a = view.armies.find((o) => o.id === sel.id);
      if (a?.owner === this.me) this.host.send({ t: 'move', army: a.id, x, y, target });
      return;
    }
    const b = view.buildings.find((o) => o.id === sel.id);
    if (b && b.owner === this.me && canSendFrom(b.kind)) {
      if (view.me.reserve < 1) { this.toasts.show('Réserve vide', 'error'); return; }
      const count = sendCount(view.me.reserve, this.ui.sendPercent);
      this.host.send({ t: 'send', from: b.id, count, x, y, target });
    }
  }

  private key(code: string, e: KeyboardEvent) {
    const view = this.buffer.latest;
    const sel = this.ui.selected;
    const army = (t: Command['t']) => sel?.t === 'army' && this.host.send({ t, army: sel.id } as Command);
    const BUILD_KEYS: Record<string, BuildableKind> = { KeyC: 'field', KeyM: 'market', KeyT: 'tower', KeyB: 'wall', KeyV: 'village', KeyK: 'castle' };
    if (code.startsWith('Digit')) {
      // 1–9 : 10 à 90 % de la réserve ; 0 : 100 %
      const d = Number(code.slice(5));
      this.setPercent(d === 0 ? 100 : d * 10);
    } else if (BUILD_KEYS[code] && view?.phase === 'play' && !e.ctrlKey && !e.metaKey) {
      this.ui.tool = { type: 'build', kind: BUILD_KEYS[code] };
      this.ui.wallStart = null;
    } else if (code === 'Escape') {
      if (view?.phase !== 'placement') this.ui.tool = { type: 'none' };
      this.ui.wallStart = null;
      this.ui.selected = null;
    } else if (code === 'Space') {
      e.preventDefault();
      const c = view?.buildings.find((b) => b.id === view.me.castleId);
      if (c) { this.cam.centerOn(c.x, c.y); this.ui.selected = { t: 'building', id: c.id }; }
    } else if (code === 'Tab') {
      e.preventDefault();
      this.renderer.labels.showAll = true;
    } else if (code === 'KeyX') army('split');
    else if (code === 'KeyR') army('recall');
    else if (code === 'KeyH') army('hold');
    else if (code === 'KeyF') this.ui.showFertility = !this.ui.showFertility;
  }
}

function distSeg(p: Vec, b: BuildingView) {
  const vx = b.x2 - b.x, vy = b.y2 - b.y;
  const l2 = vx * vx + vy * vy || 1;
  const k = Math.max(0, Math.min(1, ((p.x - b.x) * vx + (p.y - b.y) * vy) / l2));
  return Math.hypot(p.x - b.x - vx * k, p.y - b.y - vy * k);
}
