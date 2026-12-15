import { Application } from 'pixi.js';
import { CONFIG, MAP_NAMES, customToUrl, resolveMapType } from '@tdr/shared';
import { GameClient } from './game';
import { LocalHost } from './net/localHost';
import { gameOf, loadSettings, queueReplay, saveLastGame, settingsFromUrl, takeReplay, type GameSettings } from './settings';
import { showMenu } from './ui/menu';
import { bindUiSounds } from './ui/soundControl';
import { perfOn, perfReport, perfReset } from './perf';

/** Lance une partie avec ces réglages (menu, options d'URL ou « Rejouer »). */
async function startGame(s: GameSettings) {
  const stage = document.getElementById('stage')!;
  const app = new Application();
  await app.init({ preference: 'webgl', background: CONFIG.camera.outside, resizeTo: stage, antialias: true, resolution: window.devicePixelRatio || 1, autoDensity: true });
  stage.appendChild(app.canvas);

  const spectate = s.mode === 'watch';
  const map = resolveMapType(s.map, s.seed);
  const bots = Math.max(1, s.players - (spectate ? 0 : 1));
  const host = new LocalHost(s.seed, bots, s.auto ?? null, spectate, { difficulty: s.difficulty, map, name: s.name, size: s.size ?? undefined, custom: s.custom ?? null });
  host.speed = s.speed;
  // partie personnalisée : le lien qui la relance (même carte, mêmes réglages)
  const custom = s.custom ? { settings: s.custom, changes: host.changes, link: `${location.origin}${location.pathname}?custom=${customToUrl({ ...s.custom, game: gameOf({ ...s, map }) })}` } : undefined;
  saveLastGame(s.seed, map);
  const info = await host.init();
  if (import.meta.env.DEV) (window as unknown as { __host: LocalHost }).__host = host; // tests manuels
  const game = new GameClient(app, host, info.terrain, info.playerId, info.seed, { setSpeed: (v) => (host.speed = v) }, {
    debugLabels: !!s.debug, roadNet: info.roadNet ?? null, spectate, speed: s.speed, mapName: MAP_NAMES[map], guide: s.onboarding && !s.custom, custom,
    // fin de partie : mêmes réglages et même carte, ou retour au menu
    onReplay: () => { queueReplay({ ...s, map }); location.reload(); },
    onMenu: () => { location.href = location.pathname; },
  });
  if (import.meta.env.DEV) (window as unknown as { __game: GameClient }).__game = game; // captures d'écran
  if (s.fps) showFps(app);
  if (perfOn) {
    // mesure des performances : bilan, remise à zéro, saut dans le temps, vitesse (scripts de mesure du rendu)
    (window as unknown as { __perf: unknown }).__perf = {
      reset: perfReset, report: () => perfReport({ minute: +(host.world.tick / CONFIG.tickRate / 60).toFixed(2) }),
      skip: (sec: number) => host.skip(sec), speed: (v: number) => (host.speed = v), host, game,
      // calques de la carte : `layers()` les liste, `toggle('terrain')` en masque un (ou le remontre), pour mesurer
      // son coût avec `&gpu=1`
      layers: () => game.layers().map((c) => `${c.label}${c.visible ? '' : ' (masqué)'}`),
      toggle: (name: string) => { const c = game.layers().find((x) => x.label === name); if (c) c.visible = !c.visible; return c ? c.visible : 'inconnu'; },
    };
  }
}

/** Images par seconde et pire intervalle entre deux images, sur la dernière seconde. */
function showFps(app: Application) {
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;right:8px;bottom:8px;z-index:50;background:rgba(0,0,0,.7);color:#9f9;font:12px monospace;padding:4px 8px;border-radius:4px;pointer-events:none';
  document.body.appendChild(box);
  let frames = 0, worst = 0, last = performance.now(), prev = last;
  app.ticker.add(() => {
    const now = performance.now();
    worst = Math.max(worst, now - prev); prev = now; frames++;
    if (now - last < 1000) return;
    box.textContent = `${(frames * 1000 / (now - last)).toFixed(0)} img/s · pire image ${worst.toFixed(0)} ms`;
    frames = 0; worst = 0; last = now;
  });
}

bindUiSounds();

// « Rejouer » d'abord, puis les options d'URL (directement en partie), sinon le menu
const direct = takeReplay() ?? settingsFromUrl(location.search);
if (direct) startGame(direct);
else showMenu(loadSettings(), (s) => startGame({ ...s, debug: new URLSearchParams(location.search).get('debug') === '1' }));
