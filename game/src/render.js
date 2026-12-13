// Canvas renderer: dusk-valley board art drawn from shapes (no image
// assets), unit tokens with class glyphs, movement/attack highlights,
// the initiative turn-order bar, side panel with unit card, damage
// forecast, action buttons and battle log, plus title/help/end overlays.

import { ABILITIES, BOARD_X, BOARD_Y, CLASSES, COLS, PANEL_W, PANEL_X, ROWS, TILE, VIEW_H, VIEW_W } from './config.js';
import { tileHash } from './random.js';
import { livingUnits, terrainAt, terrainCharAt, unitById } from './state.js';

export const FONT = '"Segoe UI", system-ui, -apple-system, sans-serif';
const INK = '#f5ead2';
const DIM = '#b8a888';
const GOLD = '#f2b04a';
const PANEL_BG = '#241a3d';
const CARD_BG = '#2e2150';

const boardCache = { battle: null, canvas: null };

export const tileCenter = (x, y) => ({ cx: BOARD_X + x * TILE + TILE / 2, cy: BOARD_Y + y * TILE + TILE / 2 });

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}
function text(ctx, str, x, y, size, color = INK, weight = 600, align = 'left') {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}
function wrap(ctx, str, x, y, maxW, size, color = INK, weight = 500, lineH = null) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  const words = str.split(' ');
  let line = '', yy = y;
  for (const w of words) {
    const trial = line ? line + ' ' + w : w;
    if (ctx.measureText(trial).width > maxW && line) {
      text(ctx, line, x, yy, size, color, weight);
      yy += lineH || size + 5;
      line = w;
    } else line = trial;
  }
  if (line) text(ctx, line, x, yy, size, color, weight);
  return yy + (lineH || size + 5);
}

// ---- Buttons (layout shared with input hit-testing) ----------------------

export function panelButtons(view) {
  const u = view.active;
  const playerTurn = u && u.side === 'player' && !view.battle.over && view.screen === 'battle';
  const ab = u && u.ability ? ABILITIES[u.ability] : null;
  const y = 356, w = (PANEL_W - 24) / 3;
  return [
    { id: 'attack', label: '⚔ Attack', sub: 'A', x: PANEL_X + 8, y, w, h: 52, enabled: !!playerTurn && !view.busy, hot: view.mode === 'target' },
    { id: 'ability', label: ab ? `✦ ${ab.name}` : '✦ Ability', sub: ab ? (u.cooldown > 0 ? `CD ${u.cooldown}` : 'Q · ready') : '—', x: PANEL_X + 12 + w, y, w, h: 52, enabled: !!playerTurn && !!ab && u.cooldown <= 0 && !view.busy, hot: view.mode === 'ability' },
    { id: 'wait', label: '➤ Wait', sub: 'Space', x: PANEL_X + 16 + w * 2, y, w, h: 52, enabled: !!playerTurn && !view.busy, hot: false },
    { id: 'undo', label: '↩ Undo move', sub: 'U', x: PANEL_X + 8, y: y + 60, w, h: 36, enabled: !!playerTurn && view.movedFrom && !view.busy, hot: false },
    { id: 'help', label: '? Help', sub: 'H', x: PANEL_X + 12 + w, y: y + 60, w, h: 36, enabled: true, hot: view.screen === 'help' },
    { id: 'restart', label: '⟳ Restart', sub: 'R', x: PANEL_X + 16 + w * 2, y: y + 60, w, h: 36, enabled: true, hot: false },
  ];
}

export function overlayButtons(view) {
  if (view.screen === 'title') {
    return [{ id: 'start', label: '▶  Begin the defence', x: VIEW_W / 2 - 170, y: 520, w: 340, h: 58, enabled: true }];
  }
  if (view.screen === 'over') {
    const btns = [];
    if (view.battle.over === 'victory' && view.battle.mapIndex === 0) {
      btns.push({ id: 'next', label: '▶  Next map: Shrine of the Last Light', x: VIEW_W / 2 - 230, y: 496, w: 460, h: 54, enabled: true });
    }
    btns.push({ id: 'again', label: '⟳  Play this map again', x: VIEW_W / 2 - 170, y: view.battle.over === 'victory' && view.battle.mapIndex === 0 ? 562 : 496, w: 340, h: 50, enabled: true });
    return btns;
  }
  if (view.screen === 'help') {
    return [{ id: 'closeHelp', label: 'Close  (H / Esc)', x: VIEW_W / 2 - 130, y: 612, w: 260, h: 46, enabled: true }];
  }
  return [];
}

function drawButton(ctx, b, view) {
  const hover = view.mouse.x >= b.x && view.mouse.x <= b.x + b.w && view.mouse.y >= b.y && view.mouse.y <= b.y + b.h;
  rr(ctx, b.x, b.y, b.w, b.h, 9);
  ctx.fillStyle = !b.enabled ? '#332a52' : b.hot ? '#8a5a1e' : hover ? '#4a3678' : '#3d2c66';
  ctx.fill();
  ctx.strokeStyle = b.hot ? GOLD : b.enabled ? '#6a549e' : '#453a66';
  ctx.lineWidth = b.hot ? 2.5 : 1.5;
  ctx.stroke();
  const cy = b.sub ? b.y + b.h / 2 - 9 : b.y + b.h / 2;
  text(ctx, b.label, b.x + b.w / 2, cy, b.h > 50 ? (b.label.length > 12 ? 15.5 : 19) : 16, b.enabled ? INK : '#7d739c', 700, 'center');
  if (b.sub) text(ctx, b.sub, b.x + b.w / 2, b.y + b.h / 2 + 14, 12, b.enabled ? DIM : '#6a618a', 600, 'center');
}

// ---- Terrain art ----------------------------------------------------------

function drawTile(ctx, battle, x, y, t) {
  const px = BOARD_X + x * TILE, py = BOARD_Y + y * TILE;
  const ch = terrainCharAt(battle, x, y);
  // Meadow base, checkerboarded so the grid reads at a glance.
  ctx.fillStyle = (x + y) % 2 === 0 ? '#557f46' : '#4d7540';
  ctx.fillRect(px, py, TILE, TILE);
  // Deterministic grass tufts.
  ctx.strokeStyle = 'rgba(20,50,26,.45)';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 3; i++) {
    const gx = px + 8 + tileHash(x, y, i) * (TILE - 16);
    const gy = py + 10 + tileHash(y, x, i + 7) * (TILE - 18);
    ctx.beginPath();
    ctx.moveTo(gx, gy); ctx.lineTo(gx - 2.5, gy - 6);
    ctx.moveTo(gx + 3, gy); ctx.lineTo(gx + 5.5, gy - 6);
    ctx.stroke();
  }
  if (ch === 'F') {
    ctx.fillStyle = '#2e5c3a';
    ctx.fillRect(px, py, TILE, TILE);
    for (let i = 0; i < 3; i++) {
      const tx = px + 16 + i * 17 + tileHash(x, y, i + 20) * 6;
      const ty = py + 40 + (i % 2) * 12;
      ctx.fillStyle = '#5a3d22';
      ctx.fillRect(tx - 2, ty, 4, 8);
      ctx.fillStyle = i % 2 ? '#1f4d2e' : '#27633c';
      for (let tier = 0; tier < 3; tier++) {
        const w = 30 - tier * 7, top = ty - 38 + tier * 11;
        ctx.beginPath();
        ctx.moveTo(tx - w / 2, top + 18); ctx.lineTo(tx + w / 2, top + 18); ctx.lineTo(tx, top);
        ctx.closePath(); ctx.fill();
      }
    }
  } else if (ch === 'H') {
    ctx.fillStyle = '#96854f';
    ctx.fillRect(px, py, TILE, TILE);
    ctx.fillStyle = '#a8945c';
    rr(ctx, px + 4, py + 12, TILE - 8, TILE - 16, 10); ctx.fill();
    ctx.fillStyle = '#bda96e';
    rr(ctx, px + 12, py + 20, TILE - 24, TILE - 30, 8); ctx.fill();
    text(ctx, '▲', px + TILE - 13, py + 13, 13, '#5e4f28', 800, 'center');
  } else if (ch === 'W' || ch === 'B') {
    const grad = ctx.createLinearGradient(px, py, px, py + TILE);
    grad.addColorStop(0, '#2a5a8a'); grad.addColorStop(1, '#1d4270');
    ctx.fillStyle = grad;
    ctx.fillRect(px, py, TILE, TILE);
    ctx.strokeStyle = 'rgba(160,210,255,.55)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 2; i++) {
      const wy = py + 18 + i * 28 + Math.sin(t / 700 + x * 1.7 + i * 2) * 2.5;
      ctx.beginPath();
      ctx.moveTo(px + 8, wy);
      ctx.quadraticCurveTo(px + TILE / 2, wy - 6, px + TILE - 8, wy);
      ctx.stroke();
    }
    if (ch === 'B') {
      ctx.fillStyle = '#9a8a72';
      ctx.fillRect(px, py + 8, TILE, TILE - 16);
      ctx.fillStyle = '#b3a284';
      for (let i = 0; i < 4; i++) ctx.fillRect(px + 3 + i * 16, py + 11, 13, TILE - 22);
      ctx.fillStyle = '#6e5f49';
      ctx.fillRect(px, py + 8, TILE, 4); ctx.fillRect(px, py + TILE - 12, TILE, 4);
    }
  } else if (ch === 'R') {
    ctx.fillStyle = '#5c5c68';
    ctx.beginPath();
    ctx.moveTo(px + 6, py + TILE - 6); ctx.lineTo(px + 16, py + 18); ctx.lineTo(px + 34, py + 6);
    ctx.lineTo(px + 52, py + 22); ctx.lineTo(px + TILE - 6, py + TILE - 6);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#74747f';
    ctx.beginPath();
    ctx.moveTo(px + 16, py + 18); ctx.lineTo(px + 34, py + 6); ctx.lineTo(px + 38, py + TILE - 6); ctx.lineTo(px + 24, py + TILE - 6);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    ctx.beginPath();
    ctx.moveTo(px + 28, py + 12); ctx.lineTo(px + 34, py + 6); ctx.lineTo(px + 41, py + 14); ctx.lineTo(px + 34, py + 17);
    ctx.closePath(); ctx.fill();
  } else if (ch === 'S') {
    ctx.fillStyle = '#7a6a3e';
    ctx.fillRect(px, py, TILE, TILE);
    ctx.strokeStyle = GOLD; ctx.lineWidth = 2;
    ctx.strokeRect(px + 5, py + 5, TILE - 10, TILE - 10);
    const glow = ctx.createRadialGradient(px + TILE / 2, py + TILE / 2, 2, px + TILE / 2, py + TILE / 2, 34);
    glow.addColorStop(0, 'rgba(255,214,120,.85)'); glow.addColorStop(1, 'rgba(255,214,120,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(px, py, TILE, TILE);
    // Lantern post
    ctx.fillStyle = '#4a3620';
    ctx.fillRect(px + TILE / 2 - 2, py + 22, 4, 34);
    ctx.fillStyle = '#ffd678';
    rr(ctx, px + TILE / 2 - 8, py + 8, 16, 18, 4); ctx.fill();
    ctx.strokeStyle = '#4a3620'; ctx.lineWidth = 2; ctx.stroke();
    text(ctx, '✦', px + TILE / 2, py + 17, 12, '#8a5a1e', 800, 'center');
  }
  ctx.strokeStyle = 'rgba(10,20,14,.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
}

// ---- Unit tokens ----------------------------------------------------------

function drawGlyph(ctx, glyph, cx, cy, s, color) {
  ctx.strokeStyle = color; ctx.fillStyle = color;
  ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath();
  if (glyph === 'sword') {
    ctx.moveTo(cx - s * .5, cy + s * .5); ctx.lineTo(cx + s * .45, cy - s * .45);
    ctx.moveTo(cx - s * .1, cy + s * .55); ctx.lineTo(cx - s * .55, cy + s * .1);
    ctx.stroke();
  } else if (glyph === 'bow') {
    ctx.arc(cx - s * .15, cy, s * .62, -1.15, 1.15);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx + s * .05, cy - s * .55); ctx.lineTo(cx + s * .05, cy + s * .55);
    ctx.moveTo(cx - s * .5, cy); ctx.lineTo(cx + s * .6, cy);
    ctx.lineWidth = 2; ctx.stroke();
  } else if (glyph === 'flame') {
    ctx.moveTo(cx, cy - s * .7);
    ctx.quadraticCurveTo(cx + s * .55, cy - s * .05, cx + s * .35, cy + s * .4);
    ctx.quadraticCurveTo(cx + s * .15, cy + s * .7, cx, cy + s * .7);
    ctx.quadraticCurveTo(cx - s * .45, cy + s * .55, cx - s * .35, cy + s * .05);
    ctx.quadraticCurveTo(cx - s * .25, cy - s * .3, cx, cy - s * .7);
    ctx.fill();
  } else if (glyph === 'lantern') {
    rr(ctx, cx - s * .38, cy - s * .45, s * .76, s * .95, 5); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy + s * .05, s * .2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(cx, cy - s * .45); ctx.lineTo(cx, cy - s * .68); ctx.stroke();
  } else if (glyph === 'eye') {
    ctx.ellipse(cx, cy, s * .68, s * .42, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, s * .22, 0, Math.PI * 2); ctx.fill();
  } else if (glyph === 'axe') {
    ctx.moveTo(cx - s * .4, cy + s * .6); ctx.lineTo(cx + s * .35, cy - s * .55); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx + s * .1, cy - s * .62);
    ctx.quadraticCurveTo(cx + s * .75, cy - s * .35, cx + s * .55, cy + s * .2);
    ctx.quadraticCurveTo(cx + s * .25, cy - s * .1, cx + s * .05, cy - s * .15);
    ctx.closePath(); ctx.fill();
  } else if (glyph === 'sling') {
    ctx.arc(cx, cy, s * .5, 0.6, 5.2); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx + s * .42, cy - s * .42, s * .2, 0, Math.PI * 2); ctx.fill();
  } else if (glyph === 'club') {
    ctx.moveTo(cx - s * .45, cy + s * .6); ctx.lineTo(cx + s * .3, cy - s * .3); ctx.lineWidth = 5; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx + s * .38, cy - s * .42, s * .3, 0, Math.PI * 2); ctx.fill();
  } else if (glyph === 'hex') {
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3 - Math.PI / 2;
      const vx = cx + Math.cos(a) * s * .62, vy = cy + Math.sin(a) * s * .62;
      if (i === 0) ctx.moveTo(vx, vy); else ctx.lineTo(vx, vy);
    }
    ctx.closePath(); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, s * .16, 0, Math.PI * 2); ctx.fill();
  } else if (glyph === 'banner') {
    ctx.moveTo(cx - s * .4, cy + s * .65); ctx.lineTo(cx - s * .4, cy - s * .65); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - s * .4, cy - s * .65); ctx.lineTo(cx + s * .6, cy - s * .45); ctx.lineTo(cx - s * .4, cy - s * .2);
    ctx.closePath(); ctx.fill();
  }
}

function drawUnit(ctx, view, u, t) {
  if (u.hp <= 0) return;
  const { cx, cy } = tileCenter(u.px, u.py);
  const lungeOff = u.lunge > 0 ? Math.sin(u.lunge * Math.PI) * 13 : 0;
  const ux = cx + u.lungeDx * lungeOff;
  const uy = cy + u.lungeDy * lungeOff + 2;
  const isActive = view.active && view.active.id === u.id && view.screen === 'battle';
  const cls = CLASSES[u.cls];

  // Shadow + active pulse ring
  ctx.fillStyle = 'rgba(0,0,0,.35)';
  ctx.beginPath(); ctx.ellipse(cx, cy + 24, 22, 7, 0, 0, Math.PI * 2); ctx.fill();
  if (isActive) {
    const pulse = 27 + Math.sin(t / 220) * 3;
    ctx.strokeStyle = GOLD; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.arc(cx, cy + 2, pulse, 0, Math.PI * 2); ctx.stroke();
    const bob = Math.sin(t / 260) * 3;
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.moveTo(cx - 8, cy - 40 + bob); ctx.lineTo(cx + 8, cy - 40 + bob); ctx.lineTo(cx, cy - 30 + bob);
    ctx.closePath(); ctx.fill();
  }
  if (view.inspect && view.inspect.id === u.id && !isActive) {
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.arc(cx, cy + 2, 27, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  }

  // Body token
  const grad = ctx.createRadialGradient(ux - 7, uy - 9, 4, ux, uy, 25);
  grad.addColorStop(0, cls.color);
  grad.addColorStop(1, u.side === 'player' ? '#7a4d16' : '#4d1626');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(ux, uy, 23, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = u.side === 'player' ? '#ffe2a8' : '#2a0f1c';
  ctx.lineWidth = 3; ctx.stroke();
  if (u.acted && !isActive) {
    ctx.fillStyle = 'rgba(24,20,40,.55)';
    ctx.beginPath(); ctx.arc(ux, uy, 23, 0, Math.PI * 2); ctx.fill();
  }
  if (u.flash > 0) {
    ctx.fillStyle = `rgba(255,255,255,${u.flash * 0.75})`;
    ctx.beginPath(); ctx.arc(ux, uy, 23, 0, Math.PI * 2); ctx.fill();
  }
  drawGlyph(ctx, cls.glyph, ux, uy, 17, '#fff7e6');

  // Ability-ready spark for keepers
  if (u.side === 'player' && u.ability && u.cooldown <= 0 && !u.acted) {
    ctx.fillStyle = '#ffe08a';
    ctx.beginPath(); ctx.arc(ux + 19, uy - 19, 6, 0, Math.PI * 2); ctx.fill();
    text(ctx, '✦', ux + 19, uy - 18.5, 10, '#7a4d16', 800, 'center');
  }

  // HP bar with numbers
  const bw = 52, bx = cx - bw / 2, by = cy - 33;
  ctx.fillStyle = 'rgba(10,8,20,.8)';
  rr(ctx, bx - 1.5, by - 1.5, bw + 3, 13, 4); ctx.fill();
  const frac = u.hp / u.maxHp;
  ctx.fillStyle = frac > 0.5 ? '#5ec95e' : frac > 0.25 ? '#f2b04a' : '#e04a5a';
  if (frac > 0) { rr(ctx, bx, by, bw * frac, 10, 3); ctx.fill(); }
  text(ctx, `${u.hp}`, cx, by + 5.5, 11, '#ffffff', 800, 'center');

  // Name pill
  ctx.font = `700 12.5px ${FONT}`;
  const nw = ctx.measureText(u.name).width + 12;
  ctx.fillStyle = u.side === 'player' ? 'rgba(58,38,10,.88)' : 'rgba(46,12,24,.88)';
  rr(ctx, cx - nw / 2, cy + 24, nw, 17, 8); ctx.fill();
  text(ctx, u.name, cx, cy + 33, 12.5, u.side === 'player' ? '#ffe2a8' : '#ffc4cc', 700, 'center');

  // Status pills
  let sx = cx - 26;
  if (u.poison > 0) {
    ctx.fillStyle = '#3d7a2e'; rr(ctx, sx, cy - 52, 34, 15, 7); ctx.fill();
    text(ctx, `PSN ${u.poison}`, sx + 17, cy - 44, 10.5, '#eaffea', 800, 'center');
    sx += 38;
  }
  if (u.marked > 0) {
    ctx.fillStyle = '#b06a1e'; rr(ctx, sx, cy - 52, 36, 15, 7); ctx.fill();
    text(ctx, `MRK ${u.marked}`, sx + 18, cy - 44, 10.5, '#fff3da', 800, 'center');
  }
}

// ---- Top bar: title + initiative turn-order -------------------------------

function drawTopBar(ctx, view) {
  const { battle } = view;
  ctx.fillStyle = 'rgba(16,11,32,.92)';
  ctx.fillRect(0, 0, VIEW_W, 82);
  ctx.fillStyle = GOLD;
  ctx.fillRect(0, 82, VIEW_W, 2);
  text(ctx, '🏮 LANTERNFALL VALE', 20, 26, 24, GOLD, 800);
  text(ctx, `${battle.map.name} · Round ${battle.round}`, 20, 56, 15, DIM, 600);
  text(ctx, 'TURN ORDER →', 318, 15, 12, DIM, 700);

  const queue = battle.queue.map((id) => unitById(battle, id)).filter(Boolean);
  const chipW = Math.min(66, (VIEW_W - 318 - 150) / Math.max(queue.length, 1) - 4);
  queue.forEach((u, i) => {
    const x = 318 + i * (chipW + 4), y = 24;
    const isCurrent = view.active && view.active.id === u.id;
    const dead = u.hp <= 0;
    rr(ctx, x, y, chipW, 50, 8);
    ctx.fillStyle = dead ? '#2a2440' : u.side === 'player' ? '#4d3812' : '#4d1a2a';
    ctx.fill();
    ctx.strokeStyle = isCurrent ? GOLD : u.side === 'player' ? '#a87c34' : '#8a4256';
    ctx.lineWidth = isCurrent ? 3 : 1.5;
    ctx.stroke();
    ctx.fillStyle = CLASSES[u.cls].color;
    ctx.beginPath(); ctx.arc(x + 13, y + 15, 8, 0, Math.PI * 2); ctx.fill();
    text(ctx, u.name.slice(0, 7), x + 24, y + 15, 12.5, dead ? '#6a618a' : INK, 700);
    const frac = Math.max(0, u.hp / u.maxHp);
    ctx.fillStyle = 'rgba(0,0,0,.5)';
    rr(ctx, x + 6, y + 32, chipW - 12, 7, 3); ctx.fill();
    if (frac > 0) {
      ctx.fillStyle = frac > 0.5 ? '#5ec95e' : frac > 0.25 ? '#f2b04a' : '#e04a5a';
      rr(ctx, x + 6, y + 32, (chipW - 12) * frac, 7, 3); ctx.fill();
    }
    if (dead) text(ctx, '✕', x + chipW - 11, y + 15, 14, '#e04a5a', 800, 'center');
    else if (u.acted && !isCurrent) text(ctx, '✓', x + chipW - 11, y + 15, 14, '#5ec95e', 800, 'center');
    if (isCurrent) text(ctx, '▶', x + chipW / 2, y - 6, 13, GOLD, 800, 'center');
  });

  const phase = battle.over ? (battle.over === 'victory' ? 'VICTORY' : 'DEFEAT')
    : view.active && view.active.side === 'player' ? 'YOUR MOVE' : 'ENEMY ACTS';
  rr(ctx, VIEW_W - 138, 20, 122, 46, 10);
  ctx.fillStyle = phase === 'YOUR MOVE' ? '#2e6b34' : phase === 'ENEMY ACTS' ? '#7a2436' : '#8a5a1e';
  ctx.fill();
  text(ctx, phase, VIEW_W - 77, 43, 16, '#ffffff', 800, 'center');
}

// ---- Side panel -------------------------------------------------------------

function drawUnitCard(ctx, view) {
  const u = view.inspect || view.active;
  const x = PANEL_X + 8, w = PANEL_W - 16;
  rr(ctx, x, BOARD_Y, w, 150, 12);
  ctx.fillStyle = CARD_BG; ctx.fill();
  ctx.strokeStyle = '#55418c'; ctx.lineWidth = 1.5; ctx.stroke();
  if (!u) return;
  const cls = CLASSES[u.cls];
  ctx.fillStyle = cls.color;
  ctx.beginPath(); ctx.arc(x + 34, BOARD_Y + 36, 24, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = u.side === 'player' ? '#ffe2a8' : '#2a0f1c'; ctx.lineWidth = 3; ctx.stroke();
  drawGlyph(ctx, cls.glyph, x + 34, BOARD_Y + 36, 18, '#fff7e6');
  text(ctx, u.name, x + 68, BOARD_Y + 24, 23, INK, 800);
  text(ctx, `${cls.title} · ${u.side === 'player' ? 'Lantern Keeper' : 'Dusk Raider'}${view.active && view.active.id === u.id ? ' · ACTING NOW' : ''}`,
    x + 68, BOARD_Y + 48, 14, u.side === 'player' ? '#ffd98a' : '#ff9aa8', 600);
  // HP bar
  const bw = w - 24;
  ctx.fillStyle = 'rgba(0,0,0,.45)';
  rr(ctx, x + 12, BOARD_Y + 66, bw, 18, 6); ctx.fill();
  const frac = Math.max(0, u.hp / u.maxHp);
  ctx.fillStyle = frac > 0.5 ? '#5ec95e' : frac > 0.25 ? '#f2b04a' : '#e04a5a';
  if (frac > 0) { rr(ctx, x + 12, BOARD_Y + 66, bw * frac, 18, 6); ctx.fill(); }
  text(ctx, `HP ${u.hp} / ${u.maxHp}`, x + w / 2, BOARD_Y + 75.5, 14, '#ffffff', 800, 'center');
  // Stat strip
  const stats = [
    ['MOV', u.move], ['RNG', u.range[0] === u.range[1] ? u.range[0] : `${u.range[0]}–${u.range[1]}`],
    ['ATK', u.atk], ['DEF', u.def], ['SPD', u.spd], ['HIT', u.hit + '%'],
  ];
  stats.forEach(([label, val], i) => {
    const sx = x + 12 + i * ((bw) / 6);
    text(ctx, label, sx + bw / 12, BOARD_Y + 100, 11.5, DIM, 700, 'center');
    text(ctx, String(val), sx + bw / 12, BOARD_Y + 118, 18, INK, 800, 'center');
  });
  const statusBits = [];
  if (u.poison > 0) statusBits.push(`☠ Poisoned (${u.poison} rounds)`);
  if (u.marked > 0) statusBits.push(`✦ Marked (${u.marked} rounds)`);
  if (u.ability) {
    const ab = ABILITIES[u.ability];
    statusBits.push(u.cooldown > 0 ? `${ab.name}: cooldown ${u.cooldown}` : `${ab.name}: READY (Q)`);
  }
  if (u.cls === 'hexer') statusBits.push('Hits poison the target');
  if (u.cls === 'brute' || u.cls === 'captain') statusBits.push('Hits shove the target back');
  text(ctx, statusBits.join('   ·   ') || 'No status effects', x + 12, BOARD_Y + 140, 13.5, '#cbb8ff', 600);
}

function drawForecast(ctx, view) {
  const x = PANEL_X + 8, w = PANEL_W - 16, y = 252;
  const fc = view.forecast;
  rr(ctx, x, y, w, 96, 12);
  if (!fc) {
    ctx.fillStyle = '#2a1f47'; ctx.fill();
    ctx.strokeStyle = '#453a66'; ctx.lineWidth = 1.5; ctx.stroke();
    const tile = view.cursor;
    const terr = terrainAt(view.battle, tile.x, tile.y);
    text(ctx, `Tile: ${terr.name}`, x + 14, y + 20, 16, GOLD, 700);
    wrap(ctx, terr.note, x + 14, y + 42, w - 28, 14.5, INK, 500, 19);
    const left = livingUnits(view.battle, 'enemy').length;
    text(ctx, `Objective: defeat all raiders — ${left} remaining`, x + 14, y + 82, 14.5, '#ffd98a', 700);
    return;
  }
  ctx.fillStyle = '#3d1f2e'; ctx.fill();
  ctx.strokeStyle = '#e04a5a'; ctx.lineWidth = 2; ctx.stroke();
  const { attacker, defender, f, abilityName } = fc;
  text(ctx, `⚔ ${attacker.name} → ${defender.name}${abilityName ? ' · ' + abilityName : ''}`, x + 14, y + 19, 17, '#ffb3bc', 800);
  text(ctx, `${f.hit}%`, x + 70, y + 52, 30, f.hit >= 75 ? '#5ec95e' : f.hit >= 50 ? '#f2b04a' : '#e04a5a', 800, 'center');
  text(ctx, 'HIT', x + 70, y + 76, 11.5, DIM, 700, 'center');
  text(ctx, `${f.damage}`, x + 160, y + 52, 30, INK, 800, 'center');
  text(ctx, `DAMAGE · crit ${f.crit}%`, x + 160, y + 76, 11.5, DIM, 700, 'center');
  if (f.lethal) {
    rr(ctx, x + 216, y + 34, 96, 34, 8);
    ctx.fillStyle = '#e04a5a'; ctx.fill();
    text(ctx, '☠ LETHAL', x + 264, y + 52, 16, '#ffffff', 800, 'center');
  } else if (f.counter) {
    text(ctx, `Counter: ${f.counter.hit}% · ${f.counter.damage} dmg`, x + 264, y + 46, 14.5, '#ff9aa8', 700, 'center');
    text(ctx, `${defender.name} strikes back`, x + 264, y + 66, 12.5, DIM, 600, 'center');
  } else {
    text(ctx, 'No counter', x + 264, y + 52, 15, '#5ec95e', 700, 'center');
  }
  if (f.notes.length) {
    let note = f.notes.join(' · ');
    ctx.font = `600 12.5px ${FONT}`;
    while (ctx.measureText(note).width > w - 28 && note.length > 4) note = note.slice(0, -2);
    if (note !== f.notes.join(' · ')) note += '…';
    text(ctx, note, x + 14, y + 88, 12.5, '#cbb8ff', 600);
  }
}

function drawLog(ctx, view) {
  const x = PANEL_X + 8, w = PANEL_W - 16, y = 462;
  rr(ctx, x, y, w, 196, 12);
  ctx.fillStyle = '#1e1638'; ctx.fill();
  ctx.strokeStyle = '#453a66'; ctx.lineWidth = 1.5; ctx.stroke();
  text(ctx, 'BATTLE LOG', x + 14, y + 18, 13, DIM, 800);
  const tones = { plain: '#d8cdb2', info: '#9fd0ff', good: '#8fe38f', bad: '#ff9aa8', miss: '#cbb8ff' };
  const lines = view.battle.log.slice(-8);
  lines.forEach((line, i) => {
    const alpha = 0.55 + 0.45 * ((i + 1) / lines.length);
    ctx.globalAlpha = alpha;
    let s = line.text;
    ctx.font = `500 14px ${FONT}`;
    while (ctx.measureText(s).width > w - 28 && s.length > 4) s = s.slice(0, -2);
    if (s !== line.text) s += '…';
    text(ctx, s, x + 14, y + 44 + i * 20, 14, tones[line.tone] || tones.plain, 500);
    ctx.globalAlpha = 1;
  });
  text(ctx, view.hint || '', x + 14, y + 180, 13.5, GOLD, 700);
}

// ---- Overlays ---------------------------------------------------------------

function dim(ctx, alpha = 0.72) {
  ctx.fillStyle = `rgba(10,6,24,${alpha})`;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}

function drawTitle(ctx, view) {
  dim(ctx, 0.62);
  const cx = VIEW_W / 2;
  // Row of glowing lanterns
  for (let i = 0; i < 7; i++) {
    const lx = cx - 270 + i * 90, ly = 118 + Math.sin(i * 1.4) * 10;
    const glow = ctx.createRadialGradient(lx, ly, 2, lx, ly, 46);
    glow.addColorStop(0, 'rgba(255,214,120,.9)'); glow.addColorStop(1, 'rgba(255,214,120,0)');
    ctx.fillStyle = glow; ctx.fillRect(lx - 46, ly - 46, 92, 92);
    ctx.fillStyle = '#ffd678';
    rr(ctx, lx - 11, ly - 14, 22, 28, 6); ctx.fill();
    ctx.strokeStyle = '#7a4d16'; ctx.lineWidth = 2.5; ctx.stroke();
    text(ctx, '✦', lx, ly + 1, 15, '#8a5a1e', 800, 'center');
  }
  text(ctx, 'LANTERNFALL VALE', cx, 208, 64, GOLD, 800, 'center');
  text(ctx, 'A turn-based tactics defence of the last lit valley', cx, 252, 21, INK, 600, 'center');
  wrap(ctx, 'Five lantern keepers — blade, archer, embermage, healer and scout — hold the river bridge against dusk raiders. Units act in speed order, shown on the turn bar. Pinewood gives cover, hills extend range, the shrine heals. Mark a foe, then strike it down; mend your wounded; never let the lanterns go out.',
    cx - 400, 296, 800, 18, '#e8dcc0', 500, 27);
  const rows = [
    ['Click a blue tile', 'move the acting keeper (path preview on hover)'],
    ['Click a raider in range', 'see hit % / damage / counter, click again to strike'],
    ['Q or ✦ button', 'use the keeper\'s ability (sweep, pierce, nova, mend, mark)'],
    ['Space', 'wait — end this keeper\'s activation'],
    ['Arrows / WSD + Enter', 'keyboard cursor · Tab inspects units · U undo · H help'],
  ];
  rows.forEach(([k, v], i) => {
    text(ctx, k, cx - 400, 420 + i * 30, 16.5, GOLD, 700);
    text(ctx, v, cx - 120, 420 + i * 30, 16.5, INK, 500);
  });
  for (const b of overlayButtons(view)) drawButton(ctx, b, view);
}

function drawHelp(ctx, view) {
  dim(ctx, 0.8);
  const cx = VIEW_W / 2;
  rr(ctx, cx - 460, 60, 920, 600, 16);
  ctx.fillStyle = PANEL_BG; ctx.fill();
  ctx.strokeStyle = GOLD; ctx.lineWidth = 2; ctx.stroke();
  text(ctx, 'HOW TO PLAY — LANTERNFALL VALE', cx, 102, 28, GOLD, 800, 'center');
  const lines = [
    ['Turn order', 'Every round, all units act once in SPD order (bar at the top). Gold ring = acting now, ✓ = done.'],
    ['Moving', 'Blue tiles are reachable; terrain costs points (pinewood/hill = 2, river/rock impassable). Hover shows the path. U undoes a move before you act.'],
    ['Attacking', 'Red-ringed raiders are in weapon range. Click one for the forecast: hit %, damage, crit, counter. Click again (or Enter) to confirm. Archers cannot shoot adjacent tiles; hills add +1 range.'],
    ['Terrain', 'Pinewood: attackers −20% hit, +2 DEF. Hill: +10% hit, +1 DEF, +1 range. Shrine: cover, +1 DEF, heals 4/round. Bridge: the chokepoint.'],
    ['Abilities (Q)', 'Wren sweeps all adjacent foes · Sable pierces cover · Ivo novas an area · Mira mends + cleanses · Pip marks (+4 dmg, +25% hit taken). Cooldowns tick on that keeper\'s activations.'],
    ['Status', 'Hexers poison (3 HP when the victim activates). Brutes and the captain shove you a tile. Watch the PSN / MRK pills.'],
    ['Winning', 'Defeat every raider. Clear map 1 to unlock the shrine map with Captain Varg. If all keepers fall, the lanterns go out.'],
    ['Keys', 'Arrows/WSD cursor · Enter confirm · Esc cancel · A attack mode · Q ability · Space wait · Tab inspect · M mute · R restart'],
  ];
  let y = 148;
  for (const [k, v] of lines) {
    text(ctx, k, cx - 420, y, 17, GOLD, 800);
    y = wrap(ctx, v, cx - 250, y, 670, 16, INK, 500, 22) + 10;
  }
  for (const b of overlayButtons(view)) drawButton(ctx, b, view);
}

function drawOver(ctx, view) {
  dim(ctx, 0.66);
  const cx = VIEW_W / 2;
  const b = view.battle;
  const win = b.over === 'victory';
  text(ctx, win ? '🏮 THE LANTERNS HOLD!' : '🌑 THE LANTERNS GO OUT', cx, 196, 52, win ? GOLD : '#ff9aa8', 800, 'center');
  text(ctx, win
    ? (b.mapIndex === 0 ? 'The bridge is safe — but the raiders regroup at the shrine…' : 'Captain Varg is driven off. The vale stays lit tonight.')
    : 'The keepers have fallen and dusk takes the valley. Try again, keeper.',
    cx, 244, 20, INK, 600, 'center');
  const standing = livingUnits(b, 'player').length;
  const stats = [
    ['Rounds', b.round], ['Raiders defeated', b.kills],
    ['Damage dealt', b.damageDealt], ['Damage taken', b.damageTaken],
    ['Keepers standing', `${standing} / 5`],
  ];
  stats.forEach(([k, v], i) => {
    const sx = cx - 360 + i * 180;
    rr(ctx, sx - 78, 300, 156, 92, 12);
    ctx.fillStyle = CARD_BG; ctx.fill();
    ctx.strokeStyle = '#55418c'; ctx.lineWidth = 1.5; ctx.stroke();
    text(ctx, String(v), sx, 336, 36, GOLD, 800, 'center');
    text(ctx, k, sx, 370, 14, DIM, 700, 'center');
  });
  // Surviving keepers row
  livingUnits(b, 'player').forEach((u, i, arr) => {
    const sx = cx + (i - (arr.length - 1) / 2) * 92;
    ctx.fillStyle = CLASSES[u.cls].color;
    ctx.beginPath(); ctx.arc(sx, 448, 26, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffe2a8'; ctx.lineWidth = 3; ctx.stroke();
    drawGlyph(ctx, CLASSES[u.cls].glyph, sx, 448, 19, '#fff7e6');
    text(ctx, `${u.name} ${u.hp}HP`, sx, 488, 14, INK, 700, 'center');
  });
  for (const btn of overlayButtons(view)) drawButton(ctx, btn, view);
}

// ---- Main draw --------------------------------------------------------------

export function draw(ctx, view, t) {
  const { battle } = view;
  const bg = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  bg.addColorStop(0, '#1d1438'); bg.addColorStop(0.55, '#241a3d'); bg.addColorStop(1, '#17102a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  // Board frame + tiles. Terrain is static within a battle, so it is
  // painted once to an offscreen canvas and blitted each frame (keeps the
  // render loop cheap on modest hardware); only highlights/units redraw.
  ctx.fillStyle = '#120c24';
  rr(ctx, BOARD_X - 6, BOARD_Y - 6, COLS * TILE + 12, ROWS * TILE + 12, 12); ctx.fill();
  if (boardCache.battle !== battle) {
    boardCache.battle = battle;
    boardCache.canvas = document.createElement('canvas');
    boardCache.canvas.width = VIEW_W;
    boardCache.canvas.height = VIEW_H;
    const bctx = boardCache.canvas.getContext('2d');
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) drawTile(bctx, battle, x, y, 0);
  }
  ctx.drawImage(boardCache.canvas, 0, 0);

  // Highlights
  const fillTile = (x, y, style) => {
    ctx.fillStyle = style;
    ctx.fillRect(BOARD_X + x * TILE + 2, BOARD_Y + y * TILE + 2, TILE - 4, TILE - 4);
  };
  if (view.reach) {
    for (const node of view.reach.values()) {
      if (node.cost === 0) continue;
      fillTile(node.x, node.y, 'rgba(80,160,255,.34)');
      ctx.strokeStyle = 'rgba(140,200,255,.8)'; ctx.lineWidth = 1.5;
      ctx.strokeRect(BOARD_X + node.x * TILE + 2.5, BOARD_Y + node.y * TILE + 2.5, TILE - 5, TILE - 5);
    }
  }
  if (view.attackTiles) {
    for (const tile of view.attackTiles) fillTile(tile.x, tile.y, 'rgba(255,70,70,.20)');
  }
  if (view.abilityTiles) {
    for (const tile of view.abilityTiles) fillTile(tile.x, tile.y, 'rgba(190,110,255,.30)');
  }
  if (view.targetRings) {
    for (const u of view.targetRings) {
      const { cx, cy } = tileCenter(u.x, u.y);
      ctx.strokeStyle = '#ff5a6e'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(cx, cy + 2, 29, 0, Math.PI * 2); ctx.stroke();
      text(ctx, '🎯', cx + 24, cy - 24, 16, '#fff', 700, 'center');
    }
  }
  // Path preview
  if (view.pathPreview && view.pathPreview.length > 1) {
    ctx.strokeStyle = '#ffe08a'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.setLineDash([2, 9]);
    ctx.beginPath();
    view.pathPreview.forEach((p, i) => {
      const { cx, cy } = tileCenter(p.x, p.y);
      if (i === 0) ctx.moveTo(cx, cy); else ctx.lineTo(cx, cy);
    });
    ctx.stroke();
    ctx.setLineDash([]);
    const end = view.pathPreview[view.pathPreview.length - 1];
    const { cx, cy } = tileCenter(end.x, end.y);
    ctx.strokeStyle = '#ffe08a'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(cx, cy, 12, 0, Math.PI * 2); ctx.stroke();
  }
  // Cursor brackets
  if (view.screen === 'battle' && view.cursor) {
    const px = BOARD_X + view.cursor.x * TILE, py = BOARD_Y + view.cursor.y * TILE;
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3;
    const L = 14;
    for (const [cx0, cy0, dx, dy] of [[px, py, 1, 1], [px + TILE, py, -1, 1], [px, py + TILE, 1, -1], [px + TILE, py + TILE, -1, -1]]) {
      ctx.beginPath();
      ctx.moveTo(cx0 + dx * L, cy0); ctx.lineTo(cx0, cy0); ctx.lineTo(cx0, cy0 + dy * L);
      ctx.stroke();
    }
  }

  // Units (sorted by row for overlap sanity)
  const sorted = [...battle.units].sort((a, b) => a.py - b.py);
  for (const u of sorted) drawUnit(ctx, view, u, t);

  // Particles + floating text
  for (const p of view.particles) {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }
  for (const f of view.floaters) {
    ctx.globalAlpha = Math.min(1, f.life * 1.6);
    ctx.font = `800 ${f.size}px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(10,6,24,.85)';
    ctx.strokeText(f.text, f.x, f.y);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
    ctx.globalAlpha = 1;
  }

  // Round banner
  if (view.banner && view.banner.life > 0) {
    ctx.globalAlpha = Math.min(1, view.banner.life);
    const bw = 460;
    rr(ctx, BOARD_X + (COLS * TILE - bw) / 2, BOARD_Y + 14, bw, 84, 14);
    ctx.fillStyle = 'rgba(18,12,36,.88)'; ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 2.5; ctx.stroke();
    text(ctx, view.banner.text, BOARD_X + COLS * TILE / 2, BOARD_Y + 46, 34, GOLD, 800, 'center');
    if (view.banner.sub) text(ctx, view.banner.sub, BOARD_X + COLS * TILE / 2, BOARD_Y + 78, 16, INK, 600, 'center');
    ctx.globalAlpha = 1;
  }

  drawTopBar(ctx, view);

  // Side panel
  rr(ctx, PANEL_X, BOARD_Y - 6, PANEL_W, ROWS * TILE + 12, 12);
  ctx.fillStyle = PANEL_BG; ctx.fill();
  ctx.strokeStyle = '#453a66'; ctx.lineWidth = 1.5; ctx.stroke();
  drawUnitCard(ctx, view);
  drawForecast(ctx, view);
  for (const b of panelButtons(view)) drawButton(ctx, b, view);
  drawLog(ctx, view);

  if (view.screen === 'title') drawTitle(ctx, view);
  else if (view.screen === 'help') drawHelp(ctx, view);
  else if (view.screen === 'over') drawOver(ctx, view);
}
