// Souris et clavier bruts. Refonte « Lieux » (étape 2) :
// - clic gauche : sélection ; glisser au clic gauche : cadre de sélection (outil mur : pinceau) ;
// - clic droit : ordre ; glisser au clic droit ou à la molette enfoncée : déplacer la caméra ;
// - molette : zoom ; Maj + molette : pourcentage d'envoi ; flèches et ZQSD/WASD : caméra.
import type { Vec } from '@tdr/shared';
import type { Camera } from '../render/camera';
import type { Box } from './state';

export interface InputHandlers {
  onLeftClick(world: Vec, shift: boolean): void;
  onRightClick(world: Vec, shift: boolean): void;
  /** Cadre tracé au clic gauche (coordonnées monde), lâché. */
  onBox(a: Vec, b: Vec, shift: boolean): void;
  /** Cadre en cours (écran), null quand il disparaît. */
  onBoxDrag(box: Box | null): void;
  onHover(world: Vec | null, screen: Vec | null): void;
  onKey(code: string, e: KeyboardEvent): void;
  /** Maj + molette : règle le pourcentage d'envoi. */
  onShiftWheel?(deltaY: number): void;
  /** Pinceau au clic gauche (outil mur) : appui, glissé, lâcher (coordonnées monde) ; true si l'outil prend l'appui
   *  (pas de cadre de sélection ni de clic). */
  onPaint?(phase: 'start' | 'move' | 'end', world: Vec, shift: boolean): boolean;
  /** Le point écran appartient-il à un élément qui gère ses propres clics (minimap) ? */
  blocked(sx: number, sy: number): boolean;
}

const PAN_KEYS: Record<string, [number, number]> = {
  KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [1, 0], ArrowLeft: [1, 0], KeyD: [-1, 0], ArrowRight: [-1, 0],
};
/** Déplacement (px) au-delà duquel un appui devient un glissé. */
const DRAG_PX = 6;

export function bindInput(canvas: HTMLCanvasElement, cam: Camera, h: InputHandlers) {
  const held = new Set<string>();
  let down: { x: number; y: number; button: number } | null = null;
  let dragging = false;
  let painting = false;
  const local = (e: MouseEvent) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const box = (p: Vec): Box => ({ x0: Math.min(down!.x, p.x), y0: Math.min(down!.y, p.y), x1: Math.max(down!.x, p.x), y1: Math.max(down!.y, p.y) });

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    const p = local(e);
    if (h.blocked(p.x, p.y)) return;
    if (e.button === 1) e.preventDefault();
    down = { ...p, button: e.button };
    dragging = false;
    painting = e.button === 0 && !!h.onPaint?.('start', cam.toWorld(p.x, p.y), e.shiftKey);
  });
  window.addEventListener('pointermove', (e) => {
    const p = local(e);
    if (down) {
      if (!dragging && Math.hypot(p.x - down.x, p.y - down.y) > DRAG_PX) dragging = true;
      if (dragging && (down.button === 2 || down.button === 1)) cam.panBy(e.movementX, e.movementY);
      if (painting) h.onPaint!('move', cam.toWorld(p.x, p.y), e.shiftKey);
      else if (dragging && down.button === 0) h.onBoxDrag(box(p));
    }
    const inside = (e.target === canvas || dragging) && p.x >= 0 && p.y >= 0 && p.x <= cam.w && p.y <= cam.h && !h.blocked(p.x, p.y);
    const w = cam.toWorld(p.x, p.y), over = inside && cam.onMap(w); // hors-carte : rien à survoler
    h.onHover(over ? w : null, over ? p : null);
  });
  window.addEventListener('pointerup', (e) => {
    if (!down) return;
    const p = local(e);
    if (painting) {
      h.onPaint!('end', cam.toWorld(p.x, p.y), e.shiftKey);
      painting = false;
      down = null;
      dragging = false;
      return;
    }
    if (!dragging) {
      const w = cam.toWorld(p.x, p.y);
      // hors-carte : un clic ne construit rien et n'envoie aucune armée
      if (cam.onMap(w) && down.button === 0) h.onLeftClick(w, e.shiftKey);
      else if (cam.onMap(w) && down.button === 2) h.onRightClick(w, e.shiftKey);
    } else if (down.button === 0) {
      const b = box(p);
      h.onBoxDrag(null);
      h.onBox(cam.toWorld(b.x0, b.y0), cam.toWorld(b.x1, b.y1), e.shiftKey);
    }
    down = null;
    dragging = false;
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (e.shiftKey && h.onShiftWheel) { h.onShiftWheel(e.deltaY || e.deltaX); return; }
    const p = local(e);
    cam.zoomAt(p.x, p.y, Math.exp(-e.deltaY * 0.0015));
  }, { passive: false });

  window.addEventListener('keydown', (e) => {
    if ((e.target as HTMLElement).tagName === 'INPUT') return;
    if (PAN_KEYS[e.code] && !e.ctrlKey && !e.metaKey) held.add(e.code);
    h.onKey(e.code, e);
  });
  window.addEventListener('keyup', (e) => held.delete(e.code));
  window.addEventListener('blur', () => held.clear());

  /** À appeler à chaque image : déplacement continu au clavier. */
  return (dtMs: number) => {
    let dx = 0, dy = 0;
    for (const k of held) { dx += PAN_KEYS[k][0]; dy += PAN_KEYS[k][1]; }
    if (dx || dy) cam.panBy(dx * dtMs * 0.9, dy * dtMs * 0.9);
  };
}
