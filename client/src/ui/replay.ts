// L'accéléré de fin de partie (refonte, étape 5) : la carte de toute la partie en `lieux.replay.seconds` s environ, à
// partir des images notées par la simulation (`ReplayRecorder`) : terres de chaque royaume, lieux et leur maître, temps
// de jeu et royaumes encore debout. Bouton « Revoir » pour la rejouer, « Fermer » pour revenir.
import { CONFIG, type Replay, type Terrain } from '@tdr/shared';
import { blasonSvg } from '../render/blason';
import { renderTerrain } from '../render/terrainImage';
import { formatTime, hex } from './dom';

const PX = 640;
const NEUTRAL_COLOR = '#8c8070';
const INK = '#3b2d20';

export function showReplay(replay: Replay, terrain: Terrain, onClose: () => void = () => {}) {
  if (!replay.frames.length) return;
  const root = document.createElement('div');
  root.id = 'replay';
  const winner = replay.players[replay.winner];
  root.innerHTML = `<div class="card">
    <h2>L’accéléré de la partie</h2>
    <div class="rp-head"><span class="rp-time"></span><span class="rp-alive muted"></span></div>
    <canvas width="${PX}" height="${PX}"></canvas>
    <div class="rp-bar"><i></i></div>
    ${winner ? `<div class="muted">${blasonSvg(winner.color, winner.pattern, 14)}<b>${winner.name}</b> reste seul debout.</div>` : ''}
    <div class="end-actions"><button class="rp-again">Revoir</button> <button class="rp-close">Fermer</button></div>
  </div>`;
  document.body.appendChild(root);
  const canvas = root.querySelector('canvas')!, g = canvas.getContext('2d')!;
  const bg = renderTerrain(terrain, PX);
  const k = PX / replay.size;
  const colors = replay.players.map((p) => hex(p.color));
  // terres d'une image : une petite toile m × m étirée (lissée par le navigateur)
  const land = document.createElement('canvas');
  land.width = land.height = replay.m;
  const lg = land.getContext('2d')!;
  const rgb = replay.players.map((p) => [(p.color >> 16) & 255, (p.color >> 8) & 255, p.color & 255]);

  const draw = (i: number) => {
    const f = replay.frames[i];
    g.drawImage(bg, 0, 0, PX, PX);
    const im = lg.createImageData(replay.m, replay.m);
    for (let c = 0; c < f.cells.length; c++) {
      const o = f.cells[c];
      if (o < 0) continue;
      const [r, gg, b] = rgb[o];
      im.data[c * 4] = r; im.data[c * 4 + 1] = gg; im.data[c * 4 + 2] = b; im.data[c * 4 + 3] = 130;
    }
    lg.putImageData(im, 0, 0);
    g.imageSmoothingEnabled = true;
    g.drawImage(land, 0, 0, replay.m * replay.cell * k, replay.m * replay.cell * k);
    for (let l = 0; l < replay.lieux.length; l++) {
      const o = f.owners[l];
      if (o === -2) continue;
      const L = replay.lieux[l], x = L.x * k, y = L.y * k;
      const r = L.kind === 'castle' ? 5.5 : L.kind === 'ville' ? 4 : L.kind === 'fortin' ? 3 : 3.2;
      g.beginPath();
      if (L.kind === 'castle' || L.kind === 'fortin') g.rect(x - r, y - r, r * 2, r * 2); else g.arc(x, y, r, 0, Math.PI * 2);
      g.fillStyle = o < 0 ? NEUTRAL_COLOR : colors[o];
      g.fill();
      g.lineWidth = 1.2;
      g.strokeStyle = INK;
      g.stroke();
    }
    root.querySelector('.rp-time')!.textContent = formatTime(f.t * CONFIG.tickRate, CONFIG.tickRate);
    root.querySelector('.rp-alive')!.textContent = ` · ${f.alive} royaume${f.alive > 1 ? 's' : ''} debout`;
    root.querySelector<HTMLElement>('.rp-bar i')!.style.width = `${(100 * (i + 1)) / replay.frames.length}%`;
  };

  let raf = 0, start = 0;
  const duration = CONFIG.lieux.replay.seconds * 1000;
  const tick = (now: number) => {
    if (!start) start = now;
    const p = Math.min(1, (now - start) / duration);
    draw(Math.min(replay.frames.length - 1, Math.floor(p * replay.frames.length)));
    if (p < 1) raf = requestAnimationFrame(tick);
  };
  const play = () => { cancelAnimationFrame(raf); start = 0; raf = requestAnimationFrame(tick); };
  root.querySelector<HTMLButtonElement>('.rp-again')!.onclick = play;
  root.querySelector<HTMLButtonElement>('.rp-close')!.onclick = () => { cancelAnimationFrame(raf); root.remove(); onClose(); };
  play();
}
