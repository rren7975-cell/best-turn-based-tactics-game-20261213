// logic.js — the pure rules of Emberline Command. No DOM, no canvas, no
// timers: battle state in, events out. The browser shell (main.js) animates
// what these functions decide, and tests/sim.mjs plays whole battles with
// them headlessly, so the game that ships is the game that is tested.
//
// Activation shape: initiative order (fastest first, re-rolled each round).
// On its activation a unit may move once and act once, in either order.
// Combat: hit% is shaped by cover, high ground, marsh footing and flanking;
// damage is attack minus defence, with crits, counterattacks, knockback,
// and status effects (burn, slow, shield) ticking at activation start.

import { TERRAIN, ABILITIES, CLASSES, MAPS, GRID_W, GRID_H } from './data.js';

export const key = (x, y) => x + ',' + y;
export const manhattan = (ax, ay, bx, by) => Math.abs(ax - bx) + Math.abs(ay - by);
export const inBounds = (x, y) => x >= 0 && y >= 0 && x < GRID_W && y < GRID_H;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function makeUnit(classId, x, y, difficulty = 'normal', id = 0) {
  const c = CLASSES[classId];
  const hard = difficulty === 'hard' && c.side === 'enemy';
  const maxHp = Math.round(c.hp * (hard ? 1.2 : 1));
  return {
    id, classId, side: c.side, name: c.name, short: c.short,
    x, y, hp: maxHp, maxHp,
    move: c.move, atk: c.atk + (hard ? 2 : 0), def: c.def, spd: c.spd,
    range: [...c.range], crit: c.crit, boss: !!c.boss,
    abilities: c.abilities.map((id) => ({ id, cdLeft: 0 })),
    status: { burn: 0, slow: 0, shield: 0 },
    alive: true, hasMoved: false, hasActed: false, bonusMove: 0,
  };
}

export function createBattle(mapIndex, { difficulty = 'normal', rng } = {}) {
  const map = MAPS[mapIndex];
  const state = {
    mapIndex, map, difficulty,
    grid: map.rows.map((row) => [...row]),
    units: [], round: 1, order: [], turnIdx: 0,
    phase: 'battle', // battle | won | lost
    log: [], stats: { dealt: 0, taken: 0, kills: 0, lost: 0, heals: 0 },
    reinforcementsDone: new Set(), nextId: 1,
  };
  const spawn = (cls, x, y) => state.units.push(makeUnit(cls, x, y, difficulty, state.nextId++));
  for (const [cls, x, y] of map.playerSpawns) spawn(cls, x, y);
  for (const [cls, x, y] of map.enemySpawns) spawn(cls, x, y);
  if (map.objective === 'defend') {
    for (let y = 0; y < GRID_H; y++) for (let x = 0; x < GRID_W; x++) {
      if (state.grid[y][x] === 'S') spawn('shrine', x, y);
    }
  }
  state.order = computeInitiative(state, rng);
  return state;
}

export const terrainAt = (state, x, y) => TERRAIN[state.grid[y][x]];
export const unitAt = (state, x, y) =>
  state.units.find((u) => u.alive && u.x === x && u.y === y) || null;
export const livingUnits = (state, side) =>
  state.units.filter((u) => u.alive && (side ? u.side === side : true));
export const currentUnit = (state) =>
  state.units.find((u) => u.id === state.order[state.turnIdx]) || null;

// Fastest first; a small random jitter breaks ties differently each round.
export function computeInitiative(state, rng) {
  return livingUnits(state)
    .filter((u) => u.side !== 'shrine')
    .map((u) => ({ id: u.id, roll: u.spd * 10 + (rng ? rng.int(0, 9) : 0) }))
    .sort((a, b) => b.roll - a.roll)
    .map((e) => e.id);
}

// ------------------------------------------------------------- movement
// Dijkstra over terrain costs. Occupied tiles block passage for enemies and
// can be passed through (not stopped on) for allies — classic tactics rules.
export function reachableTiles(state, unit, extraMove = 0) {
  const budget = unit.move + unit.bonusMove + extraMove - (unit.status.slow > 0 ? 2 : 0);
  const best = new Map();
  const start = { x: unit.x, y: unit.y, cost: 0, path: [{ x: unit.x, y: unit.y }] };
  best.set(key(unit.x, unit.y), start);
  const frontier = [start];
  while (frontier.length) {
    frontier.sort((a, b) => a.cost - b.cost);
    const cur = frontier.shift();
    if (best.get(key(cur.x, cur.y)).cost < cur.cost) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!inBounds(nx, ny)) continue;
      const step = terrainAt(state, nx, ny).cost;
      if (!isFinite(step)) continue;
      const occupant = unitAt(state, nx, ny);
      if (occupant && occupant.id !== unit.id && occupant.side !== unit.side) continue;
      const cost = cur.cost + step;
      if (cost > budget) continue;
      const prev = best.get(key(nx, ny));
      if (prev && prev.cost <= cost) continue;
      const node = { x: nx, y: ny, cost, path: [...cur.path, { x: nx, y: ny }] };
      best.set(key(nx, ny), node);
      frontier.push(node);
    }
  }
  // Cannot end on an occupied tile (other than your own start).
  for (const [k, node] of best) {
    const occ = unitAt(state, node.x, node.y);
    if (occ && occ.id !== unit.id) best.delete(k);
  }
  return best;
}

export function findPath(state, unit, tx, ty) {
  const node = reachableTiles(state, unit).get(key(tx, ty));
  return node ? node.path : null;
}

// ------------------------------------------------------------- line of sight
// Bresenham between tile centres; ruins block, endpoints never do.
export function hasLineOfSight(state, x0, y0, x1, y1) {
  let dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx - dy, x = x0, y = y0;
  while (x !== x1 || y !== y1) {
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
    if (x === x1 && y === y1) break;
    if (terrainAt(state, x, y).blocksSight) return false;
  }
  return true;
}

// Ridge bonus: ranged units shoot one tile farther from high ground.
export function effectiveRange(state, unit, fromX = unit.x, fromY = unit.y) {
  const [lo, hi] = unit.range;
  const bonus = hi > 1 && terrainAt(state, fromX, fromY).highGround ? 1 : 0;
  return [lo, hi + bonus];
}

export function inRangeBand(state, unit, tx, ty, range, fromX = unit.x, fromY = unit.y) {
  const d = manhattan(fromX, fromY, tx, ty);
  return d >= range[0] && d <= range[1];
}

// All tiles a unit could attack from where it stands (for overlays).
export function attackTilesFrom(state, unit, fromX = unit.x, fromY = unit.y, range = null) {
  const [lo, hi] = range || effectiveRange(state, unit, fromX, fromY);
  const tiles = [];
  for (let y = 0; y < GRID_H; y++) for (let x = 0; x < GRID_W; x++) {
    const d = manhattan(fromX, fromY, x, y);
    if (d < lo || d > hi) continue;
    if (d > 1 && !hasLineOfSight(state, fromX, fromY, x, y)) continue;
    tiles.push({ x, y });
  }
  return tiles;
}

// ------------------------------------------------------------- combat math
// Flanking: each ally of the attacker adjacent to the defender (besides the
// attacker) adds +10 hit, capped at +20. Positioning literally pays.
export function flankBonus(state, attacker, defender) {
  let n = 0;
  for (const u of livingUnits(state, attacker.side)) {
    if (u.id === attacker.id || u.side === 'shrine') continue;
    if (manhattan(u.x, u.y, defender.x, defender.y) === 1) n++;
  }
  return Math.min(20, n * 10);
}

export function hitChance(state, attacker, defender, fromX = attacker.x, fromY = attacker.y) {
  const atkGround = terrainAt(state, fromX, fromY);
  const defGround = terrainAt(state, defender.x, defender.y);
  let hit = 85;
  const notes = [];
  if (atkGround.highGround && attacker.range[1] > 1) { hit += 10; notes.push('high ground +10'); }
  if (atkGround.unsteady) { hit -= 10; notes.push('marsh footing -10'); }
  if (defGround.cover) { hit -= defGround.cover; notes.push('thicket cover -' + defGround.cover); }
  const flank = flankBonus(state, attacker, defender);
  if (flank) { hit += flank; notes.push('flanking +' + flank); }
  return { hit: clamp(hit, 35, 98), notes };
}

export function baseDamage(state, attacker, defender, power = 1) {
  const defGround = terrainAt(state, defender.x, defender.y);
  return Math.max(1, Math.round(attacker.atk * power) - defender.def - defGround.def);
}

// What the forecast panel shows before the player commits.
export function forecastAttack(state, attacker, defender, power = 1, fromX = attacker.x, fromY = attacker.y) {
  const { hit, notes } = hitChance(state, attacker, defender, fromX, fromY);
  const dmg = baseDamage(state, attacker, defender, power);
  let counter = null;
  const d = manhattan(fromX, fromY, defender.x, defender.y);
  const [clo, chi] = effectiveRange(state, defender);
  if (defender.side !== 'shrine' && d >= clo && d <= chi &&
      (d === 1 || hasLineOfSight(state, defender.x, defender.y, fromX, fromY))) {
    const c = hitChance(state, defender, attacker);
    counter = {
      hit: c.hit,
      dmg: Math.max(1, Math.round(baseDamage(state, defender, attacker) * 0.7)),
    };
  }
  return {
    hit, dmg, crit: attacker.crit, notes,
    lethal: dmg >= defender.hp + defender.status.shield,
    counter,
  };
}

// Applies damage through shield; returns the event describing it.
export function applyDamage(state, target, amount, sourceSide) {
  let remaining = amount;
  let absorbed = 0;
  if (target.status.shield > 0) {
    absorbed = Math.min(target.status.shield, remaining);
    target.status.shield -= absorbed;
    remaining -= absorbed;
  }
  target.hp -= remaining;
  if (sourceSide === 'player') state.stats.dealt += remaining;
  if (target.side === 'player') state.stats.taken += remaining;
  const died = target.hp <= 0 && target.alive;
  if (died) {
    target.hp = 0;
    target.alive = false;
    if (target.side === 'enemy') state.stats.kills++;
    if (target.side === 'player') state.stats.lost++;
  }
  return { type: 'damage', unitId: target.id, amount: remaining, absorbed, died, x: target.x, y: target.y };
}

export function applyStatus(unit, applies) {
  if (!applies) return [];
  const events = [];
  if (applies.burn) { unit.status.burn = Math.max(unit.status.burn, applies.burn); events.push({ type: 'status', unitId: unit.id, status: 'burn' }); }
  if (applies.slow) { unit.status.slow = Math.max(unit.status.slow, applies.slow); events.push({ type: 'status', unitId: unit.id, status: 'slow' }); }
  return events;
}

// One strike: roll hit, crit, damage, statuses, knockback. No counter here;
// resolveAttack adds it so abilities can opt out.
export function strike(state, attacker, defender, rng, { power = 1, applies = null, knockback = 0 } = {}) {
  const events = [{ type: 'strike', attackerId: attacker.id, defenderId: defender.id }];
  const { hit } = hitChance(state, attacker, defender);
  if (!rng.chance(hit)) {
    events.push({ type: 'miss', attackerId: attacker.id, defenderId: defender.id, hit, x: defender.x, y: defender.y });
    return events;
  }
  const crit = rng.chance(attacker.crit);
  let dmg = baseDamage(state, attacker, defender, power) + rng.int(-1, 1);
  if (crit) dmg = Math.round(dmg * 1.5);
  dmg = Math.max(1, dmg);
  const ev = applyDamage(state, defender, dmg, attacker.side);
  ev.crit = crit;
  events.push(ev);
  if (defender.alive) {
    events.push(...applyStatus(defender, applies));
    if (knockback) events.push(...knockBack(state, attacker, defender, knockback));
  }
  return events;
}

export function knockBack(state, attacker, defender, tiles) {
  const events = [];
  const dx = Math.sign(defender.x - attacker.x);
  const dy = Math.sign(defender.y - attacker.y);
  // Push along the dominant axis.
  const stepX = Math.abs(defender.x - attacker.x) >= Math.abs(defender.y - attacker.y) ? dx : 0;
  const stepY = stepX === 0 ? dy : 0;
  for (let i = 0; i < tiles; i++) {
    const nx = defender.x + stepX, ny = defender.y + stepY;
    if (!inBounds(nx, ny)) break;
    const ground = terrainAt(state, nx, ny);
    if (ground.id === 'water') {
      // Knocked into the Coldwater: heavy damage, unit scrambles back.
      const ev = applyDamage(state, defender, 8, attacker.side);
      ev.splash = true;
      events.push(ev);
      break;
    }
    if (!isFinite(ground.cost) || unitAt(state, nx, ny)) break;
    defender.x = nx; defender.y = ny;
    events.push({ type: 'knocked', unitId: defender.id, x: nx, y: ny });
  }
  return events;
}

// Basic attack including the defender's counterattack when it can reach.
export function resolveAttack(state, attacker, defender, rng) {
  const events = strike(state, attacker, defender, rng);
  const hitLanded = events.some((e) => e.type === 'damage');
  if (hitLanded && defender.alive && defender.side !== 'shrine') {
    const d = manhattan(attacker.x, attacker.y, defender.x, defender.y);
    const [lo, hi] = effectiveRange(state, defender);
    if (d >= lo && d <= hi && (d === 1 || hasLineOfSight(state, defender.x, defender.y, attacker.x, attacker.y))) {
      events.push({ type: 'counter', attackerId: defender.id, defenderId: attacker.id });
      const { hit } = hitChance(state, defender, attacker);
      if (rng.chance(hit)) {
        const dmg = Math.max(1, Math.round(baseDamage(state, defender, attacker) * 0.7) + rng.int(-1, 1));
        events.push(applyDamage(state, attacker, dmg, defender.side));
      } else {
        events.push({ type: 'miss', attackerId: defender.id, defenderId: attacker.id, hit, x: attacker.x, y: attacker.y });
      }
    }
  }
  checkEnd(state);
  return events;
}

// ------------------------------------------------------------- abilities
export function abilityReady(unit, abilityId) {
  const slot = unit.abilities.find((a) => a.id === abilityId);
  return !!slot && slot.cdLeft <= 0;
}

// Tiles/units an ability may be aimed at right now.
export function abilityTargets(state, unit, abilityId) {
  const ab = ABILITIES[abilityId];
  const tiles = attackTilesFrom(state, unit, unit.x, unit.y, ab.range);
  if (ab.target === 'self' || ab.target === 'around') return [{ x: unit.x, y: unit.y }];
  if (ab.target === 'tile') return tiles;
  return tiles.filter(({ x, y }) => {
    const u = unitAt(state, x, y);
    if (!u) return false;
    if (ab.target === 'enemy') return u.side !== unit.side && u.side !== 'shrine' || (unit.side === 'enemy' && u.side === 'shrine');
    if (ab.target === 'ally') return u.side === unit.side || (unit.side === 'player' && u.side === 'shrine');
    return false;
  });
}

export function useAbility(state, unit, abilityId, tx, ty, rng) {
  const ab = ABILITIES[abilityId];
  const slot = unit.abilities.find((a) => a.id === abilityId);
  if (!slot || slot.cdLeft > 0) return [{ type: 'invalid' }];
  slot.cdLeft = ab.cd;
  const events = [{ type: 'ability', unitId: unit.id, abilityId, tx, ty }];
  const foe = (u) => u.alive && u.side !== unit.side && u.side !== 'shrine' ||
    (u.alive && unit.side === 'enemy' && u.side === 'shrine');

  if (ab.kind === 'dash') {
    unit.bonusMove += ab.power;
    unit.hasMoved = false;
    events.push({ type: 'dash', unitId: unit.id, amount: ab.power });
  } else if (ab.kind === 'heal') {
    const target = unitAt(state, tx, ty);
    if (target) {
      const healed = Math.min(ab.power, target.maxHp - target.hp);
      target.hp += healed;
      if (unit.side === 'player') state.stats.heals += healed;
      events.push({ type: 'heal', unitId: target.id, amount: healed, x: target.x, y: target.y });
    }
  } else if (ab.kind === 'shield') {
    const targets = ab.target === 'self'
      ? livingUnits(state, unit.side).filter((u) => manhattan(u.x, u.y, unit.x, unit.y) <= (ab.radius || 0))
      : [unitAt(state, tx, ty)].filter(Boolean);
    for (const t of targets) {
      t.status.shield = Math.max(t.status.shield, ab.power);
      if (ab.cleanse) { t.status.burn = 0; t.status.slow = 0; }
      events.push({ type: 'shield', unitId: t.id, amount: ab.power, x: t.x, y: t.y });
    }
  } else if (ab.kind === 'aoe') {
    const victims = livingUnits(state).filter((u) =>
      foe(u) && Math.abs(u.x - tx) <= ab.radius && Math.abs(u.y - ty) <= ab.radius);
    for (const v of victims) events.push(...strike(state, unit, v, rng, { power: ab.power, applies: ab.applies }));
    if (!victims.length) events.push({ type: 'whiff', x: tx, y: ty });
  } else if (ab.kind === 'line') {
    // Every foe on the straight line from the user through the target tile.
    const dx = Math.sign(tx - unit.x), dy = Math.sign(ty - unit.y);
    const straight = dx === 0 || dy === 0 || Math.abs(tx - unit.x) === Math.abs(ty - unit.y);
    const victims = [];
    if (straight) {
      let x = unit.x + dx, y = unit.y + dy;
      while (inBounds(x, y) && manhattan(unit.x, unit.y, x, y) <= ab.range[1] + 1) {
        if (terrainAt(state, x, y).blocksSight) break;
        const u = unitAt(state, x, y);
        if (u && foe(u)) victims.push(u);
        if (x === tx && y === ty) break;
        x += dx; y += dy;
      }
    }
    for (const v of victims) events.push(...strike(state, unit, v, rng, { power: ab.power, applies: ab.applies }));
    if (!victims.length) events.push({ type: 'whiff', x: tx, y: ty });
  } else if (ab.kind === 'sweep') {
    const victims = livingUnits(state).filter((u) => foe(u) && manhattan(u.x, u.y, unit.x, unit.y) === 1);
    for (const v of victims) events.push(...strike(state, unit, v, rng, { power: ab.power, applies: ab.applies }));
    if (!victims.length) events.push({ type: 'whiff', x: unit.x, y: unit.y });
  } else { // single-target damage
    const target = unitAt(state, tx, ty);
    if (target) events.push(...strike(state, unit, target, rng,
      { power: ab.power, applies: ab.applies, knockback: ab.knockback || 0 }));
  }
  checkEnd(state);
  return events;
}

// ------------------------------------------------------------- turn flow
// Burn ticks and cooldowns run at the start of a unit's own activation.
export function beginActivation(state, unit) {
  const events = [];
  unit.hasMoved = false;
  unit.hasActed = false;
  unit.bonusMove = 0;
  for (const slot of unit.abilities) slot.cdLeft = Math.max(0, slot.cdLeft - 1);
  if (unit.status.burn > 0 && unit.alive) {
    unit.status.burn--;
    const ev = applyDamage(state, unit, 3, null);
    ev.burnTick = true;
    events.push(ev);
  }
  if (unit.status.slow > 0) unit.status.slow--;
  checkEnd(state);
  return events;
}

// Moves to the next living unit; wraps into a new round (fresh initiative,
// reinforcements, defend-objective check). Returns transition events.
export function advanceTurn(state, rng) {
  const events = [];
  if (state.phase !== 'battle') return events;
  for (let guard = 0; guard < 200; guard++) {
    state.turnIdx++;
    if (state.turnIdx >= state.order.length) {
      state.round++;
      state.turnIdx = 0;
      state.order = computeInitiative(state, rng);
      events.push({ type: 'round', round: state.round });
      for (const wave of state.map.reinforcements || []) {
        if (wave.round === state.round && !state.reinforcementsDone.has(wave.round)) {
          state.reinforcementsDone.add(wave.round);
          for (const [cls, x, y] of wave.spawns) {
            if (!unitAt(state, x, y)) {
              const u = makeUnit(cls, x, y, state.difficulty, state.nextId++);
              state.units.push(u);
              events.push({ type: 'reinforcement', unitId: u.id, x, y });
            }
          }
          state.order = computeInitiative(state, rng);
        }
      }
      checkEnd(state);
      if (state.phase !== 'battle') return events;
    }
    const unit = currentUnit(state);
    if (unit && unit.alive) return events;
  }
  return events;
}

export function checkEnd(state) {
  if (state.phase !== 'battle') return state.phase;
  const players = livingUnits(state, 'player').length;
  const enemies = livingUnits(state, 'enemy').length;
  const shrine = state.units.find((u) => u.side === 'shrine');
  if (players === 0) state.phase = 'lost';
  else if (state.map.objective === 'defend') {
    if (shrine && !shrine.alive) state.phase = 'lost';
    else if (state.round > state.map.defendRounds) state.phase = 'won';
    else if (enemies === 0 && allWavesArrived(state)) state.phase = 'won';
  } else if (state.map.objective === 'boss') {
    if (!state.units.some((u) => u.boss && u.alive)) state.phase = 'won';
  } else if (enemies === 0) state.phase = 'won';
  return state.phase;
}

function allWavesArrived(state) {
  return (state.map.reinforcements || []).every((w) => state.reinforcementsDone.has(w.round));
}

// ------------------------------------------------------------- AI
// How much expected damage a tile invites next round: every foe that could
// reach shooting distance of it. The AI trades this against dealing damage.
export function tileDanger(state, unit, x, y) {
  let danger = 0;
  for (const foe of livingUnits(state)) {
    if (foe.side === unit.side || foe.side === 'shrine') continue;
    const reach = foe.move + foe.range[1];
    if (manhattan(foe.x, foe.y, x, y) <= reach) {
      danger += Math.max(1, foe.atk - unit.def) * 0.22;
    }
  }
  const ground = terrainAt(state, x, y);
  if (ground.cover) danger *= 0.75;
  if (ground.highGround) danger *= 0.9;
  return danger;
}

function targetValue(state, unit, target, expectedDmg) {
  let score = expectedDmg * 2.2;
  if (expectedDmg >= target.hp + target.status.shield) score += 26; // secure the kill
  score += (1 - target.hp / target.maxHp) * 7;                        // finish the wounded
  if (target.classId === 'mender' || target.classId === 'pyro') score += 5; // priority targets
  if (target.side === 'shrine') score += 15;                          // wraiths want the bell dark
  if (target.boss) score += 6;
  return score;
}

// Plans one full activation: best reachable tile + best action from there.
// Used for every enemy, and for both sides in the headless auto-battle.
export function aiPlanActivation(state, unit, rng) {
  const reach = reachableTiles(state, unit);
  const foes = livingUnits(state).filter((u) =>
    (u.side !== unit.side && u.side !== 'shrine') ||
    (unit.side === 'enemy' && u.side === 'shrine'));
  const allies = livingUnits(state, unit.side);
  let best = null;

  const consider = (plan) => { if (!best || plan.score > best.score) best = plan; };

  // Cohesion: straying far from the squad gets a unit focused down, so the
  // planner pays for isolation; wounded units value safety far more.
  const hurt = unit.hp / unit.maxHp < 0.4;
  // Late rounds: caution decays so no battle can stall forever.
  const desperation = state.round > 14 ? 0.3 : 1;
  const dangerWeight = (hurt ? 1.4 : 0.65) * desperation;
  const isolation = (x, y) => {
    let nearestAlly = 99;
    for (const ally of allies) {
      if (ally.id !== unit.id && ally.alive) {
        nearestAlly = Math.min(nearestAlly, manhattan(x, y, ally.x, ally.y));
      }
    }
    if (nearestAlly > 20) return 0; // last one standing: nothing to cohere with
    return Math.min(9, Math.max(0, nearestAlly - 3) * 1.5);
  };

  for (const node of reach.values()) {
    const danger = tileDanger(state, unit, node.x, node.y) * dangerWeight + isolation(node.x, node.y);
    const ground = terrainAt(state, node.x, node.y);
    const groundBonus = (ground.cover ? 2.5 : 0) + (ground.highGround && unit.range[1] > 1 ? 3 : 0);
    const moveCost = node.cost * 0.15;

    // Option: just move (toward the nearest foe / the shrine) and wait.
    let nearest = 99;
    for (const foe of foes) nearest = Math.min(nearest, manhattan(node.x, node.y, foe.x, foe.y));
    // Wraiths press the attack; both sides get bolder as rounds pass so a
    // cautious standoff across a bridge always resolves.
    const approach = (unit.side === 'enemy' ? 2.4 : 1.6) + state.round * 0.1;
    consider({
      score: -nearest * approach - danger * 0.55 + groundBonus - moveCost + rng.next() * 0.6,
      path: node.path, action: { type: 'wait' },
    });

    // Option: basic attack from this tile.
    const [lo, hi] = effectiveRange(state, unit, node.x, node.y);
    for (const foe of foes) {
      const d = manhattan(node.x, node.y, foe.x, foe.y);
      if (d < lo || d > hi) continue;
      if (d > 1 && !hasLineOfSight(state, node.x, node.y, foe.x, foe.y)) continue;
      const ghost = { ...unit, x: node.x, y: node.y };
      const f = forecastAttack(state, ghost, foe, 1, node.x, node.y);
      let score = targetValue(state, unit, foe, f.dmg * f.hit / 100) - danger * 0.8 + groundBonus - moveCost;
      if (f.counter) score -= f.counter.dmg * f.counter.hit / 100 * 1.1;
      if (unit.range[1] > 1 && d <= 1) score -= 6; // archers hate company
      consider({ score: score + rng.next() * 0.6, path: node.path, action: { type: 'attack', targetId: foe.id } });
    }

    // Option: an ability from this tile.
    for (const slot of unit.abilities) {
      if (slot.cdLeft > 0) continue;
      const ab = ABILITIES[slot.id];
      if (ab.kind === 'heal') {
        for (const ally of [...allies, ...livingUnits(state, 'shrine')]) {
          if (unit.side !== 'player' && ally.side === 'shrine') continue;
          const missing = ally.maxHp - ally.hp;
          if (missing < 5) continue;
          const d = manhattan(node.x, node.y, ally.x, ally.y);
          if (d < ab.range[0] || d > ab.range[1]) continue;
          consider({
            score: Math.min(ab.power, missing) * 2.4 - danger * 0.8 - moveCost,
            path: node.path, action: { type: 'ability', abilityId: ab.id, tx: ally.x, ty: ally.y },
          });
        }
      } else if (ab.kind === 'aoe') {
        for (const foe of foes) {
          const d = manhattan(node.x, node.y, foe.x, foe.y);
          if (d < ab.range[0] || d > ab.range[1]) continue;
          const victims = foes.filter((v) => Math.abs(v.x - foe.x) <= ab.radius && Math.abs(v.y - foe.y) <= ab.radius);
          if (!victims.length) continue;
          const total = victims.reduce((s, v) => s + targetValue(state, unit, v, baseDamage(state, unit, v, ab.power) * 0.8), 0);
          consider({
            score: total - danger * 0.8 - moveCost + (victims.length > 1 ? 8 : -4),
            path: node.path, action: { type: 'ability', abilityId: ab.id, tx: foe.x, ty: foe.y },
          });
        }
      } else if (ab.kind === 'damage') {
        for (const foe of foes) {
          const d = manhattan(node.x, node.y, foe.x, foe.y);
          if (d < ab.range[0] || d > ab.range[1]) continue;
          if (d > 1 && !hasLineOfSight(state, node.x, node.y, foe.x, foe.y)) continue;
          const expected = baseDamage(state, unit, foe, ab.power) * 0.85;
          consider({
            score: targetValue(state, unit, foe, expected) + 3 - danger * 0.8 - moveCost,
            path: node.path, action: { type: 'ability', abilityId: ab.id, tx: foe.x, ty: foe.y },
          });
        }
      } else if (ab.kind === 'sweep') {
        const victims = foes.filter((v) => manhattan(v.x, v.y, node.x, node.y) === 1);
        if (victims.length >= 2) {
          const total = victims.reduce((s, v) => s + targetValue(state, unit, v, baseDamage(state, unit, v, ab.power) * 0.85), 0);
          consider({ score: total - danger * 0.8 - moveCost, path: node.path, action: { type: 'ability', abilityId: ab.id, tx: node.x, ty: node.y } });
        }
      }
    }
  }
  return best || { score: 0, path: [{ x: unit.x, y: unit.y }], action: { type: 'wait' } };
}

// Applies a plan instantly (the shell animates the same steps visually).
export function executePlan(state, unit, plan, rng) {
  const events = [];
  const dest = plan.path[plan.path.length - 1];
  if (dest.x !== unit.x || dest.y !== unit.y) {
    events.push({ type: 'move', unitId: unit.id, path: plan.path });
    unit.x = dest.x; unit.y = dest.y;
    unit.hasMoved = true;
  }
  const a = plan.action;
  if (a.type === 'attack') {
    const target = state.units.find((u) => u.id === a.targetId);
    if (target && target.alive) events.push(...resolveAttack(state, unit, target, rng));
  } else if (a.type === 'ability') {
    events.push(...useAbility(state, unit, a.abilityId, a.tx, a.ty, rng));
  }
  unit.hasActed = true;
  checkEnd(state);
  return events;
}

// Whole battle, AI vs AI: proves every map ends and neither side is hopeless.
export function simulateAutoBattle(mapIndex, rng, difficulty = 'normal', maxRounds = 80) {
  const state = createBattle(mapIndex, { difficulty, rng });
  let activations = 0;
  while (state.phase === 'battle' && state.round <= maxRounds && activations < 4000) {
    const unit = currentUnit(state);
    if (!unit || !unit.alive) { advanceTurn(state, rng); continue; }
    beginActivation(state, unit);
    if (unit.alive && state.phase === 'battle') {
      executePlan(state, unit, aiPlanActivation(state, unit, rng), rng);
    }
    activations++;
    advanceTurn(state, rng);
  }
  return {
    phase: state.phase === 'battle' ? 'unfinished' : state.phase,
    rounds: state.round, activations,
    playersLeft: livingUnits(state, 'player').length,
    enemiesLeft: livingUnits(state, 'enemy').length,
    stats: state.stats,
  };
}
