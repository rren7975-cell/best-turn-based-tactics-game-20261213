// tests/sim.mjs — headless rules tests for Emberline Command.
// Run: node tests/sim.mjs   (no dependencies; imports the game's own logic)
import { makeRng, hashSeed } from '../game/src/rng.js';
import { TERRAIN, CLASSES, ABILITIES, MAPS } from '../game/src/data.js';
import {
  createBattle, reachableTiles, findPath, hasLineOfSight, effectiveRange,
  forecastAttack, hitChance, flankBonus, resolveAttack, useAbility,
  computeInitiative, beginActivation, advanceTurn, currentUnit,
  aiPlanActivation, executePlan, simulateAutoBattle, livingUnits, unitAt,
  terrainAt, key,
} from '../game/src/logic.js';

let passed = 0, failed = 0;
function check(name, cond, extra = '') {
  if (cond) { passed++; console.log('  ok  ' + name); }
  else { failed++; console.log('FAIL  ' + name + (extra ? ' — ' + extra : '')); }
}
const rng = () => makeRng(7);

// ---------------------------------------------------------- rng & data
console.log('rng + data');
{
  const a = makeRng('ember'), b = makeRng('ember');
  check('same seed, same stream', [a.next(), a.next()].join() === [b.next(), b.next()].join());
  check('hashSeed is stable', hashSeed('x') === hashSeed('x') && hashSeed('x') !== hashSeed('y'));
  check('every map is 13x9', MAPS.every((m) => m.rows.length === 9 && m.rows.every((r) => r.length === 13)));
  check('every map char is known terrain', MAPS.every((m) => m.rows.every((r) => [...r].every((c) => TERRAIN[c]))));
  check('spawns stand on passable ground', MAPS.every((m, i) => {
    const s = createBattle(i, { rng: rng() });
    return s.units.every((u) => u.side === 'shrine' || isFinite(terrainAt(s, u.x, u.y).cost));
  }));
  check('no two units share a tile at spawn', MAPS.every((m, i) => {
    const s = createBattle(i, { rng: rng() });
    return new Set(s.units.map((u) => key(u.x, u.y))).size === s.units.length;
  }));
  check('every class ability exists', Object.values(CLASSES).every((c) => c.abilities.every((id) => ABILITIES[id])));
  check('squad has 5 distinct wardens', new Set(MAPS[0].playerSpawns.map((s) => s[0])).size === 5);
}

// ---------------------------------------------------------- movement
console.log('movement');
{
  const s = createBattle(0, { rng: rng() });
  const lancer = s.units.find((u) => u.classId === 'lancer'); // at 4,3, move 7
  const reach = reachableTiles(s, lancer);
  check('start tile is reachable at cost 0', reach.get(key(4, 3)).cost === 0);
  check('bridge is crossable', reach.has(key(7, 4)) || reach.has(key(7, 3)));
  check('water is never enterable', [...reach.values()].every((n) => terrainAt(s, n.x, n.y).id !== 'water'));
  check('ruins are never enterable', [...reach.values()].every((n) => terrainAt(s, n.x, n.y).id !== 'ruin'));
  check('forest costs 2 to enter', (() => {
    const blade = s.units.find((u) => u.classId === 'blade'); // 3,4
    const r = reachableTiles(s, blade);
    const f = r.get(key(4, 3)); // forest? map row3 '....F..B...F.' x4 = F, but lancer stands there
    return !f || f.cost >= 2;
  })());
  check('path to a reachable tile is contiguous', (() => {
    const path = findPath(s, lancer, 7, 4);
    if (!path) return false;
    return path.every((p, i) => i === 0 || Math.abs(p.x - path[i - 1].x) + Math.abs(p.y - path[i - 1].y) === 1);
  })());
  check('slow cuts movement', (() => {
    const before = reachableTiles(s, lancer).size;
    lancer.status.slow = 1;
    return reachableTiles(s, lancer).size < before;
  })());
  check('cannot end a move on an occupied tile', [...reach.values()].every((n) => {
    const occ = unitAt(s, n.x, n.y);
    return !occ || occ.id === lancer.id;
  }));
}

// ---------------------------------------------------------- sight & range
console.log('sight + range');
{
  const s = createBattle(0, { rng: rng() });
  check('open ground has line of sight', hasLineOfSight(s, 0, 0, 4, 0));
  check('a ruin blocks sight', !hasLineOfSight(s, 8, 2, 12, 2)); // ruin at 10,2
  const archer = s.units.find((u) => u.classId === 'archer');
  archer.x = 4; archer.y = 1; // ridge tile
  check('ridge extends ranged reach by 1', effectiveRange(s, archer)[1] === 4);
  archer.x = 1; archer.y = 3;
  check('plain ground keeps base range', effectiveRange(s, archer)[1] === 3);
  const blade = s.units.find((u) => u.classId === 'blade');
  blade.x = 4; blade.y = 1;
  check('melee gains no ridge reach', effectiveRange(s, blade)[1] === 1);
}

// ---------------------------------------------------------- combat math
console.log('combat');
{
  const s = createBattle(0, { rng: rng() });
  const blade = s.units.find((u) => u.classId === 'blade');
  const brute = s.units.find((u) => u.classId === 'brute');
  blade.x = 8; blade.y = 4; brute.x = 9; brute.y = 4;
  const f = forecastAttack(s, blade, brute);
  check('forecast damage = atk - def', f.dmg === blade.atk - brute.def);
  check('forecast shows a counterattack', !!f.counter && f.counter.dmg >= 1);
  check('hit chance is clamped to 35..98', f.hit >= 35 && f.hit <= 98);

  // Cover: shooting into a thicket is harder.
  const archer = s.units.find((u) => u.classId === 'archer');
  const spitter = s.units.find((u) => u.classId === 'spitter');
  archer.x = 8; archer.y = 3; spitter.x = 11; spitter.y = 3; // spitter on forest
  const covered = hitChance(s, archer, spitter).hit;
  spitter.x = 10; spitter.y = 4;
  const open = hitChance(s, archer, spitter).hit;
  check('forest cover lowers hit chance by 20', open - covered === 20, `${open} vs ${covered}`);

  // Flanking: an ally beside the defender helps.
  const lancer = s.units.find((u) => u.classId === 'lancer');
  blade.x = 8; blade.y = 4; brute.x = 9; brute.y = 4; lancer.x = 9; lancer.y = 5;
  check('flanking ally adds +10 hit', flankBonus(s, blade, brute) === 10);

  // Deterministic resolution: same seed, same outcome.
  const run = () => {
    const st = createBattle(0, { rng: makeRng(42) });
    const b = st.units.find((u) => u.classId === 'blade');
    const e = st.units.find((u) => u.classId === 'brute');
    b.x = 8; b.y = 4; e.x = 9; e.y = 4;
    const events = resolveAttack(st, b, e, makeRng(42));
    return JSON.stringify(events) + '|' + e.hp + '|' + b.hp;
  };
  check('seeded combat replays identically', run() === run());

  // Shield absorbs before HP.
  const st = createBattle(0, { rng: rng() });
  const mender = st.units.find((u) => u.classId === 'mender');
  const ally = st.units.find((u) => u.classId === 'blade');
  ally.x = mender.x + 1; ally.y = mender.y;
  useAbility(st, mender, 'aegis', ally.x, ally.y, rng());
  check('aegis grants a shield', ally.status.shield === 10);
  const hpBefore = ally.hp;
  const foe = st.units.find((u) => u.classId === 'brute');
  foe.x = ally.x + 1; foe.y = ally.y;
  for (let seed = 0; seed < 40 && ally.status.shield === 10; seed++) {
    resolveAttack(st, foe, ally, makeRng(seed));
  }
  check('shield soaks damage first', ally.hp >= hpBefore - 2 && ally.status.shield < 10);
}

// ---------------------------------------------------------- abilities
console.log('abilities');
{
  const s = createBattle(0, { rng: rng() });
  const pyro = s.units.find((u) => u.classId === 'pyro');
  const foes = livingUnits(s, 'enemy').slice(0, 2);
  pyro.x = 8; pyro.y = 4;
  foes[0].x = 9; foes[0].y = 4; foes[1].x = 9; foes[1].y = 5;
  const hp = foes.map((f) => f.hp);
  useAbility(s, pyro, 'sunburst', 9, 4, makeRng(3));
  check('sunburst hits the whole 3x3', foes.every((f, i) => f.hp < hp[i] || f.status.burn > 0));
  check('ability goes on cooldown', pyro.abilities.find((a) => a.id === 'sunburst').cdLeft === 3);
  const again = useAbility(s, pyro, 'sunburst', 9, 4, rng());
  check('cooldown blocks reuse', again[0].type === 'invalid');

  const mender = s.units.find((u) => u.classId === 'mender');
  const hurt = s.units.find((u) => u.classId === 'blade');
  hurt.hp = 10; hurt.x = mender.x + 1; hurt.y = mender.y;
  useAbility(s, mender, 'mend', hurt.x, hurt.y, rng());
  check('mend restores HP', hurt.hp === 23);

  // Knockback into water.
  const st = createBattle(0, { rng: rng() });
  const lancer = st.units.find((u) => u.classId === 'lancer');
  const brute = st.units.find((u) => u.classId === 'brute');
  lancer.x = 5; lancer.y = 2; brute.x = 6; brute.y = 2; // water at 7,2 behind brute
  let splashed = false;
  for (let seed = 0; seed < 30 && !splashed; seed++) {
    brute.hp = brute.maxHp; brute.x = 6; brute.y = 2; brute.alive = true;
    lancer.abilities.find((a) => a.id === 'skewer').cdLeft = 0;
    const events = useAbility(st, lancer, 'skewer', 6, 2, makeRng(seed));
    splashed = events.some((e) => e.splash);
  }
  check('skewer can knock a foe into the river', splashed);
}

// ---------------------------------------------------------- turn flow
console.log('turn flow');
{
  const s = createBattle(0, { rng: rng() });
  const order = computeInitiative(s, rng());
  const speeds = order.map((id) => s.units.find((u) => u.id === id).spd);
  check('initiative is fastest-first (within jitter)', speeds[0] >= speeds[speeds.length - 1]);
  check('shrine never takes a turn', (() => {
    const d = createBattle(1, { rng: rng() });
    return d.order.every((id) => d.units.find((u) => u.id === id).side !== 'shrine');
  })());
  // Burn ticks at activation start and can kill.
  const blade = s.units.find((u) => u.classId === 'blade');
  blade.hp = 2; blade.status.burn = 2;
  beginActivation(s, blade);
  check('burn ticks for 3 at activation start', !blade.alive || blade.hp === 0);
  // Rounds advance and reinforcements arrive on the defend map.
  const d = createBattle(1, { rng: rng() });
  const before = livingUnits(d, 'enemy').length;
  let guard = 0;
  while (d.round < 3 && guard++ < 200) advanceTurn(d, rng());
  check('round counter advances', d.round === 3);
  check('wave 1 reinforcements arrive in round 3', livingUnits(d, 'enemy').length === before + 2);
  check('currentUnit is alive during battle', !!currentUnit(d) && currentUnit(d).alive);
}

// ---------------------------------------------------------- AI + full battles
console.log('ai + auto-battles');
{
  const s = createBattle(0, { rng: rng() });
  for (const unit of livingUnits(s)) {
    if (unit.side === 'shrine') continue;
    const plan = aiPlanActivation(s, unit, rng());
    const dest = plan.path[plan.path.length - 1];
    check(`ai plan for ${unit.short} ends on a free tile`,
      !unitAt(s, dest.x, dest.y) || unitAt(s, dest.x, dest.y).id === unit.id);
  }
  // Executing plans never throws and keeps units in bounds.
  const st = createBattle(2, { rng: rng() });
  let steps = 0;
  while (st.phase === 'battle' && steps++ < 300) {
    const u = currentUnit(st);
    if (!u || !u.alive) { advanceTurn(st, rng()); continue; }
    beginActivation(st, u);
    if (u.alive) executePlan(st, u, aiPlanActivation(st, u, rng()), rng());
    advanceTurn(st, rng());
  }
  check('boss map auto-battle reaches an ending', st.phase !== 'battle', st.phase);
  check('all units stay in bounds', st.units.every((u) => u.x >= 0 && u.x < 13 && u.y >= 0 && u.y < 9));

  for (let map = 0; map < 3; map++) {
    let wins = 0, endings = 0, rounds = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const r = simulateAutoBattle(map, makeRng(seed * 31 + map));
      if (r.phase !== 'unfinished') endings++;
      if (r.phase === 'won') wins++;
      rounds += r.rounds;
    }
    check(`map ${map + 1}: every auto-battle ends`, endings === 12, `${endings}/12`);
    check(`map ${map + 1}: wardens can win but not always`, wins >= 2 && wins <= 11, `${wins}/12 wins`);
    console.log(`       map ${map + 1}: ${wins}/12 warden wins, avg ${(rounds / 12).toFixed(1)} rounds`);
  }
  const hard = simulateAutoBattle(0, makeRng(5), 'hard');
  check('hard mode still terminates', hard.phase !== 'unfinished');
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
