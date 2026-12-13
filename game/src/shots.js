// Staged screenshot scenes (?shot=cover|forecast|enemy|victory). Each one
// arranges a real mid-battle state — positions, HP, statuses, initiative
// queue, log — then uses the same highlight/forecast code as live play, so
// screenshots are honest renders of the game's own UI.

import { attackRing, canAttackFrom } from './pathfinding.js';
import { tileCenter } from './render.js';
import { createBattle, initiativeOrder, logLine } from './state.js';

function place(battle, name, x, y, hp) {
  const u = battle.units.find((unit) => unit.name === name);
  u.x = x; u.y = y; u.px = x; u.py = y;
  if (hp !== undefined) u.hp = hp;
  return u;
}

// Put `currentName` at the front of the remaining initiative: everyone
// before them in speed order is marked acted, matching the turn-order bar.
function setActing(view, currentName) {
  const battle = view.battle;
  battle.queue = initiativeOrder(battle);
  const current = battle.units.find((u) => u.name === currentName);
  battle.queuePos = battle.queue.indexOf(current.id);
  battle.queue.forEach((id, i) => {
    const u = battle.units.find((unit) => unit.id === id);
    u.acted = i < battle.queuePos;
  });
  view.active = current;
  view.inspect = current;
  view.cursor = { x: current.x, y: current.y };
  return current;
}

function seedLog(battle, lines) {
  battle.log = [];
  for (const [text, tone] of lines) logLine(battle, text, tone);
}

export function stageShot(view, name, api) {
  view.battle = createBattle(0, 7);
  const b = view.battle;
  view.screen = 'battle';
  view.busy = false;
  view.movedFrom = null;

  if (name === 'cover') {
    // Mid-battle at the bridge: Wren acting, move range + attack ring up.
    b.round = 3;
    place(b, 'Pip', 6, 3, 21);
    place(b, 'Sable', 5, 2, 24);
    const wren = place(b, 'Wren', 7, 4, 27);
    place(b, 'Mira', 6, 5, 24);
    place(b, 'Ivo', 5, 5, 18);
    const ghor = place(b, 'Ghor', 8, 4, 19);
    ghor.marked = 2;
    place(b, 'Vex', 9, 3, 26);
    place(b, 'Nix', 10, 2, 20);
    place(b, 'Moth', 11, 5, 19);
    place(b, 'Rusk', 9, 5, 14);
    place(b, 'Ogrun', 10, 6, 33);
    place(b, 'Pell', 11, 3, 12);
    setActing(view, 'Wren');
    api.refreshPlayerHighlights();
    view.inspect = wren;
    view.cursor = { x: 7, y: 2 };
    view.pathPreview = [{ x: 7, y: 4 }, { x: 7, y: 3 }, { x: 7, y: 2 }];
    seedLog(b, [
      ['Pip kindle-marks Ghor: +4 damage taken, +25% to be hit.', 'good'],
      ['Sable hits Nix for 9 from the terrace hill.', 'good'],
      ['Moth poisons Ivo (3 HP at activation start).', 'bad'],
      ['— Round 3 —', 'info'],
      ['Wren to act: Ghor holds the bridge, marked and in reach!', 'info'],
    ]);
    view.hint = 'Wren: click Ghor on the bridge to preview the strike.';
    const c = tileCenter(8, 4);
    api.floater(c.cx, c.cy - 58, 'MARKED', '#ffd678', 20);
  } else if (name === 'forecast') {
    // Damage preview: Sable on the hill shooting a marked slinger in pines.
    b.round = 2;
    place(b, 'Pip', 6, 4, 26);
    const sable = place(b, 'Sable', 8, 3, 24);
    place(b, 'Wren', 7, 4, 30);
    place(b, 'Mira', 6, 5, 27);
    place(b, 'Ivo', 4, 5, 22);
    place(b, 'Ghor', 8, 4, 22);
    place(b, 'Vex', 9, 4, 26);
    const nix = place(b, 'Nix', 10, 3, 13);
    nix.marked = 1;
    place(b, 'Moth', 10, 5, 19);
    place(b, 'Rusk', 9, 5, 24);
    place(b, 'Ogrun', 9, 6, 36);
    place(b, 'Pell', 11, 1, 20);
    setActing(view, 'Sable');
    api.refreshPlayerHighlights();
    view.attackTiles = attackRing(b, sable);
    view.targetRings = b.units.filter((u) => u.side === 'enemy' && u.hp > 0 &&
      canAttackFrom(b, sable, sable.x, sable.y, u));
    view.inspect = sable;
    view.cursor = { x: 10, y: 3 };
    api.showForecast(sable, nix, {}, null, true);
    seedLog(b, [
      ['Pip kindle-marks Nix from the bridge approach.', 'good'],
      ['Ghor hits Wren for 7. Wren HP 30/36.', 'bad'],
      ['Sable holds the bridge: Nix hides in pinewood cover.', 'info'],
      ['Forecast: marked target, pinewood cover — confirm the shot!', 'info'],
    ]);
    view.hint = 'Click Nix again (or Enter) to loose the arrow. Esc cancels.';
  } else if (name === 'enemy') {
    // Enemy activation: the brute shoves Mira, poison and marks on show.
    b.round = 4;
    const pip = place(b, 'Pip', 7, 3, 15);
    place(b, 'Sable', 6, 2, 17);
    const wren = place(b, 'Wren', 7, 4, 19);
    wren.poison = 1;
    const mira = place(b, 'Mira', 7, 5, 12);
    place(b, 'Ivo', 5, 4, 9);
    place(b, 'Ghor', 8, 4, 8);
    place(b, 'Vex', 9, 3, 0);
    place(b, 'Nix', 10, 2, 6);
    place(b, 'Moth', 10, 5, 17);
    const rusk = place(b, 'Rusk', 9, 5, 11);
    rusk.marked = 2;
    const ogrun = place(b, 'Ogrun', 8, 5, 29);
    place(b, 'Pell', 11, 3, 0);
    setActing(view, 'Ogrun');
    api.clearHighlights();
    view.inspect = ogrun;
    view.cursor = { x: 7, y: 5 };
    view.banner = { text: 'ENEMY ACTS — OGRUN', sub: 'The brute shoves Mira off the bridge approach!', life: 999 };
    seedLog(b, [
      ['Ivo\'s Ember Nova burns Ghor and Rusk for 9 each!', 'good'],
      ['Moth hits Wren for 5 and poisons her.', 'bad'],
      ['Sable\'s Piercing Shot drops Pell! (CRITICAL 16)', 'good'],
      ['Ogrun hits Mira for 12 and shoves her back a tile!', 'bad'],
      ['Mira HP 12/29 — Mend Light is ready on her activation.', 'info'],
    ]);
    view.hint = 'Ogrun (Brute) is acting… Mira needs healing next.';
    const cm = tileCenter(mira.x, mira.y);
    api.floater(cm.cx, cm.cy - 52, '−12 SHOVED!', '#ffb3bc', 27);
    api.burst(cm.cx, cm.cy, '#ff8a7a', 16);
    const cw = tileCenter(wren.x, wren.y);
    api.floater(cw.cx, cw.cy - 64, '☠ POISONED', '#a8e063', 19);
    const cp = tileCenter(pip.x, pip.y);
    api.floater(cp.cx, cp.cy - 52, 'Pip: mark ready ✦', '#ffe08a', 18);
  } else if (name === 'victory') {
    // Late battle resolved: victory screen over the cleared bridge map.
    b.round = 6;
    place(b, 'Pip', 8, 3, 14);
    place(b, 'Sable', 7, 2, 19);
    place(b, 'Wren', 9, 4, 16);
    place(b, 'Mira', 8, 5, 22);
    place(b, 'Ivo', 7, 5, 11);
    for (const foe of b.units.filter((u) => u.side === 'enemy')) foe.hp = 0;
    b.kills = 7;
    b.damageDealt = 148;
    b.damageTaken = 63;
    b.over = 'victory';
    view.screen = 'over';
    view.active = null;
    view.inspect = b.units.find((u) => u.name === 'Wren');
    api.clearHighlights();
    seedLog(b, [
      ['Wren\'s Lantern Sweep drops Ghor and Rusk together!', 'good'],
      ['Sable hits Moth for 11. Moth falls!', 'good'],
      ['All raiders defeated — the lanterns hold!', 'info'],
    ]);
    view.hint = '';
  }
}
