// shots.js — deterministic staged scenes for the entry screenshots
// (?shot=cover|forecast|ability|boss&seed=7). Each scene builds a real
// battle through logic.js, then places units mid-fight with wounds, status
// effects, a combat log and the exact overlay that sells the system:
// move range + path, damage forecast, AoE targeting, and the boss stand.
// The shell freezes time in shot mode, so every render is identical.

import {
  createBattle, reachableTiles, attackTilesFrom, forecastAttack,
  abilityTargets, key,
} from './logic.js';
import { makeRng } from './rng.js';

function place(state, classId, nth, x, y, hp, status = {}) {
  const unit = state.units.filter((u) => u.classId === classId)[nth];
  if (!unit) return null;
  unit.x = x; unit.y = y; unit.vx = x; unit.vy = y;
  if (hp !== undefined) { unit.hp = hp; unit.displayHp = hp; }
  Object.assign(unit.status, status);
  unit.facing = unit.side === 'player' ? 1 : -1;
  unit.flash = 0;
  return unit;
}

function finishScene(G, state, { round, active, order, log, hover }) {
  state.round = round;
  state.order = order.map((u) => u.id);
  state.turnIdx = order.indexOf(active);
  G.state = state;
  G.screen = 'battle';
  G.active = active;
  G.mode = 'idle';
  G.forecast = null;
  G.targeting = null;
  G.inspect = null;
  G.log = log.map(([text, color]) => ({ text, color }));
  G.hover = hover || null;
  G.cursor = { x: active.x, y: active.y };
  G.banner = null;
  G.particles = [];
  G.floaters = [];
  G.projectiles = [];
  G.t = 2.35; // a flattering frozen moment for idle bob and lantern flicker
  G.reach = reachableTiles(state, active);
  G.attackTiles = attackTilesFrom(state, active);
  G.pathPreview = null;
  if (hover) {
    const node = G.reach.get(key(hover.x, hover.y));
    if (node && node.cost > 0) G.pathPreview = node.path;
  }
  for (const u of state.units) {
    if (u.vx === undefined) { u.vx = u.x; u.vy = u.y; }
    if (u.displayHp === undefined) u.displayHp = u.hp;
  }
}

export function stageShot(G, name, seed) {
  const rng = makeRng(seed + ':shot');

  if (name === 'forecast') {
    const s = createBattle(0, { rng });
    const blade = place(s, 'blade', 0, 8, 4, 26, { shield: 5 });
    const archer = place(s, 'archer', 0, 5, 1, 23);
    const pyro = place(s, 'pyro', 0, 6, 5, 17);
    const mender = place(s, 'mender', 0, 6, 3, 25);
    const lancer = place(s, 'lancer', 0, 9, 5, 21);
    const brute = place(s, 'brute', 0, 9, 4, 18, { burn: 1 });
    const brute2 = place(s, 'brute', 1, 10, 3, 29);
    const spitter = place(s, 'spitter', 0, 11, 2, 19);
    const spitter2 = place(s, 'spitter', 1, 11, 5, 12);
    const flanker = place(s, 'flanker', 0, 10, 6, 15);
    const flanker2 = place(s, 'flanker', 1, 9, 7, 21, { slow: 1 });
    blade.hasMoved = true;
    finishScene(G, s, {
      round: 3, active: blade,
      order: [flanker, archer, lancer, blade, mender, spitter, pyro, brute, brute2, spitter2, flanker2],
      log: [
        ['— Round 3 —', '#ffe0ae'],
        ['Scout shoots Brute for 6 from the ridge.', '#ffd9a0'],
        ['Lancer skewers Shade — knocked back!', '#ffd9a0'],
        ['Mender shields Blade (shield 5).', '#9fd8ff'],
        ['Brute is ablaze!', '#ff9a3c'],
        ['Blade Warden to act.', '#a8e6a1'],
      ],
      hover: { x: 9, y: 4 },
    });
    G.mode = 'forecast';
    G.forecast = { attacker: blade, defender: brute, f: forecastAttack(s, blade, brute) };
    G.inspect = brute;
    G.reach = null;
    G.pathPreview = null;
    return;
  }

  if (name === 'ability') {
    const s = createBattle(1, { rng });
    const shrine = place(s, 'shrine', 0, 3, 4, 31);
    const blade = place(s, 'blade', 0, 5, 4, 24, { shield: 8 });
    const archer = place(s, 'archer', 0, 2, 1, 19);
    const pyro = place(s, 'pyro', 0, 7, 4, 21);
    const mender = place(s, 'mender', 0, 4, 5, 22);
    const lancer = place(s, 'lancer', 0, 6, 6, 16);
    const brute = place(s, 'brute', 0, 9, 4, 27);
    const brute2 = place(s, 'brute', 1, 10, 2, 33);
    const spitter = place(s, 'spitter', 0, 9, 3, 14);
    const flanker = place(s, 'flanker', 0, 10, 5, 21);
    const flanker2 = place(s, 'flanker', 1, 11, 7, 11, { burn: 2 });
    finishScene(G, s, {
      round: 4, active: pyro,
      order: [flanker, archer, lancer, blade, mender, spitter, pyro, brute, brute2, flanker2],
      log: [
        ['— Round 4 —', '#ffe0ae'],
        ['More wraiths pour in from the dark!', '#ffb0a8'],
        ['Brute hammers the shrine for 8.', '#ffb0a8'],
        ['Mender mends the shrine for 13.', '#a8e6a1'],
        ['Blade raises Lantern Bulwark.', '#9fd8ff'],
        ['Pyromancer to act.', '#a8e6a1'],
      ],
      hover: { x: 9, y: 4 },
    });
    G.mode = 'targeting';
    G.targeting = { abilityId: 'sunburst', tiles: abilityTargets(s, pyro, 'sunburst') };
    G.reach = null;
    G.attackTiles = null;
    G.pathPreview = null;
    G.hoverTerrain = { name: 'Sunburst', blurb: '' };
    return;
  }

  if (name === 'boss') {
    const s = createBattle(2, { rng });
    const blade = place(s, 'blade', 0, 8, 4, 17, { shield: 6 });
    const archer = place(s, 'archer', 0, 6, 2, 15);
    const pyro = place(s, 'pyro', 0, 6, 6, 13);
    const mender = place(s, 'mender', 0, 5, 4, 21);
    const lancer = place(s, 'lancer', 0, 8, 5, 12);
    const tyrant = place(s, 'tyrant', 0, 9, 4, 38, { burn: 2 });
    const brute = place(s, 'brute', 0, 10, 3, 15);
    const brute2 = place(s, 'brute', 1, 9, 6, 28);
    const spitter = place(s, 'spitter', 0, 11, 2, 19);
    const flanker = place(s, 'flanker', 0, 10, 7, 9, { slow: 1 });
    finishScene(G, s, {
      round: 4, active: blade,
      order: [flanker, archer, lancer, blade, mender, spitter, pyro, tyrant, brute, brute2],
      log: [
        ['— Round 4 —', '#ffe0ae'],
        ['The Pyre Tyrant uses Pyre Slam!', '#d8b8ff'],
        ['Lancer takes 9. Blade takes 7.', '#ffb0a8'],
        ['Pyro kindles the Tyrant — ablaze!', '#ff9a3c'],
        ['Scout crits Brute for 14!', '#ffd166'],
        ['Blade Warden to act.', '#a8e6a1'],
      ],
      hover: { x: 7, y: 4 },
    });
    return;
  }

  // cover: the richest mid-battle moment — scout on the ridge with move
  // range and path preview, the bridge fight below, wraiths closing in.
  const s = createBattle(0, { rng });
  const blade = place(s, 'blade', 0, 6, 4, 24, { shield: 5 });
  const archer = place(s, 'archer', 0, 5, 1, 23);
  const pyro = place(s, 'pyro', 0, 4, 5, 18);
  const mender = place(s, 'mender', 0, 3, 4, 20);
  const lancer = place(s, 'lancer', 0, 6, 3, 19);
  const brute = place(s, 'brute', 0, 8, 4, 21, { burn: 1 });
  const brute2 = place(s, 'brute', 1, 9, 5, 30);
  const spitter = place(s, 'spitter', 0, 8, 2, 12);
  const spitter2 = place(s, 'spitter', 1, 11, 5, 19);
  const flanker = place(s, 'flanker', 0, 8, 6, 14);
  const flanker2 = place(s, 'flanker', 1, 9, 7, 21, { slow: 1 });
  finishScene(G, s, {
    round: 3, active: archer,
    order: [flanker, lancer, blade, archer, mender, spitter, pyro, brute, brute2, spitter2, flanker2],
    log: [
      ['— Round 3 —', '#ffe0ae'],
      ['Lancer skewers Shade for 8.', '#ffd9a0'],
      ['Blade uses Cinder Slash — Brute ablaze!', '#ff9a3c'],
      ['Spitter spits ash at Mender for 5.', '#ffb0a8'],
      ['Mender shields Blade (shield 5).', '#9fd8ff'],
      ['Longbow Scout to act — ridge bonus ready.', '#a8e6a1'],
    ],
    hover: { x: 6, y: 2 },
  });
}
