// Écran « Partie personnalisée » (bac à sable), ouvert depuis le menu : des onglets de réglages avancés, chacun une clé
// de CONFIG pour cette partie seulement (catalogue `CUSTOM_OPTIONS` de shared), plus la difficulté de chaque rival, le
// placement imposé et l'observation en partie. Préréglages enregistrés, export et import en texte, lien.
import {
  CUSTOM_OPTIONS, CUSTOM_TABS, DIFFICULTIES, DIFFICULTY_NAMES, MAP_NAMES, botSpecs, cleanCustom, cleanValue, customChanges, customFromJson,
  customToJson, customToUrl, defaultValue, mapOverride, resolveMapType, sameValue,
  type CustomChange, type CustomOption, type CustomSettings, type CustomTab, type CustomValue, type Difficulty,
} from '@tdr/shared';
import { NORMAL_PRESET, applyGame, gameOf, loadCustom, loadPresets, saveCustom, savePresets, type GameSettings } from '../settings';

/** Ce que la partie en cours sait de ses réglages personnalisés : bandeau, écran de fin, observation. */
export interface CustomInfo { settings: CustomSettings; changes: CustomChange[]; link: string }

/** Observation en partie (client seulement, sans effet sur la partie). */
export interface ObserveOption { key: string; label: string; tip: string; def: boolean }
export const OBSERVE_OPTIONS: ObserveOption[] = [
  { key: 'reveal', label: 'Vision totale', tip: 'Toute la carte visible, colonnes comprises, même en jouant.', def: false },
  { key: 'exact', label: 'Garnisons exactes', tip: 'La garnison de chaque lieu, même hors de vue.', def: false },
  { key: 'influence', label: 'Calque : influence des lieux', tip: 'Un cercle autour de chaque lieu d’un royaume, au rayon de son influence (le terrain la freine ensuite).', def: false },
  { key: 'reach', label: 'Calque : portée des bots', tip: 'Un lavis autour des lieux du bot dont la fiche est ouverte (clic sur son nom), à la portée de ses attaques.', def: false },
  { key: 'targets', label: 'Calque : cibles et décisions des bots', tip: 'Le trait de chaque colonne de bot vers sa cible, et le royaume que chaque bot vise.', def: false },
  { key: 'gather', label: 'Calque : rassemblements', tip: 'Le lieu où un bot rassemble ses hommes et le château qu’il vise.', def: false },
  { key: 'rally', label: 'Calque : villages sur le point de passer', tip: 'Partout sur la carte, les villages qui vont suivre un autre seigneur, et dans combien de temps.', def: false },
  { key: 'stats', label: 'Panneau Stats ouvert au départ', tip: 'Le tableau de chaque royaume en direct (touche K pour l’ouvrir ou le fermer).', def: false },
  { key: 'speeds', label: 'Vitesses ×8, ×16 et pause', tip: 'Des vitesses de spectateur en plus, et la pause (touche Pause ou ×0).', def: true },
  { key: 'labels', label: 'Étiquettes des bots', tip: 'Au-dessus du château de chaque bot : sa difficulté et le royaume qu’il vise.', def: false },
];
export const observeOn = (c: CustomSettings | null | undefined, key: string) =>
  (c?.observe?.[key] as boolean | undefined) ?? OBSERVE_OPTIONS.find((o) => o.key === key)?.def ?? false;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmt = (v: CustomValue, o?: CustomOption): string => {
  if (typeof v === 'boolean') return v ? 'oui' : 'non';
  if (Array.isArray(v)) return v.length ? v.map((x) => o?.choices?.find((c) => c.value === x)?.label ?? x).join(', ') : 'aucune';
  if (typeof v === 'string') return o?.choices?.find((c) => c.value === v)?.label ?? v;
  return `${String(Number(v.toFixed(4))).replace('.', ',')}${o?.unit ? ` ${o.unit}` : ''}`;
};

/** Ouvre l'écran. `s` : réglages du menu (carte, graine, rivaux), changés par un import ; `onLaunch` lance la partie. */
export function showCustomScreen(s: GameSettings, cb: { onLaunch: (c: CustomSettings) => void; onClose: () => void }) {
  let work: CustomSettings = loadCustom();
  let presets = loadPresets();
  let tab: CustomTab = 'carte';
  const subSel: Record<string, string> = {};
  const root = document.createElement('div');
  root.id = 'custom';
  document.body.appendChild(root);

  const save = () => { saveCustom(work); };
  const value = (o: CustomOption): CustomValue => (work.config[o.key] ?? defaultValue(o.key)) as CustomValue;
  const rivals = () => Math.max(1, s.players - (s.mode === 'play' ? 1 : 0));
  const mapType = () => resolveMapType(s.map, s.seed);
  const changes = () => customChanges(work, s.difficulty);
  const tabCount = (t: CustomTab) => {
    let k = CUSTOM_OPTIONS.filter((o) => o.tab === t && work.config[o.key] !== undefined).length;
    if (t === 'depart' && work.placement === false) k++;
    if (t === 'bots') k += (work.difficulties ?? []).slice(0, rivals()).filter((d) => d && d !== s.difficulty).length;
    if (t === 'observation') k += OBSERVE_OPTIONS.filter((o) => observeOn(work, o.key) !== o.def).length;
    return k;
  };

  function set(o: CustomOption, v: unknown) {
    const x = cleanValue(o, v);
    if (x === undefined) return;
    if (sameValue(x, defaultValue(o.key))) delete work.config[o.key];
    else work.config[o.key] = x;
    save();
  }

  // ---------------------------------------------------------------- squelette
  root.innerHTML = `
    <div class="custom-card">
      <div class="c-head">
        <h2>Partie personnalisée</h2>
        <div class="c-presets">
          <select id="c-preset" title="Préréglages enregistrés : « Normal » redonne la partie normale"></select>
          <input id="c-name" maxlength="40" placeholder="Nom du préréglage">
          <button id="c-save" title="Enregistrer ces réglages sous ce nom (sans la carte ni la graine)">Enregistrer</button>
          <button id="c-del" title="Supprimer ce préréglage">Supprimer</button>
          <button id="c-share" title="Copier ou coller les réglages en texte, copier un lien qui relance exactement cette partie">Exporter / importer</button>
        </div>
      </div>
      <div class="c-sub" id="c-game"></div>
      <div class="c-tabs" id="c-tabs"></div>
      <div class="c-body" id="c-body"></div>
      <div class="c-foot">
        <span id="c-count" class="muted"></span>
        <button id="c-reset-tab">Réinitialiser l’onglet</button>
        <button id="c-reset-all">Tout réinitialiser</button>
        <span class="spacer"></span>
        <button id="c-back">Retour au menu</button>
        <button id="c-launch" class="start">Lancer la partie personnalisée</button>
      </div>
    </div>
    <div class="c-modal hidden" id="c-modal"></div>`;
  const $ = <T extends HTMLElement>(id: string) => root.querySelector<T>('#' + id)!;

  function renderPresets(selected = work.name ?? NORMAL_PRESET) {
    const names = [NORMAL_PRESET, ...Object.keys(presets).sort((a, b) => a.localeCompare(b))];
    $<HTMLSelectElement>('c-preset').innerHTML = names.map((n) => `<option ${n === selected ? 'selected' : ''}>${esc(n)}</option>`)
      .join('') + (names.includes(selected) ? '' : `<option selected disabled>${esc(selected)} (non enregistré)</option>`);
    const free = () => { for (let k = 1; ; k++) if (!presets[`Mes réglages ${k}`]) return `Mes réglages ${k}`; };
    $<HTMLInputElement>('c-name').value = selected !== NORMAL_PRESET ? selected : free();
    $<HTMLButtonElement>('c-del').disabled = !presets[selected];
  }

  function renderHeader() {
    const t = mapType();
    $('c-game').innerHTML = `Partie : <b>${MAP_NAMES[t]}</b>${s.map === 'random' ? ' (tirée au hasard)' : ''} · graine <b>${s.seed}</b> · <b>${s.players}</b> seigneurs`
      + ` (${rivals()} rival${rivals() > 1 ? 'aux' : ''}, ${DIFFICULTY_NAMES[s.difficulty]}) · taille ${s.size === null ? 'équilibrée' : `${s.size} u`}`
      + `${s.mode === 'watch' ? ' · spectateur' : ''} <span class="muted">— réglées dans le menu ; chaque option ci-dessous vaut pour cette partie seulement.</span>`;
    const n = changes().length;
    $('c-count').textContent = n ? `${n} option${n > 1 ? 's' : ''} changée${n > 1 ? 's' : ''}` : 'Aucune option changée : la partie normale';
    $('c-tabs').innerHTML = CUSTOM_TABS.map((x) => {
      const k = tabCount(x.id);
      return `<button data-tab="${x.id}" class="${x.id === tab ? 'on' : ''}">${x.label}${k ? ` <i class="badge">${k}</i>` : ''}</button>`;
    }).join('');
  }

  // ---------------------------------------------------------------- lignes
  function rowHtml(o: CustomOption): string {
    const v = value(o), def = defaultValue(o.key), changed = !sameValue(v, def);
    let ctl = '';
    if (o.kind === 'number') {
      ctl = `<input type="range" min="${o.min}" max="${o.max}" step="${o.step}" value="${v}"><input type="number" min="${o.min}" max="${o.max}" step="${o.step}" value="${v}">${o.unit ? `<span class="unit">${o.unit}</span>` : '<span class="unit"></span>'}`;
    } else if (o.kind === 'bool') {
      ctl = `<label class="sw"><input type="checkbox" ${v ? 'checked' : ''}> ${v ? 'oui' : 'non'}</label>`;
    } else if (o.kind === 'choice') {
      ctl = `<select>${o.choices!.map((c) => `<option value="${c.value}" ${c.value === v ? 'selected' : ''}>${c.label}</option>`).join('')}</select>`;
    } else {
      ctl = `<span class="set">${o.choices!.map((c) => `<label><input type="checkbox" value="${c.value}" ${(v as string[]).includes(c.value) ? 'checked' : ''}> ${c.label}</label>`).join('')}</span>`;
    }
    const notes: string[] = [];
    if (o.simOnly) notes.push('mesures seulement');
    const ov = mapOverride(o.key, mapType());
    if (ov) notes.push(`sur la carte ${MAP_NAMES[mapType()]}, son préréglage la remplace (${fmt(ov.value, o)})`);
    return `<div class="c-row ${changed ? 'changed' : ''} ${o.toggle ? 'toggle' : ''}" data-key="${o.key}" title="${esc(o.tip)}">
      <span class="c-label">${o.label}<i class="tip">?</i></span>
      <span class="c-ctl">${ctl}</span>
      <span class="c-def">défaut ${fmt(def as CustomValue, o)}</span>
      <button class="c-reset" title="Revenir à la valeur par défaut (${esc(fmt(def as CustomValue, o))})" ${changed ? '' : 'disabled'}>↺</button>
      ${notes.length ? `<span class="c-note">${notes.join(' · ')}</span>` : ''}
    </div>`;
  }

  /** Une option change : sa ligne et les compteurs, sans tout redessiner (le curseur garde la main). */
  function refreshRow(row: HTMLElement, o: CustomOption, from?: HTMLElement) {
    const v = value(o), changed = !sameValue(v, defaultValue(o.key));
    row.classList.toggle('changed', changed);
    row.querySelector<HTMLButtonElement>('.c-reset')!.disabled = !changed;
    if (o.kind === 'number') row.querySelectorAll<HTMLInputElement>('input').forEach((i) => { if (i !== from) i.value = String(v); });
    if (o.kind === 'bool') row.querySelector('label.sw')!.lastChild!.textContent = ` ${v ? 'oui' : 'non'}`;
    if (o.toggle) dimGroup(row.closest<HTMLElement>('.c-group')!);
    renderHeader();
  }

  /** Un système coupé : les autres options de son bloc sont grisées (elles n'agissent plus). */
  function dimGroup(g: HTMLElement) {
    const t = g.querySelector<HTMLElement>('.c-row.toggle');
    const off = !!t && !(value(CUSTOM_OPTIONS.find((o) => o.key === t.dataset.key)!) as boolean);
    g.querySelectorAll<HTMLElement>('.c-row:not(.toggle)').forEach((r) => r.classList.toggle('off', off));
  }

  // ---------------------------------------------------------------- onglets
  function renderTab() {
    const body = $('c-body');
    const groups: string[] = [];
    for (const o of CUSTOM_OPTIONS) if (o.tab === tab && !groups.includes(o.group)) groups.push(o.group);
    let html = '';
    if (tab === 'carte') html += `<div class="c-intro">Le type de carte, la graine, la taille et le nombre de seigneurs se règlent dans le menu. Les préréglages de chaque carte remplacent la base pendant la génération.</div>`;
    if (tab === 'bots') html += rivalsHtml();
    if (tab === 'observation') html += observeHtml();
    for (const g of groups) {
      const opts = CUSTOM_OPTIONS.filter((o) => o.tab === tab && o.group === g);
      const subs = [...new Set(opts.map((o) => o.sub).filter((x): x is string => !!x))];
      let shown = opts;
      let subBar = '';
      if (subs.length) {
        const pick = subSel[g] ?? (subs.includes(DIFFICULTY_NAMES[s.difficulty]) ? DIFFICULTY_NAMES[s.difficulty] : subs.includes(MAP_NAMES[mapType()]) ? MAP_NAMES[mapType()] : subs[0]);
        subSel[g] = pick;
        shown = opts.filter((o) => o.sub === pick);
        subBar = `<div class="seg c-subs" data-group="${esc(g)}">${subs.map((x) => {
          const k = opts.filter((o) => o.sub === x && work.config[o.key] !== undefined).length;
          return `<button data-sub="${esc(x)}" class="${x === pick ? 'on' : ''}">${x}${k ? ` <i class="badge">${k}</i>` : ''}</button>`;
        }).join('')}</div>`;
      }
      const extra = tab === 'depart' && g === 'Placement' ? placementHtml() : '';
      html += `<div class="c-group"><h3>${g}</h3>${subBar}${extra}${shown.map(rowHtml).join('')}</div>`;
    }
    body.innerHTML = html;
    body.querySelectorAll<HTMLElement>('.c-group').forEach(dimGroup);
  }

  function placementHtml() {
    const imposed = work.placement === false;
    return `<div class="c-row ${imposed ? 'changed' : ''}" data-special="placement" title="Sans phase de placement : chacun reçoit d’office un emplacement et la partie commence tout de suite.">
      <span class="c-label">Placement imposé<i class="tip">?</i></span>
      <span class="c-ctl"><label class="sw"><input type="checkbox" ${imposed ? 'checked' : ''}> ${imposed ? 'oui' : 'non'}</label></span>
      <span class="c-def">défaut non</span><button class="c-reset" ${imposed ? '' : 'disabled'}>↺</button></div>`;
  }

  function rivalsHtml() {
    const n = rivals(), specs = botSpecs(n, s.seed), d = work.difficulties ?? [];
    const opt = (cur: Difficulty | null) => [`<option value="" ${!cur ? 'selected' : ''}>Celle du menu (${DIFFICULTY_NAMES[s.difficulty]})</option>`,
      ...DIFFICULTIES.map((x) => `<option value="${x}" ${cur === x ? 'selected' : ''}>${DIFFICULTY_NAMES[x]}</option>`)].join('');
    return `<div class="c-group" data-special="rivals"><h3>Difficulté de chaque rival</h3>
      <div class="c-row" title="Donne la même difficulté à tous les rivaux."><span class="c-label">Tous</span><span class="c-ctl"><select data-all>${opt(null)}</select></span><span class="c-def"></span></div>
      ${specs.map((sp, i) => `<div class="c-row ${d[i] && d[i] !== s.difficulty ? 'changed' : ''}" title="Difficulté de ce rival : ses limites (portée, supériorité exigée…) et sa vitesse de réaction.">
        <span class="c-label">Rival ${i + 1} · ${esc(sp.name)}</span><span class="c-ctl"><select data-rival="${i}">${opt(d[i] ?? null)}</select></span><span class="c-def">défaut : celle du menu</span></div>`).join('')}
      <div class="c-intro">Les bots n’ont pas de personnalité dans le jeu actuel : seuls leur difficulté et les réglages ci-dessous les distinguent.</div></div>`;
  }

  function observeHtml() {
    return `<div class="c-group" data-special="observe"><h3>En partie</h3>${OBSERVE_OPTIONS.map((o) => {
      const v = observeOn(work, o.key);
      return `<div class="c-row ${v !== o.def ? 'changed' : ''}" data-observe="${o.key}" title="${esc(o.tip)}"><span class="c-label">${o.label}<i class="tip">?</i></span>
        <span class="c-ctl"><label class="sw"><input type="checkbox" ${v ? 'checked' : ''}> ${v ? 'oui' : 'non'}</label></span><span class="c-def">défaut ${o.def ? 'oui' : 'non'}</span>
        <button class="c-reset" ${v !== o.def ? '' : 'disabled'}>↺</button></div>`;
    }).join('')}<div class="c-intro">Sans effet sur la partie : ce que vous voyez seulement. Vitesses : la partie peut aussi se regarder en spectateur (menu, « Regarder »).</div></div>`;
  }

  // ---------------------------------------------------------------- saisie
  const optOf = (row: HTMLElement) => CUSTOM_OPTIONS.find((o) => o.key === row.dataset.key);
  $('c-body').addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement, row = el.closest<HTMLElement>('.c-row');
    if (!row) return;
    const o = optOf(row);
    if (o?.kind === 'number' && el.value !== '') { set(o, Number(el.value)); refreshRow(row, o, el); }
  });
  $('c-body').addEventListener('change', (e) => {
    const el = e.target as HTMLInputElement, row = el.closest<HTMLElement>('.c-row');
    if (!row) return;
    if (el.matches('[data-all]')) {
      work.difficulties = el.value ? Array(rivals()).fill(el.value as Difficulty) : undefined;
      save(); renderHeader(); renderTab(); return;
    }
    if (el.dataset.rival !== undefined) {
      const d = [...(work.difficulties ?? [])];
      while (d.length < rivals()) d.push(null);
      d[Number(el.dataset.rival)] = (el.value || null) as Difficulty | null;
      work.difficulties = d.some((x) => x) ? d : undefined;
      save(); renderHeader(); row.classList.toggle('changed', !!el.value && el.value !== s.difficulty); return;
    }
    if (row.dataset.special === 'placement') {
      if (el.checked) work.placement = false; else delete work.placement;
      save(); renderHeader(); renderTab(); return;
    }
    if (row.dataset.observe) {
      const o = OBSERVE_OPTIONS.find((x) => x.key === row.dataset.observe)!;
      const obs = { ...(work.observe ?? {}) };
      if (el.checked === o.def) delete obs[o.key]; else obs[o.key] = el.checked;
      work.observe = Object.keys(obs).length ? obs : undefined;
      save(); renderHeader(); renderTab(); return;
    }
    const o = optOf(row);
    if (!o) return;
    if (o.kind === 'number') { set(o, Number(el.value)); refreshRow(row, o); }
    else if (o.kind === 'bool') { set(o, el.checked); refreshRow(row, o); }
    else if (o.kind === 'choice') { set(o, el.value); refreshRow(row, o); }
    else { set(o, [...row.querySelectorAll<HTMLInputElement>('input:checked')].map((i) => i.value)); refreshRow(row, o); }
  });
  $('c-body').addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const sub = t.closest<HTMLButtonElement>('.c-subs button');
    if (sub) { subSel[sub.closest<HTMLElement>('.c-subs')!.dataset.group!] = sub.dataset.sub!; renderTab(); return; }
    const reset = t.closest<HTMLButtonElement>('.c-reset');
    if (!reset) return;
    const row = reset.closest<HTMLElement>('.c-row')!;
    if (row.dataset.special === 'placement') delete work.placement;
    else if (row.dataset.observe) { if (work.observe) delete work.observe[row.dataset.observe]; }
    else delete work.config[row.dataset.key!];
    save(); renderHeader(); renderTab();
  });
  $('c-tabs').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!b) return;
    tab = b.dataset.tab as CustomTab;
    renderHeader(); renderTab();
    $('c-body').scrollTop = 0;
  });

  // ---------------------------------------------------------------- remises à zéro, préréglages
  $('c-reset-tab').onclick = () => {
    for (const o of CUSTOM_OPTIONS) if (o.tab === tab) delete work.config[o.key];
    if (tab === 'depart') delete work.placement;
    if (tab === 'bots') delete work.difficulties;
    if (tab === 'observation') delete work.observe;
    save(); renderHeader(); renderTab();
  };
  $('c-reset-all').onclick = () => {
    work = { v: 1, config: {} };
    save(); renderPresets(NORMAL_PRESET); renderHeader(); renderTab();
  };
  $<HTMLSelectElement>('c-preset').onchange = (e) => {
    const name = (e.target as HTMLSelectElement).value;
    work = name === NORMAL_PRESET ? { v: 1, config: {} } : { ...cleanCustom(presets[name]).custom, name };
    save(); renderPresets(name); renderHeader(); renderTab();
  };
  $('c-save').onclick = () => {
    const name = $<HTMLInputElement>('c-name').value.trim().slice(0, 40);
    if (!name) return;
    if (name === NORMAL_PRESET) { alert('« Normal » est la partie normale : choisissez un autre nom.'); return; }
    const { game: _g, ...rules } = { ...work, name };
    presets = { ...presets, [name]: rules };
    savePresets(presets);
    work.name = name;
    save(); renderPresets(name);
  };
  $('c-del').onclick = () => {
    const name = $<HTMLSelectElement>('c-preset').value;
    if (!presets[name] || !confirm(`Supprimer le préréglage « ${name} » ?`)) return;
    const { [name]: _x, ...rest } = presets;
    presets = rest;
    savePresets(presets);
    work = { ...work, name: undefined };
    save(); renderPresets(NORMAL_PRESET);
  };

  // ---------------------------------------------------------------- export, import, lien
  const full = (): CustomSettings => ({ ...work, game: gameOf(s) });
  const link = () => `${location.origin}${location.pathname}?custom=${customToUrl(full())}`;
  $('c-share').onclick = () => {
    const m = $('c-modal');
    m.innerHTML = `<div class="c-modal-card"><h3>Exporter ou importer les réglages</h3>
      <div class="muted">Le texte reprend toutes les options changées, la difficulté des rivaux et la partie du menu (carte, graine, taille, rivaux) : collé ici, ou enregistré dans <code>presets/&lt;nom&gt;.json</code> pour <code>npm run sim -- preset=&lt;nom&gt;</code>, il redonne la même partie.</div>
      <textarea id="c-text" spellcheck="false">${esc(customToJson(full()))}</textarea>
      <div class="c-msg" id="c-msg"></div>
      <div class="c-modal-actions"><button id="c-copy">Copier le texte</button><button id="c-link">Copier le lien</button><button id="c-dl">Télécharger (.json)</button>
        <button id="c-apply">Appliquer le texte collé</button><span class="spacer"></span><button id="c-close">Fermer</button></div></div>`;
    m.classList.remove('hidden');
    const msg = (t: string, bad = false) => { const el = $('c-msg'); el.textContent = t; el.classList.toggle('warn', bad); };
    const copy = async (t: string, what: string) => {
      try { await navigator.clipboard.writeText(t); msg(`${what} copié.`); } catch { $<HTMLTextAreaElement>('c-text').value = t; $<HTMLTextAreaElement>('c-text').select(); msg(`Copie refusée par le navigateur : ${what.toLowerCase()} sélectionné, Ctrl+C pour copier.`); }
    };
    $('c-copy').onclick = () => copy(customToJson(full()), 'Texte');
    $('c-link').onclick = () => copy(link(), 'Lien');
    $('c-dl').onclick = () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([customToJson(full())], { type: 'application/json' }));
      a.download = `${(work.name ?? 'partie-personnalisee').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    };
    $('c-apply').onclick = () => {
      try {
        const { custom, ignored } = customFromJson($<HTMLTextAreaElement>('c-text').value);
        applyGame(s, custom);
        const { game: _g, ...rules } = custom;
        work = rules;
        save(); renderPresets(); renderHeader(); renderTab();
        msg(`Réglages appliqués (${changes().length} option${changes().length > 1 ? 's' : ''} changée${changes().length > 1 ? 's' : ''})${ignored.length ? ` ; ignorées : ${ignored.join(', ')}` : ''}.`, ignored.length > 0);
      } catch (e) { msg((e as Error).message, true); }
    };
    $('c-close').onclick = () => m.classList.add('hidden');
  };

  // ---------------------------------------------------------------- sortie
  const close = () => { root.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    if (!$('c-modal').classList.contains('hidden')) $('c-modal').classList.add('hidden');
    else { close(); cb.onClose(); }
  };
  document.addEventListener('keydown', onKey);
  $('c-back').onclick = () => { close(); cb.onClose(); };
  $('c-launch').onclick = () => { close(); cb.onLaunch(cleanCustom(work).custom); };

  renderPresets();
  renderHeader();
  renderTab();
}
