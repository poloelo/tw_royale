// Contrôleur client : relie l'hôte (local ou réseau), le rendu et l'interface.
import type { Application } from 'pixi.js';
import type { BoardView } from '@tdr/shared';
import type { GameHost } from './net/host';
import { BoardRenderer } from './render/boardRenderer';
import { SnapshotBuffer } from './render/interp';
import { showGameOver } from './ui/gameover';
import { Hud, type HudCallbacks } from './ui/hud';
import { bindInput } from './ui/input';
import { TurretPanel } from './ui/panel';
import { createUiState } from './ui/state';
import { Toasts } from './ui/toasts';

export class GameClient {
  private ui = createUiState();
  private buffer = new SnapshotBuffer();
  private renderer = new BoardRenderer();
  private hud: Hud;
  private panel: TurretPanel;
  private toasts = new Toasts();
  private over = false;

  constructor(private app: Application, private host: GameHost, seed: number, extra: Partial<HudCallbacks> = {}) {
    app.stage.addChild(this.renderer.root);
    this.hud = new Hud({ selectTool: (tool) => (this.ui.tool = tool), ...extra }, seed);
    this.panel = new TurretPanel((cmd) => host.send(cmd), () => (this.ui.selected = null));
    bindInput({
      canvas: app.canvas,
      ui: this.ui,
      toWorld: (x, y) => this.renderer.toWorld(x, y),
      latest: () => this.buffer.latest,
      send: (cmd) => host.send(cmd),
    });
    host.onSnapshot = (v) => this.onSnapshot(v);
    app.renderer.on('resize', () => this.layout());
    this.layout();
    app.ticker.add(() => this.frame());
    host.start();
  }

  private layout() {
    const { width, height } = this.app.screen;
    this.renderer.layout(10, 10, width - 20, height - 20);
  }

  private onSnapshot(view: BoardView) {
    this.buffer.push(view);
    this.renderer.handleEvents(view.events, view);
    for (const ev of view.events) {
      if (ev.e === 'error') this.toasts.show(ev.msg, 'error');
      else if (ev.e === 'wave') this.toasts.show(`Vague ${ev.n}  ·  +${ev.gold} or`, ev.fever ? 'big fever' : 'big');
    }
    this.hud.update(view, this.ui);
    this.panel.update(view, this.ui.selected);
    if (!view.alive && !this.over) {
      this.over = true;
      this.host.stop(); // solo : la partie s'arrête (en multijoueur on passera en spectateur)
      showGameOver(view, () => location.reload());
    }
  }

  private frame() {
    const f = this.buffer.frame();
    if (f) this.renderer.render(f, this.ui, performance.now());
  }
}
