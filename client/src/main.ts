import { Application } from 'pixi.js';
import { GameClient } from './game';
import { LocalHost } from './net/localHost';

async function main() {
  const stage = document.getElementById('stage')!;
  const app = new Application();
  await app.init({ background: 0x0d1020, resizeTo: stage, antialias: true, resolution: window.devicePixelRatio || 1, autoDensity: true });
  stage.appendChild(app.canvas);

  const params = new URLSearchParams(location.search);
  const seed = Number(params.get('seed')) || Math.floor(Math.random() * 1e9);
  const host = new LocalHost(seed);
  const info = await host.init();
  new GameClient(app, host, info.terrain, info.playerId, info.seed, { setSpeed: (s) => (host.speed = s) });
}

main();
