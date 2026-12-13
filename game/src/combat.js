// Combat maths and resolution: hit/damage forecasts (what the preview
// panel shows), strike resolution with crits, counters, poison, knockback,
// and the five keeper abilities. Every function returns event objects the
// main loop turns into floating text, particles, sound and log lines.

import { ABILITIES, CRIT_CHANCE } from './config.js';
import { canAttackFrom, manhattan } from './pathfinding.js';
import { logLine, terrainAt, unitAt } from './state.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Why the numbers are what they are — shown verbatim in the forecast panel
// and in miss feedback ("MISS — pinewood cover"), so terrain always reads.
export function forecast(battle, attacker, defender, opts = {}) {
  const atkGround = terrainAt(battle, attacker.x, attacker.y);
  const defGround = terrainAt(battle, defender.x, defender.y);
  const notes = [];

  let hit = attacker.hit;
  if (atkGround.rangeBonus > 0) { hit += 10; notes.push('High ground +10% hit'); }
  if (opts.pierce) notes.push('Piercing: cover ignored, DEF halved');
  else if (defGround.cover > 0) { hit -= defGround.cover; notes.push(`${defGround.name} cover −${defGround.cover}% hit`); }
  if (defender.marked > 0) { hit += 25; notes.push('Kindle Mark +25% hit, +4 damage'); }
  hit = clamp(hit, 5, 100);

  const defTotal = opts.pierce
    ? Math.floor((defender.def + defGround.def) / 2)
    : defender.def + defGround.def;
  if (!opts.pierce && defGround.def > 0) notes.push(`${defGround.name} +${defGround.def} DEF`);
  let damage = Math.max(1, attacker.atk + (opts.bonusDamage || 0) - defTotal);
  if (defender.marked > 0) damage += 4;
  if (opts.scale) damage = Math.max(1, Math.round(damage * opts.scale));

  let counter = null;
  if (!opts.noCounter && defender.hp > damage &&
      canAttackFrom(battle, defender, defender.x, defender.y, attacker)) {
    const c = forecast(battle, defender, attacker, { noCounter: true, scale: 0.7 });
    counter = { hit: c.hit, damage: c.damage };
  }
  return { hit, damage, crit: CRIT_CHANCE, counter, notes, lethal: damage >= defender.hp };
}

function applyDamage(battle, source, target, amount) {
  target.hp = Math.max(0, target.hp - amount);
  target.flash = 1;
  if (source && source.side === 'player') battle.damageDealt += amount;
  if (target.side === 'player') battle.damageTaken += amount;
  if (target.hp === 0 && source && source.side === 'player') battle.kills += 1;
  return target.hp === 0;
}

// One strike (no counter). opts: pierce, bonusDamage, scale, label.
export function resolveStrike(battle, attacker, defender, opts = {}) {
  const f = forecast(battle, attacker, defender, { ...opts, noCounter: true });
  const events = [];
  attacker.lunge = 1;
  const dx = Math.sign(defender.x - attacker.x), dy = Math.sign(defender.y - attacker.y);
  attacker.lungeDx = dx; attacker.lungeDy = dy;

  if (!battle.rng.roll(f.hit)) {
    const coverNote = f.notes.find((n) => n.includes('cover'));
    events.push({ type: 'miss', unit: defender, text: coverNote ? 'MISS — cover!' : 'MISS' });
    logLine(battle, `${attacker.name} attacks ${defender.name} (${f.hit}%): MISS${coverNote ? ' — ' + coverNote.toLowerCase() : ''}.`, 'miss');
    return events;
  }
  const crit = battle.rng.roll(CRIT_CHANCE);
  const dmg = crit ? Math.round(f.damage * 1.5) : f.damage;
  const died = applyDamage(battle, attacker, defender, dmg);
  events.push({ type: crit ? 'crit' : 'hit', unit: defender, amount: dmg, text: crit ? `CRIT ${dmg}!` : `−${dmg}` });
  logLine(battle, `${attacker.name} hits ${defender.name} for ${dmg}${crit ? ' (CRITICAL)' : ''}. ${defender.name} HP ${defender.hp}/${defender.maxHp}.`, attacker.side === 'player' ? 'good' : 'bad');

  if (died) {
    events.push({ type: 'death', unit: defender, text: 'FALLEN' });
    logLine(battle, `${defender.name} falls!`, defender.side === 'enemy' ? 'good' : 'bad');
    return events;
  }
  // Class riders: hexers poison, brutes and the captain shove their target.
  const cls = attacker.cls;
  if (cls === 'hexer' && defender.poison === 0) {
    defender.poison = 2;
    events.push({ type: 'poison', unit: defender, text: 'POISONED' });
    logLine(battle, `${defender.name} is poisoned (3 HP at activation start, 2 rounds).`, 'bad');
  }
  if ((cls === 'brute' || cls === 'captain') && manhattan(attacker.x, attacker.y, defender.x, defender.y) === 1) {
    const nx = defender.x + dx, ny = defender.y + dy;
    if (nx >= 0 && ny >= 0 && nx < 12 && ny < 9 && isFinite(terrainAt(battle, nx, ny).cost) && !unitAt(battle, nx, ny)) {
      defender.x = nx; defender.y = ny;
      events.push({ type: 'knockback', unit: defender, text: 'SHOVED!' });
      logLine(battle, `${defender.name} is shoved back a tile!`, 'bad');
    }
  }
  return events;
}

// A full attack action: strike, then the defender's counter if it lives
// and the attacker stands inside its range.
export function resolveAttack(battle, attacker, defender, opts = {}) {
  const events = resolveStrike(battle, attacker, defender, opts);
  const struck = events.some((e) => e.type === 'hit' || e.type === 'crit');
  if (struck && defender.hp > 0 && !opts.noCounter &&
      canAttackFrom(battle, defender, defender.x, defender.y, attacker)) {
    logLine(battle, `${defender.name} counters!`, 'info');
    events.push(...resolveStrike(battle, defender, attacker, { scale: 0.7, noCounter: true }));
  }
  return events;
}

// ---- Abilities -----------------------------------------------------------

export function abilityOf(unit) {
  return unit.ability ? ABILITIES[unit.ability] : null;
}

export function abilityReady(unit) {
  return unit.ability && unit.cooldown <= 0;
}

// Tiles/units an ability can be aimed at right now.
export function abilityTargets(battle, unit) {
  const ab = abilityOf(unit);
  if (!ab) return [];
  if (ab.kind === 'sweep') {
    return battle.units.filter((u) => u.hp > 0 && u.side !== unit.side &&
      manhattan(unit.x, unit.y, u.x, u.y) === 1);
  }
  if (ab.kind === 'mend') {
    return battle.units.filter((u) => u.hp > 0 && u.side === unit.side &&
      manhattan(unit.x, unit.y, u.x, u.y) <= ab.maxRange);
  }
  if (ab.kind === 'nova') {
    const tiles = [];
    for (let y = 0; y < 9; y++) for (let x = 0; x < 12; x++) {
      const d = manhattan(unit.x, unit.y, x, y);
      if (d >= ab.minRange && d <= ab.maxRange) tiles.push({ x, y });
    }
    return tiles;
  }
  // pierce / mark: enemy units inside the ability's range band
  return battle.units.filter((u) => u.hp > 0 && u.side !== unit.side &&
    manhattan(unit.x, unit.y, u.x, u.y) >= ab.minRange &&
    manhattan(unit.x, unit.y, u.x, u.y) <= ab.maxRange);
}

// Fire the unit's ability at a target unit (sweep/mend/pierce/mark) or a
// target tile (nova). Sets the cooldown. Returns events.
export function resolveAbility(battle, unit, target) {
  const ab = abilityOf(unit);
  unit.cooldown = ab.cooldown;
  const events = [{ type: 'ability', unit, text: ab.name.toUpperCase() + '!' }];
  logLine(battle, `${unit.name} uses ${ab.name}!`, 'info');

  if (ab.kind === 'sweep') {
    for (const foe of abilityTargets(battle, unit)) {
      events.push(...resolveStrike(battle, unit, foe, { scale: 0.75, noCounter: true }));
    }
  } else if (ab.kind === 'pierce') {
    events.push(...resolveAttack(battle, unit, target, { pierce: true, bonusDamage: 4 }));
  } else if (ab.kind === 'mark') {
    target.marked = 2;
    events.push({ type: 'mark', unit: target, text: 'MARKED' });
    logLine(battle, `${target.name} is kindle-marked: +4 damage taken, +25% to be hit, 2 rounds.`, 'good');
  } else if (ab.kind === 'mend') {
    const healed = Math.min(15, target.maxHp - target.hp);
    target.hp += healed;
    const cleansed = target.poison > 0;
    target.poison = 0;
    events.push({ type: 'heal', unit: target, amount: healed, text: `+${healed} HP` });
    logLine(battle, `${unit.name} mends ${target.name} for ${healed} HP${cleansed ? ' and cleanses poison' : ''}.`, 'good');
  } else if (ab.kind === 'nova') {
    events.push({ type: 'nova', x: target.x, y: target.y, text: 'EMBER NOVA' });
    const victims = battle.units.filter((u) => u.hp > 0 && u.side !== unit.side &&
      manhattan(target.x, target.y, u.x, u.y) <= 1);
    for (const foe of victims) {
      const died = applyDamage(battle, unit, foe, 9);
      events.push({ type: 'hit', unit: foe, amount: 9, text: '−9' });
      logLine(battle, `Ember Nova burns ${foe.name} for 9. HP ${foe.hp}/${foe.maxHp}.`, 'good');
      if (died) { events.push({ type: 'death', unit: foe, text: 'FALLEN' }); logLine(battle, `${foe.name} falls!`, 'good'); }
    }
    if (!victims.length) logLine(battle, 'The nova scorches empty ground.', 'miss');
  }
  return events;
}
