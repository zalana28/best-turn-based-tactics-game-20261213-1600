// Lanternfall Vale — game flow: activation state machine (move → target →
// forecast → resolve), enemy activations, animation of moves/floaters/
// particles, keyboard+mouse handling, and the debug/playtest hook.

import { ABILITIES, BOARD_X, BOARD_Y, COLS, POISON_DAMAGE, ROWS, SHRINE_HEAL, TILE } from './config.js';
import { abilityReady, abilityTargets, forecast, resolveAbility, resolveAttack } from './combat.js';
import { planEnemyActivation } from './enemy-ai.js';
import { attachInput } from './input.js';
import { attackRing, canAttackFrom, key, manhattan, pathTo, reachableTiles } from './pathfinding.js';
import { draw, overlayButtons, panelButtons, tileCenter } from './render.js';
import { stageShot } from './shots.js';
import { activeUnit, checkBattleEnd, createBattle, livingUnits, logLine, startRound, terrainCharAt, unitAt } from './state.js';
import { sfx } from './audio.js';

const params = new URLSearchParams(location.search);
const SEED = Number(params.get('seed') || 7);
const SHOT = params.get('shot');

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const view = {
  battle: createBattle(0, SEED),
  screen: 'title', // title | battle | help | over
  mode: 'move',    // move | target | ability | forecast
  active: null,
  inspect: null,
  reach: null,
  attackTiles: null,
  abilityTiles: null,
  targetRings: null,
  pathPreview: null,
  cursor: { x: 3, y: 4 },
  mouse: { x: 0, y: 0 },
  forecast: null,
  forecastLocked: false,
  floaters: [],
  particles: [],
  banner: null,
  busy: false,
  movedFrom: null,
  hint: '',
  shotMode: !!SHOT,
};
let generation = 0; // bumped on restart so stale async enemy turns stop
let anim = null;    // { unit, path, index, t, resolve }

const FAST = params.get('fast') === '1';
const sleep = (ms) => new Promise((r) => setTimeout(r, view.shotMode ? 0 : FAST ? ms / 6 : ms));

// ---- Effects ---------------------------------------------------------------

function floater(x, y, text, color, size = 24) {
  view.floaters.push({ x, y, text, color, size, life: view.shotMode ? 999 : 1.5 });
}
function burst(cx, cy, color, n = 14) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, sp = 40 + Math.random() * 130;
    view.particles.push({ x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, r: 2.5 + Math.random() * 3, color, life: view.shotMode ? 999 : 0.7 });
  }
}

const EVENT_STYLE = {
  hit: ['#ffd9a0', 27], crit: ['#ffb04a', 34], miss: ['#cbb8ff', 23],
  death: ['#ff5a6e', 26], heal: ['#8fe38f', 26], poison: ['#a8e063', 21],
  mark: ['#ffd678', 22], knockback: ['#ffb3bc', 22], ability: ['#ffe08a', 24],
  nova: ['#ff9a59', 26],
};

function playEvents(events) {
  for (const e of events) {
    const style = EVENT_STYLE[e.type] || ['#ffffff', 22];
    const at = e.unit ? tileCenter(e.unit.x, e.unit.y) : tileCenter(e.x ?? 0, e.y ?? 0);
    floater(at.cx, at.cy - 46, e.text, style[0], style[1]);
    if (e.type === 'hit' || e.type === 'crit') { burst(at.cx, at.cy, e.type === 'crit' ? '#ffb04a' : '#ff8a7a'); sfx[e.type === 'crit' ? 'crit' : 'hit'](); }
    if (e.type === 'miss') sfx.miss();
    if (e.type === 'heal') { burst(at.cx, at.cy, '#8fe38f', 10); sfx.heal(); }
    if (e.type === 'death') { burst(at.cx, at.cy, '#c65b6e', 22); sfx.death(); }
    if (e.type === 'nova') { burst(at.cx, at.cy, '#ff7a59', 30); sfx.ability(); }
    if (e.type === 'ability') sfx.ability();
    if (e.unit) { e.unit.px = e.unit.x; e.unit.py = e.unit.y; }
  }
}

// ---- Highlights --------------------------------------------------------------

function clearHighlights() {
  view.reach = null; view.attackTiles = null; view.abilityTiles = null;
  view.targetRings = null; view.pathPreview = null;
  view.forecast = null; view.forecastLocked = false;
}

function refreshPlayerHighlights() {
  const u = view.active;
  clearHighlights();
  if (!u || u.side !== 'player' || view.battle.over) return;
  if (!view.movedFrom) view.reach = reachableTiles(view.battle, u);
  view.attackTiles = attackRing(view.battle, u);
  view.targetRings = livingUnits(view.battle, 'enemy')
    .filter((e) => canAttackFrom(view.battle, u, u.x, u.y, e));
  view.hint = view.targetRings.length
    ? `${u.name}: click a ringed raider to preview the strike, or move first.`
    : `${u.name}: click a blue tile to move. Space = wait.`;
}

function showForecast(attacker, defender, opts = {}, abilityName = null, locked = false) {
  view.forecast = { attacker, defender, f: forecast(view.battle, attacker, defender, opts), opts, abilityName };
  view.forecastLocked = locked;
  if (locked) view.mode = 'forecast';
}

// ---- Activation flow -----------------------------------------------------------

async function animateMove(unit, path) {
  if (path.length <= 1) return;
  sfx.move();
  await new Promise((resolve) => { anim = { unit, path, index: 0, t: 0, resolve }; });
  unit.x = path[path.length - 1].x;
  unit.y = path[path.length - 1].y;
  unit.px = unit.x; unit.py = unit.y;
}

function endActivation() {
  const u = view.active;
  if (u) u.acted = true;
  view.movedFrom = null;
  clearHighlights();
  if (checkBattleEnd(view.battle)) { finishBattle(); return; }
  view.battle.queuePos += 1;
  beginActivation();
}

function finishBattle() {
  clearHighlights();
  view.screen = 'over';
  view.active = null;
  if (view.battle.over === 'victory') sfx.victory(); else sfx.defeat();
  logLine(view.battle, view.battle.over === 'victory' ? 'All raiders defeated — the lanterns hold!' : 'All keepers have fallen.', 'info');
}

async function beginActivation() {
  const gen = generation;
  let u = activeUnit(view.battle);
  if (!u) {
    // Round over: shrine healing, status durations tick, new initiative.
    for (const unit of livingUnits(view.battle)) {
      if (terrainCharAt(view.battle, unit.x, unit.y) === 'S' && unit.hp < unit.maxHp) {
        unit.hp = Math.min(unit.maxHp, unit.hp + SHRINE_HEAL);
        const c = tileCenter(unit.x, unit.y);
        floater(c.cx, c.cy - 46, `+${SHRINE_HEAL} shrine`, '#ffe08a', 19);
      }
      if (unit.marked > 0) unit.marked -= 1;
    }
    startRound(view.battle);
    view.banner = { text: `ROUND ${view.battle.round}`, sub: 'Initiative reshuffled by speed — fastest first', life: 1.6 };
    logLine(view.battle, `— Round ${view.battle.round} —`, 'info');
    sfx.turn();
    u = activeUnit(view.battle);
    if (!u) return;
  }
  view.active = u;
  view.inspect = u;
  view.cursor = { x: u.x, y: u.y };
  view.movedFrom = null;
  view.mode = 'move';
  if (u.cooldown > 0) u.cooldown -= 1;

  // Poison ticks at the start of the victim's activation.
  if (u.poison > 0) {
    u.poison -= 1;
    u.hp = Math.max(0, u.hp - POISON_DAMAGE);
    u.flash = 1;
    const c = tileCenter(u.x, u.y);
    floater(c.cx, c.cy - 46, `☠ −${POISON_DAMAGE} poison`, '#a8e063', 21);
    logLine(view.battle, `${u.name} suffers ${POISON_DAMAGE} poison damage. HP ${u.hp}/${u.maxHp}.`, u.side === 'player' ? 'bad' : 'good');
    if (u.hp === 0) {
      logLine(view.battle, `${u.name} succumbs to poison!`, u.side === 'enemy' ? 'good' : 'bad');
      if (checkBattleEnd(view.battle)) { finishBattle(); return; }
      view.battle.queuePos += 1;
      beginActivation();
      return;
    }
    await sleep(420);
    if (gen !== generation) return;
  }

  if (u.side === 'enemy') {
    view.busy = true;
    clearHighlights();
    view.hint = `${u.name} (${u.cls}) is acting…`;
    await sleep(380);
    if (gen !== generation) return;
    const plan = planEnemyActivation(view.battle, u);
    if (plan.dest && plan.dest.cost > 0) {
      await animateMove(u, pathTo(plan.dest));
      if (gen !== generation) return;
      logLine(view.battle, `${u.name} advances.`, 'plain');
    }
    if (plan.target && plan.target.hp > 0 && canAttackFrom(view.battle, u, u.x, u.y, plan.target)) {
      await sleep(260);
      if (gen !== generation) return;
      playEvents(resolveAttack(view.battle, u, plan.target));
      await sleep(520);
      if (gen !== generation) return;
    }
    view.busy = false;
    endActivation();
  } else {
    view.busy = false;
    sfx.turn();
    refreshPlayerHighlights();
  }
}

function startBattle(mapIndex) {
  generation += 1;
  anim = null;
  view.battle = createBattle(mapIndex, SEED + mapIndex * 101);
  view.screen = 'battle';
  view.floaters = []; view.particles = [];
  view.banner = { text: view.battle.map.name.split('—')[1].trim().toUpperCase(), sub: view.battle.map.story, life: 2.4 };
  view.active = null;
  beginActivation();
}

// ---- Player actions --------------------------------------------------------------

async function playerMoveTo(node) {
  const u = view.active;
  view.movedFrom = { x: u.x, y: u.y };
  view.busy = true;
  clearHighlights();
  await animateMove(u, pathTo(node));
  view.busy = false;
  view.mode = 'target';
  refreshPlayerHighlights();
  logLine(view.battle, `${u.name} moves (${node.cost} movement).`, 'plain');
}

async function confirmAttack() {
  const fc = view.forecast;
  if (!fc) return;
  const attacker = fc.attacker;
  view.busy = true;
  clearHighlights();
  await sleep(120);
  const events = fc.abilityName
    ? resolveAbility(view.battle, attacker, fc.defender)
    : resolveAttack(view.battle, attacker, fc.defender);
  playEvents(events);
  await sleep(650);
  view.busy = false;
  endActivation();
}

async function useAbilityOn(target) {
  const u = view.active;
  view.busy = true;
  clearHighlights();
  playEvents(resolveAbility(view.battle, u, target));
  await sleep(650);
  view.busy = false;
  endActivation();
}

function pressAbility() {
  const u = view.active;
  if (!u || u.side !== 'player' || view.busy) return;
  if (!abilityReady(u)) { view.hint = `${ABILITIES[u.ability].name} is on cooldown (${u.cooldown}).`; return; }
  const ab = ABILITIES[u.ability];
  const targets = abilityTargets(view.battle, u);
  if (ab.kind === 'sweep') {
    if (!targets.length) { view.hint = 'Lantern Sweep needs an adjacent raider.'; return; }
    useAbilityOn(null);
    return;
  }
  view.mode = 'ability';
  view.forecast = null; view.forecastLocked = false;
  if (ab.kind === 'nova') {
    view.abilityTiles = targets;
    view.targetRings = livingUnits(view.battle, 'enemy')
      .filter((e) => targets.some((t) => manhattan(t.x, t.y, e.x, e.y) <= 1));
  } else {
    view.abilityTiles = targets.map((t) => ({ x: t.x, y: t.y }));
    view.targetRings = ab.kind === 'mend' ? null : targets;
  }
  view.hint = `${ab.name}: ${ab.text} Click a highlighted ${ab.kind === 'nova' ? 'tile' : 'unit'} (Esc cancels).`;
}

function pressButton(id) {
  if (id === 'start') { sfx.select(); startBattle(0); return; }
  if (id === 'again') { sfx.select(); startBattle(view.battle.mapIndex); return; }
  if (id === 'next') { sfx.select(); startBattle(1); return; }
  if (id === 'closeHelp') { view.screen = view.battle.over ? 'over' : 'battle'; return; }
  if (id === 'help') { view.screen = view.screen === 'help' ? 'battle' : 'help'; return; }
  if (id === 'restart') { sfx.select(); startBattle(view.battle.mapIndex); return; }
  const u = view.active;
  if (!u || u.side !== 'player' || view.busy || view.screen !== 'battle') return;
  if (id === 'wait') { logLine(view.battle, `${u.name} waits.`, 'plain'); endActivation(); }
  if (id === 'attack') {
    view.mode = 'target';
    refreshPlayerHighlights();
    view.hint = view.targetRings.length ? 'Click a ringed raider to preview, click again to strike.' : 'No raider in weapon range — move closer or wait.';
  }
  if (id === 'ability') pressAbility();
  if (id === 'undo' && view.movedFrom) {
    u.x = view.movedFrom.x; u.y = view.movedFrom.y; u.px = u.x; u.py = u.y;
    view.movedFrom = null;
    view.mode = 'move';
    refreshPlayerHighlights();
    sfx.select();
  }
}

function boardTileAt(pos) {
  const x = Math.floor((pos.x - BOARD_X) / TILE);
  const y = Math.floor((pos.y - BOARD_Y) / TILE);
  return x >= 0 && y >= 0 && x < COLS && y < ROWS ? { x, y } : null;
}

function clickTile(tile) {
  view.cursor = tile;
  const occupant = unitAt(view.battle, tile.x, tile.y);
  if (occupant) view.inspect = occupant;
  const u = view.active;
  if (view.screen !== 'battle' || view.busy || !u || u.side !== 'player') return;

  // Forecast open: clicking the same defender confirms the strike.
  if (view.mode === 'forecast' && view.forecast) {
    if (occupant && occupant.id === view.forecast.defender.id) { confirmAttack(); return; }
    view.mode = 'target';
    refreshPlayerHighlights();
    return;
  }

  if (view.mode === 'ability') {
    const ab = ABILITIES[u.ability];
    if (ab.kind === 'nova') {
      if (view.abilityTiles && view.abilityTiles.some((t) => t.x === tile.x && t.y === tile.y)) {
        useAbilityOn(tile);
      }
      return;
    }
    const targets = abilityTargets(view.battle, u);
    if (occupant && targets.some((t) => t.id === occupant.id)) {
      if (ab.kind === 'pierce') {
        showForecast(u, occupant, { pierce: true, bonusDamage: 4 }, ab.name, true);
      } else {
        useAbilityOn(occupant);
      }
    }
    return;
  }

  // Attack: enemy inside weapon range from the current tile.
  if (occupant && occupant.side === 'enemy' && canAttackFrom(view.battle, u, u.x, u.y, occupant)) {
    showForecast(u, occupant, {}, null, true);
    sfx.select();
    return;
  }
  // Move: reachable free tile (only before acting, once per activation).
  if (!view.movedFrom && view.reach) {
    const node = view.reach.get(key(tile.x, tile.y));
    if (node && node.cost > 0) { playerMoveTo(node); return; }
  }
  if (occupant && occupant.side === 'enemy') {
    view.hint = `${occupant.name} is out of ${u.name}'s range (${u.range[0]}–${u.range[1]}). Move closer first.`;
  }
}

function onClick(pos) {
  view.mouse = pos;
  const overlays = overlayButtons(view);
  for (const b of overlays) {
    if (pos.x >= b.x && pos.x <= b.x + b.w && pos.y >= b.y && pos.y <= b.y + b.h) { pressButton(b.id); return; }
  }
  if (view.screen === 'battle' || view.screen === 'help') {
    for (const b of panelButtons(view)) {
      if (b.enabled && pos.x >= b.x && pos.x <= b.x + b.w && pos.y >= b.y && pos.y <= b.y + b.h) { pressButton(b.id); return; }
    }
  }
  if (view.screen !== 'battle') return;
  const tile = boardTileAt(pos);
  if (tile) clickTile(tile);
}

function onMouseMove(pos) {
  view.mouse = pos;
  if (view.screen !== 'battle') return;
  const tile = boardTileAt(pos);
  if (!tile) { view.pathPreview = null; return; }
  view.cursor = tile;
  const occupant = unitAt(view.battle, tile.x, tile.y);
  if (occupant && !view.forecastLocked) view.inspect = occupant;
  const u = view.active;
  view.pathPreview = null;
  if (u && u.side === 'player' && !view.busy && view.reach && !view.movedFrom) {
    const node = view.reach.get(key(tile.x, tile.y));
    if (node && node.cost > 0) view.pathPreview = pathTo(node);
  }
  // Hover forecast: preview without locking; click locks, click again strikes.
  if (u && u.side === 'player' && !view.busy && !view.forecastLocked && view.mode !== 'ability') {
    if (occupant && occupant.side === 'enemy' && canAttackFrom(view.battle, u, u.x, u.y, occupant)) {
      showForecast(u, occupant, {}, null, false);
    } else if (view.forecast) {
      view.forecast = null;
    }
  }
}

function onKey(k) {
  if (view.screen === 'title') {
    if (k === 'Enter' || k === ' ') pressButton('start');
    return;
  }
  if (k === 'h' || k === 'H') { pressButton('help'); return; }
  if (k === 'm' || k === 'M') { view.hint = sfx.toggleMute() ? 'Sound muted (M).' : 'Sound on (M).'; return; }
  if (view.screen === 'help') { if (k === 'Escape') pressButton('closeHelp'); return; }
  if (view.screen === 'over') {
    if (k === 'Enter') pressButton(view.battle.over === 'victory' && view.battle.mapIndex === 0 ? 'next' : 'again');
    if (k === 'r' || k === 'R') pressButton('again');
    return;
  }
  const dirs = { ArrowUp: [0, -1], w: [0, -1], W: [0, -1], ArrowDown: [0, 1], s: [0, 1], S: [0, 1], ArrowLeft: [-1, 0], a: [-1, 0], ArrowRight: [1, 0], d: [1, 0], D: [1, 0] };
  // 'a' doubles as attack-mode only when not moving the cursor with WASD held intent:
  // plain A key = attack mode per help; cursor left is ArrowLeft.
  if (k === 'a' || k === 'A') { pressButton('attack'); return; }
  if (dirs[k]) {
    const [dx, dy] = dirs[k];
    view.cursor = {
      x: Math.max(0, Math.min(COLS - 1, view.cursor.x + dx)),
      y: Math.max(0, Math.min(ROWS - 1, view.cursor.y + dy)),
    };
    const c = tileCenter(view.cursor.x, view.cursor.y);
    onMouseMove({ x: c.cx, y: c.cy });
    return;
  }
  if (k === 'Enter') { clickTile({ ...view.cursor }); return; }
  if (k === 'Escape') {
    if (view.mode === 'forecast' || view.mode === 'ability' || view.mode === 'target') {
      view.mode = view.movedFrom ? 'target' : 'move';
      refreshPlayerHighlights();
    }
    return;
  }
  if (k === ' ') { pressButton('wait'); return; }
  if (k === 'q' || k === 'Q') { pressButton('ability'); return; }
  if (k === 'u' || k === 'U') { pressButton('undo'); return; }
  if (k === 'r' || k === 'R') { pressButton('restart'); return; }
  if (k === 'Tab') {
    const keepers = livingUnits(view.battle, 'player');
    const idx = keepers.findIndex((u) => view.inspect && u.id === view.inspect.id);
    const next = keepers[(idx + 1) % keepers.length];
    if (next) { view.inspect = next; view.cursor = { x: next.x, y: next.y }; }
  }
}

attachInput(canvas, {
  onMouseMove,
  onClick,
  onRightClick: () => { if (view.screen === 'battle') onKey('Escape'); },
  onKey,
});

// ---- Render loop ---------------------------------------------------------------

let last = performance.now();
let shotFrames = 0;
function frame(now) {
  const dt = FAST ? 0.05 : Math.min(0.05, (now - last) / 1000); // fast mode: fixed step so headless playtests aren't frame-rate bound
  last = now;
  if (!view.shotMode) {
    for (const f of view.floaters) { f.y -= 34 * dt; f.life -= dt; }
    view.floaters = view.floaters.filter((f) => f.life > 0);
    for (const p of view.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 260 * dt; p.life -= dt; }
    view.particles = view.particles.filter((p) => p.life > 0);
    if (view.banner) view.banner.life -= dt;
    for (const u of view.battle.units) {
      if (u.flash > 0) u.flash = Math.max(0, u.flash - dt * 3.2);
      if (u.lunge > 0) u.lunge = Math.max(0, u.lunge - dt * 3.4);
    }
    if (anim) {
      anim.t += dt / 0.13;
      const seg = Math.floor(anim.t);
      if (seg >= anim.path.length - 1) {
        const done = anim; anim = null;
        done.resolve();
      } else {
        const a = anim.path[seg], b = anim.path[seg + 1], f = anim.t - seg;
        anim.unit.px = a.x + (b.x - a.x) * f;
        anim.unit.py = a.y + (b.y - a.y) * f;
      }
    }
  }
  draw(ctx, view, now);
  if (view.shotMode) {
    // Screenshot scenes are static: paint a few frames (fonts, first
    // layout) then stop the loop so capture tools see an idle page.
    shotFrames += 1;
    if (shotFrames >= 4) { window.__shotReady = true; return; }
  }
  requestAnimationFrame(frame);
}

// ---- Boot + debug hook -----------------------------------------------------------

if (SHOT) {
  view.screen = 'battle';
  stageShot(view, SHOT, { refreshPlayerHighlights, showForecast, floater, burst, clearHighlights });
} else {
  view.active = activeUnit(view.battle);
  view.inspect = view.active;
}
requestAnimationFrame(frame);

// Playtest hook: lets tools/playtest.mjs drive real activations headlessly.
window.__lanternfall = {
  view,
  start: () => startBattle(0),
  summary: () => ({
    screen: view.screen, round: view.battle.round, over: view.battle.over,
    active: view.active ? `${view.active.name} (${view.active.side})` : null,
    playersAlive: livingUnits(view.battle, 'player').length,
    enemiesAlive: livingUnits(view.battle, 'enemy').length,
    logTail: view.battle.log.slice(-3).map((l) => l.text),
  }),
  // Play the active keeper with a simple greedy policy (attack best target
  // in reach after moving, else advance, else wait). Enemy turns run on
  // their own timers; the caller polls summary() between steps.
  autoStep: async () => {
    const u = view.active;
    if (!u || u.side !== 'player' || view.busy || view.battle.over) return 'not-player-turn';
    if (u.cls === 'keeper' && abilityReady(u)) {
      const hurt = livingUnits(view.battle, 'player')
        .filter((a) => a.hp < a.maxHp * 0.55 && manhattan(u.x, u.y, a.x, a.y) <= 2)
        .sort((a, b) => a.hp - b.hp)[0];
      if (hurt) { await useAbilityOn(hurt); return `mended ${hurt.name}`; }
    }
    const reach = reachableTiles(view.battle, u);
    let best = null;
    for (const node of reach.values()) {
      for (const e of livingUnits(view.battle, 'enemy')) {
        if (!canAttackFrom(view.battle, u, node.x, node.y, e)) continue;
        const ox = u.x, oy = u.y; u.x = node.x; u.y = node.y;
        const f = forecast(view.battle, u, e);
        u.x = ox; u.y = oy;
        const threat = livingUnits(view.battle, 'enemy')
          .filter((foe) => foe.id !== e.id && manhattan(node.x, node.y, foe.x, foe.y) <= foe.move + foe.range[1]).length;
        const score = (f.hit / 100) * Math.min(f.damage, e.hp) + (f.damage >= e.hp ? 14 : 0) - threat * 2.2;
        if (!best || score > best.score) best = { score, node, target: e };
      }
    }
    if (best) {
      if (best.node.cost > 0) await playerMoveTo(best.node);
      showForecast(u, best.target, {}, null, true);
      await confirmAttack();
      return `attacked ${best.target.name}`;
    }
    // Advance toward the nearest enemy, then wait.
    let dest = null, destScore = -Infinity;
    for (const node of reach.values()) {
      const foes = livingUnits(view.battle, 'enemy');
      const nearest = Math.min(...foes.map((e) => manhattan(node.x, node.y, e.x, e.y)));
      // Don't end the move inside several raiders' weapon range for free.
      const threat = foes.filter((e) => manhattan(node.x, node.y, e.x, e.y) <= e.move + e.range[1]).length;
      const score = -nearest * 2 - threat * 1.6;
      if (score > destScore) { destScore = score; dest = node; }
    }
    if (dest && dest.cost > 0) await playerMoveTo(dest);
    endActivation();
    return 'advanced';
  },
};
