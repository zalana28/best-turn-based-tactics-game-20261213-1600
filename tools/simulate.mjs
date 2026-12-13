// Balance simulation in pure Node: the enemy AI plays the raiders, a greedy
// policy (attack best expected damage with exposure penalty, mend the
// wounded, otherwise advance carefully — no mark/nova/sweep/pierce, no
// terrain play) plays the keepers. A human using abilities and cover
// should beat this floor. Usage: node tools/simulate.mjs [seeds]
import { abilityReady, forecast, resolveAbility, resolveAttack } from '../game/src/combat.js';
import { planEnemyActivation } from '../game/src/enemy-ai.js';
import { canAttackFrom, manhattan, reachableTiles } from '../game/src/pathfinding.js';
import { activeUnit, checkBattleEnd, createBattle, livingUnits, startRound, terrainCharAt } from '../game/src/state.js';
import { POISON_DAMAGE, SHRINE_HEAL } from '../game/src/config.js';

function keeperActivation(battle, u) {
  if (u.cls === 'keeper' && abilityReady(u)) {
    const hurt = livingUnits(battle, 'player')
      .filter((a) => a.hp < a.maxHp * 0.55 && manhattan(u.x, u.y, a.x, a.y) <= 2)
      .sort((a, b) => a.hp - b.hp)[0];
    if (hurt) { resolveAbility(battle, u, hurt); return; }
  }
  const reach = reachableTiles(battle, u);
  let best = null;
  for (const node of reach.values()) {
    for (const e of livingUnits(battle, 'enemy')) {
      if (!canAttackFrom(battle, u, node.x, node.y, e)) continue;
      const ox = u.x, oy = u.y; u.x = node.x; u.y = node.y;
      const f = forecast(battle, u, e);
      u.x = ox; u.y = oy;
      const threat = livingUnits(battle, 'enemy')
        .filter((foe) => foe.id !== e.id && manhattan(node.x, node.y, foe.x, foe.y) <= foe.move + foe.range[1]).length;
      const score = (f.hit / 100) * Math.min(f.damage, e.hp) + (f.damage >= e.hp ? 14 : 0) - threat * 2.2;
      if (!best || score > best.score) best = { score, node, target: e };
    }
  }
  if (best) {
    u.x = best.node.x; u.y = best.node.y;
    resolveAttack(battle, u, best.target);
    return;
  }
  let dest = null, destScore = -Infinity;
  for (const node of reach.values()) {
    const foes = livingUnits(battle, 'enemy');
    const nearest = Math.min(...foes.map((e) => manhattan(node.x, node.y, e.x, e.y)));
    const threat = foes.filter((e) => manhattan(node.x, node.y, e.x, e.y) <= e.move + e.range[1]).length;
    const score = -nearest * 2 - threat * 1.6;
    if (score > destScore) { destScore = score; dest = node; }
  }
  if (dest) { u.x = dest.x; u.y = dest.y; }
}

function simulate(mapIndex, seed) {
  const battle = createBattle(mapIndex, seed);
  for (let guard = 0; guard < 400 && !battle.over; guard++) {
    let u = activeUnit(battle);
    if (!u) {
      for (const unit of livingUnits(battle)) {
        if (terrainCharAt(battle, unit.x, unit.y) === 'S') unit.hp = Math.min(unit.maxHp, unit.hp + SHRINE_HEAL);
        if (unit.marked > 0) unit.marked -= 1;
      }
      startRound(battle);
      u = activeUnit(battle);
      if (!u) break;
    }
    if (u.cooldown > 0) u.cooldown -= 1;
    if (u.poison > 0) {
      u.poison -= 1;
      u.hp = Math.max(0, u.hp - POISON_DAMAGE);
      if (u.hp === 0) { checkBattleEnd(battle); battle.queuePos += 1; continue; }
    }
    if (u.side === 'enemy') {
      const plan = planEnemyActivation(battle, u);
      if (plan.dest) { u.x = plan.dest.x; u.y = plan.dest.y; }
      if (plan.target && plan.target.hp > 0 && canAttackFrom(battle, u, u.x, u.y, plan.target)) {
        resolveAttack(battle, u, plan.target);
      }
    } else {
      keeperActivation(battle, u);
    }
    u.acted = true;
    checkBattleEnd(battle);
    battle.queuePos += 1;
  }
  return {
    result: battle.over || 'unfinished',
    rounds: battle.round,
    keepersLeft: livingUnits(battle, 'player').length,
    raidersLeft: livingUnits(battle, 'enemy').length,
  };
}

const seeds = Number(process.argv[2] || 20);
for (const mapIndex of [0, 1]) {
  let wins = 0, rounds = 0, keepers = 0;
  const lines = [];
  for (let seed = 1; seed <= seeds; seed++) {
    const r = simulate(mapIndex, seed * 7 + mapIndex * 101);
    if (r.result === 'victory') wins += 1;
    rounds += r.rounds; keepers += r.keepersLeft;
    lines.push(`seed ${seed}: ${r.result} in ${r.rounds} rounds, keepers ${r.keepersLeft}/5, raiders left ${r.raidersLeft}`);
  }
  console.log(`Map ${mapIndex + 1}: greedy keepers win ${wins}/${seeds}, avg rounds ${(rounds / seeds).toFixed(1)}, avg keepers standing ${(keepers / seeds).toFixed(1)}`);
  for (const line of lines) console.log('  ' + line);
}
