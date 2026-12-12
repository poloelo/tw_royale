// Contrôleur client : relie l'hôte (local ou réseau), le rendu et l'interface.
// Refonte « Lieux, colonnes et châteaux » (étape 2) : on choisit un ou plusieurs de ses lieux (clic, Maj + clic, cadre),
// une part (25 à 100 %), puis clic droit sur une cible : un lieu (attaque, ou renfort si c'est le sien) ou une colonne
// ennemie (interception). Chaque lieu envoie sa colonne. Ses colonnes se choisissent de même : clic droit, nouvel ordre.
// Plus d'or ni de réserve.
import { Texture, Container, type Application } from 'pixi.js';
import {
  BUILDING_DEFS, CONFIG, NEUTRAL, armyRadius, followsInfluence, isLieuKind, palisadeCost, palisadeError, positionMods, type ArmyView,
  type BuildingView, type EntityId, type PlayerId, type PositionMod, type TargetRef, type Terrain, type Vec, type WorldView, territoryAt,
} from '@tdr/shared';
import { blasonSvg } from './render/blason';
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
import { showReplay } from './ui/replay';
import { MatchJournal } from './ui/journal';
import { displayColors } from './ui/colors';
import { el } from './ui/dom';
import { Guide } from './ui/guide';
import { PlacementUi } from './ui/placement';
import { Hud, banState, engineState, type HudCallbacks } from './ui/hud';
import { STRUCTURE_NAMES } from './ui/panel';
import { bindInput } from './ui/input';
import { SelectionPanel } from './ui/panel';
import { PlayersPanel } from './ui/players';
import { KingdomCard } from './ui/fiche';
import { LinksBlock } from './ui/liens';
import { Headings, threatLine, threatsOn, type Threat } from './ui/threats';
import { Relations } from './ui/relations';
import { bindTips } from './ui/tips';
import { createUiState, type Box } from './ui/state';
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
  /** Passage UI : fiche d'un royaume, bloc « Mes liens », relation de chacun avec moi. */
  private fiche!: KingdomCard;
  private links!: LinksBlock;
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
  private endActions: { replay?: () => void; menu?: () => void; rewatch?: () => void } = {};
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

  constructor(private app: Application, private host: GameHost, private terrain: Terrain, me: PlayerId, seed: number, extra: Partial<HudCallbacks> = {}, opts: { debugLabels?: boolean; spectate?: boolean; speed?: number; mapName?: string; guide?: boolean; onReplay?: () => void; onMenu?: () => void } = {}) {
    this.endActions = { replay: opts.onReplay, menu: opts.onMenu, rewatch: host.replay ? () => { const r = host.replay?.(); if (r) showReplay(r, terrain); } : undefined };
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
    this.renderer = new WorldRenderer(terrain, this.cam);
    worldLayer.addChild(this.renderer.world);
    const mini = Texture.from(renderTerrain(terrain));
    mini.source.scaleMode = 'linear';
    this.minimap = new Minimap(mini, this.renderer.fog.texture, this.cam, this.renderer.politics.flatTexture);
    app.stage.addChild(worldLayer, this.renderer.labels.root, this.minimap.root);
    this.nav = new ClientNav(terrain);
    this.tooltip = new Tooltip(terrain, (p) => this.nameOf(p));
    this.hud = new Hud({ send: (cmd) => host.send(cmd), nameOf: (p) => this.nameOf(p), setPercent: (p) => this.setPercent(p), toggleEngine: () => this.toggleEngine(), toggleBan: () => this.toggleBan(), togglePalisade: () => this.togglePalisade(), ...extra }, seed, this.spectate, { speed: opts.speed, mapName: opts.mapName });
    // réglage du son : à gauche de la partie droite de la barre (qui déborde sur les petits écrans)
    const top = document.getElementById('topbar')!;
    top.insertBefore(soundControl(), top.querySelector('.spacer')?.nextSibling ?? null);
    this.panel = new SelectionPanel(this.ui, (cmd) => host.send(cmd), (p) => this.nameOf(p), (p) => this.fiche.open(p));
    this.fiche = new KingdomCard((cmd) => host.send(cmd), this.relations, (id) => this.memory.seen.get(id)?.garrison ?? null, (p) => this.centerOnLord(p), this.spectate);
    this.links = new LinksBlock((cmd) => host.send(cmd), this.relations, (p) => this.fiche.open(p));
    this.guide = new Guide(this.ui, opts.guide ?? true);
    this.placement = new PlacementUi((p) => this.nameOf(p), (p) => this.blasonOf(p, 14));
    this.panKeys = bindInput(app.canvas, this.cam, {
      onLeftClick: (w, shift) => this.leftClick(w, shift),
      onRightClick: (w) => this.rightClick(w),
      onBox: (a, b, shift) => this.boxSelect(a, b, shift),
      onBoxDrag: (b) => this.showBox(b),
      onHover: (w, s) => { this.ui.hover = w; this.ui.hoverScreen = s; },
      onKey: (code, e) => this.key(code, e),
      onShiftWheel: (dy) => this.stepPercent(dy < 0 ? 1 : -1),
      blocked: (x, y) => this.minimap.contains(x, y),
    });
    host.onSnapshot = (v) => this.onSnapshot(v);
    window.addEventListener('keyup', (e) => { if (e.code === 'Tab') this.renderer.labels.showAll = false; });
    window.addEventListener('blur', () => (this.renderer.labels.showAll = false));
    app.renderer.on('resize', () => this.layout());
    this.layout();
    app.ticker.add((t) => this.frame(t.deltaMS));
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
    this.minimap.place(12, height - this.minimap.size - 12);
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
    this.hud.update(view, this.ui);
    this.panel.update(view);
    this.links.update(view);
    this.fiche.update(view);
    this.guide.update(view);
    this.placement.update(view, this.me);
    this.players.update(view);
    this.renderer.politics.update(view.territory, view.players, (p) => this.colorOf(p), view.buildings);
    if ((!this.overShown && !view.me.alive && !view.spectator) || (!this.endShown && view.phase === 'over')) {
      this.overShown = true;
      if (view.phase === 'over') this.endShown = true;
      this.toasts.clear();
      this.sound.gameOver(view);
      showGameOver(view, this.journal, (p) => this.nameOf(p), () => {}, this.endActions);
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
            this.toasts.show(`${what} pris${ev.kind === 'ville' ? 'e' : ''} ! ${ev.garrison} homme${ev.garrison > 1 ? 's' : ''} y restent${ev.kind === 'castle' ? ' ; il devient une ville' : ''}`, ev.kind === 'castle' ? 'big' : '', 2500);
            this.ui.picked = this.ui.picked.filter((id) => id !== ev.id);
          } else if (ev.from === this.me) {
            this.toasts.show(`${this.nameOf(ev.by)} a pris votre ${what.toLowerCase()} !${ev.kind === 'castle' ? ' Il devient une ville.' : ''}`, 'error', 3500, () => this.goTo(ev.x, ev.y, ev.id));
            this.ui.picked = this.ui.picked.filter((id) => id !== ev.id);
          }
          break;
        }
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
        case 'merged':
          fx.ring(ev.x, ev.y, 8, 50, 0xffffff, 600);
          if (ev.owner === this.me) fx.text(ev.x, ev.y, `Fusion : ${ev.count}`, 0xfff2c8, 14, 1500);
          break;
        case 'kingdomFell':
          // dernier château pris : le royaume tombe, ses lieux passent au vainqueur
          fx.ring(ev.x, ev.y, 20, 220, this.colorOf(ev.by), 1600);
          if (ev.by === this.me) this.toasts.show(`Le royaume de ${this.nameOf(ev.player)} tombe : ses ${ev.lieux} lieux sont à vous`, 'big', 4000, () => this.goTo(ev.x, ev.y));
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
        case 'palisade':
          if (ev.owner !== this.me) break;
          if (ev.what === 'built') this.toasts.show('Palissade achevée : les colonnes ennemies s’arrêteront à son pied', 'quiet', 2500);
          else if (ev.what === 'fell') this.toasts.show(ev.why === 'lieu' ? 'Votre palissade est tombée : son lieu a été pris' : 'Votre palissade est tombée : ses terres ne sont plus à vous', 'error', 3000, () => this.goTo(ev.x, ev.y));
          break;
        case 'halted':
          if (ev.by === this.me) this.toasts.show(`Une colonne de ${this.nameOf(ev.owner)} s’arrête au pied de votre palissade (${CONFIG.lieux.palisade.halt} s)`, 'quiet', 2500, () => this.goTo(ev.x, ev.y));
          else if (ev.owner === this.me) this.toasts.show(`Votre colonne s’arrête au pied d’une palissade de ${this.nameOf(ev.by)} (${CONFIG.lieux.palisade.halt} s)`, 'quiet', 2500, () => this.goTo(ev.x, ev.y));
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
            this.toasts.rich(`${this.blasonOf(ev.player)}🗡 <b>${this.nameOf(ev.player)}</b> vous a trahi : ${ev.kind === 'nap' ? 'il rompt votre pacte de non-agression' : 'il quitte votre alliance'}`, 'error war big', 9000,
              [{ label: 'Voir sa fiche', fn: () => this.fiche.open(ev.player), tip: 'Ouvrir la fiche de ce royaume' }]);
            break;
          }
          this.toasts.show(ev.player === this.me ? `Vous ${ev.kind === 'nap' ? 'rompez la non-agression' : 'quittez votre alliance'} : une trahison de plus` : `🗡 ${this.nameOf(ev.player)} ${what} ${ev.with.map((p) => (p === this.me ? 'vous' : this.nameOf(p))).join(', ')}`, victim ? 'error big' : 'quiet', victim ? 5000 : 3000);
          break;
        }
        case 'alliancesEnd':
          this.toasts.show('Plus personne ne peut attaquer personne : alliances et pactes tombent. Un seul vainqueur.', 'big');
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

  private setTool(t: { type: 'none' } | { type: 'ban' } | { type: 'palisade'; start: Vec | null }) {
    this.ui.tool = t;
    document.body.classList.toggle('placing', t.type === 'ban' || t.type === 'palisade');
  }

  /** Palissade (touche P) : deux clics sur ses terres, début puis fin ; payée par le lieu choisi (un seul), sinon le plus
   *  proche des siens qui n'en tient pas. */
  private togglePalisade() {
    const v = this.buffer.latest;
    if (!v || this.spectate || !v.me.alive) return;
    if (this.ui.tool.type === 'palisade') { this.setTool({ type: 'none' }); return; }
    this.setTool({ type: 'palisade', start: null });
    this.toasts.show('Palissade : cliquez son début puis sa fin, sur vos terres · Échap ou clic droit pour annuler', 'quiet', 3500);
  }

  /** Segment de la palissade en cours de pose (fin bornée à la longueur maximale), ou null. */
  private palSegment(w: Vec): { x1: number; y1: number; x2: number; y2: number } | null {
    const t = this.ui.tool;
    if (t.type !== 'palisade' || !t.start) return null;
    const P = CONFIG.lieux.palisade, d = Math.hypot(w.x - t.start.x, w.y - t.start.y), k = d > P.maxLength ? P.maxLength / d : 1;
    return { x1: Math.round(t.start.x), y1: Math.round(t.start.y), x2: Math.round(t.start.x + (w.x - t.start.x) * k), y2: Math.round(t.start.y + (w.y - t.start.y) * k) };
  }

  private palPreview(view: WorldView): { x1: number; y1: number; x2: number; y2: number; ok: boolean } | null {
    const h = this.ui.hover;
    if (this.ui.tool.type !== 'palisade' || !h) return null;
    const seg = this.palSegment(h);
    if (!seg) return null;
    return { ...seg, ok: this.palCheck(view, seg).err === null };
  }

  private palLieu(view: WorldView, mx: number, my: number): BuildingView | undefined {
    const holds = new Set(view.palisades.filter((p) => p.owner === this.me).map((p) => p.lieu));
    const picked = this.ui.picked.map((id) => view.buildings.find((b) => b.id === id)).filter((b): b is BuildingView => !!b && b.owner === this.me && isLieuView(b));
    if (picked.length === 1) return picked[0];
    let best: BuildingView | undefined, bd = Infinity;
    for (const b of view.buildings) {
      if (b.owner !== this.me || !isLieuView(b) || holds.has(b.id)) continue;
      const d = Math.hypot(b.x - mx, b.y - my);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }

  private palCheck(view: WorldView, seg: { x1: number; y1: number; x2: number; y2: number }): { lieu?: BuildingView; err: string | null; cost: number } {
    const lieu = this.palLieu(view, (seg.x1 + seg.x2) / 2, (seg.y1 + seg.y2) / 2);
    const has = !!lieu && view.palisades.some((p) => p.lieu === lieu.id);
    const err = palisadeError(view.territory, this.me, lieu, seg.x1, seg.y1, seg.x2, seg.y2, has, lieu?.battle !== undefined);
    return { lieu, err, cost: palisadeCost(Math.hypot(seg.x2 - seg.x1, seg.y2 - seg.y1)) };
  }

  private palisadeTip(view: WorldView, w: Vec): string {
    const P = CONFIG.lieux.palisade, seg = this.palSegment(w);
    let s = `<b>Palissade</b> <span class="muted">(P ou Échap pour sortir)</span><br>`;
    if (!seg) return s + `Cliquez son début, sur vos terres. ${P.minLength} à ${P.maxLength} u, ${P.menPer100} hommes pour 100 u, payés par le lieu choisi (sinon le plus proche).<br><span class="muted">Une colonne ennemie s’arrête ${P.halt} s à son pied avant de passer ; les chemins ennemis la contournent quand c’est plus court. Elle tombe si son lieu est pris ou si ses terres changent de main.</span>`;
    const c = this.palCheck(view, seg), len = Math.round(Math.hypot(seg.x2 - seg.x1, seg.y2 - seg.y1));
    s += `${len} u · <b>${c.cost}</b> hommes${c.lieu ? ` du ${this.lieuName(c.lieu.kind).toLowerCase()} (${Math.floor(c.lieu.garrison)})` : ''} · ${P.buildSeconds} s de chantier`;
    return s + (c.err ? `<br><span class="err">${c.err}</span>` : '<br><span class="muted">Clic pour la poser (Maj : en poser d’autres)</span>');
  }

  private placePalisade(view: WorldView, w: Vec, shift: boolean) {
    const t = this.ui.tool;
    if (t.type !== 'palisade') return;
    if (!t.start) { this.setTool({ type: 'palisade', start: { x: w.x, y: w.y } }); return; }
    const seg = this.palSegment(w)!;
    const c = this.palCheck(view, seg);
    if (c.err || !c.lieu) { sfx.play('ui_error'); this.toasts.show(c.err ?? 'Aucun lieu pour la payer', 'error', 2500); return; }
    this.host.send({ t: 'palisade', at: c.lieu.id, ...seg });
    sfx.play('ui_confirm');
    this.setTool(shift ? { type: 'palisade', start: null } : { type: 'none' });
  }

  private setPercent(p: number) {
    if (CONFIG.lieux.sendPercents.includes(p)) this.ui.sendPercent = p;
  }

  private stepPercent(dir: number) {
    const P = CONFIG.lieux.sendPercents, i = P.indexOf(this.ui.sendPercent);
    this.ui.sendPercent = P[Math.max(0, Math.min(P.length - 1, (i < 0 ? 1 : i) + dir))];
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
      this.renderer.fog.update(visionCircles(view.buildings, armies, this.isFriend), view.territory, this.isFriend);
    }
    this.updatePlannedPaths(view, now);
    const scene: Scene = {
      view, armies, ghosts: this.memory.ghosts(view), me: this.me, debugLabels: this.debugLabels,
      colorOf: (p) => this.colorOf(p), patternOf: (p) => this.patternOf(p), nameOf: (p) => this.nameOf(p),
      relationOf: this.spectate ? undefined : (p) => this.relations.of(view, p),
      previewError: null, previewPos: null, palPreview: this.palPreview(view), showFertility: this.ui.showFertility, threats: this.threats,
    };
    this.renderer.render(scene, this.ui, now);
    this.sound.frame(view, armies);
    const ficheShown = this.fiche.lord !== null;
    if (ficheShown !== this.ficheShown) { this.ficheShown = ficheShown; sfx.play(ficheShown ? 'ui_panel_open' : 'ui_panel_close'); }
    this.minimap.draw([...view.buildings, ...scene.ghosts], armies, (p) => this.colorOf(p), view.me.alive);
    this.updateTooltip(view, armies);
  }

  /** Mes lieux choisis qui peuvent lever (pas en bataille, au moins un homme à la part choisie). */
  private sources(view: WorldView, exclude?: EntityId): BuildingView[] {
    const pct = this.ui.sendPercent;
    return view.buildings.filter((b) => this.ui.picked.includes(b.id) && b.owner === this.me && b.id !== exclude && b.battle === undefined && Math.floor((b.garrison * pct) / 100) >= 1);
  }

  /** Mes colonnes choisies qui peuvent recevoir un nouvel ordre (pas en bataille). */
  private colSources(view: WorldView): ArmyView[] {
    return view.armies.filter((a) => this.ui.columns.includes(a.id) && a.owner === this.me && a.battle === undefined);
  }

  /** Cible sous la souris pour un ordre : un lieu (quel qu'il soit) ou une colonne ennemie. */
  private targetAt(view: WorldView, w: Vec): Pick {
    const p = this.pick(view, this.displayed, w);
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
    const t = h && (this.ui.picked.length || this.ui.columns.length) && !this.spectate ? this.targetAt(view, h) : null;
    if (!t) { this.ui.plannedPaths = []; this.pathKey = ''; return; }
    const dest = t.t === 'army' ? t.a : t.b;
    const all: { id: EntityId; x: number; y: number }[] = [
      ...this.sources(view, t.t === 'building' ? t.b.id : undefined),
      ...this.colSources(view).filter((a) => !(t.t === 'army' && a.id === t.a.id)).map((a) => ({ id: -a.id - 1, x: a.x, y: a.y })),
    ];
    const src = all.sort((a, b) => Math.hypot(a.x - dest.x, a.y - dest.y) - Math.hypot(b.x - dest.x, b.y - dest.y)).slice(0, MAX_PLANNED);
    // une colonne bouge : son trajet est recalculé au plus toutes les 300 ms
    const moving = src.some((o) => o.id < 0);
    const key = `${t.t}${t.t === 'army' ? t.a.id : t.b.id}|${src.map((b) => b.id).join()}`;
    if (key === this.pathKey && ((t.t !== 'army' && !moving) || now - this.lastPathCalc < 300)) return;
    if (now - this.lastPathCalc < 120) return;
    this.lastPathCalc = now;
    this.pathKey = key;
    this.ui.plannedPaths = src.map((b) => this.nav.path(b, dest)).filter((p): p is Vec[] => !!p);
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
    if (!s || !w) return this.tooltip.hide();
    if (this.ui.tool.type === 'palisade') return this.tooltip.show(s.x, s.y, this.palisadeTip(view, w));
    if (this.ui.tool.type === 'ban') {
      const bt = this.banTarget(view, w);
      if (bt) return this.tooltip.show(s.x, s.y, this.banTip(view, bt));
    }
    const pick = this.pick(view, armies, w);
    if (pick?.t === 'army') {
      const a = pick.a;
      let html = this.tooltip.column(a, this.me) + this.battleLine(view, a);
      if (!this.isFriend(a.owner) && !this.spectate) {
        const src = this.sources(view), cols = this.colSources(view);
        if (src.length + cols.length) html += this.tooltip.interceptLine(a, this.sentBy(src) + this.colMen(cols), src.length + cols.length);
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
        const src = this.sources(view, b.id), cols = this.colSources(view);
        const sent = this.sentBy(src) + this.colMen(cols);
        if (b.owner !== this.me && b.owner !== NEUTRAL && this.isFriend(b.owner)) html += '<hr><span class="muted">Lieu allié : on ne l’attaque pas.</span>';
        else if (b.owner !== this.me && b.owner !== NEUTRAL && view.truce > 0) html += `<hr><span class="warn">🕊 Trêve : lieu inattaquable encore ${view.truce} s</span>`;
        else if (b.owner !== this.me && followsInfluence(b)) html += '<hr><span class="warn">⚑ Un village d’un royaume ne se prend pas en bataille : prenez le lieu qui le tient (entouré en or), il suivra.</span>';
        else if (b.owner !== this.me && b.owner !== NEUTRAL && b.kind === 'castle' && (view.castleTruce ?? 0) > 0) html += `<hr><span class="warn">🏰 Trêve des châteaux : inattaquable encore ${view.castleTruce} s</span>`;
        else {
          const g = b.garrison >= 0 ? b.garrison : last !== null && last >= 0 ? last : null;
          const engine = this.ui.withEngine && src.some((o) => o.kind === 'castle' && o.engine === 0);
          html += this.tooltip.levyLine(b, this.me, sent, src.length + cols.length, this.travelTime() / (engine ? CONFIG.lieux.engine.slow : 1), g, this.meetMods([...src, ...cols], b, sent), engine);
        }
      }
      return this.tooltip.show(s.x, s.y, html);
    }
    this.tooltip.show(s.x, s.y, this.tooltip.terrainAt(w.x, w.y, this.ui.showFertility));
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

  private sentBy(src: BuildingView[]) {
    return src.reduce((n, b) => n + Math.floor((b.garrison * this.ui.sendPercent) / 100), 0);
  }

  /** Hommes de mes colonnes choisies (un nouvel ordre les envoie toutes entières). */
  private colMen(cols: ArmyView[]) {
    return cols.reduce((n, a) => n + a.count, 0);
  }

  /** Marche la plus longue parmi les trajets prévus (vitesse de base ; les routes accélèrent, la taille ralentit). */
  private travelTime(): number {
    let d = 0;
    for (const p of this.ui.plannedPaths) {
      let L = 0;
      for (let i = 1; i < p.length; i++) L += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y);
      d = Math.max(d, L);
    }
    return d / CONFIG.speed.base;
  }

  /** Effets de position (montagne, gué) de la première colonne là où elle touchera la cible, sur son trajet prévu. */
  private meetMods(src: { x: number; y: number }[], target: { x: number; y: number; r: number }, force: number): PositionMod[] {
    const path = this.ui.plannedPaths[0];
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

  private pick(view: WorldView, armies: ArmyView[], w: Vec): Pick {
    const P = CONFIG.lieux.pick, z = this.cam.zoom, tol = P.tolerance / z;
    let best: Pick = null, bestD = Infinity;
    // une colonne bouge : marge un peu plus large pour la saisir au vol
    for (const a of armies) {
      const d = Math.hypot(a.x - w.x, a.y - w.y) - a.r;
      if (d <= tol * 2 && d < bestD) { bestD = d; best = { t: 'army', a }; }
    }
    if (best) return best;
    const visible = new Set(view.buildings.map((b) => b.id));
    for (const b of [...view.buildings, ...this.memory.ghosts(view)]) {
      // de loin, un lieu se dessine plus petit que sa pastille : on le saisit sur au moins `minRadius` px, et sur la
      // pastille de garnison dessinée dessous (le chiffre est souvent ce qu'on vise)
      const dx = w.x - b.x, dy = w.y - b.y;
      let d = Math.hypot(dx, dy) - Math.max(b.r, P.minRadius / z);
      if (isLieuView(b) && Math.abs(dx) <= P.labelHalfWidth / z && dy >= 0 && dy <= b.r + P.labelBelow / z) d = Math.min(d, 0);
      if (d <= tol && d < bestD) { bestD = d; best = { t: 'building', b, ghost: !visible.has(b.id) }; }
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
    if (this.ui.tool.type === 'palisade') return this.placePalisade(view, w, shift);
    const p = this.pick(view, this.displayed, w);
    if (this.ui.tool.type === 'ban' && p?.t === 'building' && isLieuView(p.b) && p.b.owner !== this.me) return this.sendBan(view, w);
    const toggle = (list: EntityId[], id: EntityId) => (list.includes(id) ? list.filter((o) => o !== id) : [...list, id]);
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
      else { this.ui.picked = [id]; this.ui.columns = []; }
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

  private rightClick(w: Vec) {
    const view = this.buffer.latest;
    if (!view || this.spectate || !view.me.alive || view.phase === 'placement') return;
    if (this.ui.tool.type === 'ban') return this.sendBan(view, w);
    if (this.ui.tool.type === 'palisade') { this.setTool({ type: 'none' }); return; }
    if (!this.ui.picked.length && !this.ui.columns.length) { sfx.play('ui_error'); this.toasts.show('Choisissez d’abord un ou plusieurs de vos lieux ou de vos colonnes (clic, Maj + clic ou cadre)', 'quiet', 2500); return; }
    const t = this.targetAt(view, w);
    if (!t) { sfx.play('ui_error'); this.toasts.show('Visez un lieu (attaque, ou renfort si c’est le vôtre) ou une colonne ennemie', 'quiet', 2500); return; }
    const target: TargetRef = t.t === 'army' ? { t: 'army', id: t.a.id } : { t: 'building', id: t.b.id };
    const from = this.ui.picked.filter((id) => !(t.t === 'building' && id === t.b.id));
    const armies = this.ui.columns.filter((id) => !(t.t === 'army' && id === t.a.id));
    if (!from.length && !armies.length) { sfx.play('ui_error'); this.toasts.show('Ce lieu est le seul choisi : choisissez d’autres lieux pour le renforcer', 'quiet', 2500); return; }
    // l'engin de siège part avec la levée si on l'a demandé (touche E), vers un lieu, depuis un château qui en a un de prêt
    const engine = this.ui.withEngine && target.t === 'building' && view.buildings.some((b) => from.includes(b.id) && b.kind === 'castle' && b.engine === 0);
    if (from.length) this.host.send(engine ? { t: 'levy', from, pct: this.ui.sendPercent, target, engine } : { t: 'levy', from, pct: this.ui.sendPercent, target });
    if (engine) this.ui.withEngine = false;
    // mes colonnes choisies : nouvel ordre, elles partent de là où elles sont
    if (armies.length) this.host.send({ t: 'redirect', armies, target });
    if (!from.length) sfx.play('ui_confirm'); // une levée s'entend à son départ (troops_send)
    const dest = t.t === 'army' ? t.a : t.b;
    this.renderer.effects.ring(dest.x, dest.y, 6, 40, 0xfff1c8, 500);
  }

  private key(code: string, e: KeyboardEvent) {
    const view = this.buffer.latest;
    if (code.startsWith('Digit')) {
      const P = CONFIG.lieux.sendPercents, d = Number(code.slice(5));
      if (d >= 1 && d <= P.length) this.ui.sendPercent = P[d - 1];
    } else if (code === 'KeyE' && !this.spectate) {
      this.toggleEngine();
    } else if (code === 'KeyP' && !this.spectate) {
      this.togglePalisade();
    } else if (code === 'KeyV' && !this.spectate) {
      this.toggleBan();
    } else if (code === 'Escape') {
      if (this.ui.tool.type !== 'none') { this.setTool({ type: 'none' }); return; }
      if (this.fiche.lord) { this.fiche.close(); return; }
      if (this.ui.selected || this.ui.picked.length || this.ui.columns.length) sfx.play('ui_cancel');
      this.ui.selected = null;
      this.ui.picked = [];
      this.ui.columns = [];
    } else if (code === 'Space') {
      e.preventDefault();
      const c = view?.buildings.find((b) => b.id === view.me.castleId) ?? view?.buildings.find((b) => b.owner === this.me && isLieuView(b));
      if (c) { this.cam.centerOn(c.x, c.y); this.ui.picked = [c.id]; this.ui.columns = []; this.ui.selected = { t: 'building', id: c.id }; }
    } else if (code === 'KeyA' && (e.ctrlKey || e.metaKey) && view) {
      e.preventDefault();
      this.ui.picked = view.buildings.filter((b) => b.owner === this.me && isLieuView(b)).map((b) => b.id);
      this.ui.columns = [];
      this.ui.selected = null;
    } else if (code === 'Tab') {
      e.preventDefault();
      this.renderer.labels.showAll = true;
    } else if (code === 'KeyF') this.ui.showFertility = !this.ui.showFertility;
  }
}
