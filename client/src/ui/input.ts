// Souris et clavier bruts : glisser pour déplacer la caméra, molette pour zoomer, clics et raccourcis.
import type { Vec } from '@tdr/shared';
import type { Camera } from '../render/camera';

export interface InputHandlers {
  onLeftClick(world: Vec, shift: boolean): void;
  onRightClick(world: Vec): void;
  onHover(world: Vec | null, screen: Vec | null): void;
  onKey(code: string, e: KeyboardEvent): void;
  /** Maj + molette : règle le pourcentage d'envoi. */
  onShiftWheel?(deltaY: number): void;
  /** Le point écran appartient-il à un élément qui gère ses propres clics (minimap) ? */
  blocked(sx: number, sy: number): boolean;
}

const PAN_KEYS: Record<string, [number, number]> = {
  KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [1, 0], ArrowLeft: [1, 0], KeyD: [-1, 0], ArrowRight: [-1, 0],
};

export function bindInput(canvas: HTMLCanvasElement, cam: Camera, h: InputHandlers) {
  const held = new Set<string>();
  let down: { x: number; y: number; button: number } | null = null;
  let dragging = false;
  const local = (e: MouseEvent) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    const p = local(e);
    if (h.blocked(p.x, p.y)) return;
    down = { ...p, button: e.button };
    dragging = false;
  });
  window.addEventListener('pointermove', (e) => {
    const p = local(e);
    if (down && (down.button === 0 || down.button === 1)) {
      if (!dragging && Math.hypot(p.x - down.x, p.y - down.y) > 6) dragging = true;
      if (dragging) {
        cam.panBy(e.movementX, e.movementY);
      }
    }
    const inside = (e.target === canvas || dragging) && p.x >= 0 && p.y >= 0 && p.x <= cam.w && p.y <= cam.h && !h.blocked(p.x, p.y);
    h.onHover(inside ? cam.toWorld(p.x, p.y) : null, inside ? p : null);
  });
  window.addEventListener('pointerup', (e) => {
    if (!down) return;
    const p = local(e);
    if (!dragging) {
      if (down.button === 0) h.onLeftClick(cam.toWorld(p.x, p.y), e.shiftKey);
      else if (down.button === 2) h.onRightClick(cam.toWorld(p.x, p.y));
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
    if (PAN_KEYS[e.code]) held.add(e.code);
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
