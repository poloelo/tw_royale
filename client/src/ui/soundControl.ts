// Réglage du son dans la barre du haut (bouton couper, touche M, curseur de volume) et sons de l'interface
// (clic et survol des boutons, partout : menu, panneaux, annonces).
import { CONFIG } from '@tdr/shared';
import { sfx } from '../audio/sfx';
import { el } from './dom';

/** Bouton et curseur de volume, à placer dans la barre du haut. */
export function soundControl(): HTMLElement {
  const box = el('span', 'stat sound-box');
  const btn = el('button', 'sound-btn') as HTMLButtonElement;
  const range = document.createElement('input');
  range.type = 'range'; range.min = '0'; range.max = '100'; range.step = '5';
  range.className = 'sound-range';
  range.title = 'Volume des effets sonores';
  const show = () => {
    btn.textContent = sfx.muted || sfx.volume === 0 ? '🔇' : sfx.volume < 0.4 ? '🔈' : '🔊';
    btn.title = sfx.muted ? 'Remettre le son (M)' : 'Couper le son (M)';
    range.value = String(Math.round(sfx.volume * 100));
    box.classList.toggle('muted-sound', sfx.muted);
  };
  btn.dataset.sfx = 'none';
  btn.onclick = () => { sfx.toggleMute(); if (!sfx.muted) sfx.play('ui_click'); };
  range.oninput = () => sfx.setVolume(Number(range.value) / 100);
  range.onchange = () => sfx.play('ui_click');
  sfx.onChange(show);
  show();
  box.append(btn, range);
  return box;
}

let bound = false;
/** Sons de l'interface pour tous les boutons de la page, et touche M (couper / remettre). Une seule fois. */
export function bindUiSounds() {
  if (bound) return;
  bound = true;
  let lastHover = 0, hovered: Element | null = null;
  document.addEventListener('click', (e) => {
    const b = (e.target as Element | null)?.closest?.('button');
    if (!b || (b as HTMLButtonElement).disabled || (b as HTMLElement).dataset.sfx === 'none') return;
    sfx.play('ui_click');
  }, true);
  document.addEventListener('mouseover', (e) => {
    const b = (e.target as Element | null)?.closest?.('button');
    if (b === hovered) return;
    hovered = b ?? null;
    if (!b || (b as HTMLButtonElement).disabled) return;
    const now = performance.now();
    if (now - lastHover < CONFIG.sound.hoverGapMs) return;
    lastHover = now;
    sfx.play('ui_hover');
  }, true);
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'KeyM' || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    sfx.toggleMute();
  });
}
