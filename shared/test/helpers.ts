import { createBoard, spawnMonster, type Board, type Monster, type MonsterKind } from '../src';

export function boardWith(...kinds: MonsterKind[]): { board: Board; monsters: Monster[] } {
  const board = createBoard('p1');
  const monsters = kinds.map((kind) => spawnMonster(board, { kind, at: 0, hpMul: 1, source: 'wave' }));
  return { board, monsters };
}

export function placeAt(m: Monster, progress: number, x: number, y: number) {
  m.progress = progress;
  m.x = x;
  m.y = y;
}
