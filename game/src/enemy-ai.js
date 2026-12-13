// Enemy AI: for each raider activation, score every (destination, target)
// pair by expected damage, kill bonus and counter risk, preferring cover
// and high ground; if nobody is in reach, advance toward the nearest
// keeper and end on the best defensive tile available. Slingers keep
// their distance instead of walking into melee.

import { forecast } from './combat.js';
import { canAttackFrom, key, manhattan, reachableTiles } from './pathfinding.js';
import { livingUnits, terrainAt, unitAt } from './state.js';

function groundValue(battle, x, y) {
  const t = terrainAt(battle, x, y);
  return t.cover * 0.06 + t.def * 0.8 + t.rangeBonus * 1.2;
}

// Score attacking `target` while standing on (x, y). The forecast needs the
// attacker on that tile, so we temporarily move it (restored by caller).
function attackScore(battle, unit, x, y, target) {
  const ox = unit.x, oy = unit.y;
  unit.x = x; unit.y = y;
  const f = forecast(battle, unit, target);
  unit.x = ox; unit.y = oy;
  let score = (f.hit / 100) * Math.min(f.damage, target.hp);
  if (f.damage >= target.hp) score += 14;                 // secure the kill
  if (target.hp <= 10) score += 3;                        // focus the wounded
  if (target.cls === 'keeper') score += 2.5;              // hunt the healer
  if (f.counter) score -= (f.counter.hit / 100) * f.counter.damage * 0.75;
  score += groundValue(battle, x, y);
  // Ranged units dislike standing next to a healthy melee keeper.
  if (unit.range[0] > 1) {
    for (const p of livingUnits(battle, 'player')) {
      if (p.range[1] === 1 && manhattan(x, y, p.x, p.y) === 1) score -= 4;
    }
  }
  return score;
}

// Decide one enemy activation. Returns { path, target|null } where path is
// the tile list to walk (may be just the start tile) and target the keeper
// to attack afterwards, or null to simply move/wait.
export function planEnemyActivation(battle, unit) {
  const reach = reachableTiles(battle, unit);
  const destinations = [...reach.values()];
  const keepers = livingUnits(battle, 'player');

  let best = null;
  for (const dest of destinations) {
    for (const target of keepers) {
      if (!canAttackFrom(battle, unit, dest.x, dest.y, target)) continue;
      const score = attackScore(battle, unit, dest.x, dest.y, target) - dest.cost * 0.05;
      if (!best || score > best.score) best = { score, dest, target };
    }
  }
  if (best) return { dest: best.dest, target: best.target };

  // Nobody in reach: advance. Value closing distance most, then terrain,
  // and don't end the move standing in a keeper's face for free.
  let bestMove = null;
  for (const dest of destinations) {
    const nearest = Math.min(...keepers.map((p) => manhattan(dest.x, dest.y, p.x, p.y)));
    let score = -nearest * 2 + groundValue(battle, dest.x, dest.y);
    for (const p of keepers) {
      if (canAttackFrom(battle, p, p.x, p.y, { x: dest.x, y: dest.y })) score -= 1.5;
    }
    if (!bestMove || score > bestMove.score) bestMove = { score, dest };
  }
  const startNode = reach.get(key(unit.x, unit.y));
  return { dest: bestMove && bestMove.dest.cost > 0 ? bestMove.dest : startNode, target: null };
}

// Used by the playtest/autoplay: is this enemy able to hit anyone at all?
export function enemyThreatens(battle, unit) {
  return livingUnits(battle, 'player').some((p) =>
    canAttackFrom(battle, unit, unit.x, unit.y, p) && unitAt(battle, p.x, p.y) === p);
}
