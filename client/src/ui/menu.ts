// Écran d'accueil : une seule page, les réglages de la partie et un aperçu de la carte.
import { CONFIG, MAP_NAMES, MAP_TYPES, TOWN_DEFS, TOWN_KINDS, townSites, densityLabel, landNearest, generateTerrain, meanNearest, minWorldSize, resolveMapType, scaleWorld, startSpots, worldSizeFor, type Difficulty, type MapType } from '@tdr/shared';
import { renderTerrain } from '../render/terrainImage';
import { PLAYERS, clampPlayers, lastGame, randomSeed, saveSettings, sizeName, type GameSettings } from '../settings';

/** Taille effective : celle choisie (au moins la plus petite où tous les châteaux tiennent), sinon l'équilibrée. */
export function effectiveSize(s: GameSettings, type: MapType): number {
  if (s.size === null) return worldSizeFor(s.players, type);
  return Math.max(minWorldSize(s.players, type), Math.min(CONFIG.mapSize.max, s.size));
}

const TOWN_COLORS: Record<string, string> = { bourg: '#c8bca8', fertile: '#8fd06a', passage: '#b07a48', riche: '#f2c84a' };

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
          <div class="f"><span>Taille</span><div class="row"><input id="m-size" type="range" min="${CONFIG.mapSize.min}" max="${CONFIG.mapSize.max}" step="100"><b id="m-size-out"></b><button type="button" id="m-balance" title="Ajuster la taille de la carte au nombre de joueurs (densité équilibrée)">Équilibrer</button></div></div>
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
          <div class="density" id="m-density" title="Distance moyenne entre chaque château et son plus proche voisin"><div class="dbar"><span>Serré</span><span>Équilibré</span><span>Espacé</span><i id="m-dmark"></i></div><div id="m-dtext"></div></div>
        </div>
      </div>
      <button id="m-start" class="start">Lancer la partie</button>
    </div>`;
  const $ = <T extends HTMLElement>(id: string) => root.querySelector<T>('#' + id)!;
  const name = $<HTMLInputElement>('m-name'), players = $<HTMLInputElement>('m-players'), seedIn = $<HTMLInputElement>('m-seed'), sizeIn = $<HTMLInputElement>('m-size');
  name.value = s.name;
  players.value = String(s.players);
  if (s.seedMode === 'fixed') seedIn.value = String(s.seed);
  $<HTMLInputElement>('m-fps').checked = s.fps;
  $<HTMLInputElement>('m-onb').checked = s.onboarding;

  let timer = 0, drawn = '';
  const draw = (type: MapType, size: number) => {
    const key = `${s.seed}|${type}|${size}|${s.players}|${s.mode}`;
    if (key === drawn) return;
    drawn = key;
    // même carte et mêmes emplacements que la partie (graine, type, taille, nombre de joueurs)
    const keep = CONFIG.world.size;
    scaleWorld(s.players, type, size);
    const t = generateTerrain(s.seed, type);
    const spots = startSpots(t, s.players, s.seed);
    const towns = townSites(t, spots, s.seed);
    CONFIG.world.size = keep;
    const ctx = $<HTMLCanvasElement>('m-canvas').getContext('2d')!;
    ctx.drawImage(renderTerrain(t, 260, 130), 0, 0, 260, 260);
    const k = 260 / size;
    // villes libres : petits losanges (bourgs gris, fertiles verts, passages bruns, riches dorés)
    for (const w of towns) {
      const r = w.kind === 'riche' ? 3.6 : w.kind === 'bourg' ? 2 : 2.8;
      ctx.beginPath();
      ctx.moveTo(w.x * k, w.y * k - r); ctx.lineTo(w.x * k + r, w.y * k); ctx.lineTo(w.x * k, w.y * k + r); ctx.lineTo(w.x * k - r, w.y * k); ctx.closePath();
      ctx.fillStyle = TOWN_COLORS[w.kind];
      ctx.fill();
      ctx.lineWidth = 0.8; ctx.strokeStyle = '#1c160f'; ctx.stroke();
    }
    spots.forEach((p, i) => {
      const mine = i === 0 && s.mode === 'play';
      ctx.beginPath();
      ctx.arc(p.x * k, p.y * k, mine ? 6 : 3.6, 0, Math.PI * 2);
      ctx.fillStyle = mine ? '#3b82f6' : `hsl(${(i * 47) % 360} 70% 45%)`;
      ctx.fill();
      ctx.lineWidth = mine ? 2.5 : 1;
      ctx.strokeStyle = mine ? '#fff' : '#1c160f';
      ctx.stroke();
    });
    // densité : distance moyenne au plus proche voisin, placée sur l'échelle Serré / Équilibré / Espacé
    const nn = meanNearest(spots), D = CONFIG.mapSize.density;
    const pos = Math.max(0, Math.min(1, (landNearest(nn, type) - (D.tight - 120)) / (D.loose + 120 - (D.tight - 120))));
    $('m-dmark').style.left = `${(pos * 100).toFixed(1)}%`;
    const placed = spots.length < s.players ? ` · <b class="warn">${spots.length}/${s.players} châteaux placés</b>` : '';
    const count = (kind: string) => towns.filter((w) => w.kind === kind).length;
    $('m-dtext').innerHTML = `Distance moyenne entre voisins : <b>${Math.round(nn)} u</b> · <b>${densityLabel(nn, type)}</b>${placed}`
      + `<br>Villes libres : <b>${towns.length}</b> <span class="muted">(${TOWN_KINDS.map((kd) => `<i class="tdot" style="background:${TOWN_COLORS[kd]}"></i>${count(kd)} ${TOWN_DEFS[kd].name.toLowerCase()}${count(kd) > 1 && kd === 'bourg' ? 's' : ''}`).join(' · ')})</span>`;
    $('m-wait').classList.add('hidden');
  };
  const refresh = () => {
    const type = resolveMapType(s.map, s.seed);
    const size = effectiveSize(s, type);
    // échelle fixe (Petite → Très grande) ; sous le minimum pour ce nombre de joueurs, le curseur revient au minimum
    if (document.activeElement !== sizeIn || Number(sizeIn.value) < size) sizeIn.value = String(size);
    $('m-players-out').textContent = `${s.players}`;
    $('m-size-out').textContent = `${sizeName(size)} · ${size} u${s.size === null ? ' (équilibrée)' : ''}`;
    $<HTMLButtonElement>('m-balance').disabled = s.size === null;
    $('m-map-desc').textContent = MAP_DESC[s.map];
    $<HTMLButtonElement>('m-start').textContent = s.mode === 'watch' ? 'Regarder la partie' : 'Lancer la partie';
    $('m-cap').innerHTML = `${MAP_NAMES[type]}${s.map === 'random' ? ' <span class="muted">(tiré au hasard)</span>' : ''} · graine <b>${s.seed}</b><br><span class="muted">${s.players} joueurs${s.mode === 'play' ? ' dont vous (point bleu cerclé)' : ''}, carte ${size} × ${size}</span>`;
    // aperçu en direct : redessiné pendant qu'on bouge un curseur (calcul de quelques dizaines de ms)
    $('m-wait').classList.remove('hidden');
    clearTimeout(timer);
    timer = window.setTimeout(() => draw(type, size), 40);
  };

  name.oninput = () => { s.name = name.value.trim() || 'Seigneur'; };
  players.oninput = () => { s.players = clampPlayers(Number(players.value)); refresh(); };
  sizeIn.oninput = () => { s.size = Number(sizeIn.value); refresh(); };
  $('m-balance').onclick = () => { s.size = null; refresh(); };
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
    if (s.size !== null) s.size = effectiveSize(s, resolveMapType(s.map, s.seed));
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
