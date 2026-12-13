// Movement: Dijkstra over the grid with terrain entry costs. Units block
// the tile they stand on; you may pass through allies but not enemies,
// and may only stop on a free tile.

import { COLS, ROWS } from './config.js';
import { terrainAt, unitAt } from './state.js';

export const key = (x, y) => y * COLS + x;
export const manhattan = (ax, ay, bx, by) => Math.abs(ax - bx) + Math.abs(ay - by);
export const inBounds = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// All tiles `unit` can reach within its movement points.
// Returns a Map key -> { x, y, cost, prev } where prev chains back to start.
export function reachableTiles(battle, unit) {
  const dist = new Map();
  const start = { x: unit.x, y: unit.y, cost: 0, prev: null };
  dist.set(key(unit.x, unit.y), start);
  // Small grid (12x9): a simple repeated-relaxation queue is plenty.
  const frontier = [start];
  while (frontier.length) {
    frontier.sort((a, b) => a.cost - b.cost);
    const cur = frontier.shift();
    for (const [dx, dy] of DIRS) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!inBounds(nx, ny)) continue;
      const step = terrainAt(battle, nx, ny).cost;
      if (!isFinite(step)) continue;
      const occupant = unitAt(battle, nx, ny);
      if (occupant && occupant.side !== unit.side) continue; // enemies block
      const cost = cur.cost + step;
      if (cost > unit.move) continue;
      const k = key(nx, ny);
      const known = dist.get(k);
      if (!known || cost < known.cost) {
        const node = { x: nx, y: ny, cost, prev: cur };
        dist.set(k, node);
        frontier.push(node);
      }
    }
  }
  // Drop tiles occupied by allies (pass-through only) and the start tile.
  for (const [k, node] of dist) {
    const occupant = unitAt(battle, node.x, node.y);
    if (occupant && occupant.id !== unit.id) dist.delete(k);
  }
  return dist;
}

// Tile list from the unit's start to `node`, for path preview + animation.
export function pathTo(node) {
  const path = [];
  for (let n = node; n; n = n.prev) path.push({ x: n.x, y: n.y });
  return path.reverse();
}

// Tiles a unit could attack from a given position: the ring between its
// min and max range. Standing on a hill extends max range for ranged units.
export function attackRing(battle, unit, fromX = unit.x, fromY = unit.y) {
  const bonus = unit.range[1] > 1 ? terrainAt(battle, fromX, fromY).rangeBonus : 0;
  const tiles = [];
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const d = manhattan(fromX, fromY, x, y);
      if (d >= unit.range[0] && d <= unit.range[1] + bonus) tiles.push({ x, y });
    }
  }
  return tiles;
}

export function effectiveMaxRange(battle, unit, fromX = unit.x, fromY = unit.y) {
  const bonus = unit.range[1] > 1 ? terrainAt(battle, fromX, fromY).rangeBonus : 0;
  return unit.range[1] + bonus;
}

export function canAttackFrom(battle, unit, fromX, fromY, target) {
  const d = manhattan(fromX, fromY, target.x, target.y);
  return d >= unit.range[0] && d <= effectiveMaxRange(battle, unit, fromX, fromY);
}
