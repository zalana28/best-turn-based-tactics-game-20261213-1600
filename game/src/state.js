// Battle state: builds units from the config tables, owns the initiative
// queue (the turn order), the battle log, and win/lose checks.

import { CLASSES, MAPS, SQUAD, TERRAIN } from './config.js';
import { makeRng } from './random.js';

let nextId = 1;

function makeUnit(spec, side, x, y) {
  const cls = CLASSES[spec.cls];
  return {
    id: nextId++,
    cls: spec.cls,
    name: spec.name,
    side, // 'player' | 'enemy'
    x, y,
    // Render position in tile units; eases toward (x, y) during animation.
    px: x, py: y,
    hp: cls.hp, maxHp: cls.hp,
    atk: cls.atk, def: cls.def, move: cls.move, spd: cls.spd, hit: cls.hit,
    range: cls.range, ability: cls.ability,
    cooldown: 0,
    poison: 0,   // rounds remaining
    marked: 0,   // rounds remaining
    acted: false,
    flash: 0,    // hit-flash timer for the renderer
    lunge: 0,    // attack lunge timer
    lungeDx: 0, lungeDy: 0,
  };
}

export function createBattle(mapIndex, seed) {
  const map = MAPS[mapIndex];
  nextId = 1;
  const units = [];
  SQUAD.forEach((spec, i) => {
    const [x, y] = map.playerSpawns[i];
    units.push(makeUnit(spec, 'player', x, y));
  });
  for (const spec of map.enemies) units.push(makeUnit(spec, 'enemy', spec.at[0], spec.at[1]));

  const battle = {
    mapIndex,
    map,
    units,
    rng: makeRng(seed),
    round: 1,
    queue: [],        // unit ids in initiative order for this round
    queuePos: 0,      // index of the unit currently activating
    log: [],          // { text, tone } newest last, capped
    damageDealt: 0,   // player-side damage, for the victory screen
    damageTaken: 0,
    kills: 0,
    over: null,       // 'victory' | 'defeat'
  };
  startRound(battle, true);
  logLine(battle, `${map.name} — round 1. Fastest units act first.`, 'info');
  return battle;
}

// Initiative: sort by speed descending; ties go to the player side, then id,
// so the order is fully deterministic and readable on the turn-order bar.
export function initiativeOrder(battle) {
  return battle.units
    .filter((u) => u.hp > 0)
    .sort((a, b) => b.spd - a.spd || (a.side === b.side ? a.id - b.id : a.side === 'player' ? -1 : 1))
    .map((u) => u.id);
}

export function startRound(battle, first = false) {
  if (!first) battle.round += 1;
  for (const u of battle.units) u.acted = false;
  battle.queue = initiativeOrder(battle);
  battle.queuePos = 0;
}

export function unitById(battle, id) {
  return battle.units.find((u) => u.id === id) || null;
}

export function activeUnit(battle) {
  // Skip ids whose unit died before its activation came up.
  while (battle.queuePos < battle.queue.length) {
    const u = unitById(battle, battle.queue[battle.queuePos]);
    if (u && u.hp > 0) return u;
    battle.queuePos += 1;
  }
  return null;
}

export function unitAt(battle, x, y) {
  return battle.units.find((u) => u.hp > 0 && u.x === x && u.y === y) || null;
}

export function terrainAt(battle, x, y) {
  return TERRAIN[battle.map.rows[y][x]];
}

export function terrainCharAt(battle, x, y) {
  return battle.map.rows[y][x];
}

export function livingUnits(battle, side) {
  return battle.units.filter((u) => u.hp > 0 && (!side || u.side === side));
}

export function logLine(battle, text, tone = 'plain') {
  battle.log.push({ text, tone });
  if (battle.log.length > 60) battle.log.splice(0, battle.log.length - 60);
}

// Returns 'victory', 'defeat' or null. Checked after every resolution.
export function checkBattleEnd(battle) {
  if (battle.over) return battle.over;
  if (livingUnits(battle, 'enemy').length === 0) battle.over = 'victory';
  else if (livingUnits(battle, 'player').length === 0) battle.over = 'defeat';
  return battle.over;
}
