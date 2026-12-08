// Écran d'accueil : une seule page, les réglages de la partie et un aperçu de la carte.
import { CONFIG, MAP_NAMES, MAP_TYPES, generateTerrain, resolveMapType, scaleWorld, worldSizeFor, type Difficulty, type MapType } from '@tdr/shared';
import { renderTerrain } from '../render/terrainImage';
import { PLAYERS, clampPlayers, lastGame, randomSeed, saveSettings, type GameSettings } from '../settings';

const MAP_DESC: Record<MapType | 'random', string> = {
  random: 'Un type tiré au hasard (affiché sous l’aperçu).',
  continent: 'Une grande terre, quelques lacs et rivières.',
  archipel: 'Des îles reliées par des gués et des passages étroits.',
  fleuve: 'Un fleuve majeur coupe la carte : peu de gués, rives très fertiles.',
  montagnes: 'Beaucoup de reliefs et de cols : des chemins obligés.',
  plaines: 'Peu d’obstacles : la guerre ouverte.',
};
const DIFF: [Difficulty, string, string][] = [
  ['easy', 'Facile', 'Bots lents à se décider, prudents, attaques plus tardives.'],
  ['normal', 'Normal', 'Les bots des parties de contrôle.'],
  ['hard', 'Difficile', 'Bots précis et agressifs, attaques plus tôt.'],
];

const seg = (name: string, items: [string, string, string?][], value: string) =>
  `<div class="seg" data-seg="${name}">${items.map(([v, label, title]) => `<button type="button" data-v="${v}" class="${v === value ? 'on' : ''}" ${title ? `title="${title}"` : ''}>${label}</button>`).join('')}</div>`;

/** Affiche le menu ; `onStart` reçoit les réglages choisis (déjà mémorisés). */
export function showMenu(initial: GameSettings, onStart: (s: GameSettings) => void) {
  const s: GameSettings = { ...initial };
  const root = document.createElement('div');
  root.id = 'menu';
  document.body.appendChild(root);
  const last = lastGame();
  root.innerHTML = `
    <div class="menu-card">
      <h1>Châteaux</h1>
      <div class="sub">Bâtissez, conquérez, négociez : le dernier royaume debout l’emporte.</div>
      <div class="menu-body">
        <div class="menu-form">
          <label class="f"><span>Nom</span><input id="m-name" maxlength="18" value=""></label>
          <label class="f"><span>Joueurs</span><input id="m-players" type="range" min="${PLAYERS.min}" max="${PLAYERS.max}" step="1"><b id="m-players-out"></b></label>
          <div class="f"><span>Bots</span>${seg('difficulty', DIFF.map(([v, l, t]) => [v, l, t]), s.difficulty)}</div>
          <div class="f top"><span>Carte</span><div>${seg('map', [['random', 'Aléatoire'], ...MAP_TYPES.map((t) => [t, MAP_NAMES[t]] as [string, string])], s.map)}<div class="hint" id="m-map-desc"></div></div></div>
          <div class="f top"><span>Graine</span><div><div class="row"><input id="m-seed" inputmode="numeric" placeholder="Aléatoire"><button type="button" id="m-new">Nouvelle carte</button></div>
            ${last ? `<div class="hint">Dernière partie : graine <b>${last.seed}</b> (${MAP_NAMES[last.map] ?? last.map}) · <a id="m-last">rejouer cette carte</a></div>` : ''}</div></div>
          <div class="f"><span>Mode</span>${seg('mode', [['play', 'Jouer'], ['watch', 'Regarder', 'Spectateur : rien que des bots, toute la carte visible']], s.mode)}</div>
          <details id="m-more"><summary>Plus d’options</summary>
            <div class="f"><span>Vitesse</span>${seg('speed', [['1', '×1'], ['2', '×2'], ['4', '×4']], String(s.speed))}</div>
            <label class="chk"><input type="checkbox" id="m-fps"> Afficher le compteur d’images/s</label>
            <label class="chk"><input type="checkbox" id="m-onb"> Afficher le bandeau « Premiers pas »</label>
          </details>
        </div>
        <div class="menu-preview">
          <div class="pv"><canvas id="m-canvas" width="260" height="260"></canvas><div class="pv-wait hidden" id="m-wait">…</div></div>
          <div class="pv-cap" id="m-cap"></div>
        </div>
      </div>
      <button id="m-start" class="start">Lancer la partie</button>
    </div>`;
  const $ = <T extends HTMLElement>(id: string) => root.querySelector<T>('#' + id)!;
  const name = $<HTMLInputElement>('m-name'), players = $<HTMLInputElement>('m-players'), seedIn = $<HTMLInputElement>('m-seed');
  name.value = s.name;
  players.value = String(s.players);
  if (s.seedMode === 'fixed') seedIn.value = String(s.seed);
  $<HTMLInputElement>('m-fps').checked = s.fps;
  $<HTMLInputElement>('m-onb').checked = s.onboarding;

  let timer = 0, drawn = '';
  const refresh = () => {
    $('m-players-out').textContent = `${s.players} · carte ${worldSizeFor(s.players)} u`;
    $('m-map-desc').textContent = MAP_DESC[s.map];
    $<HTMLButtonElement>('m-start').textContent = s.mode === 'watch' ? 'Regarder la partie' : 'Lancer la partie';
    const type = resolveMapType(s.map, s.seed);
    $('m-cap').innerHTML = `${MAP_NAMES[type]}${s.map === 'random' ? ' <span class="muted">(tiré au hasard)</span>' : ''} · graine <b>${s.seed}</b><br><span class="muted">${s.players} joueurs${s.mode === 'play' ? ' dont vous' : ''}, carte ${worldSizeFor(s.players)} × ${worldSizeFor(s.players)}</span>`;
    // aperçu : régénéré un peu après le dernier changement (graine, type, taille)
    const key = `${s.seed}|${type}|${worldSizeFor(s.players)}`;
    if (key === drawn) return;
    $('m-wait').classList.remove('hidden');
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      drawn = key;
      const keep = { size: CONFIG.world.size, camps: CONFIG.neutrals.camps, sites: CONFIG.neutrals.sites };
      scaleWorld(s.players);
      const t = generateTerrain(s.seed, type);
      Object.assign(CONFIG.world, { size: keep.size }); Object.assign(CONFIG.neutrals, { camps: keep.camps, sites: keep.sites });
      const img = renderTerrain(t, 260, 160);
      const ctx = $<HTMLCanvasElement>('m-canvas').getContext('2d')!;
      ctx.drawImage(img, 0, 0, 260, 260);
      $('m-wait').classList.add('hidden');
    }, 180);
  };

  name.oninput = () => { s.name = name.value.trim() || 'Seigneur'; };
  players.oninput = () => { s.players = clampPlayers(Number(players.value)); refresh(); };
  seedIn.oninput = () => {
    const v = seedIn.value.trim();
    if (v === '') { s.seedMode = 'random'; } else if (/^\d+$/.test(v)) { s.seedMode = 'fixed'; s.seed = Number(v); }
    refresh();
  };
  $('m-new').onclick = () => { s.seedMode = 'random'; s.seed = randomSeed(); seedIn.value = ''; refresh(); };
  root.querySelector<HTMLElement>('#m-last')?.addEventListener('click', () => {
    if (!last) return;
    s.seedMode = 'fixed'; s.seed = last.seed; s.map = last.map; seedIn.value = String(last.seed);
    root.querySelectorAll<HTMLButtonElement>('[data-seg="map"] button').forEach((b) => b.classList.toggle('on', b.dataset.v === last.map));
    refresh();
  });
  root.querySelectorAll<HTMLElement>('.seg').forEach((g) => g.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!b) return;
    g.querySelectorAll('button').forEach((o) => o.classList.toggle('on', o === b));
    const v = b.dataset.v!;
    if (g.dataset.seg === 'difficulty') s.difficulty = v as Difficulty;
    else if (g.dataset.seg === 'map') s.map = v as MapType | 'random';
    else if (g.dataset.seg === 'mode') s.mode = v as 'play' | 'watch';
    else if (g.dataset.seg === 'speed') s.speed = Number(v);
    refresh();
  }));
  $<HTMLInputElement>('m-fps').onchange = (e) => { s.fps = (e.target as HTMLInputElement).checked; };
  $<HTMLInputElement>('m-onb').onchange = (e) => { s.onboarding = (e.target as HTMLInputElement).checked; };
  const start = () => {
    clearTimeout(timer);
    saveSettings(s);
    root.remove();
    onStart(s);
  };
  $('m-start').onclick = start;
  root.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.target as HTMLElement).tagName !== 'BUTTON') start(); });
  refresh();
  name.focus();
  name.select();
}
