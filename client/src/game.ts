// Contrôleur client : relie l'hôte (local ou réseau), le rendu et l'interface.
// Refonte « Lieux, colonnes et châteaux » (étape 2) : on choisit un ou plusieurs de ses lieux (clic, Maj + clic, cadre),
// une part (25 à 100 %), puis clic droit sur une cible : un lieu (attaque, ou renfort si c'est le sien) ou une colonne
// ennemie (interception). Chaque lieu envoie sa colonne. Ses colonnes se choisissent de même : clic droit, nouvel ordre.
// Point 3 : une part par sorte de lieu et jusqu'à 3 cibles notées (Maj + clic droit), partagées par le plan d'envoi
// (ui/sendPlan.ts) en plusieurs levées ; panneau « Envoi » (ui/sendPanel.ts).
// Plus d'or ni de réserve.
import { Texture, Container, type Application } from 'pixi.js';
import {
  BUILDING_DEFS, CONFIG, nodeNear, NEUTRAL, armyRadius, followsInfluence, isLieuKind, terrainBlocked, breachAt, canBreach, frontierCell, payError, wallCellHp, wallCost, wallPayers, wallShapeError, positionMods, type ArmyView, type RoadNet,
  type BuildingView, type EntityId, type PlayerId, type PositionMod, type TargetRef, type Terrain, type Vec, type WorldView, territoryAt,
} from '@tdr/shared';
import { blasonSvg } from './render/blason';
import { ClientNav } from './net/clientNav';
import { download } from './net/download';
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
import { OBSERVE_OPTIONS, observeOn, type CustomInfo } from './ui/custom';
import { ObservePanel, StatsPanel } from './ui/observe';
import { ObserveLayer } from './render/observeLayer';
import { showReplay } from './ui/replay';
import { MatchJournal } from './ui/journal';
import { frameDone, labelLayers, perfOn, pixiCounters, timed } from './perf';
import { displayColors } from './ui/colors';
import { el } from './ui/dom';
import { Guide } from './ui/guide';
import { PlacementUi } from './ui/placement';
import { Hud, banState, engineState, type HudCallbacks } from './ui/hud';
import { HudB } from './ui/hudB';
import { RadialMenu, type RadialAct } from './ui/radial';
import { SendGauge } from './ui/gauge';
import { gaugeCancelled, gaugeStep } from './ui/gaugeStep';
import { STRUCTURE_NAMES } from './ui/panel';
import { bindInput } from './ui/input';
import { SelectionPanel } from './ui/panel';
import { PlayersPanel } from './ui/players';
import { KingdomCard } from './ui/fiche';
import { LinksBlock } from './ui/liens';
import { ReservoirsBlock } from './ui/reservoirs';
import { Headings, threatLine, threatsOn, type Threat } from './ui/threats';
import { deName, REL_LABEL, Relations } from './ui/relations';
import { bindTips } from './ui/tips';
import { createUiState, type Box } from './ui/state';
import { SendPanel, type SendInfo } from './ui/sendPanel';
import { equalShares, groupOf, kindPctOf, normalize, outOf, planSend, setShare, targetIndex, type PlanTarget, type SendPlan } from './ui/sendPlan';
import { Toasts } from './ui/toasts';
import { Alerts } from './ui/alerts';
import { Tooltip } from './ui/tooltip';
import { soundControl } from './ui/soundControl';
import { SoundDirector } from './audio/director';
import { sfx } from './audio/sfx';

type Pick = { t: 'army'; a: ArmyView } | { t: 'building'; b: BuildingView; ghost: boolean } | null;
const isLieuView = (b: BuildingView) => isLieuKind(b.kind);
/** Sources dont on trace le trajet prévu (les plus proches de la cible). */
const MAX_PLANNED = 8;
/** Dernière part d'envoi choisie, gardée d'une partie à l'autre (partie B). */
const PCT_KEY = 'chateaux.sendPercent';

/** Ajoute un id à une liste, ou l'en retire s'il y est déjà (Maj + clic). */
const toggle = (list: EntityId[], id: EntityId) => (list.includes(id) ? list.filter((o) => o !== id) : [...list, id]);

export class GameClient {
  private ui = createUiState();
  private buffer = new SnapshotBuffer();
  private memory = new BuildingMemory();
  private cam: Camera;
  private renderer: WorldRenderer;
  private minimap: Minimap;
  private hud: Hud;
  /** Interface de la partie B (maquette validée le 2026-12-16) ; l'ancien HUD reste créé mais caché. */
  private hudB!: HudB;
  /** Bouton « Embuscade » du panneau : le prochain clic droit sur un carrefour y tend une embuscade. */
  private ambushArmed = false;
  /** B3 : menu circulaire du clic droit maintenu, et le point de la carte où il s'est ouvert. */
  private radial = new RadialMenu();
  private radialAt: Vec | null = null;
  /** Jauge d'envoi au curseur (Paul, 2026-12-17) ; `held` : clic droit maintenu + molette, en cours. */
  private gauge = new SendGauge();
  private held: { ref: TargetRef; w: Vec; from: Vec; at: Vec; pct: number } | null = null;
  private panel: SelectionPanel;
  private players: PlayersPanel;
  /** Passage UI : fiche d'un royaume, bloc « Mes liens », relation de chacun avec moi. */
  private fiche!: KingdomCard;
  private links!: LinksBlock;
  private reservoirs!: ReservoirsBlock;
  private sendPanel!: SendPanel;
  private lastSendPanel = 0;
  /** Touche F maintenue (rework « routes » : F + clic droit brûle un pont). */
  private fHeld = false;
  /** Rework « routes » (embuscade, `routes.ambush`) : G tenue, le clic droit sur un carrefour y tend une embuscade. */
  private gHeld = false;
  /** Trajets prévus, avec l'index de leur cible dans le dernier plan montré. */
  private legPaths: { to: number; path: Vec[] }[] = [];
  private pathTargets: TargetRef[] = [];
  private relations: Relations;
  /** Cap des colonnes vues et menaces sur mes lieux (affichage seulement). */
  private headings = new Headings();
  private threats = new Map<EntityId, Threat>();
  /** Annonces de propositions reçues encore affichées (clé de l'annonce). */
  private offerToasts = new Set<string>();
  private guide: Guide;
  private placement: PlacementUi;
  /** Placement : carte entière montrée une fois. */
  private placeFit = false;
  /** Dernière annonce d'encerclement de chaque lieu (ms). */
  private encircleToast = new Map<string, number>();
  private endActions: { replay?: () => void; menu?: () => void; rewatch?: () => void; journal?: () => void } = {};
  private animator = new ArmyAnimator();
  private displayed: ArmyDisplay[] = [];
  private debugLabels: boolean;
  private spectate = false;
  private tooltip: Tooltip;
  private toasts = new Toasts();
  private alerts = new Alerts(this.toasts, (p) => this.nameOf(p), (x, y, id) => this.goTo(x, y, id), (p) => this.blasonOf(p), (p) => this.fiche.open(p));
  private nav: ClientNav;
  private panKeys: (dt: number) => void;
  private me: PlayerId;
  private colors = new Map<PlayerId, number>();
  private patterns = new Map<PlayerId, number>();
  private names = new Map<PlayerId, string>();
  private lastFog = 0;
  private lastPathCalc = 0;
  private pathKey = '';
  private centered = false;
  private overShown = false;
  private endShown = false;
  private journal = new MatchJournal();
  private boxEl = el('div', 'select-box hidden');
  /** Effets sonores de la partie (qui entend quoi). */
  private sound: SoundDirector;
  /** Fiche d'un royaume ouverte à l'image précédente (son d'ouverture et de fermeture). */
  private ficheShown = false;
  /** Partie personnalisée (null : partie normale). */
  private custom: CustomInfo | null;
  /** Observation d'une partie personnalisée : options allumées, calques, panneaux Stats (K) et Observation (O). */
  private obs: { on: Record<string, boolean>; layer: ObserveLayer; stats: StatsPanel; panel: ObservePanel } | null = null;

  constructor(private app: Application, private host: GameHost, private terrain: Terrain, me: PlayerId, seed: number, extra: Partial<HudCallbacks> = {}, opts: { debugLabels?: boolean; roadNet?: RoadNet | null; spectate?: boolean; speed?: number; mapName?: string; guide?: boolean; custom?: CustomInfo; onReplay?: () => void; onMenu?: () => void } = {}) {
    this.custom = opts.custom ?? null;
    this.endActions = { replay: opts.onReplay, menu: opts.onMenu, rewatch: host.replay ? () => { const r = host.replay?.(); if (r) showReplay(r, terrain); } : undefined,
      journal: host.journalFile ? () => { const f = host.journalFile?.(); if (f) download(f.name, f.text); } : undefined };
    this.me = me;
    this.relations = new Relations(me);
    this.spectate = !!opts.spectate;
    bindTips();
    document.body.classList.toggle('spectate', this.spectate);
    document.body.appendChild(this.boxEl);
    this.debugLabels = opts.debugLabels ?? CONFIG.bots.debugLabels;
    this.players = new PlayersPanel(this.debugLabels);
    this.players.showAll = this.spectate;
    // passage UI : un clic sur un nom du classement ouvre la fiche du royaume (spectateur : centre aussi la carte)
    this.players.onPick = (lord) => {
      this.fiche.open(lord);
      if (this.spectate) this.centerOnLord(lord);
    };
    this.players.atWar = (lord) => { const v = this.buffer.latest; return !!v && this.relations.of(v, lord) === 'war'; };
    const worldLayer = new Container();
    this.cam = new Camera(worldLayer);
    this.sound = new SoundDirector(me, this.cam, this.spectate);
    this.renderer = new WorldRenderer(terrain, this.cam, opts.roadNet ?? null);
    worldLayer.addChild(this.renderer.world);
    const mini = Texture.from(renderTerrain(terrain));
    mini.source.scaleMode = 'linear';
    this.minimap = new Minimap(mini, this.renderer.fog.texture, this.cam, this.renderer.politics.flatTexture);
    app.stage.addChild(worldLayer, this.renderer.labels.root, this.minimap.root);
    if (this.custom && host.observed) {
      const on: Record<string, boolean> = {};
      for (const o of OBSERVE_OPTIONS) on[o.key] = observeOn(this.custom.settings, o.key);
      const layer = new ObserveLayer();
      worldLayer.addChild(layer.root);
      app.stage.addChildAt(layer.labels.root, app.stage.getChildIndex(this.minimap.root));
      this.obs = { on, layer, stats: new StatsPanel(on.stats), panel: new ObservePanel(on, (k, v) => { on[k] = v; this.applyObserve(); }) };
      this.applyObserve();
    }
    this.nav = new ClientNav(terrain, opts.roadNet ?? null);
    this.tooltip = new Tooltip(terrain, (p) => this.nameOf(p));
    this.hud = new Hud({ send: (cmd) => host.send(cmd), nameOf: (p) => this.nameOf(p), setPercent: (p) => this.setPercent(p), pickKinds: (k, add) => this.pickKinds(k, add), toggleEngine: () => this.toggleEngine(), toggleBan: () => this.toggleBan(), toggleWall: () => this.toggleWall(), ...extra }, seed, this.spectate, {
      speed: opts.speed, mapName: opts.mapName,
      custom: this.custom ? { name: this.custom.settings.name, changes: this.custom.changes } : undefined,
      speeds: this.custom && observeOn(this.custom.settings, 'speeds') ? CONFIG.lieux.observe.speeds : undefined,
    });
    // réglage du son : à gauche de la partie droite de la barre (qui déborde sur les petits écrans)
    const top = document.getElementById('topbar')!;
    top.insertBefore(soundControl(), top.querySelector('.spacer')?.nextSibling ?? null);
    // journal de la partie jusqu'ici, à tout moment (le même bouton est sur l'écran de fin)
    if (this.endActions.journal) {
      const dl = document.createElement('button');
      dl.className = 'journal-btn';
      dl.textContent = '📜';
      dl.title = 'Télécharger le journal de la partie jusqu’ici (fichier JSON : événements, royaumes, décisions des bots, vos ordres, accéléré)';
      dl.onclick = this.endActions.journal;
      top.insertBefore(dl, top.querySelector('.spacer')?.nextSibling ?? null);
    }
    this.hudB = new HudB({
      onHome: () => this.goHome(),
      onMast: (hold, army) => this.onMast(hold, army),
      onLord: (p) => this.fiche.open(p),
      setPercent: (p) => this.setPercent(p),
      stepPercent: (d) => this.stepPercent(d),
      onAmbush: () => { this.ambushArmed = !this.ambushArmed; sfx.play('ui_click'); },
      onRecall: () => this.recall(),
      onClear: () => this.clearPick(),
      setSpeed: extra.setSpeed,
      journal: this.endActions.journal,
      menu: this.endActions.menu,
    }, me, this.spectate, {
      speed: opts.speed, mapName: opts.mapName, seed,
      speeds: this.custom && observeOn(this.custom.settings, 'speeds') ? CONFIG.lieux.observe.speeds : undefined,
    });
    // #stage passe en plein écran (barres cachées) : le canevas reprend la taille de la fenêtre
    app.resize();
    // la dernière part choisie reste d'une partie à l'autre
    const savedPct = Number(localStorage.getItem(PCT_KEY));
    if (savedPct >= 1 && savedPct <= 100) this.ui.sendPercent = savedPct;
    this.panel = new SelectionPanel(this.ui, (cmd) => host.send(cmd), (p) => this.nameOf(p), (p) => this.fiche.open(p));
    this.fiche = new KingdomCard((cmd) => host.send(cmd), this.relations, (id) => this.memory.seen.get(id)?.garrison ?? null, (p) => this.centerOnLord(p), this.spectate);
    this.reservoirs = new ReservoirsBlock(this.ui, (id, add) => this.pickReservoir(id, add));
    this.sendPanel = new SendPanel({
      setKindPct: (name, p) => { this.ui.kindPct = { ...this.ui.kindPct, [name]: Math.max(1, Math.min(100, Math.round(p))) }; this.refreshSend(); },
      toggleKind: (name, solo) => this.toggleKind(name, solo),
      setShare: (j, v) => { this.ui.shares = setShare(this.ui.shares, j, v); this.refreshSend(); },
      setSplit: (m) => { this.ui.split = m; this.refreshSend(); },
      removeTarget: (j) => this.removeTarget(j),
      send: () => this.sendToTargets(),
      clearTargets: () => { this.ui.targets = []; this.ui.shares = []; this.refreshSend(); },
    });
    this.links = new LinksBlock((cmd) => host.send(cmd), this.relations, (p) => this.fiche.open(p));
    this.guide = new Guide(this.ui, opts.guide ?? true);
    this.placement = new PlacementUi((p) => this.nameOf(p), (p) => this.blasonOf(p, 14));
    this.panKeys = bindInput(app.canvas, this.cam, {
      onLeftClick: (w, shift) => this.leftClick(w, shift),
      onRightClick: (w, shift) => this.rightClick(w, shift),
      onBox: (a, b, shift) => this.boxSelect(a, b, shift),
      onBoxDrag: (b) => this.showBox(b),
      onHover: (w, s) => { this.ui.hover = w; this.ui.hoverScreen = s; },
      onKey: (code, e) => this.key(code, e),
      onShiftWheel: (dy) => this.stepPercent(dy < 0 ? 1 : -1),
      blocked: (x, y) => this.minimap.contains(x, y) || this.hudB.covers(x, y),
      onPaint: (phase, w, shift) => this.wallPaint(phase, w, shift),
      onHold: (w, sp) => this.openRadial(w, sp),
      onHoldMove: (sp) => this.radial.hover(this.pagePoint(sp)),
      onHoldEnd: (sp) => this.radialDone(this.radial.close(this.pagePoint(sp))),
      onGaugeStart: (w, sp) => this.gaugeStart(w, sp),
      onGaugeWheel: (dir) => this.gaugeWheel(dir),
      onGaugeMove: (sp) => { if (this.held) this.held.at = sp; },
      onGaugeEnd: (sp) => this.gaugeEnd(sp),
    });
    host.onSnapshot = (v) => timed('interface : vue reçue', () => this.onSnapshot(v));
    window.addEventListener('keyup', (e) => { if (e.code === 'Tab') this.renderer.labels.showAll = false; if (e.code === 'KeyF') this.fHeld = false; if (e.code === 'KeyG') this.gHeld = false; });
    window.addEventListener('blur', () => { this.renderer.labels.showAll = false; this.fHeld = false; this.gHeld = false; });
    app.renderer.on('resize', () => this.layout());
    this.layout();
    app.ticker.add((t) => { frameDone(t.deltaMS); timed('image : total (JS)', () => this.frame(t.deltaMS)); });
    if (perfOn) {
      // rendu Pixi (tessellation des tracés, envoi au GPU) : mesuré autour de l'appel du moteur
      const r = app.renderer as unknown as { render: (...a: unknown[]) => unknown };
      const orig = r.render.bind(r);
      r.render = (...a: unknown[]) => timed('pixi : rendu', () => orig(...a));
      // compteurs (objets, Graphics retracés, textes changés, filtres, appels WebGL) : hors du temps « pixi : rendu »
      labelLayers(this.renderer); labelLayers(this, 'interface.');
      pixiCounters(app.renderer as unknown as Parameters<typeof pixiCounters>[0], app.stage as unknown as Parameters<typeof pixiCounters>[1]);
    }
    host.start();
  }

  private colorOf(p: PlayerId) { return p === NEUTRAL ? 0x8c8070 : this.colors.get(p) ?? 0x999999; }
  private patternOf(p: PlayerId) { return p === NEUTRAL ? -1 : this.patterns.get(p) ?? -1; }
  private nameOf(p: PlayerId) { return p === NEUTRAL ? 'neutre' : this.names.get(p) ?? p; }
  private blasonOf(p: PlayerId, size = 16) { return p === NEUTRAL ? '' : blasonSvg(this.colorOf(p), this.patternOf(p), size); }

  /** Centre la carte sur le château d'un royaume (ou son premier lieu). */
  private centerOnLord(lord: PlayerId) {
    const v = this.buffer.latest;
    const c = v?.buildings.find((b) => b.kind === 'castle' && b.owner === lord) ?? v?.buildings.find((b) => isLieuView(b) && b.owner === lord);
    if (c) this.cam.centerOn(c.x, c.y, Math.max(this.cam.zoom, 0.35));
  }

  /** « Mes réservoirs » : clic = centrer la carte sur le lieu et le choisir ; Maj + clic = l'ajouter au choix ou l'en retirer. */
  private pickReservoir(id: EntityId, add: boolean) {
    const b = this.buffer.latest?.buildings.find((o) => o.id === id);
    if (!b || this.spectate) return;
    if (add) { this.ui.picked = toggle(this.ui.picked, id); return; }
    this.ui.picked = [id];
    this.ui.kindOff = [];
    this.ui.columns = [];
    this.ui.selected = { t: 'building', id };
    this.cam.centerOn(b.x, b.y, Math.max(this.cam.zoom, 0.35));
  }

  /** Engin de siège (touche E, bouton) : l'emmener avec la prochaine levée, ou dire pourquoi on ne peut pas. */
  private toggleEngine() {
    const v = this.buffer.latest;
    if (!v || this.spectate) return;
    const st = engineState(v, this.ui);
    if (st.picked) { this.ui.withEngine = !this.ui.withEngine; return; }
    this.ui.withEngine = false;
    this.toasts.show(st.why, 'quiet', 3500);
  }

  /** Ban (touche V, bouton) : viser un lieu au clic droit, ou dire pourquoi on ne peut pas. */
  private toggleBan() {
    const v = this.buffer.latest;
    if (!v || this.spectate) return;
    if (this.ui.tool.type === 'ban') { this.setTool({ type: 'none' }); return; }
    const st = banState(v);
    if (!st.ready) { this.toasts.show(st.why, 'quiet', 3500); return; }
    this.setTool({ type: 'ban' });
    this.toasts.show(`Ban : clic droit sur un lieu neutre ou ennemi (${CONFIG.lieux.ban.men} hommes) · Échap pour annuler`, 'quiet', 3000);
  }

  /** Château d'où partirait le ban vers `target` : un château libre choisi, sinon le plus proche. */
  private banCastle(view: WorldView, target: Vec): BuildingView | null {
    const free = view.buildings.filter((b) => b.owner === this.me && b.kind === 'castle' && b.battle === undefined && !b.encircled);
    const picked = free.filter((b) => this.ui.picked.includes(b.id));
    const pool = picked.length ? picked : free;
    return pool.length ? pool.reduce((a, b) => (Math.hypot(a.x - target.x, a.y - target.y) <= Math.hypot(b.x - target.x, b.y - target.y) ? a : b)) : null;
  }

  /** Lieu visé par le ban sous la souris (neutre ou ennemi). */
  private banTarget(view: WorldView, w: Vec): BuildingView | null {
    const t = this.targetAt(view, w);
    return t?.t === 'building' && t.b.owner !== this.me ? t.b : null;
  }

  /** Pont sous le curseur (arête du réseau), ou -1. */
  private bridgeAt(w: Vec): number {
    const net = this.nav.net;
    if (!net) return -1;
    const L = CONFIG.routes.look, reach = Math.max(L.bridgeWidth, L.bridgePickPx / this.cam.zoom);
    let best = -1, bd = Infinity;
    net.edges.forEach((e, i) => {
      if (e.kind !== 'bridge') return;
      for (const p of e.pts) {
        const d = Math.hypot(p.x - w.x, p.y - w.y);
        if (d < reach && d < bd) { bd = d; best = i; }
      }
    });
    return best;
  }

  /** Infobulle d'un pont (rework « routes », étape 3) : en feu, en recharge, ou comment le brûler. */
  private bridgeTip(view: WorldView, w: Vec): string | null {
    const edge = this.bridgeAt(w);
    if (edge < 0) return null;
    const B = CONFIG.routes.bridges, b = view.bridges?.find((x) => x.edge === edge);
    let s = '<b>Pont</b>';
    if (!CONFIG.routes.bridges.enabled) return `${s}<br><span class="muted">Passage de l’eau à la vitesse de la route.</span>`;
    if (b && b.left > 0) s += `<br><span class="err">🔥 En feu : fermé encore ${b.left} s</span>`;
    else if (b && b.cool > 0) s += `<br><span class="warn">Ne peut pas brûler de nouveau avant ${b.cool} s</span>`;
    else s += `<br>Clic droit (rien de choisi) ou F + clic droit : il brûle ${B.burn} s, les armées et les charrettes font un détour ou s’arrêtent.`
      + `<br><span class="muted">Seulement dans votre vue ; ensuite ${B.playerCooldown} s avant d’en brûler un autre.</span>`;
    if ((view.burnIn ?? 0) > 0) s += `<br><span class="warn">Vous pourrez brûler un pont dans ${view.burnIn} s</span>`;
    return s;
  }

  /** Brûler un pont : refus expliqué tout de suite si la vue le dit (recharge, déjà en feu), sinon l'ordre part. */
  private burnBridge(view: WorldView, edge: number) {
    const b = view.bridges?.find((x) => x.edge === edge);
    const why = b && b.left > 0 ? 'Ce pont brûle déjà' : b && b.cool > 0 ? `Ce pont ne peut pas encore brûler (encore ${b.cool} s)` : (view.burnIn ?? 0) > 0 ? `Vous avez brûlé un pont il y a peu (encore ${view.burnIn} s)` : null;
    if (why) { sfx.play('ui_error'); this.toasts.show(why, 'quiet', 2500); return; }
    this.host.send({ t: 'burnBridge', edge });
    const e = this.nav.net!.edges[edge], m = e.pts[Math.floor(e.pts.length / 2)];
    this.renderer.effects.ring(m.x, m.y, 6, 50, CONFIG.routes.look.fx.flame, 600);
  }

  private sendBan(view: WorldView, w: Vec) {
    const t = this.banTarget(view, w);
    if (!t) { this.toasts.show('Le ban vise un lieu neutre ou ennemi', 'quiet', 2500); return; }
    const c = this.banCastle(view, t);
    if (!c) { this.toasts.show(banState(view).why || 'Aucun château libre', 'quiet', 3000); return; }
    this.host.send({ t: 'ban', from: c.id, target: { t: 'building', id: t.id } });
    this.setTool({ type: 'none' });
    this.renderer.effects.ring(t.x, t.y, 6, 50, 0xe0b040, 600);
  }

  /** Infobulle du ban sur un lieu : ce que donnerait le ban, d'où il part. */
  private banTip(view: WorldView, b: BuildingView): string {
    const B = CONFIG.lieux.ban, c = this.banCastle(view, b);
    if (!c) return `${this.tooltip.lieu(b, this.me, null)}<hr><span class="err">${banState(view).why || 'Aucun château libre'}</span>`;
    const last = this.memory.seen.get(b.id)?.garrison ?? null;
    const g = b.garrison >= 0 ? b.garrison : last !== null && last >= 0 ? last : null;
    let html = this.tooltip.lieu(b, this.me, last !== null && last >= 0 ? last : null);
    if (b.owner !== NEUTRAL && this.isFriend(b.owner)) return html + '<hr><span class="muted">Lieu allié : le ban ne le vise pas.</span>';
    html += this.tooltip.levyLine(b, this.me, B.men, 1, this.travelTime(), g, this.meetMods([c], b, B.men));
    return html + `<br><span class="muted">Ban depuis votre château le plus proche${this.ui.picked.includes(c.id) ? ' (choisi)' : ''} ; il se disperse ${B.afterArrival} s après son arrivée.</span>`;
  }
  /** Même camp : soi-même ou allié. */
  private isFriend = (p: PlayerId) => {
    if (p === this.me) return true;
    const players = this.buffer.latest?.players;
    if (!players || p === NEUTRAL) return false;
    return players.find((o) => o.id === this.me)?.allies.includes(p) ?? false;
  };

  /** Peut m'attaquer : ni moi, ni allié, ni pacte de non-agression. */
  private isFoe = (p: PlayerId) => !this.isFriend(p) && !this.buffer.latest?.players.find((o) => o.id === p)?.nap;

  private layout() {
    const { width, height } = this.app.screen;
    this.cam.resize(width, height);
    const m = CONFIG.hud.minimapMargin;
    this.minimap.place(width - this.minimap.size - m, height - this.minimap.size - m);
  }

  // ---- réception des états ------------------------------------------------

  private onSnapshot(view: WorldView) {
    for (const p of view.players) this.names.set(p.id, p.name);
    this.colors = displayColors(view.players);
    this.patterns = new Map(view.players.map((p) => [p.id, p.pattern]));
    this.buffer.push(view);
    this.headings.update(view);
    const prevThreats = this.threats;
    this.threats = this.spectate || !view.me.alive ? new Map() : threatsOn(view, this.me, this.headings, this.isFoe);
    this.memory.update(view, visionCircles(view.buildings, view.armies, this.isFriend));
    if (view.phase === 'placement' && !this.placeFit) {
      // placement : toute la carte
      this.placeFit = true;
      const S = CONFIG.world.size, { width, height } = this.app.screen;
      this.cam.centerOn(S / 2, S / 2, (0.92 * Math.min(width, height - 120)) / S);
    }
    if (!this.centered && view.phase !== 'placement') {
      this.centered = true;
      const c = view.buildings.find((b) => b.id === view.me.castleId);
      if (c) {
        this.cam.centerOn(c.x, c.y, 0.7);
        this.ui.picked = [c.id];
        this.ui.selected = { t: 'building', id: c.id };
      } else if (view.spectator) this.cam.centerOn(CONFIG.world.size / 2, CONFIG.world.size / 2, 0.15);
    }
    if (this.ui.columns.length) {
      const mine = new Set(view.armies.filter((a) => a.owner === this.me).map((a) => a.id));
      if (this.ui.columns.some((id) => !mine.has(id))) this.ui.columns = this.ui.columns.filter((id) => mine.has(id));
    }
    this.journal.observe(view);
    this.relations.observe(view);
    this.handleEvents(view);
    this.sound.onSnapshot(view, this.isFoe, [...this.threats.keys()].filter((id) => !prevThreats.has(id)));
    // une proposition à laquelle on a répondu (ou périmée) : son annonce disparaît
    for (const k of this.offerToasts) {
      const [kind, from] = k.slice(6).split('|');
      if (!view.me.offers.some((o) => o.kind === kind && o.from === from)) { this.toasts.drop(k); this.offerToasts.delete(k); }
    }
    timed('interface : panneaux', () => {
    this.hud.update(view, this.ui);
    this.hudB.update(view, this.ui, (p) => this.nameOf(p), this.ambushArmed);
    this.panel.update(view);
    this.reservoirs.update(view);
    this.links.update(view);
    this.fiche.update(view);
    this.guide.update(view);
    this.placement.update(view, this.me);
    this.players.update(view);
    });
    timed('interface : carte politique', () => this.renderer.politics.update(view.territory, view.players, (p) => this.colorOf(p), view.buildings));
    if ((!this.overShown && !view.me.alive && !view.spectator) || (!this.endShown && view.phase === 'over')) {
      this.overShown = true;
      if (view.phase === 'over') this.endShown = true;
      this.toasts.clear();
      this.sound.gameOver(view);
      showGameOver(view, this.journal, (p) => this.nameOf(p), () => {}, this.endActions, this.custom);
    }
  }

  private lieuName(kind: string) { return (BUILDING_DEFS as Record<string, { name: string }>)[kind]?.name ?? kind; }

  private handleEvents(view: WorldView) {
    const fx = this.renderer.effects;
    for (const ev of view.events) {
      switch (ev.e) {
        case 'error': this.toasts.show(ev.msg, 'error'); break;
        case 'combat': {
          const color = ev.winner ? this.colorOf(ev.winner) : 0xffffff;
          fx.ring(ev.x, ev.y, 10, 70, 0xffffff, 500);
          fx.text(ev.x, ev.y, `${ev.a.count} ⚔ ${ev.b.count} → ${ev.left} survivant${ev.left > 1 ? 's' : ''}`, color, 16, CONFIG.battle.summarySeconds * 1000, CONFIG.battle.summaryMinZoom);
          break;
        }
        case 'lieuTaken': {
          fx.ring(ev.x, ev.y, 12, 110, this.colorOf(ev.by), 1000);
          const what = this.lieuName(ev.kind);
          if (ev.by === this.me) {
            // rework « routes » : un village pris n'a pas de garnison, l'armée y reste postée ; un château pris devient un fort
            const becomes = CONFIG.routes.enabled ? 'un fort' : 'une ville';
            this.toasts.show(ev.kind === 'village' && CONFIG.routes.enabled ? 'Village pris : vos hommes y restent postés'
              : `${what} pris${ev.kind === 'ville' ? 'e' : ''} ! ${ev.garrison} homme${ev.garrison > 1 ? 's' : ''} y restent${ev.kind === 'castle' ? ` ; il devient ${becomes}` : ''}`, ev.kind === 'castle' ? 'big' : '', 2500);
            this.ui.picked = this.ui.picked.filter((id) => id !== ev.id);
          } else if (ev.from === this.me) {
            this.toasts.show(`${this.nameOf(ev.by)} a pris votre ${what.toLowerCase()} !${ev.kind === 'castle' ? ` Il devient ${CONFIG.routes.enabled ? 'un fort' : 'une ville'}.` : ''}`, 'error', 3500, () => this.goTo(ev.x, ev.y, ev.id));
            this.ui.picked = this.ui.picked.filter((id) => id !== ev.id);
          }
          break;
        }
        case 'pillaged':
          // rework « routes » : village pillé (son fort tient), il brûle
          fx.ring(ev.x, ev.y, 8, 60, 0xf59628, 900);
          if (ev.by === this.me) this.toasts.show(`Village pillé (son fort tient encore) : il brûle ${ev.seconds} s`, '', 2500);
          else if (ev.owner === this.me) this.toasts.show(`${this.nameOf(ev.by)} pille un de vos villages : il ne produit plus pendant ${ev.seconds} s`, 'error', 3500, () => this.goTo(ev.x, ev.y, ev.id));
          break;
        case 'fiefFreed':
          // rework « routes » : fort pris, ses villages redeviennent neutres
          if (ev.by === this.me) this.toasts.show(`Fort pris : ses ${ev.villages} village${ev.villages > 1 ? 's' : ''} redevien${ev.villages > 1 ? 'nent' : 't'} neutre${ev.villages > 1 ? 's' : ''}, à reprendre`, '', 3000);
          else if (ev.from === this.me) this.toasts.show(`Fort perdu : ses ${ev.villages} village${ev.villages > 1 ? 's' : ''} redevien${ev.villages > 1 ? 'nent' : 't'} neutre${ev.villages > 1 ? 's' : ''}`, 'error', 3500, () => this.goTo(ev.x, ev.y, ev.id));
          break;
        case 'ambush':
          // embuscade (`routes.ambush`) : la charge depuis le bord de la route
          fx.ring(ev.x, ev.y, 6, 60, 0x6b8f4e, 700);
          fx.text(ev.x, ev.y, 'Embuscade !', this.colorOf(ev.by), 16, 1800);
          if (ev.by === this.me) this.toasts.show(`Embuscade : vos ${ev.count} hommes chargent ${ev.cut ? 'et coupent la colonne' : 'la colonne'} (${ev.target} en face)`, '', 3000, () => this.goTo(ev.x, ev.y));
          else if (ev.owner === this.me) this.toasts.show(`⚠ Embuscade de ${this.nameOf(ev.by)} sur une de vos colonnes${ev.cut ? ' : elle est coupée' : ''}`, 'error', 3500, () => this.goTo(ev.x, ev.y));
          break;
        case 'cut':
          // rework « routes » (étape 3) : colonne coupée sur sa longueur
          fx.ring(ev.x, ev.y, 8, 70, this.colorOf(ev.by), 800);
          fx.text(ev.x, ev.y, 'Colonne coupée !', this.colorOf(ev.by), 15, 1800);
          if (ev.by === this.me) this.toasts.show(`Colonne coupée : ${ev.front} continuent, ${ev.rear} sont bloqués et se battent`, '', 3000);
          else if (ev.owner === this.me) this.toasts.show(`⚠ ${this.nameOf(ev.by)} coupe une de vos colonnes : ${ev.front} continuent, ${ev.rear} se battent`, 'error', 3500, () => this.goTo(ev.x, ev.y));
          break;
        case 'bridgeBurnt':
          fx.ring(ev.x, ev.y, 8, 60, CONFIG.routes.look.fx.flame, 900);
          if (ev.by === this.me) this.toasts.show(`Pont en feu pour ${ev.seconds} s : les routes qui y passaient sont recalculées`, '', 2500);
          else this.toasts.show(`${this.nameOf(ev.by)} brûle un pont (fermé ${ev.seconds} s)`, 'quiet', 2500, () => this.goTo(ev.x, ev.y));
          break;
        case 'cartPillaged':
          fx.text(ev.x, ev.y, `+${ev.men}`, this.colorOf(ev.by), 14, 1500);
          if (ev.by === this.me) this.toasts.show(`Charrette ennemie pillée : +${ev.men} recrue${ev.men > 1 ? 's' : ''}`, '', 2200);
          else if (ev.owner === this.me) this.toasts.show(`${this.nameOf(ev.by)} pille une de vos charrettes (${ev.men} recrue${ev.men > 1 ? 's' : ''})`, 'error', 3000, () => this.goTo(ev.x, ev.y));
          break;
        case 'assault':
          if (ev.owner === this.me) this.alerts.assault({ kind: ev.kind, by: ev.by, x: ev.x, y: ev.y, id: ev.id, count: ev.count });
          break;
        case 'intercept':
          fx.ring(ev.x, ev.y, 8, 60, this.colorOf(ev.by), 700);
          fx.text(ev.x, ev.y, 'Interception !', this.colorOf(ev.by), 15, 1800);
          if (ev.owner === this.me) this.toasts.show(`⚠ ${this.nameOf(ev.by)} intercepte une de vos colonnes (${ev.target} hommes)`, 'error', 3500, () => this.goTo(ev.x, ev.y));
          break;
        case 'levied':
          if (ev.owner === this.me || view.armies.some((o) => o.id === ev.army)) fx.file(ev.x, ev.y, () => this.displayed.find((o) => o.id === ev.army) ?? null, ev.count, this.colorOf(ev.owner));
          break;
        case 'merged': {
          fx.ring(ev.x, ev.y, 8, 50, 0xffffff, 600);
          // rework « routes » (`routes.merge`) : la bannière de l'armée absorbée rentre à son fort ou château
          const home = ev.home !== undefined ? view.buildings.find((o) => o.id === ev.home) : undefined;
          if (ev.army !== undefined && ev.into !== undefined) this.renderer.absorbArmy(ev.army, ev.into);
          if (home && (ev.owner === this.me || view.armies.some((o) => o.id === ev.into))) fx.banner(ev.x, ev.y, home.x, home.y, this.colorOf(ev.owner));
          if (ev.owner === this.me) fx.text(ev.x, ev.y, `Fusion : ${ev.count}`, 0xfff2c8, 14, 1500);
          break;
        }
        case 'kingdomFell':
          // dernier château pris : le royaume tombe ; ses lieux se partagent entre ses voisins (`lieux.fall.split`), ou
          // passent tous au vainqueur
          fx.ring(ev.x, ev.y, 20, 220, this.colorOf(ev.by), 1600);
          if (ev.shares) {
            const mine = ev.shares[this.me] ?? 0, n = (k: number) => `${k} lieu${k > 1 ? 'x' : ''}`;
            if (ev.player !== this.me) this.toasts.show(`Le royaume de ${this.nameOf(ev.player)} tombe : ses lieux se partagent entre ses voisins${mine ? `, ${n(mine)} pour vous` : ''}${ev.neutral ? ` ; ${n(ev.neutral)} sans voisin redevien${ev.neutral > 1 ? 'nent' : 't'} neutre${ev.neutral > 1 ? 's' : ''}` : ''}`, ev.by === this.me || mine ? 'big' : '', 4000, () => this.goTo(ev.x, ev.y));
          } else if (ev.by === this.me) this.toasts.show(`Le royaume de ${this.nameOf(ev.player)} tombe : ses ${ev.lieux} lieux sont à vous`, 'big', 4000, () => this.goTo(ev.x, ev.y));
          else if (ev.player !== this.me) this.toasts.show(`Le royaume de ${this.nameOf(ev.player)} tombe : ses ${ev.lieux} lieux passent à ${this.nameOf(ev.by)}`, '', 3500, () => this.goTo(ev.x, ev.y));
          break;
        case 'eliminated':
          if (ev.cause.startsWith('Dernier château') && ev.player !== this.me) break; // annoncé par kingdomFell
          this.toasts.show(ev.player === this.me ? ev.cause : `${this.nameOf(ev.player)} est éliminé${ev.by ? ` par ${this.nameOf(ev.by)}` : ''}`, ev.player === this.me ? 'error big' : '');
          break;
          break;
        case 'built':
          fx.ring(ev.x, ev.y, 10, 60, 0xf0c060, 900);
          if (ev.kind === 'castle') this.toasts.show(ev.owner === this.me ? 'Nouveau château achevé : tant qu’il tient, votre royaume aussi' : `${this.nameOf(ev.owner)} élève un nouveau château`, ev.owner === this.me ? 'big' : 'quiet', 3000, () => this.goTo(ev.x, ev.y, ev.id));
          else if (ev.owner === this.me) this.toasts.show(ev.kind === 'engine' ? 'Engin de siège prêt : choisissez le château, puis « Avec l’engin » (E) avant la levée' : `${STRUCTURE_NAMES[ev.kind]}${ev.kind === 'remparts' ? (ev.level >= 2 ? ' II' : ' I') : ''} achevé${ev.kind === 'remparts' ? 's' : ev.kind === 'caserne' ? 'e' : ''}`, 'quiet', 2200);
          break;
        case 'encircled': {
          // jouabilité 2a : au plus une annonce par lieu et par minute (la frontière bouge souvent)
          const key = `enc${ev.id}`, now = performance.now();
          if (now - (this.encircleToast.get(key) ?? -1e9) < 60000) break;
          this.encircleToast.set(key, now);
          const what = this.lieuName(ev.kind).toLowerCase();
          if (ev.owner === this.me) this.toasts.show(`⛓ Votre ${what} est encerclé par ${this.nameOf(ev.by)} : il ne recrute plus, perd un homme toutes les ${CONFIG.lieux.encircle.lossEvery} s et ne reçoit plus de renforts. Reprenez un lieu voisin pour le libérer.`, 'error', 6000, () => this.goTo(ev.x, ev.y, ev.id));
          else if (ev.by === this.me) this.toasts.show(`⛓ Vous encerclez le ${what} de ${this.nameOf(ev.owner)} : vidé, il passera à vous`, 'quiet', 3500, () => this.goTo(ev.x, ev.y, ev.id));
          break;
        }
        case 'rallyStart': {
          // villages qui suivent leur seigneur : au plus une annonce par village et par minute
          if (ev.owner !== this.me) break;
          const key = `ral${ev.id}`, now = performance.now();
          if (now - (this.encircleToast.get(key) ?? -1e9) < 60000) break;
          this.encircleToast.set(key, now);
          this.toasts.show(`⚑ Un de vos villages passe à ${this.nameOf(ev.to)} dans ${ev.seconds} s : son influence l’emporte. Reprenez le lieu voisin pour le garder.`, 'error', 5000, () => this.goTo(ev.x, ev.y, ev.id));
          break;
        }
        case 'rallied':
          if (ev.by === this.me) this.toasts.show(`⚑ Un village de ${this.nameOf(ev.from)} vous rejoint`, 'quiet', 2500, () => this.goTo(ev.x, ev.y, ev.id));
          else if (ev.from === this.me) this.toasts.show(`⚑ Un de vos villages passe à ${this.nameOf(ev.by)}${ev.men ? ` : ses ${ev.men} hommes rentrent` : ''}`, 'quiet', 3000, () => this.goTo(ev.x, ev.y, ev.id));
          break;
        case 'encircleEnd':
          if (ev.owner === this.me && this.encircleToast.has(`enc${ev.id}`)) this.toasts.show(`Votre ${this.lieuName(ev.kind).toLowerCase()} n’est plus encerclé`, 'quiet', 2500, () => this.goTo(ev.x, ev.y, ev.id));
          break;
        case 'encircleFall':
          fx.ring(ev.x, ev.y, 12, 110, this.colorOf(ev.by), 1000);
          if (ev.owner === this.me) this.toasts.show(`⛓ Votre ${this.lieuName(ev.kind).toLowerCase()} encerclé est tombé, vide, aux mains de ${this.nameOf(ev.by)}`, 'error', 4000, () => this.goTo(ev.x, ev.y, ev.id));
          else if (ev.by === this.me) this.toasts.show(`⛓ Le ${this.lieuName(ev.kind).toLowerCase()} encerclé de ${this.nameOf(ev.owner)} passe à vous`, 'quiet', 3000, () => this.goTo(ev.x, ev.y, ev.id));
          break;
        case 'wall':
          if (ev.owner !== this.me) break;
          if (ev.what === 'built') this.toasts.show('Mur achevé : plus personne ne passe là, ni vous ni l’ennemi, et vos terres derrière sont protégées (P puis clic dessus pour le raser)', 'quiet', 3500);
          else if (ev.what === 'opened' || (ev.what === 'fell' && ev.why === 'breche')) this.toasts.show(`${ev.by ? this.nameOf(ev.by) : 'L’ennemi'} a ouvert une brèche dans votre mur`, 'error', 3500, () => this.goTo(ev.x, ev.y));
          else if (ev.what === 'fell' && ev.why === 'terres') this.toasts.show('Votre mur s’est écroulé : ses terres ne sont plus à vous', 'error', 3000, () => this.goTo(ev.x, ev.y));
          break;
        case 'breach':
          if (ev.by === this.me) this.toasts.show(`Une colonne de ${this.nameOf(ev.owner)} attaque votre mur`, 'error', 3000, () => this.goTo(ev.x, ev.y));
          else if (ev.owner === this.me) this.toasts.show(`Votre colonne ouvre une brèche dans le mur de ${this.nameOf(ev.by)} : ${wallCellHp()} hommes perdus par tranche`, 'quiet', 3000, () => this.goTo(ev.x, ev.y));
          break;
        case 'wallStop':
          if (ev.owner === this.me) this.toasts.show(`Votre colonne (${ev.count} hommes) s’arrête au pied du mur de ${this.nameOf(ev.by)} : la brèche coûte ${ev.need} hommes, trop pour elle. Renforcez-la ou envoyez-la ailleurs.`, 'error', 4000, () => this.goTo(ev.x, ev.y));
          break;
        case 'engineOut': {
          // annoncé à tous : un engin de siège part
          const mine = ev.owner === this.me;
          const tgt = ev.target !== null ? view.buildings.find((b) => b.id === ev.target) : undefined;
          const aimed = tgt && tgt.owner === this.me;
          fx.ring(ev.x, ev.y, 12, 110, 0xd94a2a, 1200);
          this.toasts.show(mine ? 'Votre engin de siège part avec la colonne' : `⚠ ${this.nameOf(ev.owner)} lance un engin de siège${aimed ? ` contre votre ${this.lieuName(tgt.kind).toLowerCase()}` : ''}`, aimed ? 'error big' : mine ? 'quiet' : '', 5000, () => this.goTo(ev.x, ev.y));
          break;
        }
        case 'banOut': {
          // annoncé à tous : un ban part d'un château
          const mine = ev.owner === this.me, aimed = ev.targetOwner === this.me;
          fx.ring(ev.x, ev.y, 12, 110, 0xe0b040, 1200);
          const what = this.lieuName(ev.kind).toLowerCase();
          this.toasts.show(mine ? `Votre ban part : ${CONFIG.lieux.ban.men} hommes vers ${ev.targetOwner === NEUTRAL ? `un ${what} neutre` : `le ${what} de ${this.nameOf(ev.targetOwner)}`}` : `⚑ ${this.nameOf(ev.owner)} lève le ban${aimed ? ` contre votre ${what}` : ''}`, aimed ? 'error big' : 'quiet', aimed ? 5000 : 2500, () => this.goTo(ev.x, ev.y));
          break;
        }
        case 'banEnd':
          fx.ring(ev.x, ev.y, 8, 60, 0xe0b040, 800);
          if (ev.owner === this.me) this.toasts.show(`Votre ban se disperse (${ev.count} hommes rentrent chez eux)`, 'quiet', 2500, () => this.goTo(ev.x, ev.y));
          break;
        case 'engineStrike':
          fx.ring(ev.x, ev.y, 14, 130, 0xd94a2a, 1400);
          fx.text(ev.x, ev.y - 40, `Engin : −${ev.killed}${ev.walls ? ', remparts abattus' : ''}`, 0xffb9a3, 16, 2500);
          if (ev.owner === this.me || ev.by === this.me) this.toasts.show(ev.owner === this.me ? `L’engin de ${this.nameOf(ev.by)} frappe votre ${this.lieuName(ev.kind).toLowerCase()} : ${ev.killed} hommes tués${ev.walls ? ', remparts abattus' : ''}` : `Votre engin frappe : ${ev.killed} hommes tués${ev.walls ? ', remparts abattus' : ''}`, ev.owner === this.me ? 'error' : 'quiet', 4000, () => this.goTo(ev.x, ev.y, ev.id));
          break;
        case 'engineLost':
          fx.ring(ev.x, ev.y, 10, 80, 0x8a5a32, 1000);
          this.toasts.show(ev.owner === this.me ? 'Votre engin de siège est détruit avec sa colonne' : `L’engin de siège de ${this.nameOf(ev.owner)} est détruit`, ev.owner === this.me ? 'error' : 'quiet', 3500, () => this.goTo(ev.x, ev.y));
          break;
        // diplomatie (étape 4)
        case 'offer':
          if (ev.to === this.me && ev.kind === 'nap') this.offerToast('nap', ev.from);
          break;
        case 'pactOffer':
          if (ev.to === this.me) this.offerToast('pact', ev.from);
          break;
        case 'offerAnswer':
          if (ev.from === this.me && (ev.kind === 'nap' || ev.kind === 'pact')) this.toasts.show(`${this.nameOf(ev.to)} ${ev.accept ? 'accepte' : 'refuse'} ${ev.kind === 'nap' ? 'la non-agression' : 'l’alliance'}${ev.reason ? ` : « ${ev.reason} »` : ''}`, ev.accept ? '' : 'quiet', 3500);
          break;
        case 'nap':
          if (ev.a === this.me || ev.b === this.me) this.toasts.show(`🕊 Non-agression avec ${this.nameOf(ev.a === this.me ? ev.b : ev.a)} pour ${Math.round(ev.seconds / 60)} min`, '', 3500);
          break;
        case 'napEnd':
          if (ev.a === this.me || ev.b === this.me) this.toasts.show(`La non-agression avec ${this.nameOf(ev.a === this.me ? ev.b : ev.a)} a expiré`, 'quiet', 3500);
          break;
        case 'pact':
          if (ev.a === this.me || ev.b === this.me) this.toasts.show(`🤝 Alliance avec ${this.nameOf(ev.a === this.me ? ev.b : ev.a)}`, '', 3500);
          else this.toasts.show(`${this.nameOf(ev.a)} et ${this.nameOf(ev.b)} s’allient`, 'quiet', 3000);
          break;
        case 'betrayal': {
          const victim = ev.with.includes(this.me);
          const what = ev.kind === 'nap' ? 'rompt la non-agression avec' : 'quitte son alliance avec';
          // passage UI : une trahison contre moi, annonce en rouge avec « Voir sa fiche »
          if (victim && ev.player !== this.me) {
            this.toasts.rich(`${this.blasonOf(ev.player)}🗡 <b>${this.nameOf(ev.player)}</b> vous a trahi : ${ev.kind === 'nap' ? 'il rompt votre pacte de non-agression' : 'il quitte votre alliance'}. Il porte la marque du traître : ses recrues ×${String(CONFIG.lieux.betrayal.recruitMult).replace('.', ',')} pendant ${Math.round(CONFIG.lieux.betrayal.seconds / 60)} min.`, 'error war big', 9000,
              [{ label: 'Voir sa fiche', fn: () => this.fiche.open(ev.player), tip: 'Ouvrir la fiche de ce royaume' }]);
            break;
          }
          this.toasts.show(ev.player === this.me ? `Vous rompez la non-agression : marque du traître, vos recrues ×${String(CONFIG.lieux.betrayal.recruitMult).replace('.', ',')} pendant ${Math.round(CONFIG.lieux.betrayal.seconds / 60)} min` : `🗡 ${this.nameOf(ev.player)} ${what} ${ev.with.map((p) => (p === this.me ? 'vous' : this.nameOf(p))).join(', ')}`, victim ? 'error big' : 'quiet', victim ? 5000 : 3000);
          break;
        }
        case 'alliancesEnd':
          this.toasts.show('Plus personne ne peut attaquer personne : les pactes tombent. Un seul vainqueur.', 'big');
          break;
        case 'victory':
          this.toasts.show(`Victoire de ${ev.players.map((p) => this.nameOf(p)).join(', ')}`, 'big');
          break;
      }
    }
  }

  /** Annonce d'une proposition reçue, avec Accepter / Refuser (passage UI). */
  private offerToast(kind: 'nap' | 'pact', from: PlayerId) {
    const key = `offer-${kind}|${from}`;
    const p = this.buffer.latest?.players.find((o) => o.id === from);
    const traitor = p?.betrayals ? ` <span class="betray">🗡${p.betrayals}</span>` : '';
    const what = kind === 'nap' ? `vous propose un pacte de non-agression (${Math.round(CONFIG.lieux.diplomacy.napSeconds / 60)} min)` : 'vous propose l’alliance';
    this.offerToasts.add(key);
    this.toasts.rich(`${this.blasonOf(from)}${kind === 'nap' ? '🕊' : '🤝'} <b>${this.nameOf(from)}</b>${traitor} ${what}`, 'offer', CONFIG.lieux.ui.offerToastSeconds * 1000, [
      { label: 'Accepter', cls: 'ok', fn: () => this.host.send({ t: 'answer', kind, from, accept: true }), tip: 'Accepter sa proposition' },
      { label: 'Refuser', fn: () => this.host.send({ t: 'answer', kind, from, accept: false }), tip: 'Refuser sa proposition' },
      { label: 'Sa fiche', fn: () => this.fiche.open(from), tip: 'Ouvrir la fiche de ce royaume avant de répondre' },
    ], key);
  }

  /** Centre la caméra sur un lieu (alerte cliquée) et le sélectionne. */
  private goTo(x: number, y: number, id?: number) {
    this.cam.centerOn(x, y, Math.max(this.cam.zoom, 0.6));
    if (id !== undefined) this.ui.selected = { t: 'building', id };
  }

  private setTool(t: { type: 'none' } | { type: 'ban' } | { type: 'wall'; stroke: number[] | null }) {
    this.ui.tool = t;
    document.body.classList.toggle('placing', t.type === 'ban' || t.type === 'wall');
  }

  /** Mur (touche P) : on glisse le long de sa frontière ; le mur suit la ligne de la frontière et se pose au lâcher. */
  private toggleWall() {
    const v = this.buffer.latest;
    if (!v || this.spectate || !v.me.alive) return;
    if (this.ui.tool.type === 'wall') { this.setTool({ type: 'none' }); return; }
    this.setTool({ type: 'wall', stroke: null });
    this.toasts.show('Mur : glissez le long de votre frontière (trait clair), lâchez pour le poser · clic sur un de vos murs : le raser · Échap ou clic droit pour sortir', 'quiet', 3500);
  }

  private get blocked() { return terrainBlocked(this.terrain); }

  /** Cases de ma frontière où l'on peut peindre (pas déjà murées), recalculées à chaque version du territoire. */
  private frontCache: { v: number; cells: number[] } = { v: -1, cells: [] };
  private wallFront(view: WorldView): number[] {
    const t = view.territory;
    if (!t) return [];
    if (this.frontCache.v === t.version && this.frontCache.cells.length >= 0 && this.frontWalls === view.walls.length) return this.frontCache.cells;
    const walled = new Set(view.walls.flatMap((w) => w.cells)), blocked = this.blocked, cells: number[] = [];
    for (let c = 0; c < t.n * t.n; c++) if (!walled.has(c) && frontierCell(t, blocked, this.me, c)) cells.push(c);
    this.frontCache = { v: t.version, cells };
    this.frontWalls = view.walls.length;
    return cells;
  }
  private frontWalls = 0;

  /** Pinceau : ajoute au trait les cases de ma frontière à moins de `wall.brush` u du chemin de la souris. */
  private paintWall(view: WorldView, w: Vec) {
    const tool = this.ui.tool, t = view.territory;
    if (tool.type !== 'wall' || !tool.stroke || !t) return;
    const P = CONFIG.lieux.wall, front = new Set(this.wallFront(view)), last = this.paintLast ?? w;
    const d = Math.hypot(w.x - last.x, w.y - last.y), steps = Math.max(1, Math.ceil(d / (t.cell / 2)));
    const r = Math.max(P.brush, 14 / this.cam.zoom);
    for (let s = 0; s <= steps; s++) {
      const x = last.x + ((w.x - last.x) * s) / steps, y = last.y + ((w.y - last.y) * s) / steps;
      const near: { c: number; d: number }[] = [];
      const i0 = Math.floor((x - r) / t.cell), i1 = Math.floor((x + r) / t.cell), j0 = Math.floor((y - r) / t.cell), j1 = Math.floor((y + r) / t.cell);
      for (let j = Math.max(0, j0); j <= Math.min(t.n - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(t.n - 1, i1); i++) {
        const c = j * t.n + i, dd = Math.hypot((i + 0.5) * t.cell - x, (j + 0.5) * t.cell - y);
        if (dd <= r && front.has(c) && !tool.stroke.includes(c)) near.push({ c, d: dd });
      }
      near.sort((a, b) => a.d - b.d);
      for (const { c } of near) if (tool.stroke.length < P.maxCells) tool.stroke.push(c);
    }
    this.paintLast = w;
  }
  private paintLast: Vec | null = null;

  /** Le trait en cours : erreur de tracé ou de paiement, prix, lieux qui paient. */
  private wallCheck(view: WorldView, cells: number[]): { err: string | null; cost: number; payers: number } {
    const walled = new Set(view.walls.flatMap((w) => w.cells));
    let err = wallShapeError(view.territory, this.blocked, this.me, cells, (c) => walled.has(c));
    const t = view.territory;
    let payers = 0, cost = wallCost(cells.length);
    if (!err && t) {
      const lieux = view.buildings.filter((b) => b.owner === this.me && isLieuView(b));
      const p = wallPayers(t, lieux, this.me, cells, (b) => b.battle !== undefined);
      payers = p.pay.length; cost = p.cost;
      if (p.have < p.cost) err = payError(p.cost, p.have);
    }
    return { err, cost, payers };
  }

  private wallPreview(view: WorldView): { cells: number[]; ok: boolean; front: number[] } | null {
    const tool = this.ui.tool;
    if (tool.type !== 'wall') return null;
    const cells = tool.stroke ?? [];
    return { cells, ok: cells.length > 0 && this.wallCheck(view, cells).err === null, front: this.wallFront(view) };
  }

  /** Premier mur achevé d'un autre royaume sur un trajet prévu (P1) : son maître et les points de la brèche là où la
   *  colonne le toucherait. Le trajet prévu ne voit pas les murs : la colonne, elle, le contourne si c'est plus court. */
  private wallOnPath(view: WorldView, path: Vec[]): { owner: PlayerId; need: number } | null {
    const t = view.territory;
    if (!t || !view.walls.length || path.length < 2) return null;
    const at = new Map<number, (typeof view.walls)[number]>();
    for (const w of view.walls) if (w.owner !== this.me && !(w.build && w.build > 0)) for (const c of w.cells) at.set(c, w);
    if (!at.size) return null;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (t.cell / 3)));
      for (let s = 0; s <= n; s++) {
        const x = a.x + ((b.x - a.x) * s) / n, y = a.y + ((b.y - a.y) * s) / n;
        const i0 = Math.floor(x / t.cell), j0 = Math.floor(y / t.cell);
        if (i0 < 0 || j0 < 0 || i0 >= t.n || j0 >= t.n) continue;
        const w = at.get(j0 * t.n + i0);
        if (w) return { owner: w.owner, need: breachAt(t, w, x, y).need };
      }
    }
    return null;
  }

  /** Ligne de l'estimation d'attaque : un mur ennemi sur la route (P1). */
  private wallLine(view: WorldView, to: TargetRef, sent: number, sources: number): string {
    const j = targetIndex(this.pathTargets, to);
    const paths = j >= 0 ? this.legPaths.filter((o) => o.to === j).map((o) => o.path) : this.ui.plannedPaths;
    for (const p of paths) {
      const m = this.wallOnPath(view, p);
      if (!m) continue;
      if (this.isFriend(m.owner) || !this.isFoe(m.owner)) return `<br><span class="warn">🧱 Mur de ${this.nameOf(m.owner)} sur la route : en paix avec lui, vos colonnes le contournent.</span>`;
      const each = sources > 0 ? sent / sources : sent;
      const small = canBreach(Math.floor(each), m.need) ? '' : ` Vos colonnes (≈ ${Math.round(each)} hommes chacune) n’y suffisent pas : elles le contournent, ou s’arrêtent à son pied.`;
      return `<br><span class="warn">🧱 Mur de ${this.nameOf(m.owner)} : brèche de ${m.need} hommes</span><span class="muted">${small || ' Ouvrir la brèche coûte ces hommes ; un détour plus court est préféré.'}</span>`;
    }
    return '';
  }

  /** Infobulle d'un mur achevé sous le pointeur (P1) : la brèche à cet endroit. */
  private wallHoverTip(view: WorldView, w: Vec): string | null {
    const t = view.territory;
    if (!t) return null;
    const m = view.walls.find((o) => o.cells.some((c) => Math.hypot(((c % t.n) + 0.5) * t.cell - w.x, (Math.floor(c / t.n) + 0.5) * t.cell - w.y) < t.cell * 0.6));
    if (!m) return null;
    const own = m.owner === this.me, who = own ? 'Votre mur' : `Mur de ${this.nameOf(m.owner)}`;
    if (m.build && m.build > 0) return `<b>${who}</b> en chantier : ${m.build} s`;
    const need = breachAt(t, m, w.x, w.y).need;
    return `<b>${who}</b> : brèche de <b>${need}</b> hommes ici<br><span class="muted">Personne ne le franchit. ${own ? 'Une colonne ennemie y laisse ces hommes pour passer' : 'Une colonne y laisse ces hommes pour passer'} ; une colonne trop petite pour le percer le contourne, ou s’arrête à son pied.${own ? ' P puis clic : le raser.' : ''}</span>`;
  }

  /** Un de mes murs sous le pointeur (une de ses cases à moins de 0,8 case). */
  private ownWallAt(view: WorldView, w: Vec) {
    const t = view.territory;
    if (!t) return undefined;
    return view.walls.find((m) => m.owner === this.me && m.cells.some((c) => Math.hypot(((c % t.n) + 0.5) * t.cell - w.x, (Math.floor(c / t.n) + 0.5) * t.cell - w.y) < t.cell * 0.8));
  }

  private wallTip(view: WorldView, w: Vec): string {
    const P = CONFIG.lieux.wall, tool = this.ui.tool, tc = view.territory?.cell ?? 50;
    let s = `<b>Mur</b> <span class="muted">(P ou Échap pour sortir)</span><br>`;
    const stroke = tool.type === 'wall' ? tool.stroke : null;
    const own = this.ownWallAt(view, w);
    if (!stroke && own) return s + `Clic : <b>raser ce mur</b> (gratuit, tout de suite ; les hommes payés ne reviennent pas)`;
    if (!stroke) return s + `Glissez le long de votre frontière (trait clair) : le mur la suit. ${P.menPerCell} hommes par tranche de ${tc} u, jusqu’à ${P.maxCells * tc} u, payés par vos lieux les plus proches.<br><span class="muted">Achevé, personne ne passe, ni vous ni l’ennemi, et l’influence ennemie s’y arrête : vos villages derrière restent à vous. L’ennemi peut y ouvrir une brèche, en y laissant ${wallCellHp()} hommes par tranche. Vous pouvez le raser quand vous voulez.</span>`;
    const c = this.wallCheck(view, stroke);
    s += `${stroke.length * tc} u · <b>${c.cost}</b> hommes${c.payers ? ` de ${c.payers} lieu${c.payers > 1 ? 'x' : ''}` : ''} · ${P.buildSeconds} s de chantier`;
    return s + (c.err ? `<br><span class="err">${c.err}</span>` : `<br>Brèche : ${wallCellHp()} hommes par tranche, ${wallCellHp() * 3} pour un passage<br><span class="muted">Lâchez pour le poser (Maj : en poser d’autres)</span>`);
  }

  /** Pinceau du mur : appui, glissé, lâcher. Renvoie true si l'outil a pris l'appui. */
  private wallPaint(phase: 'start' | 'move' | 'end', w: Vec, shift: boolean): boolean {
    const view = this.buffer.latest, tool = this.ui.tool;
    if (!view || tool.type !== 'wall') return false;
    if (phase === 'start') {
      this.setTool({ type: 'wall', stroke: [] });
      this.paintLast = null;
      this.paintMoved = false;
      this.paintDown = w;
      this.paintWall(view, w);
      return true;
    }
    if (phase === 'move') {
      if (this.paintDown && Math.hypot(w.x - this.paintDown.x, w.y - this.paintDown.y) > 12 / this.cam.zoom) this.paintMoved = true;
      this.paintWall(view, w);
      return true;
    }
    const stroke = tool.stroke ?? [];
    this.paintLast = null;
    if (!this.paintMoved) {
      // simple clic : raser un de ses murs
      const own = this.ownWallAt(view, w);
      if (own) { this.host.send({ t: 'razeWall', id: own.id }); sfx.play('ui_confirm'); this.toasts.show('Mur rasé', 'quiet', 2000); this.setTool({ type: 'wall', stroke: null }); return true; }
    }
    const c = this.wallCheck(view, stroke);
    if (c.err) {
      if (this.paintMoved || stroke.length) { sfx.play('ui_error'); this.toasts.show(c.err, 'error', 2500); }
      this.setTool({ type: 'wall', stroke: null });
      return true;
    }
    this.host.send({ t: 'wall', cells: [...stroke] });
    sfx.play('ui_confirm');
    this.setTool(shift ? { type: 'wall', stroke: null } : { type: 'none' });
    return true;
  }
  private paintMoved = false;
  private paintDown: Vec | null = null;

  private setPercent(p: number) {
    if (!Number.isFinite(p)) return;
    // le curseur général, les touches 1–4 et Maj + molette règlent toutes les sortes à la fois
    this.ui.sendPercent = Math.max(1, Math.min(100, Math.round(p)));
    try { localStorage.setItem(PCT_KEY, String(this.ui.sendPercent)); } catch { /* navigation privée */ }
    this.ui.kindPct = {};
    this.refreshSend();
  }

  /** Maj + molette : ± `lieux.send.wheelStep` points, calé sur ses multiples (37 → 40 ou 35), de 1 à 100 %. */
  private stepPercent(dir: number) {
    const st = CONFIG.lieux.send.wheelStep, p = this.ui.sendPercent;
    this.setPercent(dir > 0 ? Math.floor(p / st) * st + st : Math.ceil(p / st) * st - st);
  }

  /** Choix par sorte (`lieux.send.groups`) : tous mes lieux de ces sortes ; avec Maj, les ajouter au choix, ou les en
   *  retirer s'ils y sont déjà tous. */
  private pickKinds(kinds: readonly string[], add: boolean) {
    const view = this.buffer.latest;
    if (!view || this.spectate) return;
    const ids = view.buildings.filter((b) => b.owner === this.me && kinds.includes(b.kind)).map((b) => b.id);
    const name = groupOf(kinds[0] ?? '');
    this.ui.kindOff = add ? this.ui.kindOff.filter((g) => g !== name) : [];
    if (!add) this.ui.picked = ids;
    else if (ids.length && ids.every((id) => this.ui.picked.includes(id))) this.ui.picked = this.ui.picked.filter((id) => !ids.includes(id));
    else this.ui.picked = [...new Set([...this.ui.picked, ...ids])];
    this.ui.columns = [];
    if (ids.length) sfx.play('ui_select_unit');
  }

  /** Calques de la carte, étiquetés par `?perf=1` (mesure du coût de chacun). */
  layers() { return [...this.renderer.world.children]; }

  // ---- image -------------------------------------------------------------

  private frame(dtMs: number) {
    this.panKeys(dtMs);
    const view = this.buffer.latest;
    if (!view) return;
    const now = performance.now();
    const armies = timed('image : colonnes animées', () => this.animator.update(this.buffer.armies(now), dtMs, now));
    this.displayed = armies;
    if (now - this.lastFog > 120) {
      this.lastFog = now;
      timed('image : brouillard', () => this.renderer.fog.update(visionCircles(view.buildings, armies, this.isFriend), view.territory, this.isFriend));
    }
    timed('image : chemins prévus', () => this.updatePlannedPaths(view, now));
    timed('image : envoi', () => this.updateSendUi(view, now));
    const scene: Scene = {
      view, armies, ghosts: this.memory.ghosts(view), me: this.me, debugLabels: this.debugLabels,
      colorOf: (p) => this.colorOf(p), patternOf: (p) => this.patternOf(p), nameOf: (p) => this.nameOf(p),
      relationOf: this.spectate ? undefined : (p) => this.relations.of(view, p),
      previewError: null, previewPos: null, wallPreview: this.wallPreview(view), showFertility: this.ui.showFertility, threats: this.threats,
      tick: this.buffer.tickAt(now), wagons: this.buffer.wagons(now),
    };
    this.renderer.render(scene, this.ui, now);
    if (this.obs && this.host.observed) {
      const src = this.host.observed(), obs = this.obs;
      obs.layer.draw(src, (k) => obs.on[k], this.cam, { colorOf: (p) => this.colorOf(p), nameOf: (p) => this.nameOf(p) }, this.fiche.lord, now);
      obs.stats.update(src, now, (p) => this.colorOf(p), (p) => this.patternOf(p));
    }
    timed('image : sons', () => this.sound.frame(view, armies));
    const ficheShown = this.fiche.lord !== null;
    if (ficheShown !== this.ficheShown) { this.ficheShown = ficheShown; sfx.play(ficheShown ? 'ui_panel_open' : 'ui_panel_close'); }
    timed('image : minicarte', () => this.minimap.draw([...view.buildings, ...scene.ghosts], armies, (p) => this.colorOf(p), view.me.alive));
    timed('image : infobulle', () => this.updateTooltip(view, armies));
    this.updateGauge(view);
  }

  /** Mes colonnes choisies qui peuvent recevoir un nouvel ordre (pas en bataille). */
  private colSources(view: WorldView): ArmyView[] {
    return view.armies.filter((a) => this.ui.columns.includes(a.id) && a.owner === this.me && a.battle === undefined);
  }

  /** Cible sous la souris pour un ordre : un lieu (quel qu'il soit) ou une colonne ennemie. */
  /** Rework « routes » : un carrefour sous la souris (`routes.look.nodePickPx`), sinon le point du terrain (seules les
   *  petites troupes y vont hors route ; le serveur le vérifie). Null sans réseau. */
  private siteAt(w: Vec): { t: 'site'; x: number; y: number } | null {
    const net = this.nav.net;
    if (!net) return null;
    const tol = CONFIG.routes.look.nodePickPx / this.cam.zoom;
    let best: { x: number; y: number } | null = null, bd = tol;
    for (const n of net.nodes) { if (!net.adj[n.id].length) continue; const d = Math.hypot(n.x - w.x, n.y - w.y); if (d < bd) { bd = d; best = n; } }
    const p = best ?? w;
    return { t: 'site', x: p.x, y: p.y };
  }

  /** Une source qui vise un point du terrain (pas un carrefour) part hors route si elle est petite (`routes.offroadMax`). */
  private offroadLeg(view: WorldView, l: { id: EntityId }, ref: TargetRef, plan: SendPlan): boolean {
    if (ref.t !== 'site' || !this.nav.net || nodeNear(this.nav.net, ref.x, ref.y) >= 0) return false;
    const a = view.armies.find((o) => o.id === l.id);
    if (a) return a.count <= CONFIG.routes.offroadMax;
    const b = view.buildings.find((o) => o.id === l.id);
    const pct = plan.commands.find((c) => c.t === 'levy' && c.from.includes(l.id));
    return !!b && b.garrison !== undefined && Math.floor(b.garrison * ((pct && pct.t === 'levy' ? pct.pct : 100) / 100)) <= CONFIG.routes.offroadMax;
  }

  private targetAt(view: WorldView, w: Vec): Pick {
    const p = this.pick(view, this.displayed, w);
    // rework « routes » (fusion, `routes.merge`) : viser une de ses armées, c'est la rejoindre et fusionner avec elle
    if (p?.t === 'army' && p.a.owner === this.me && this.nav.net && !(this.ui.columns.length === 1 && this.ui.columns[0] === p.a.id && !this.ui.picked.length)) return p;
    if (p?.t === 'army' && this.isFriend(p.a.owner)) {
      // une colonne amie ne se vise pas : on regarde le lieu dessous
      const b = this.pick(view, [], w);
      return b?.t === 'building' && isLieuView(b.b) ? b : null;
    }
    if (p?.t === 'building' && !isLieuView(p.b)) return null;
    return p;
  }

  private updatePlannedPaths(view: WorldView, now: number) {
    const h = this.ui.hover;
    if (this.ui.tool.type === 'ban') {
      // ban : la route du château d'où il partirait
      const bt = h ? this.banTarget(view, h) : null, c = bt ? this.banCastle(view, bt) : null;
      const key = bt && c ? `ban${bt.id}|${c.id}` : '';
      if (key === this.pathKey) return;
      this.pathKey = key;
      this.ui.plannedPaths = bt && c ? [this.nav.path(c, bt)].filter((p): p is Vec[] => !!p) : [];
      return;
    }
    const hov = h && (this.ui.picked.length || this.ui.columns.length) && !this.spectate ? this.targetAt(view, h) : null;
    const extra: TargetRef | null = hov ? (hov.t === 'army' ? { t: 'army', id: hov.a.id } : { t: 'building', id: hov.b.id })
      : h && (this.ui.picked.length || this.ui.columns.length) && !this.spectate ? this.siteAt(h) : null;
    if ((!extra && !this.ui.targets.length) || (!this.ui.picked.length && !this.ui.columns.length) || this.spectate) {
      this.ui.plannedPaths = []; this.legPaths = []; this.pathTargets = []; this.pathKey = ''; return;
    }
    const { plan, targets } = this.planFor(view, extra);
    // par cible, les trajets des sources les plus proches
    const legs = targets.flatMap((t, j) => plan.legs.filter((l) => l.to === j)
      .sort((a, b) => Math.hypot(a.x - t.x, a.y - t.y) - Math.hypot(b.x - t.x, b.y - t.y)).slice(0, MAX_PLANNED).map((l) => ({ l, t, j })));
    // une colonne bouge : son trajet est recalculé au plus toutes les 300 ms
    const moving = legs.some((o) => o.l.id < 0 || o.t.ref.t === 'army');
    const key = legs.map((o) => `${o.l.id}>${o.t.ref.t}${o.t.ref.t === 'site' ? `${Math.round(o.t.ref.x / 20)},${Math.round(o.t.ref.y / 20)}` : o.t.ref.id}`).join();
    if (key === this.pathKey && (!moving || now - this.lastPathCalc < 300)) return;
    if (now - this.lastPathCalc < 120) return;
    this.lastPathCalc = now;
    this.pathKey = key;
    this.pathTargets = targets.map((t) => t.ref);
    this.nav.block(view.buildings, this.me, view.bridges);
    this.legPaths = legs.map((o) => ({ to: o.j, path: this.nav.path(o.l, o.t, this.offroadLeg(view, o.l, o.t.ref, plan)) })).filter((p): p is { to: number; path: Vec[] } => !!p.path);
    this.ui.plannedPaths = this.legPaths.map((p) => p.path);
  }

  private updateTooltip(view: WorldView, armies: ArmyView[]) {
    // la souris est notée dans le repère du canevas ; l'infobulle et la fiche sont placées dans celui de la page
    const hs = this.ui.hoverScreen, cr = hs ? this.app.canvas.getBoundingClientRect() : null;
    const s = hs && cr ? { x: hs.x + cr.left, y: hs.y + cr.top } : null, w = this.ui.hover;
    if (view.phase === 'placement') {
      // placement : la fiche de l'emplacement survolé remplace l'infobulle
      this.ui.spotHover = w ? this.spotAt(view, w) : -1;
      this.placement.hover(view.spots[this.ui.spotHover] ?? null, this.me, s);
      if (this.ui.spotHover >= 0) return this.tooltip.hide();
    } else if (this.ui.spotHover >= 0) { this.ui.spotHover = -1; this.placement.hover(null, this.me, null); }
    this.ui.hoverLord = null;
    if (!s || !w) return this.tooltip.hide();
    if (this.ui.tool.type === 'wall') return this.tooltip.show(s.x, s.y, this.wallTip(view, w));
    if (this.ui.tool.type === 'ban') {
      const bt = this.banTarget(view, w);
      if (bt) return this.tooltip.show(s.x, s.y, this.banTip(view, bt));
    }
    const pick = this.pick(view, armies, w);
    if (pick?.t === 'army') {
      const a = pick.a;
      let html = this.tooltip.column(a, this.me) + this.battleLine(view, a);
      if (a.ambush !== undefined) html += `<hr>${a.ambush ? 'En embuscade au bord de la route' : 'Va se poster en embuscade'} : elle laisse passer la tête d’une colonne ennemie et charge quand la moitié a passé le carrefour, en la coupant. Une colonne qui la vise la combat normalement.`;
      if (a.owner === this.me && this.nav.net && !this.spectate && (this.ui.picked.length || this.ui.columns.some((c) => c !== a.id))) {
        if (this.ui.columns.some((c) => c !== a.id)) html += `<hr>Clic droit : la rejoindre, les armées fusionnent (la plus grosse garde sa bannière, l’autre rentre à son fort ou château).`;
        if (this.ui.picked.length) html += `<hr>Clic droit : lui envoyer des renforts depuis les forts ou le château choisis, même si leur armée est dehors (ils ne comptent pas comme une armée). La colonne la suit, la rejoint même en bataille et fusionne ; on peut l’intercepter.`;
      }
      if (!this.isFriend(a.owner) && !this.spectate) {
        const ref: TargetRef = { t: 'army', id: a.id }, p = this.planFor(view, ref);
        if (p.index < 0) html += `<hr><span class="warn">Déjà ${CONFIG.lieux.send.maxTargets} cibles notées : Entrée pour envoyer, Échap pour les effacer.</span>`;
        else if (p.plan.sourcesPerTarget[p.index]) html += this.tooltip.interceptLine(a, p.plan.perTarget[p.index], p.plan.sourcesPerTarget[p.index]) + this.shareLine(p.targets.length, p.index);
      }
      return this.tooltip.show(s.x, s.y, html);
    }
    if (pick?.t === 'building' && isLieuView(pick.b)) {
      const b = pick.b;
      const last = this.memory.seen.get(b.id)?.garrison ?? null;
      let html = this.tooltip.lieu(b, this.me, last !== null && last >= 0 ? last : null);
      if (b.owner === this.me && !this.spectate) html += `<br>${threatLine(this.threats.get(b.id))}`;
      html += this.rallyLine(view, b);
      if (!this.spectate && (this.ui.picked.length || this.ui.columns.length)) {
        const ref: TargetRef = { t: 'building', id: b.id }, p = this.planFor(view, ref);
        const sent = p.index >= 0 ? p.plan.perTarget[p.index] : 0, n = p.index >= 0 ? p.plan.sourcesPerTarget[p.index] : 0;
        const legs = p.plan.legs.filter((l) => l.to === p.index);
        if (p.index < 0) html += `<hr><span class="warn">Déjà ${CONFIG.lieux.send.maxTargets} cibles notées : Entrée pour envoyer, Échap pour les effacer.</span>`;
        else if (b.owner !== this.me && b.owner !== NEUTRAL && this.isFriend(b.owner)) html += '<hr><span class="muted">Lieu allié : on ne l’attaque pas.</span>';
        else if (b.owner !== this.me && b.owner !== NEUTRAL && view.truce > 0) html += `<hr><span class="warn">🕊 Trêve : lieu inattaquable encore ${view.truce} s</span>`;
        else if (b.owner !== this.me && followsInfluence(b)) html += '<hr><span class="warn">⚑ Un village d’un royaume ne se prend pas en bataille : prenez le lieu qui le tient (entouré en or), il suivra.</span>';
        else if (b.owner !== this.me && b.owner !== NEUTRAL && b.kind === 'castle' && (view.castleTruce ?? 0) > 0) html += `<hr><span class="warn">🏰 Trêve des châteaux : inattaquable encore ${view.castleTruce} s</span>`;
        else {
          const g = b.garrison >= 0 ? b.garrison : last !== null && last >= 0 ? last : null;
          const engine = p.plan.commands.some((c) => c.t === 'levy' && !!c.engine && c.target.t === 'building' && c.target.id === b.id);
          html += this.tooltip.levyLine(b, this.me, sent, n, this.travelTime(ref) / (engine ? CONFIG.lieux.engine.slow : 1), g, this.meetMods(legs, b, sent, ref), engine) + (sent >= 1 ? this.wallLine(view, ref, sent, n) : '') + this.shareLine(p.targets.length, p.index);
        }
      }
      return this.tooltip.show(s.x, s.y, html);
    }
    const wt = this.wallHoverTip(view, w) ?? this.bridgeTip(view, w) ?? this.kingdomTip(view, w);
    this.tooltip.show(s.x, s.y, wt ?? this.tooltip.terrainAt(w.x, w.y, this.ui.showFertility));
  }

  /** B5 : survol d'un territoire (rien d'autre dessous) : blason, nom, forts, hommes connus, relation ; sa frontière
   *  est soulignée (`ui.hoverLord`). */
  private kingdomTip(view: WorldView, w: Vec): string | null {
    const lord = view.territory ? territoryAt(view.territory, w.x, w.y) : null;
    const p = lord && lord !== NEUTRAL ? view.players.find((o) => o.id === lord) : undefined;
    if (!p) return null;
    this.ui.hoverLord = p.id;
    const forts = view.buildings.filter((b) => b.owner === p.id && b.kind === 'fort').length;
    // hommes connus : garnisons vues (ou dernière valeur vue) et armées en vue
    let men = 0;
    for (const b of view.buildings) if (b.owner === p.id) men += b.garrison >= 0 ? b.garrison : Math.max(0, this.memory.seen.get(b.id)?.garrison ?? 0);
    for (const a of view.armies) if (a.owner === p.id) men += a.count;
    const rel = this.relations.of(view, p.id), mine = p.id === this.me;
    const relColor = rel === 'war' ? '#e0705a' : rel === 'pact' ? '#7cc4e8' : '#d8ccb0';
    return `<div class="kingdom-tip">${this.blasonOf(p.id, 26)}<div><b style="font-size:15px">${mine ? 'Votre royaume' : `Royaume ${deName(p.name)}`}</b>`
      + `<br>${forts} fort${forts > 1 ? 's' : ''} · ${mine ? '' : '~'}${Math.round(men)} hommes${mine ? '' : ' connus'}`
      + (mine ? '' : `<br><span style="color:${relColor};font-weight:700">● ${REL_LABEL[rel]}</span> · clic : sa fiche`) + '</div></div>';
  }

  /** Villages qui suivent leur seigneur (`lieux.rally`) : d'où vient le village, ou combien de villages tient ce lieu. */
  private rallyLine(view: WorldView, b: BuildingView): string {
    if (followsInfluence(b)) {
      const held = b.heldBy !== undefined ? view.buildings.find((o) => o.id === b.heldBy) : undefined;
      let s = `<br><span class="muted">⚑ Suit son seigneur : il appartient au royaume dont le bourg, la ville ou le château pèse le plus sur lui${held ? ` (ici, ${this.lieuName(held.kind).toLowerCase()} entouré en or)` : ''}.</span>`;
      if (b.rally) s += `<br><span class="${b.owner === this.me ? 'err' : 'warn'}">⚑ Passe à ${this.nameOf(b.rally.to)} dans ${b.rally.left} s : son influence l’emporte ici</span>`;
      return s;
    }
    if (b.owner === NEUTRAL) return '';
    const n = view.buildings.filter((o) => o.heldBy === b.id).length;
    return n ? `<br><span class="muted">⚑ Tient ${n} village${n > 1 ? 's' : ''} (entourés en or) : pris, ils peuvent passer à son vainqueur.</span>` : '';
  }

  /** Envoi partagé : rappel du numéro de la cible et des touches. */
  private shareLine(k: number, j: number): string {
    if (k < 2) return '';
    const noted = j < this.ui.targets.length;
    return `<br><span class="muted">Cible ${j + 1} sur ${k} (${this.ui.split === 'shares' ? 'répartition' : 'au plus proche'})${noted ? ' · Entrée : envoyer' : ' · clic droit : l’ajouter et envoyer'}</span>`;
  }

  /** Marche la plus longue parmi les trajets prévus (vitesse de base ; les routes accélèrent, la taille ralentit). */
  private travelTime(to?: TargetRef): number {
    let d = 0;
    const j = to ? targetIndex(this.pathTargets, to) : -1;
    for (const p of j >= 0 ? this.legPaths.filter((o) => o.to === j).map((o) => o.path) : this.ui.plannedPaths) {
      let L = 0;
      for (let i = 1; i < p.length; i++) L += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y);
      d = Math.max(d, L);
    }
    return d / CONFIG.speed.base;
  }

  /** Effets de position (montagne, gué) de la première colonne là où elle touchera la cible, sur son trajet prévu. */
  private meetMods(src: { x: number; y: number }[], target: { x: number; y: number; r: number }, force: number, to?: TargetRef): PositionMod[] {
    const j = to ? targetIndex(this.pathTargets, to) : -1;
    const path = j >= 0 ? this.legPaths.find((o) => o.to === j)?.path : this.ui.plannedPaths[0];
    if (!path || !src.length) return [];
    const pts = [...path, { x: target.x, y: target.y }];
    let left = armyRadius(force) + target.r;
    for (let i = pts.length - 1; i > 0; i--) {
      const a = pts[i - 1], b = pts[i], d = Math.hypot(b.x - a.x, b.y - a.y);
      if (d >= left && d > 0) return positionMods(this.terrain, b.x + ((a.x - b.x) * left) / d, b.y + ((a.y - b.y) * left) / d);
      left -= d;
    }
    return [];
  }

  private battleLine(view: WorldView, a: ArmyView): string {
    const b = a.battle !== undefined ? view.battles.find((o) => o.id === a.battle) : undefined;
    if (!b) return '';
    return `<br><b>Bataille</b> : ${b.a.count} (${this.nameOf(b.a.owner)}) ⚔ ${b.b.count} (${this.nameOf(b.b.owner)}) · ${b.since.toFixed(0)} s`;
  }

  // ---- interactions ------------------------------------------------------

  /** Ce qui est sous la souris. Partie B (B4) : forts, châteaux et armées se saisissent sur une zone nettement plus
   *  grande que leur dessin (`hud.hit`), qui grandit quand on dézoome ; quand plusieurs zones se chevauchent, le plus
   *  proche du curseur gagne (avant, une armée passait toujours devant un lieu). */
  private pick(view: WorldView, armies: ArmyView[], w: Vec): Pick {
    const P = CONFIG.lieux.pick, H = CONFIG.hud.hit, z = this.cam.zoom, tol = P.tolerance / z;
    let best: Pick = null, bestD = Infinity;
    for (const a of armies) {
      // la nuée dessinée (ellipse), agrandie
      const e = this.renderer.armyShape(a);
      const rx = Math.max(e.rx * H.pad, H.armyPx / z) + tol, ry = Math.max(e.ry * H.pad, H.armyPx / z) + tol;
      const dx = w.x - a.x, dy = w.y - e.cy;
      if ((dx / rx) ** 2 + (dy / ry) ** 2 > 1) continue;
      const d = Math.hypot(dx, dy);
      if (d < bestD) { bestD = d; best = { t: 'army', a }; }
    }
    const visible = new Set(view.buildings.map((b) => b.id));
    for (const b of [...view.buildings, ...this.memory.ghosts(view)]) {
      const dx = w.x - b.x, dy = w.y - b.y, d = Math.hypot(dx, dy);
      const big = b.kind === 'fort' || b.kind === 'castle';
      const R = Math.max(b.r * (big ? H.pad : 1), (big ? H.lieuPx : P.minRadius) / z) + tol;
      // la pastille de garnison dessinée dessous compte aussi (le chiffre est souvent ce qu'on vise)
      const onLabel = isLieuView(b) && Math.abs(dx) <= P.labelHalfWidth / z && dy >= 0 && dy <= b.r + P.labelBelow / z;
      if ((d <= R || onLabel) && d < bestD) { bestD = d; best = { t: 'building', b, ghost: !visible.has(b.id) }; }
    }
    return best;
  }

  /** Placement : emplacement sous la souris (dans son écu, agrandi de loin comme au rendu), ou −1. */
  private spotAt(view: WorldView, w: Vec): number {
    const R = Math.max(44, 30 / this.cam.zoom) * 0.7;
    let best = -1, d = R;
    view.spots.forEach((s, i) => { const e = Math.hypot(s.x - w.x, s.y - w.y); if (e < d) { d = e; best = i; } });
    return best;
  }

  private leftClick(w: Vec, shift: boolean) {
    const view = this.buffer.latest;
    if (!view) return;
    if (view.phase === 'placement') {
      // placement : un clic sur un écu vide le choisit (on peut changer d'avis jusqu'à la fin)
      const i = this.spotAt(view, w), s = view.spots[i];
      if (!s || this.spectate) return;
      if (s.by !== null && s.by !== this.me) { this.toasts.show(`Emplacement déjà pris par ${this.nameOf(s.by)}`, 'quiet', 2000); return; }
      this.host.send({ t: 'pickSpot', spot: i });
      sfx.play('castle_placed');
      this.renderer.effects.ring(s.x, s.y, 10, 80, 0xfff1c8, 500);
      return;
    }
    if (this.ui.tool.type === 'wall') return;
    const p = this.pick(view, this.displayed, w);
    if (this.ui.tool.type === 'ban' && p?.t === 'building' && isLieuView(p.b) && p.b.owner !== this.me) return this.sendBan(view, w);
    if (p?.t === 'army' && p.a.owner === this.me && !this.spectate) {
      // une de mes colonnes : choisie pour un nouvel ordre
      const id = p.a.id;
      if (shift) this.ui.columns = toggle(this.ui.columns, id);
      else { this.ui.columns = [id]; this.ui.picked = []; }
      this.ui.selected = { t: 'army', id };
      sfx.play('ui_select_unit');
      return;
    }
    if (p?.t === 'building' && p.b.owner === this.me && isLieuView(p.b) && !this.spectate) {
      const id = p.b.id;
      if (shift) this.ui.picked = toggle(this.ui.picked, id);
      else { this.ui.picked = [id]; this.ui.columns = []; this.ui.kindOff = []; }
      this.ui.selected = { t: 'building', id };
      sfx.play('ui_select_unit');
      return;
    }
    this.ui.selected = p ? (p.t === 'army' ? { t: 'army', id: p.a.id } : { t: 'building', id: p.b.id }) : null;
    if (!shift) { this.ui.picked = []; this.ui.columns = []; }
    // passage UI : un clic sur le territoire d'un royaume (ou sur un de ses lieux, une de ses colonnes) ouvre sa fiche ;
    // ailleurs (terres de personne), la fiche se ferme
    const owner = p ? (p.t === 'army' ? p.a.owner : p.b.owner) : view.territory ? territoryAt(view.territory, w.x, w.y) : null;
    if (owner && owner !== NEUTRAL) this.fiche.open(owner);
    else if (!p) this.fiche.close();
  }

  private boxSelect(a: Vec, b: Vec, shift: boolean) {
    const view = this.buffer.latest;
    if (!view || this.spectate) return;
    const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
    const In = (o: { x: number; y: number }) => o.x >= x0 && o.x <= x1 && o.y >= y0 && o.y <= y1;
    const inside = view.buildings.filter((o) => o.owner === this.me && isLieuView(o) && In(o)).map((o) => o.id);
    const cols = this.displayed.filter((a) => a.owner === this.me && In(a)).map((a) => a.id);
    this.ui.picked = shift ? [...new Set([...this.ui.picked, ...inside])] : inside;
    if (!shift) this.ui.kindOff = [];
    this.ui.columns = shift ? [...new Set([...this.ui.columns, ...cols])] : cols;
    if (inside.length || cols.length) sfx.play('ui_select_unit');
    this.ui.selected = this.ui.picked.length === 1 && !this.ui.columns.length ? { t: 'building', id: this.ui.picked[0] }
      : this.ui.columns.length === 1 && !this.ui.picked.length ? { t: 'army', id: this.ui.columns[0] } : null;
  }

  private showBox(b: Box | null) {
    this.ui.box = b;
    this.boxEl.classList.toggle('hidden', !b);
    if (!b) return;
    const r = this.app.canvas.getBoundingClientRect();
    Object.assign(this.boxEl.style, { left: `${r.left + b.x0}px`, top: `${r.top + b.y0}px`, width: `${b.x1 - b.x0}px`, height: `${b.y1 - b.y0}px` });
  }

  private rightClick(w: Vec, shift = false) {
    const view = this.buffer.latest;
    if (!view || this.spectate || !view.me.alive || view.phase === 'placement') return;
    if (this.ui.tool.type === 'ban') return this.sendBan(view, w);
    if (this.ui.tool.type === 'wall') { this.setTool({ type: 'none' }); return; }
    // rework « routes » (étape 3) : clic droit sur un pont sans rien de choisi, ou F + clic droit : il brûle
    const bridge = this.bridgeAt(w);
    if (CONFIG.routes.bridges.enabled && bridge >= 0 && (this.fHeld || (!this.ui.picked.length && !this.ui.columns.length))) { this.burnBridge(view, bridge); return; }
    if (CONFIG.routes.bridges.enabled && this.fHeld) { sfx.play('ui_error'); this.toasts.show('F + clic droit : visez un pont pour le brûler', 'quiet', 2500); return; }
    if (this.gHeld || this.ambushArmed) { this.ambushArmed = false; this.sendAmbush(view, w); return; }
    const t = this.targetAt(view, w);
    const site = t ? null : this.siteAt(w);
    if (!t && !site) { sfx.play('ui_error'); this.toasts.show('Visez un lieu (attaque, ou renfort si c’est le vôtre), une colonne ennemie ou une de vos armées (fusion)', 'quiet', 2500); return; }
    const ref: TargetRef = site ?? (t!.t === 'army' ? { t: 'army', id: t!.a.id } : { t: 'building', id: t!.b.id });
    const dest = site ?? (t!.t === 'army' ? t!.a : t!.b);
    // Maj + clic droit : noter la cible (ou la retirer), sans rien envoyer
    if (shift) {
      const i = targetIndex(this.ui.targets, ref);
      if (i >= 0) { this.removeTarget(i); sfx.play('ui_cancel'); return; }
      if (this.ui.targets.length >= CONFIG.lieux.send.maxTargets) { sfx.play('ui_error'); this.toasts.show(`${CONFIG.lieux.send.maxTargets} cibles au plus : Entrée pour envoyer, Échap pour les effacer`, 'quiet', 2500); return; }
      this.ui.targets = [...this.ui.targets, ref];
      this.ui.shares = equalShares(this.ui.targets.length);
      sfx.play('ui_select_unit');
      this.renderer.effects.ring(dest.x, dest.y, 6, 40, 0xfff1c8, 500);
      this.refreshSend();
      return;
    }
    if (!this.ui.picked.length && !this.ui.columns.length) { sfx.play('ui_error'); this.toasts.show('Choisissez d’abord un ou plusieurs de vos lieux ou de vos colonnes (clic, Maj + clic ou cadre)', 'quiet', 2500); return; }
    // clic droit : vers les cibles notées et celle-ci
    if (targetIndex(this.ui.targets, ref) < 0 && this.ui.targets.length >= CONFIG.lieux.send.maxTargets) {
      sfx.play('ui_error'); this.toasts.show(`Déjà ${CONFIG.lieux.send.maxTargets} cibles notées : Entrée pour envoyer vers elles, Échap pour les effacer`, 'quiet', 2500); return;
    }
    this.sendToTargets(ref);
  }

  /** G + clic droit sur un carrefour : les armées et forts choisis y vont et s'y postent en embuscade au bord de la
   *  route (`routes.ambush`) ; elles chargent quand une colonne ennemie l'a passé à moitié, et la coupent. */
  private sendAmbush(view: WorldView, w: Vec) {
    const site = this.siteAt(w);
    if (!site || !this.nav.net || nodeNear(this.nav.net, site.x, site.y) < 0) { sfx.play('ui_error'); this.toasts.show('G + clic droit : visez un carrefour pour y tendre une embuscade', 'quiet', 2500); return; }
    if (!this.ui.picked.length && !this.ui.columns.length) { sfx.play('ui_error'); this.toasts.show('Choisissez d’abord une armée, un fort ou votre château', 'quiet', 2500); return; }
    const keep = this.ui.targets, shares = this.ui.shares;
    this.ui.targets = []; this.ui.shares = [];
    const { plan } = this.planFor(view, site);
    this.ui.targets = keep; this.ui.shares = shares;
    if (!plan.commands.length) { sfx.play('ui_error'); this.toasts.show('Personne ne part : parts trop faibles ou lieux en bataille', 'quiet', 2500); return; }
    for (const c of plan.commands) if (c.t === 'levy' || c.t === 'redirect') this.host.send({ ...c, ambush: true });
    sfx.play('ui_confirm');
    this.renderer.effects.ring(site.x, site.y, 6, 40, 0x6b8f4e, 600);
    this.toasts.show('Embuscade : vos hommes se postent au bord de la route et chargeront le milieu de la prochaine colonne ennemie', 'quiet', 3000);
  }

  /** Part d'un lieu selon sa sorte (panneau « Envoi ») ; 0 : sorte écartée. */
  private pctOf(kind: string): number { return kindPctOf(this.ui, kind); }

  /** Filtre par sorte : garder seulement celle-ci (encore un clic : toutes), ou la garder / l'écarter. */
  private toggleKind(name: string, solo: boolean) {
    const view = this.buffer.latest;
    if (!view) return;
    const present = [...new Set(view.buildings.filter((b) => this.ui.picked.includes(b.id) && b.owner === this.me).map((b) => groupOf(b.kind)))];
    const on = present.filter((g) => !this.ui.kindOff.includes(g));
    if (solo) this.ui.kindOff = on.length === 1 && on[0] === name ? [] : present.filter((g) => g !== name);
    else this.ui.kindOff = this.ui.kindOff.includes(name) ? this.ui.kindOff.filter((g) => g !== name) : [...this.ui.kindOff, name];
    sfx.play('ui_select_unit');
    this.refreshSend();
  }

  private removeTarget(j: number) {
    this.ui.targets = this.ui.targets.filter((_, i) => i !== j);
    this.ui.shares = equalShares(this.ui.targets.length);
    this.refreshSend();
  }

  /** Position d'une cible (lieu vu ou de mémoire, colonne affichée), ou null si elle a disparu. */
  private resolveTarget(view: WorldView, t: TargetRef): (PlanTarget & { r: number; label: string }) | null {
    if (t.t === 'army') {
      const a = this.displayed.find((o) => o.id === t.id) ?? view.armies.find((o) => o.id === t.id);
      return a ? { ref: t, x: a.x, y: a.y, r: a.r, label: a.owner === this.me ? `Rejoindre votre armée (${a.count})` : `Colonne de ${this.nameOf(a.owner)} (${a.count})` } : null;
    }
    if (t.t === 'site') {
      const node = !!this.nav.net && nodeNear(this.nav.net, t.x, t.y) >= 0;
      return { ref: t, x: t.x, y: t.y, r: 6, label: node ? 'Carrefour' : 'Terrain (hors route)' };
    }
    if (t.t !== 'building') return null;
    const b = view.buildings.find((o) => o.id === t.id) ?? this.memory.ghosts(view).find((o) => o.id === t.id);
    if (!b) return null;
    const who = b.owner === this.me ? 'renfort' : b.owner === NEUTRAL ? 'neutre' : this.nameOf(b.owner);
    return { ref: t, x: b.x, y: b.y, r: b.r, label: `${this.lieuName(b.kind)} (${who})` };
  }

  /** Plan de l'envoi vers les cibles notées, plus `extra` (survolée ou cliquée) si elle n'y est pas encore. */
  private planFor(view: WorldView, extra?: TargetRef | null): { plan: SendPlan; targets: (PlanTarget & { r: number; label: string })[]; shares: number[]; index: number } {
    let refs = this.ui.targets, shares = this.ui.shares;
    let index = extra ? targetIndex(refs, extra) : -1;
    if (extra && index < 0 && refs.length < CONFIG.lieux.send.maxTargets) {
      refs = [...refs, extra];
      shares = equalShares(refs.length);
      index = refs.length - 1;
    }
    const targets = refs.map((r) => this.resolveTarget(view, r));
    // une cible disparue (colonne morte) : ignorée, les parts des autres renormalisées
    const keep = targets.map((t) => t !== null);
    const live = targets.filter((t): t is NonNullable<typeof t> => t !== null);
    const sh = normalize(shares.filter((_, i) => keep[i])).map((x) => x * 100);
    if (index >= 0) index = keep[index] ? keep.slice(0, index).filter(Boolean).length : -1;
    const picked = view.buildings.filter((b) => this.ui.picked.includes(b.id) && b.owner === this.me && isLieuView(b) && b.battle === undefined);
    // une armée par fort ou château (Paul, 2026-12-15) : un lieu dont l'armée est dehors ne lève pas, son ordre va à
    // son armée ; sur les routes, seuls un fort ou le château lèvent
    const roads = !!this.nav.net && CONFIG.routes.enabled;
    const lieux = picked.filter((b) => !roads || ((b.kind === 'fort' || b.kind === 'castle') && b.out === undefined));
    const cols = this.colSources(view);
    for (const b of picked) {
      if (!roads || b.out === undefined || cols.some((c) => c.id === b.out)) continue;
      const a = view.armies.find((o) => o.id === b.out && o.battle === undefined);
      if (a) cols.push(a);
    }
    const engine = this.ui.withEngine && view.buildings.some((b) => this.ui.picked.includes(b.id) && b.kind === 'castle' && b.engine === 0);
    const plan = planSend(lieux, cols, (k) => this.pctOf(k), live, sh, this.ui.split, engine);
    return { plan, targets: live, shares: sh, index };
  }

  /** Envoyer vers les cibles notées (et `extra`). */
  private sendToTargets(extra?: TargetRef) {
    const view = this.buffer.latest;
    if (!view || this.spectate || !view.me.alive || view.phase === 'placement') return;
    if (!this.ui.picked.length && !this.ui.columns.length) { sfx.play('ui_error'); this.toasts.show('Choisissez d’abord un ou plusieurs de vos lieux ou de vos colonnes (clic, Maj + clic ou cadre)', 'quiet', 2500); return; }
    const { plan, targets } = this.planFor(view, extra);
    if (!targets.length) { sfx.play('ui_error'); this.toasts.show('Les cibles notées ont disparu', 'quiet', 2500); this.ui.targets = []; this.ui.shares = []; return; }
    if (!plan.commands.length) {
      sfx.play('ui_error');
      const only = targets.length === 1 && targets[0].ref.t === 'building' && this.ui.picked.length === 1 && this.ui.picked[0] === targets[0].ref.id && !this.ui.columns.length;
      this.toasts.show(only ? 'Ce lieu est le seul choisi : choisissez d’autres lieux pour le renforcer' : 'Personne ne part : sortes écartées, parts trop faibles ou lieux en bataille', 'quiet', 2500);
      return;
    }
    for (const c of plan.commands) this.host.send(c);
    if (plan.commands.some((c) => c.t === 'levy' && c.engine)) this.ui.withEngine = false;
    if (!plan.commands.some((c) => c.t === 'levy')) sfx.play('ui_confirm'); // une levée s'entend à son départ (troops_send)
    for (const t of targets) this.renderer.effects.ring(t.x, t.y, 6, 40, 0xfff1c8, 500);
    this.ui.targets = [];
    this.ui.shares = [];
    this.refreshSend();
  }

  /** Panneau « Envoi » : ce qui partirait, par sorte et par cible notée. */
  private sendInfo(view: WorldView): SendInfo | null {
    if (this.spectate || !view.me.alive || view.phase !== 'play') return null;
    const picked = view.buildings.filter((b) => this.ui.picked.includes(b.id) && b.owner === this.me && isLieuView(b));
    const cols = this.colSources(view);
    if (!picked.length && !this.ui.columns.length && !this.ui.targets.length) return null;
    const kinds = CONFIG.lieux.send.groups.map((g) => {
      const mine = picked.filter((b) => groupOf(b.kind) === g.name), free = mine.filter((b) => b.battle === undefined);
      const pct = this.ui.kindPct[g.name] ?? this.ui.sendPercent, off = this.ui.kindOff.includes(g.name);
      return { name: g.name, lieux: mine.length, men: mine.reduce((n, b) => n + Math.max(0, b.garrison), 0), out: off ? 0 : free.reduce((n, b) => n + outOf(b.garrison, pct), 0), pct, off, fighting: mine.length - free.length };
    });
    const colMen = cols.reduce((n, a) => n + a.count, 0);
    const base = { kinds, columns: { n: cols.length, men: colMen }, split: this.ui.split, engine: false };
    if (!this.ui.targets.length) {
      const total = kinds.reduce((n, k) => n + k.out, 0) + colMen;
      const engine = this.ui.withEngine && picked.some((b) => b.kind === 'castle' && b.engine === 0 && !this.ui.kindOff.includes(groupOf('castle')));
      return { ...base, total, targets: [], engine };
    }
    const { plan, targets, shares } = this.planFor(view);
    return {
      ...base, total: plan.total, engine: plan.commands.some((c) => c.t === 'levy' && !!c.engine),
      targets: targets.map((t, j) => ({ label: t.label, share: shares[j], men: plan.perTarget[j], sources: plan.sourcesPerTarget[j] })),
    };
  }

  /** Marques des cibles notées (chaque image : une colonne bouge) et panneau « Envoi » (toutes les 100 ms). */
  private updateSendUi(view: WorldView, now: number) {
    const k = this.ui.targets.length;
    if (k) {
      const sh = normalize(this.ui.shares);
      const marks: typeof this.ui.targetMarks = [];
      this.ui.targets.forEach((t, j) => {
        const r = this.resolveTarget(view, t);
        if (r) marks.push({ x: r.x, y: r.y, r: r.r, label: k > 1 && this.ui.split === 'shares' ? `${j + 1} · ${Math.round(sh[j] * 100)} %` : String(j + 1) });
      });
      this.ui.targetMarks = marks;
    } else if (this.ui.targetMarks.length) this.ui.targetMarks = [];
    if (now - this.lastSendPanel < 100) return;
    this.lastSendPanel = now;
    this.sendPanel.update(this.sendInfo(view));
  }

  /** Remet à jour tout de suite le panneau « Envoi » et les marques des cibles (après un clic de l'interface). */
  private refreshSend() {
    this.lastSendPanel = 0;
    this.pathKey = '';
  }

  private key(code: string, e: KeyboardEvent) {
    const view = this.buffer.latest;
    if (code.startsWith('Digit')) {
      const P = CONFIG.lieux.sendPercents, d = Number(code.slice(5));
      if (d >= 1 && d <= P.length) this.setPercent(P[d - 1]);
    } else if (code === 'KeyE' && !this.spectate) {
      this.toggleEngine();
    } else if (code === 'KeyP' && !this.spectate) {
      this.toggleWall();
    } else if (code === 'KeyV' && !this.spectate) {
      this.toggleBan();
    } else if (code === 'Escape') {
      if (this.ambushArmed) { this.ambushArmed = false; sfx.play('ui_cancel'); return; }
      if (this.ui.tool.type !== 'none') { this.setTool({ type: 'none' }); return; }
      if (this.fiche.lord) { this.fiche.close(); return; }
      if (this.ui.selected || this.ui.picked.length || this.ui.columns.length) sfx.play('ui_cancel');
      // d'abord les cibles notées, puis le choix
      if (this.ui.targets.length) { this.ui.targets = []; this.ui.shares = []; sfx.play('ui_cancel'); this.refreshSend(); return; }
      this.ui.selected = null;
      this.ui.picked = [];
      this.ui.columns = [];
      this.ui.kindOff = [];
    } else if ((code === 'Enter' || code === 'NumpadEnter') && !this.spectate && this.ui.targets.length) {
      e.preventDefault();
      this.sendToTargets();
    } else if (code === 'Space') {
      e.preventDefault();
      this.goHome();
    } else if (code === 'KeyA' && (e.ctrlKey || e.metaKey) && view) {
      e.preventDefault();
      this.ui.picked = view.buildings.filter((b) => b.owner === this.me && isLieuView(b)).map((b) => b.id);
      this.ui.columns = [];
      this.ui.kindOff = [];
      this.ui.selected = null;
    } else if (code === 'Tab') {
      e.preventDefault();
      this.renderer.labels.showAll = true;
    } else if (code === 'KeyR' && !this.spectate) this.reservoirs.toggle();
    else if (!this.spectate && !e.ctrlKey && !e.metaKey && CONFIG.lieux.send.groups.some((g) => g.key === code)) {
      this.pickKinds(CONFIG.lieux.send.groups.find((g) => g.key === code)!.kinds, e.shiftKey);
    }
    // rework « routes » : F maintenue + clic droit brûle un pont ; sans réseau, F montre la fertilité
    else if (code === 'KeyF') { if (this.nav.net) this.fHeld = true; else this.ui.showFertility = !this.ui.showFertility; }
    else if (code === 'KeyG' && this.nav.net) this.gHeld = true;
    else if (code === 'KeyK' && this.obs) this.obs.stats.toggle();
    else if (code === 'KeyO' && this.obs) this.obs.panel.toggle();
    else if (code === 'Pause' && this.obs) this.hud.togglePause();
  }

  /** Un carrefour sous la souris (pas le nœud d'un lieu), et ni lieu ni armée à viser dessus. */
  private crossroadAt(view: WorldView, w: Vec): boolean {
    const net = this.nav.net, site = this.siteAt(w);
    if (!net || !site || this.targetAt(view, w)) return false;
    const n = nodeNear(net, site.x, site.y);
    return n >= 0 && !net.nodes[n].site;
  }

  /** Cible d'un envoi sous la souris (comme le clic droit) : lieu, colonne, une de mes armées, carrefour ou point. */
  private sendRefAt(view: WorldView, w: Vec): TargetRef | null {
    if (this.ui.tool.type !== 'none' || this.gHeld || this.ambushArmed) return null;
    const t = this.targetAt(view, w);
    if (t) return t.t === 'army' ? { t: 'army', id: t.a.id } : { t: 'building', id: t.b.id };
    return this.siteAt(w);
  }

  /** Hommes qui partiraient vers `ref` à `pct` % (toutes les sortes à cette part). */
  private menAt(view: WorldView, ref: TargetRef, pct: number): number {
    const keep = { p: this.ui.sendPercent, k: this.ui.kindPct };
    this.ui.sendPercent = pct; this.ui.kindPct = {};
    try {
      const p = this.planFor(view, ref);
      return p.index >= 0 ? Math.round(p.plan.perTarget[p.index] ?? 0) : 0;
    } finally { this.ui.sendPercent = keep.p; this.ui.kindPct = keep.k; }
  }

  /** Clic droit maintenu + molette sur une cible, avec une sélection : la jauge s'ouvre à la dernière quantité. */
  private gaugeStart(w: Vec, sp: Vec): boolean {
    const view = this.buffer.latest;
    if (!view || this.spectate || !view.me.alive || view.phase !== 'play') return false;
    if (!this.ui.picked.length && !this.ui.columns.length) return false;
    const ref = this.sendRefAt(view, w);
    if (!ref) return false;
    this.held = { ref, w, from: sp, at: sp, pct: this.ui.sendPercent };
    return true;
  }

  private gaugeWheel(dir: number) {
    const view = this.buffer.latest, h = this.held;
    if (!view || !h) return;
    const p = gaugeStep(h.pct, dir, (q) => this.menAt(view, h.ref, q));
    if (p !== h.pct) { h.pct = p; sfx.play('ui_click'); }
  }

  /** Lâcher : envoyer à la quantité de la jauge, qui devient la dernière utilisée ; loin du point d'appui, annulé. */
  private gaugeEnd(sp: Vec) {
    const h = this.held;
    this.held = null;
    this.gauge.hide();
    if (!h) return;
    if (gaugeCancelled(h.from, sp)) { sfx.play('ui_cancel'); return; }
    this.setPercent(h.pct);
    this.rightClick(h.w);
  }

  /** Chaque image : la jauge en cours, sinon au survol d'une cible avec une sélection, les hommes qui partiraient. */
  private updateGauge(view: WorldView) {
    const h = this.held;
    if (h) {
      const men = this.menAt(view, h.ref, h.pct);
      this.gauge.show(this.pagePoint(h.at), men, h.pct, true, gaugeCancelled(h.from, h.at));
      return;
    }
    const w = this.ui.hover, sp = this.ui.hoverScreen;
    const ok = w && sp && !this.spectate && view.me.alive && view.phase === 'play' && (this.ui.picked.length || this.ui.columns.length) && !this.radial.open;
    const ref = ok ? this.sendRefAt(view, w!) : null;
    // sur le terrain nu, rien : seulement sur un lieu, une colonne, une armée ou un carrefour
    const shown = ref && (ref.t !== 'site' || (this.nav.net && nodeNear(this.nav.net, ref.x, ref.y) >= 0));
    if (!shown) { this.gauge.hide(); return; }
    const p = this.planFor(view, ref!);
    this.gauge.show(this.pagePoint(sp!), p.index >= 0 ? Math.round(p.plan.perTarget[p.index] ?? 0) : 0, this.ui.sendPercent, false);
  }

  /** Point du canevas → point de la page. */
  private pagePoint(sp: Vec): Vec {
    const r = this.app.canvas.getBoundingClientRect();
    return { x: r.left + sp.x, y: r.top + sp.y };
  }

  /** Clic droit maintenu : le menu circulaire s'ouvre s'il y a de quoi donner un ordre. */
  private openRadial(w: Vec, sp: Vec): boolean {
    const view = this.buffer.latest;
    if (!view || this.spectate || !view.me.alive || view.phase !== 'play') return false;
    if (!this.ui.picked.length && !this.ui.columns.length) return false;
    // seulement sur un carrefour (Paul, 2026-12-17) : ailleurs, le clic droit maintenu est la jauge d'envoi
    if (!this.crossroadAt(view, w)) return false;
    this.radialAt = w;
    const off: RadialAct[] = [];
    if (!this.ui.columns.length) off.push('recall');
    if (!this.nav.net) off.push('ambush');
    this.radial.show(this.pagePoint(sp), off);
    sfx.play('ui_click');
    return true;
  }

  private radialDone(act: RadialAct | null) {
    const view = this.buffer.latest, w = this.radialAt;
    this.radialAt = null;
    if (!view || !w || !act || act === 'cancel') { sfx.play('ui_cancel'); return; }
    if (act === 'ambush') this.sendAmbush(view, w);
    else if (act === 'go') this.rightClick(w);
    else if (act === 'recall') this.recall();
  }

  /** Caméra sur mon château (ou mon premier lieu), qui devient le choix. */
  private goHome() {
    const view = this.buffer.latest;
    const c = view?.buildings.find((b) => b.id === view.me.castleId) ?? view?.buildings.find((b) => b.owner === this.me && isLieuView(b));
    if (!c || this.spectate) return;
    this.cam.centerOn(c.x, c.y);
    this.ui.picked = [c.id]; this.ui.columns = []; this.ui.kindOff = []; this.ui.selected = { t: 'building', id: c.id };
  }

  /** Mât du HUD : l'armée dehors (caméra et choix), sinon le fort ou le château. */
  private onMast(hold: EntityId, army: EntityId | null) {
    const view = this.buffer.latest;
    if (!view || this.spectate) return;
    const a = army !== null ? view.armies.find((o) => o.id === army) : undefined;
    if (a) {
      this.cam.centerOn(a.x, a.y, Math.max(this.cam.zoom, 0.35));
      this.ui.columns = [a.id]; this.ui.picked = []; this.ui.kindOff = []; this.ui.selected = null;
      return;
    }
    const b = view.buildings.find((o) => o.id === hold);
    if (!b) return;
    this.cam.centerOn(b.x, b.y, Math.max(this.cam.zoom, 0.35));
    this.ui.picked = [b.id]; this.ui.columns = []; this.ui.kindOff = []; this.ui.selected = { t: 'building', id: b.id };
  }

  /** « Rentrer » : chaque armée choisie retourne à son fort ou château (sinon au plus proche des miens). */
  private recall() {
    const view = this.buffer.latest;
    if (!view || this.spectate) return;
    const holds = view.buildings.filter((b) => b.owner === this.me && (b.kind === 'fort' || b.kind === 'castle'));
    let sent = 0;
    for (const a of view.armies.filter((o) => o.owner === this.me && this.ui.columns.includes(o.id) && o.battle === undefined)) {
      const home = holds.find((b) => b.id === a.home)
        ?? holds.reduce<BuildingView | null>((best, b) => (!best || Math.hypot(b.x - a.x, b.y - a.y) < Math.hypot(best.x - a.x, best.y - a.y) ? b : best), null);
      if (!home) continue;
      this.host.send({ t: 'redirect', armies: [a.id], target: { t: 'building', id: home.id } });
      sent++;
    }
    if (sent) sfx.play('ui_confirm'); else { sfx.play('ui_error'); this.toasts.show('Aucune armée libre à rappeler (en bataille, ou plus de fort ni de château)', 'quiet', 2500); }
  }

  /** Tout lâcher (Échap, bouton « Lâcher »). */
  private clearPick() {
    if (this.ui.selected || this.ui.picked.length || this.ui.columns.length) sfx.play('ui_cancel');
    this.ui.targets = []; this.ui.shares = [];
    this.ui.selected = null; this.ui.picked = []; this.ui.columns = []; this.ui.kindOff = [];
    this.ambushArmed = false;
    this.refreshSend();
  }

  /** Observation : vision totale et garnisons exactes (la vue), voile hors de vue retiré. */
  private applyObserve() {
    if (!this.obs) return;
    this.host.setObserve?.({ reveal: this.obs.on.reveal, exact: this.obs.on.exact });
    this.renderer.revealAll = this.obs.on.reveal;
  }
}
