// Souris et clavier → commandes.
import { GRID_COLS, GRID_ROWS, POWER_KINDS, TURRET_KINDS, type BoardView, type Command } from '@tdr/shared';
import type { UiState } from './state';

export interface InputDeps {
  canvas: HTMLCanvasElement;
  ui: UiState;
  toWorld(sx: number, sy: number): { x: number; y: number };
  latest(): BoardView | null;
  send(cmd: Command): void;
}

// Touches des pouvoirs : position physique A/Z/E en AZERTY = Q/W/E en QWERTY.
const POWER_KEYS: Record<string, (typeof POWER_KINDS)[number]> = { KeyQ: 'bomb', KeyW: 'freeze', KeyE: 'wall' };

export function bindInput(d: InputDeps) {
  const { canvas, ui } = d;
  const cellAt = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    return d.toWorld(e.clientX - r.left, e.clientY - r.top);
  };
  const turretAt = (x: number, y: number) => d.latest()?.turrets.find((t) => t.x === Math.floor(x) && t.y === Math.floor(y));
  const inBoard = (p: { x: number; y: number }) => p.x >= 0 && p.y >= 0 && p.x < GRID_COLS && p.y < GRID_ROWS;

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointermove', (e) => {
    const p = cellAt(e);
    ui.hover = p.x > -1 && p.y > -1 && p.x < GRID_COLS + 1 && p.y < GRID_ROWS + 1 ? p : null;
  });
  canvas.addEventListener('pointerleave', () => (ui.hover = null));
  canvas.addEventListener('pointerdown', (e) => {
    const p = cellAt(e);
    const tool = ui.tool;
    if (e.button === 2) {
      if (tool.type !== 'none') { ui.tool = { type: 'none' }; return; }
      const t = inBoard(p) ? turretAt(p.x, p.y) : undefined;
      ui.selected = t ? t.id : null;
      return;
    }
    if (e.button !== 0) return;
    if (tool.type === 'build') {
      if (inBoard(p)) d.send({ t: 'place', kind: tool.kind, x: Math.floor(p.x), y: Math.floor(p.y) });
      if (!e.shiftKey) ui.tool = { type: 'none' };
    } else if (tool.type === 'power') {
      if (inBoard(p)) d.send({ t: 'power', power: tool.power, x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 });
      ui.tool = { type: 'none' };
    } else {
      const t = inBoard(p) ? turretAt(p.x, p.y) : undefined;
      if (t && t.kind !== 'bank') d.send({ t: 'overcharge', id: t.id });
      else if (t) ui.selected = t.id;
      else ui.selected = null;
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.code.startsWith('Digit')) {
      const kind = TURRET_KINDS[Number(e.code.slice(5)) - 1];
      if (kind) ui.tool = { type: 'build', kind };
    } else if (POWER_KEYS[e.code]) {
      ui.tool = { type: 'power', power: POWER_KEYS[e.code] };
    } else if (e.code === 'Escape') {
      ui.tool = { type: 'none' };
      ui.selected = null;
    } else if (ui.selected !== null && e.code === 'KeyU') {
      d.send({ t: 'upgrade', id: ui.selected });
    } else if (ui.selected !== null && (e.code === 'KeyV' || e.code === 'Delete')) {
      d.send({ t: 'sell', id: ui.selected });
      ui.selected = null;
    }
  });
}
