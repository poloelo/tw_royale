import { Application } from 'pixi.js';
import { PERSONALITIES, type Personality } from '@tdr/shared';
import { GameClient } from './game';
import { LocalHost } from './net/localHost';

async function main() {
  const stage = document.getElementById('stage')!;
  const app = new Application();
  await app.init({ preference: 'webgl', background: 0x2a2218, resizeTo: stage, antialias: true, resolution: window.devicePixelRatio || 1, autoDensity: true });
  stage.appendChild(app.canvas);

  const params = new URLSearchParams(location.search);
  const seed = Number(params.get('seed')) || Math.floor(Math.random() * 1e9);
  const bots = params.has('bots') ? Number(params.get('bots')) : undefined;
  const auto = params.get('auto') as Personality | null;
  const spectate = params.get('spectate') === '1';
  const host = new LocalHost(seed, Number.isFinite(bots) ? bots : undefined, auto && PERSONALITIES.includes(auto) ? auto : null, spectate);
  const info = await host.init();
  if (import.meta.env.DEV) (window as unknown as { __host: LocalHost }).__host = host; // tests manuels
  const game = new GameClient(app, host, info.terrain, info.playerId, info.seed, { setSpeed: (s) => (host.speed = s) }, { debugLabels: params.get('debug') === '1', spectate });
  if (import.meta.env.DEV) (window as unknown as { __game: GameClient }).__game = game; // captures d'écran
}

main();
