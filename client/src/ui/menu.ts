// Écran d'accueil : une seule page, les réglages de la partie et un aperçu de la carte.
import { CONFIG, MAP_NAMES, MAP_TYPES, densityLabel, landNearest, generateTerrain, meanNearest, minWorldSize, placementLayout, resolveMapType, scaleWorld, worldSizeFor, type Difficulty, type MapType } from '@tdr/shared';
import { renderTerrain } from '../render/terrainImage';
import { PLAYERS, clampPlayers, lastGame, loadCustom, randomSeed, saveSettings, sizeName, type GameSettings } from '../settings';
import { showCustomScreen } from './custom';

/** Taille effective : celle choisie (au moins la plus petite où tous les châteaux tiennent), sinon l'équilibrée. */
export function effectiveSize(s: GameSettings, type: MapType): number {
  if (s.size === null) return worldSizeFor(s.players, type);
  return Math.max(minWorldSize(s.players, type), Math.min(CONFIG.mapSize.max, s.size));
}

const LIEU_COLORS: Record<string, string> = { village: '#c8bca8', bourg: '#b07a48', ville: '#f2c84a' };
const LIEU_KINDS = ['village', 'bourg', 'ville'] as const;

const MAP_DESC: Record<MapType | 'random', string> = {
  random: 'Un type tiré au hasard (affiché sous l’aperçu).',
  continent: 'Une grande terre, quelques lacs et rivières.',
  archipel: 'Des îles reliées par des gués et des passages étroits.',
  fleuve: 'Un fleuve majeur coupe la carte : peu de gués, rives très fertiles.',
  montagnes: 'Beaucoup de reliefs et de cols : des chemins obligés.',
  plaines: 'Peu d’obstacles : la guerre ouverte.',
};
const DIFF: [Difficulty, string, string][] = [
  ['easy', 'Facile', 'Seigneurs rivaux lents à se décider, prudents, sans engin de siège ni trahison.'],
  ['normal', 'Normal', 'Les rivaux des parties de référence.'],
  ['hard', 'Difficile', 'Rivaux précis et agressifs, plus prompts à trahir.'],
];

const seg = (name: string, items: [string, string, string?][], value: string) =>
  `<div class="seg" data-seg="${name}">${items.map(([v, label, title]) => `<button type="button" data-v="${v}" class="${v === value ? 'on' : ''}" ${title ? `title="${title}"` : ''}>${label}</button>`).join('')}</div>`;

/** Affiche le menu ; `onStart` reçoit les réglages choisis (déjà mémorisés). */
export function showMenu(initial: GameSettings, onStart: (s: GameSettings) => void) {
  console.info(`Châteaux ${__BUILD__} — fenêtre ${window.innerWidth} × ${window.innerHeight} px CSS, devicePixelRatio ${window.devicePixelRatio}`);
  const s: GameSettings = { ...initial };
  const root = document.createElement('div');
  root.id = 'menu';
  document.body.appendChild(root);
  const last = lastGame();
  root.innerHTML = `
    <div class="menu-card">
      <h1>Châteaux</h1>
      <div class="build" title="Branche · commit · construite le (heure UTC) ; fenêtre en pixels CSS et devicePixelRatio. Le commit doit être le dernier poussé.">${__BUILD__} · ${window.innerWidth} × ${window.innerHeight} @${window.devicePixelRatio}</div>
      <div class="sub">Prenez des villes, fortifiez vos châteaux, faites et défaites des alliances : le dernier royaume debout l’emporte.</div>
      <div class="menu-body">
        <div class="menu-form">
          <label class="f"><span>Nom</span><input id="m-name" maxlength="18" value=""></label>
          <label class="f"><span>Seigneurs</span><input id="m-players" type="range" min="${PLAYERS.min}" max="${PLAYERS.max}" step="1"><b id="m-players-out"></b></label>
          <div class="f"><span>Taille</span><div class="row"><input id="m-size" type="range" min="${CONFIG.mapSize.min}" max="${CONFIG.mapSize.max}" step="100"><b id="m-size-out"></b><button type="button" id="m-balance" title="Ajuster la taille de la carte au nombre de seigneurs (densité équilibrée)">Équilibrer</button></div></div>
          <div class="f"><span>Rivaux</span>${seg('difficulty', DIFF.map(([v, l, t]) => [v, l, t]), s.difficulty)}</div>
          <div class="f top"><span>Carte</span><div>${seg('map', [['random', 'Aléatoire'], ...MAP_TYPES.map((t) => [t, MAP_NAMES[t]] as [string, string])], s.map)}<div class="hint" id="m-map-desc"></div></div></div>
          <div class="f top"><span>Graine</span><div><div class="row"><input id="m-seed" inputmode="numeric" placeholder="Aléatoire"><button type="button" id="m-new">Nouvelle carte</button></div>
            ${last ? `<div class="hint">Dernière partie : graine <b>${last.seed}</b> (${MAP_NAMES[last.map] ?? last.map}) · <a id="m-last">rejouer cette carte</a></div>` : ''}</div></div>
          <div class="f"><span>Mode</span>${seg('mode', [['play', 'Jouer'], ['watch', 'Regarder', 'Spectateur : les seigneurs rivaux entre eux, toute la carte visible']], s.mode)}</div>
          <details id="m-more"><summary>Plus d’options</summary>
            <div class="f"><span>Vitesse</span>${seg('speed', [['1', '×1'], ['2', '×2'], ['4', '×4']], String(s.speed))}</div>
            <label class="chk"><input type="checkbox" id="m-fps"> Afficher le compteur d’images/s</label>
            <label class="chk"><input type="checkbox" id="m-onb"> Montrer les premiers lieux à prendre</label>
          </details>
        </div>
        <div class="menu-preview">
          <div class="pv"><canvas id="m-canvas" width="260" height="260"></canvas><div class="pv-wait hidden" id="m-wait">…</div></div>
          <div class="pv-cap" id="m-cap"></div>
          <div class="density" id="m-density" title="Distance moyenne entre chaque château et son plus proche voisin"><div class="dbar"><span>Serré</span><span>Équilibré</span><span>Espacé</span><i id="m-dmark"></i></div><div id="m-dtext"></div></div>
        </div>
      </div>
      <button id="m-start" class="start">Lancer la partie</button>
      <div class="custom-line"><button id="m-custom" title="Bac à sable : changer les règles, les lieux, les bots pour une partie, et l’observer">⚙ Partie personnalisée…</button> <span class="muted" id="m-custom-n"></span></div>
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
    // placement : les emplacements proposés (N + quelques-uns) ; chacun choisit le sien au début de la partie
    const { offered: spots, sites: towns } = placementLayout(t, s.players, s.seed);
    CONFIG.world.size = keep;
    const ctx = $<HTMLCanvasElement>('m-canvas').getContext('2d')!;
    ctx.drawImage(renderTerrain(t, 260, 130), 0, 0, 260, 260);
    const k = 260 / size;
    // lieux neutres : petits losanges (villages gris, bourgs bruns, villes dorées)
    for (const w of towns) {
      const r = w.kind === 'ville' ? 3.6 : w.kind === 'bourg' ? 2.8 : 2;
      ctx.beginPath();
      ctx.moveTo(w.x * k, w.y * k - r); ctx.lineTo(w.x * k + r, w.y * k); ctx.lineTo(w.x * k, w.y * k + r); ctx.lineTo(w.x * k - r, w.y * k); ctx.closePath();
      ctx.fillStyle = LIEU_COLORS[w.kind];
      ctx.fill();
      ctx.lineWidth = 0.8; ctx.strokeStyle = '#1c160f'; ctx.stroke();
    }
    // emplacements à choisir : petits écus vides
    for (const p of spots) {
      const x = p.x * k, y = p.y * k;
      ctx.beginPath();
      ctx.moveTo(x - 4, y - 4.5); ctx.lineTo(x + 4, y - 4.5); ctx.lineTo(x + 4, y + 0.5); ctx.quadraticCurveTo(x + 4, y + 4, x, y + 5.5); ctx.quadraticCurveTo(x - 4, y + 4, x - 4, y + 0.5); ctx.closePath();
      ctx.fillStyle = '#ece0c6';
      ctx.fill();
      ctx.lineWidth = 1.2; ctx.strokeStyle = '#1c160f'; ctx.stroke();
    }
    // densité : distance moyenne au plus proche voisin, placée sur l'échelle Serré / Équilibré / Espacé
    // (sur N emplacements : la densité de la partie, pas celle du choix offert)
    const nn = meanNearest(spots.slice(0, s.players)), D = CONFIG.mapSize.density;
    const pos = Math.max(0, Math.min(1, (landNearest(nn, type) - (D.tight - 120)) / (D.loose + 120 - (D.tight - 120))));
    $('m-dmark').style.left = `${(pos * 100).toFixed(1)}%`;
    const placed = spots.length < s.players ? ` · <b class="warn">${spots.length}/${s.players} châteaux placés</b>` : '';
    const count = (kind: string) => towns.filter((w) => w.kind === kind).length;
    $('m-dtext').innerHTML = `Distance moyenne entre voisins : <b>${Math.round(nn)} u</b> · <b>${densityLabel(nn, type)}</b>${placed}`
      + `<br>Lieux neutres : <b>${towns.length}</b> <span class="muted">(${LIEU_KINDS.map((kd) => `<i class="tdot" style="background:${LIEU_COLORS[kd]}"></i>${count(kd)} ${kd}${count(kd) > 1 ? 's' : ''}`).join(' · ')})</span>`;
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
    $('m-cap').innerHTML = `${MAP_NAMES[type]}${s.map === 'random' ? ' <span class="muted">(tiré au hasard)</span>' : ''} · graine <b>${s.seed}</b><br><span class="muted">${s.players} seigneurs${s.mode === 'play' ? ' dont vous (point bleu cerclé)' : ''}, carte ${size} × ${size}</span>`;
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
  // Partie personnalisée : ses réglages viennent s'ajouter à ceux du menu (carte, graine, rivaux), qu'un import peut changer
  const customCount = () => {
    const c = loadCustom(), n = Object.keys(c.config).length + (c.placement === false ? 1 : 0) + (c.difficulties?.filter((d) => d && d !== s.difficulty).length ?? 0);
    $('m-custom-n').textContent = n ? `(${n} option${n > 1 ? 's' : ''} changée${n > 1 ? 's' : ''}${c.name ? `, « ${c.name} »` : ''})` : '';
  };
  $('m-custom').onclick = () => {
    clearTimeout(timer);
    root.style.display = 'none';
    showCustomScreen(s, {
      onLaunch: (custom) => {
        if (s.size !== null) s.size = effectiveSize(s, resolveMapType(s.map, s.seed));
        saveSettings(s);
        root.remove();
        onStart({ ...s, custom });
      },
      onClose: () => { root.style.display = ''; sync(); customCount(); refresh(); },
    });
  };
  /** Les champs du menu d'après `s` (après un import de réglages qui change la carte ou les rivaux). */
  const sync = () => {
    players.value = String(s.players);
    seedIn.value = s.seedMode === 'fixed' ? String(s.seed) : '';
    const on: Record<string, string> = { difficulty: s.difficulty, map: s.map, mode: s.mode, speed: String(s.speed) };
    root.querySelectorAll<HTMLElement>('.seg').forEach((g) => g.querySelectorAll<HTMLButtonElement>('button').forEach((b) => b.classList.toggle('on', b.dataset.v === on[g.dataset.seg!])));
  };
  customCount();
  root.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.target as HTMLElement).tagName !== 'BUTTON') start(); });
  refresh();
  name.focus();
  name.select();
}
