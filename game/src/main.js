// main.js — the shell of Emberline Command: owns the game object, the turn
// flow (initiative activations, enemy AI turns animated step by step), mouse
// and keyboard input, the animation queue (movement, lunges, projectiles,
// particles, floating numbers), campaign progress in localStorage, and the
// seeded-RNG / screenshot-staging URL parameters. All rules live in
// logic.js; all drawing lives in render.js and art.js.

import { ABILITIES, CLASSES, MAPS, TERRAIN } from './data.js';
import {
  createBattle, currentUnit, reachableTiles, attackTilesFrom, forecastAttack,
  resolveAttack, useAbility, abilityTargets, abilityReady, beginActivation,
  advanceTurn, aiPlanActivation, executePlan, unitAt, terrainAt, key,
  livingUnits, effectiveRange, manhattan, hasLineOfSight,
} from './logic.js';
import { makeRng } from './rng.js';
import { SoundBank } from './audio.js';
import { drawGame, tileCenter, BOARD_X, BOARD_Y, TILE, TERRAIN_BLURB } from './render.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
const SEED = params.get('seed') || String(Math.floor(Math.random() * 1e9));

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const sound = new SoundBank();

// ------------------------------------------------------------ persistence
const SAVE_KEY = 'emberline-command-v1';
function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) return { unlocked: 0, cleared: [false, false, false], difficulty: 'normal', muted: false, ...JSON.parse(raw) };
  } catch { /* private mode: play without saving */ }
  return { unlocked: 0, cleared: [false, false, false], difficulty: 'normal', muted: false };
}
function storeSave() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      unlocked: G.unlocked, cleared: G.cleared, difficulty: G.difficulty, muted: G.muted,
    }));
  } catch { /* ignore */ }
}
const save = loadSave();
sound.setMuted(save.muted);

// ------------------------------------------------------------ game object
const G = {
  screen: 'title', state: null, t: 0, mouse: { x: -99, y: -99 }, buttons: [],
  difficulty: save.difficulty, unlocked: save.unlocked, cleared: save.cleared,
  muted: save.muted, active: null, mode: 'idle', reach: null, attackTiles: null,
  targeting: null, forecast: null, hover: null, hoverTerrain: null,
  pathPreview: null, cursor: null, inspect: null, log: [], banner: null,
  particles: [], floaters: [], projectiles: [], shake: 0, help: false,
  paused: false, canUndo: false, endLine: '', rng: makeRng(SEED), shotMode: !!SHOT,
};
let animQueue = [];
let undoSnapshot = null;
let turnTimer = 0;

function log(text, color) {
  G.log.push({ text, color });
  if (G.log.length > 60) G.log.shift();
}

function showBanner(text, sub, seconds = 1.6) {
  G.banner = { text, sub, alpha: 0, life: seconds, maxLife: seconds };
}

// ------------------------------------------------------------ animation
function enqueue(anim) { animQueue.push({ t: 0, ...anim }); }
function wait(seconds, done) { enqueue({ dur: seconds, update() {}, done }); }
const busy = () => animQueue.length > 0;

function updateAnims(dt) {
  if (!animQueue.length) return;
  const anim = animQueue[0];
  anim.t += dt;
  const k = Math.min(1, anim.t / anim.dur);
  if (anim.update) anim.update(k);
  if (k >= 1) {
    animQueue.shift();
    if (anim.done) anim.done();
  }
}

function spawnParticles(x, y, color, n = 14, speed = 90) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.3 + Math.random() * 0.9);
    G.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40,
      life: 0.55 + Math.random() * 0.4, maxLife: 0.9,
      size: 2 + Math.random() * 3, color,
    });
  }
}

function floater(x, y, text, color, size = 21) {
  G.floaters.push({ x, y, text, color, size, life: 1.15 });
}

function animateMove(unit, path, done) {
  if (!path || path.length < 2) { done && done(); return; }
  const points = path.map((p) => ({ x: p.x, y: p.y }));
  const total = points.length - 1;
  let lastStep = -1;
  enqueue({
    dur: Math.max(0.22, total * 0.13),
    update(k) {
      const pos = k * total;
      const i = Math.min(total - 1, Math.floor(pos));
      const frac = pos - i;
      unit.vx = points[i].x + (points[i + 1].x - points[i].x) * frac;
      unit.vy = points[i].y + (points[i + 1].y - points[i].y) * frac;
      if (points[i + 1].x !== points[i].x) unit.facing = points[i + 1].x > points[i].x ? 1 : -1;
      if (i !== lastStep) { lastStep = i; sound.step(); }
    },
    done() {
      unit.vx = unit.x; unit.vy = unit.y;
      done && done();
    },
  });
}

// Turns logic events into sights and sounds, one beat at a time.
function animateEvents(events, attacker) {
  const nameOf = (id) => {
    const u = G.state.units.find((x) => x.id === id);
    return u ? u.short : '?';
  };
  for (const ev of events) {
    if (ev.type === 'strike' || ev.type === 'counter') {
      const from = G.state.units.find((u) => u.id === ev.attackerId);
      const to = G.state.units.find((u) => u.id === ev.defenderId);
      if (!from || !to) continue;
      const ranged = manhattan(from.x, from.y, to.x, to.y) > 1;
      if (ranged) {
        const a = tileCenter(from.x, from.y), b = tileCenter(to.x, to.y);
        enqueue({
          dur: 0.34,
          update(k) {
            if (k === 0 || !G.projectiles.length) {
              G.projectiles = [{
                x: a.x, y: a.y - 14, vx: b.x - a.x, vy: b.y - a.y,
                kind: from.classId === 'archer' ? 'arrow' : 'ember',
              }];
              if (from.classId === 'archer') sound.bow(); else sound.fire();
            }
            const p = G.projectiles[0];
            if (p) {
              p.x = a.x + (b.x - a.x) * k;
              p.y = a.y - 14 + (b.y - a.y) * k - Math.sin(k * Math.PI) * 26;
            }
          },
          done() { G.projectiles = []; },
        });
      } else {
        // Melee lunge toward the target and back.
        const dx = Math.sign(to.x - from.x) * 0.32;
        const dy = Math.sign(to.y - from.y) * 0.32;
        from.facing = to.x >= from.x ? 1 : -1;
        enqueue({
          dur: 0.3,
          update(k) {
            const swing = Math.sin(k * Math.PI);
            from.vx = from.x + dx * swing;
            from.vy = from.y + dy * swing;
            if (k > 0.4 && !from._swung) {
              from._swung = true;
              if (from.classId === 'lancer') sound.lance(); else sound.sword();
            }
          },
          done() { from.vx = from.x; from.vy = from.y; from._swung = false; },
        });
      }
    } else if (ev.type === 'damage') {
      const target = G.state.units.find((u) => u.id === ev.unitId);
      enqueue({
        dur: 0.34,
        update(k) {
          if (k === 0 && target) {
            target.flash = 1;
            const c = tileCenter(ev.x, ev.y);
            const label = ev.splash ? `-${ev.amount} splash!` : ev.burnTick ? `-${ev.amount} burn` : `-${ev.amount}`;
            floater(c.x, c.y - 34, label, ev.crit ? '#ffd166' : '#ff9a8a', ev.crit ? 27 : 21);
            if (ev.crit) floater(c.x, c.y - 58, 'CRIT!', '#ffd166', 17);
            if (ev.absorbed) floater(c.x, c.y - 12, `shield -${ev.absorbed}`, '#9fd8ff', 15);
            spawnParticles(c.x, c.y - 8, ev.burnTick ? '#ff9a3c' : '#ffb0a8', ev.crit ? 22 : 13);
            if (ev.crit || (target && target.boss)) G.shake = Math.max(G.shake, 0.55);
            if (ev.crit) sound.crit(); else if (ev.burnTick) sound.burn(); else sound.hit();
            log(`${nameOf(ev.unitId)} takes ${ev.amount}${ev.crit ? ' (crit!)' : ''}${ev.splash ? ' — into the river!' : ''}`,
              target && target.side === 'player' ? '#ffb0a8' : '#ffd9a0');
          }
          if (target) target.flash = Math.max(0, 1 - k * 1.6);
        },
        done() { if (target) target.flash = 0; },
      });
      if (ev.died && target) {
        enqueue({
          dur: 0.55,
          update(k) {
            if (k === 0) {
              target.dying = 1;
              const c = tileCenter(target.x, target.y);
              spawnParticles(c.x, c.y - 10, CLASSES[target.classId].color, 30, 130);
              floater(c.x, c.y - 44, target.side === 'player' ? 'FALLEN' : 'EXTINGUISHED',
                target.side === 'player' ? '#ff8a7a' : '#a8e6a1', 19);
              sound.death();
              log(`${target.name} ${target.side === 'player' ? 'has fallen.' : 'is extinguished.'}`,
                target.side === 'player' ? '#ff8a7a' : '#a8e6a1');
            }
            target.dying = 1 - k;
          },
          done() { target.dying = 0; },
        });
      }
    } else if (ev.type === 'miss') {
      enqueue({
        dur: 0.3,
        update(k) {
          if (k === 0) {
            const c = tileCenter(ev.x, ev.y);
            floater(c.x, c.y - 36, 'MISS', '#cfd8ff', 19);
            sound.miss();
            log(`${nameOf(ev.attackerId)} misses ${nameOf(ev.defenderId)} (${ev.hit}% to hit).`, '#b8aed0');
          }
        },
      });
    } else if (ev.type === 'heal') {
      enqueue({
        dur: 0.4,
        update(k) {
          if (k === 0) {
            const c = tileCenter(ev.x, ev.y);
            floater(c.x, c.y - 36, `+${ev.amount}`, '#a8e6a1', 22);
            spawnParticles(c.x, c.y - 6, '#ffe9a8', 16, 55);
            sound.heal();
            log(`${nameOf(ev.unitId)} mended for ${ev.amount}.`, '#a8e6a1');
          }
        },
      });
    } else if (ev.type === 'shield') {
      enqueue({
        dur: 0.34,
        update(k) {
          if (k === 0) {
            const c = tileCenter(ev.x, ev.y);
            floater(c.x, c.y - 36, `shield ${ev.amount}`, '#9fd8ff', 17);
            spawnParticles(c.x, c.y - 10, '#9fd8ff', 12, 60);
            sound.shield();
          }
        },
      });
    } else if (ev.type === 'status') {
      const target = G.state.units.find((u) => u.id === ev.unitId);
      if (target) {
        log(`${target.short} is ${ev.status === 'burn' ? 'ablaze!' : 'slowed.'}`,
          ev.status === 'burn' ? '#ff9a3c' : '#a8d8ff');
      }
    } else if (ev.type === 'ability') {
      const ab = ABILITIES[ev.abilityId];
      const user = G.state.units.find((u) => u.id === ev.unitId);
      if (user && ab) {
        log(`${user.short} uses ${ab.name}!`, user.side === 'player' ? '#ffe0ae' : '#d8b8ff');
        if (ab.kind === 'aoe') {
          const c = tileCenter(ev.tx, ev.ty);
          enqueue({
            dur: 0.4,
            update(k) {
              if (k === 0) {
                sound.fire();
                G.shake = Math.max(G.shake, 0.45);
                spawnParticles(c.x, c.y, '#ff9a3c', 42, 180);
                spawnParticles(c.x, c.y, '#ffd166', 24, 120);
              }
            },
          });
        }
      }
    } else if (ev.type === 'reinforcement') {
      const c = tileCenter(ev.x, ev.y);
      enqueue({
        dur: 0.4,
        update(k) {
          if (k === 0) {
            spawnParticles(c.x, c.y, '#b79ced', 24, 100);
            floater(c.x, c.y - 36, 'REINFORCEMENT', '#d8b8ff', 15);
            sound.banner();
          }
        },
      });
    }
  }
}

// ------------------------------------------------------------ turn flow
function refreshOverlays() {
  const unit = G.active;
  G.reach = null;
  G.attackTiles = null;
  G.pathPreview = null;
  if (!unit || unit.side !== 'player' || G.state.phase !== 'battle') return;
  if (G.mode === 'idle' || G.mode === 'forecast') {
    if (!unit.hasMoved) G.reach = reachableTiles(G.state, unit);
    if (!unit.hasActed) G.attackTiles = attackTilesFrom(G.state, unit);
  }
  updatePathPreview();
}

function updatePathPreview() {
  G.pathPreview = null;
  if (G.reach && G.hover && G.mode === 'idle') {
    const node = G.reach.get(key(G.hover.x, G.hover.y));
    if (node && node.cost > 0) G.pathPreview = node.path;
  }
}

function startBattle(mapIndex) {
  G.rng = makeRng(`${SEED}:${mapIndex}`);
  G.state = createBattle(mapIndex, { difficulty: G.difficulty, rng: G.rng });
  for (const u of G.state.units) { u.vx = u.x; u.vy = u.y; u.displayHp = u.hp; u.flash = 0; u.facing = u.side === 'player' ? 1 : -1; }
  G.screen = 'battle';
  G.log = [];
  G.particles = []; G.floaters = []; G.projectiles = [];
  animQueue = [];
  G.forecast = null; G.targeting = null; G.inspect = null;
  G.paused = false; G.help = false;
  log(G.state.map.intro, '#ffe0ae');
  log(`Objective: ${G.state.map.objectiveText}.`, '#a8e6a1');
  showBanner(G.state.map.name, G.state.map.objectiveText, 2.0);
  sound.bell();
  beginActivationFlow();
}

function beginActivationFlow() {
  const s = G.state;
  if (s.phase !== 'battle') { finishBattle(); return; }
  const unit = currentUnit(s);
  if (!unit) { advanceAndContinue(); return; }
  G.active = unit;
  G.mode = unit.side === 'player' ? 'idle' : 'enemy';
  G.forecast = null; G.targeting = null; G.canUndo = false;
  undoSnapshot = null;
  G.cursor = { x: unit.x, y: unit.y };
  const events = beginActivation(s, unit);
  if (events.length) animateEvents(events, unit);
  if (!unit.alive || s.phase !== 'battle') {
    wait(0.5, () => advanceAndContinue());
    refreshOverlays();
    return;
  }
  if (unit.side === 'player') {
    log(`${unit.name} to act.`, '#a8e6a1');
    refreshOverlays();
  } else {
    refreshOverlays();
    wait(0.5, () => enemyAct(unit));
  }
}

function enemyAct(unit) {
  if (G.state.phase !== 'battle' || !unit.alive) { advanceAndContinue(); return; }
  const plan = aiPlanActivation(G.state, unit, G.rng);
  const dest = plan.path[plan.path.length - 1];
  const targetName = plan.action.type === 'attack'
    ? (G.state.units.find((u) => u.id === plan.action.targetId) || {}).short
    : null;
  log(targetName ? `${unit.short} closes on ${targetName}…` : `${unit.short} prowls…`, '#d8b8ff');
  // Animate the walk first; logic position lands with the sprite.
  const fromX = unit.x, fromY = unit.y;
  unit.x = dest.x; unit.y = dest.y;
  animateMove(unit, plan.path, () => {
    unit.x = fromX; unit.y = fromY; // executePlan re-applies the move
    const events = executePlan(G.state, unit, plan, G.rng);
    animateEvents(events.filter((e) => e.type !== 'move'), unit);
    wait(0.42, () => advanceAndContinue());
  });
}

function advanceAndContinue() {
  const events = advanceTurn(G.state, G.rng);
  for (const ev of events) {
    if (ev.type === 'round') {
      showBanner(`Round ${ev.round}`, G.state.map.objectiveText, 1.3);
      log(`— Round ${ev.round} —`, '#ffe0ae');
      sound.banner();
    }
    if (ev.type === 'reinforcement') {
      const u = G.state.units.find((x) => x.id === ev.unitId);
      if (u) { u.vx = u.x; u.vy = u.y; u.displayHp = u.hp; u.facing = -1; }
      log('More wraiths pour in from the dark!', '#ffb0a8');
    }
  }
  animateEvents(events.filter((e) => e.type === 'reinforcement'), null);
  if (G.state.phase !== 'battle') {
    wait(0.9, finishBattle);
    G.active = null;
    refreshOverlays();
    return;
  }
  beginActivationFlow();
}

function finishBattle() {
  const s = G.state;
  const won = s.phase === 'won';
  G.screen = won ? 'won' : 'lost';
  G.active = null;
  G.reach = null; G.attackTiles = null;
  if (won) {
    G.cleared[s.mapIndex] = true;
    G.unlocked = Math.max(G.unlocked, Math.min(MAPS.length - 1, s.mapIndex + 1));
    storeSave();
    sound.victory();
    G.endLine = s.mapIndex === MAPS.length - 1
      ? 'The Tyrant is ash on the wind. Dawn comes up clean.'
      : 'The bell rings over a quiet valley — for tonight.';
  } else {
    sound.defeat();
    G.endLine = s.map.objective === 'defend' && s.units.some((u) => u.side === 'shrine' && !u.alive)
      ? 'The shrine flame guttered out. The dark takes the valley.'
      : 'The last lantern fell. The Emberline is broken.';
  }
}

// ------------------------------------------------------------ player actions
function playerMoveTo(node) {
  const unit = G.active;
  undoSnapshot = { x: unit.x, y: unit.y };
  G.canUndo = true;
  const path = node.path;
  unit.x = node.x; unit.y = node.y;
  unit.hasMoved = true;
  G.reach = null; G.pathPreview = null;
  animateMove(unit, path, () => {
    refreshOverlays();
    maybeEndActivation();
  });
}

function playerAttack(defender) {
  const unit = G.active;
  unit.hasActed = true;
  G.canUndo = false;
  G.forecast = null;
  G.mode = 'idle';
  const events = resolveAttack(G.state, unit, defender, G.rng);
  animateEvents(events, unit);
  refreshOverlays();
  wait(0.45, () => maybeEndActivation(true));
}

function playerAbility(abilityId, tx, ty) {
  const unit = G.active;
  const ab = ABILITIES[abilityId];
  unit.hasActed = true;
  G.canUndo = false;
  G.targeting = null;
  G.mode = 'idle';
  const events = useAbility(G.state, unit, abilityId, tx, ty, G.rng);
  animateEvents(events, unit);
  if (ab.kind === 'dash') {
    log(`${unit.short} slips away — move again.`, '#a8e6a1');
  }
  refreshOverlays();
  wait(0.45, () => maybeEndActivation(true));
}

function playerWait() {
  const unit = G.active;
  if (!unit.hasActed) {
    unit.status.shield = Math.max(unit.status.shield, 3);
    const c = tileCenter(unit.x, unit.y);
    floater(c.x, c.y - 36, 'brace +3 shield', '#9fd8ff', 16);
    log(`${unit.short} braces behind the lantern light.`, '#9fd8ff');
    sound.shield();
  }
  endPlayerActivation();
}

function maybeEndActivation(afterAction = false) {
  const unit = G.active;
  if (!unit || G.state.phase !== 'battle') {
    if (G.state.phase !== 'battle') wait(0.6, () => advanceAndContinue());
    return;
  }
  if (unit.hasActed && unit.hasMoved) endPlayerActivation();
  else if (afterAction && unit.hasActed && !unit.hasMoved) {
    // May still move; the Wait button ends the activation.
    refreshOverlays();
  }
}

function endPlayerActivation() {
  G.reach = null; G.attackTiles = null; G.forecast = null; G.targeting = null;
  G.mode = 'enemy';
  wait(0.3, () => advanceAndContinue());
}

function startTargeting(abilityId) {
  const unit = G.active;
  const ab = ABILITIES[abilityId];
  if (!abilityReady(unit, abilityId)) return;
  sound.select();
  if (ab.target === 'self' || ab.target === 'around') {
    playerAbility(abilityId, unit.x, unit.y);
    return;
  }
  G.mode = 'targeting';
  G.forecast = null;
  G.targeting = { abilityId, tiles: abilityTargets(G.state, unit, abilityId) };
  G.reach = null; G.attackTiles = null;
  log(`${ab.name}: choose a target.`, '#ffe0ae');
}

function cancelModes() {
  if (G.mode === 'forecast' || G.mode === 'targeting') {
    G.mode = 'idle';
    G.forecast = null;
    G.targeting = null;
    refreshOverlays();
    sound.click();
    return true;
  }
  return false;
}

// ------------------------------------------------------------ input
function boardTileAt(mx, my) {
  const x = Math.floor((mx - BOARD_X) / TILE);
  const y = Math.floor((my - BOARD_Y) / TILE);
  return x >= 0 && y >= 0 && x < 13 && y < 9 ? { x, y } : null;
}

function dispatchButton(action) {
  sound.ensure();
  sound.startAmbient();
  if (action.startsWith('map:')) { sound.click(); startBattle(Number(action.slice(4))); return; }
  if (action.startsWith('ability:')) { startTargeting(action.slice(8)); return; }
  switch (action) {
    case 'title':
      G.screen = 'title';
      G.state = createBattle(0, { difficulty: G.difficulty, rng: makeRng(SEED) });
      for (const u of G.state.units) { u.vx = u.x; u.vy = u.y; u.displayHp = u.hp; }
      sound.click();
      break;
    case 'difficulty':
      G.difficulty = G.difficulty === 'hard' ? 'normal' : 'hard';
      storeSave(); sound.click();
      break;
    case 'mute':
      G.muted = !G.muted;
      sound.setMuted(G.muted);
      storeSave();
      break;
    case 'help': G.help = true; sound.click(); break;
    case 'close-help': G.help = false; sound.click(); break;
    case 'resume': G.paused = false; sound.click(); break;
    case 'wait': if (G.mode === 'idle' && !busy()) playerWait(); break;
    case 'undo':
      if (G.canUndo && undoSnapshot && G.active && !G.active.hasActed) {
        G.active.x = undoSnapshot.x; G.active.y = undoSnapshot.y;
        G.active.vx = G.active.x; G.active.vy = G.active.y;
        G.active.hasMoved = false;
        G.canUndo = false;
        refreshOverlays();
        sound.click();
      }
      break;
    case 'confirm-attack':
      if (G.forecast && !busy()) playerAttack(G.forecast.defender);
      break;
    case 'cancel': cancelModes(); break;
  }
}

function boardClick(tile) {
  if (G.screen !== 'battle' || G.paused || G.help || busy() || G.shotMode) return;
  const unit = G.active;
  if (!unit || unit.side !== 'player') {
    const inspected = unitAt(G.state, tile.x, tile.y);
    if (inspected) G.inspect = inspected;
    return;
  }
  const clicked = unitAt(G.state, tile.x, tile.y);

  if (G.mode === 'targeting' && G.targeting) {
    const valid = G.targeting.tiles.some((t) => t.x === tile.x && t.y === tile.y);
    if (valid) playerAbility(G.targeting.abilityId, tile.x, tile.y);
    else cancelModes();
    return;
  }
  if (G.mode === 'forecast' && G.forecast) {
    if (clicked && clicked.id === G.forecast.defender.id) { playerAttack(clicked); return; }
    cancelModes();
    return;
  }
  if (G.mode !== 'idle') return;

  // Attack: click a wraith in range -> forecast.
  if (clicked && clicked.side === 'enemy' && !unit.hasActed) {
    const [lo, hi] = effectiveRange(G.state, unit);
    const d = manhattan(unit.x, unit.y, clicked.x, clicked.y);
    if (d >= lo && d <= hi && (d === 1 || hasLineOfSight(G.state, unit.x, unit.y, clicked.x, clicked.y))) {
      G.mode = 'forecast';
      G.forecast = { attacker: unit, defender: clicked, f: forecastAttack(G.state, unit, clicked) };
      G.inspect = clicked;
      sound.select();
      refreshOverlays();
      return;
    }
    log(`${clicked.short} is out of ${unit.short}'s range (${lo}-${hi}).`, '#ffb0a8');
    G.inspect = clicked;
    return;
  }
  if (clicked && clicked.id !== unit.id) { G.inspect = clicked; sound.click(); return; }
  // Move: click a reachable tile.
  if (!unit.hasMoved && G.reach) {
    const node = G.reach.get(key(tile.x, tile.y));
    if (node && node.cost > 0) { playerMoveTo(node); return; }
  }
}

function toCanvasCoords(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * (canvas.width / rect.width),
    y: (event.clientY - rect.top) * (canvas.height / rect.height),
  };
}

canvas.addEventListener('mousemove', (event) => {
  const { x, y } = toCanvasCoords(event);
  G.mouse = { x, y };
  const tile = boardTileAt(x, y);
  G.hover = tile;
  if (tile && G.state) {
    const terrain = terrainAt(G.state, tile.x, tile.y);
    G.hoverTerrain = { name: terrain.name, blurb: TERRAIN_BLURB[terrain.id] };
    if (G.screen === 'battle' && G.mode === 'idle') {
      const u = unitAt(G.state, tile.x, tile.y);
      G.inspect = u && (!G.active || u.id !== G.active.id) ? u : null;
    }
  } else {
    G.hoverTerrain = null;
  }
  updatePathPreview();
});

canvas.addEventListener('click', (event) => {
  if (G.shotMode) return;
  sound.ensure();
  sound.startAmbient();
  const { x, y } = toCanvasCoords(event);
  G.mouse = { x, y };
  for (let i = G.buttons.length - 1; i >= 0; i--) {
    const b = G.buttons[i];
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
      dispatchButton(b.action);
      return;
    }
  }
  const tile = boardTileAt(x, y);
  if (tile) {
    G.cursor = tile;
    boardClick(tile);
  }
});

window.addEventListener('keydown', (event) => {
  if (G.shotMode) return;
  const k = event.key.toLowerCase();
  sound.ensure();
  if (k === 'm') { dispatchButton('mute'); return; }
  if (k === 'h' || k === '?') { G.help = !G.help; return; }
  if (G.help) { if (k === 'escape' || k === 'enter') G.help = false; return; }
  if (k === 'escape') {
    if (!cancelModes() && G.screen === 'battle') G.paused = !G.paused;
    return;
  }
  if (G.screen !== 'battle' || G.paused) return;
  const moves = {
    arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0],
    arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1],
  };
  if (moves[k]) {
    event.preventDefault();
    const base = G.cursor || { x: 6, y: 4 };
    G.cursor = {
      x: Math.max(0, Math.min(12, base.x + moves[k][0])),
      y: Math.max(0, Math.min(8, base.y + moves[k][1])),
    };
    G.hover = G.cursor;
    const terrain = terrainAt(G.state, G.cursor.x, G.cursor.y);
    G.hoverTerrain = { name: terrain.name, blurb: TERRAIN_BLURB[terrain.id] };
    updatePathPreview();
  } else if (k === 'enter') {
    if (G.mode === 'forecast') dispatchButton('confirm-attack');
    else if (G.cursor) boardClick(G.cursor);
  } else if (k === ' ') {
    event.preventDefault();
    if (G.mode === 'idle' && !busy() && G.active && G.active.side === 'player') playerWait();
  } else if (k === 'tab') {
    event.preventDefault();
    const wardens = livingUnits(G.state, 'player');
    const idx = G.inspect ? wardens.findIndex((u) => u.id === G.inspect.id) : -1;
    G.inspect = wardens[(idx + 1) % wardens.length];
    if (G.inspect) G.cursor = { x: G.inspect.x, y: G.inspect.y };
  } else if ((k === '1' || k === '2') && G.active && G.active.side === 'player' && G.mode === 'idle' && !busy()) {
    const slot = G.active.abilities[Number(k) - 1];
    if (slot && !G.active.hasActed) startTargeting(slot.id);
  } else if (k === 'p') {
    G.paused = !G.paused;
  }
});

// ------------------------------------------------------------ main loop
let lastTime = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  if (!G.shotMode) G.t += dt;
  if (!G.paused && !G.help) {
    updateAnims(dt);
    for (const p of G.particles) {
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 160 * dt; p.life -= dt;
    }
    G.particles = G.particles.filter((p) => p.life > 0);
    for (const f of G.floaters) { f.y -= 34 * dt; f.life -= dt; }
    G.floaters = G.floaters.filter((f) => f.life > 0);
    if (G.banner) {
      G.banner.life -= dt;
      const k = G.banner.life / G.banner.maxLife;
      G.banner.alpha = Math.min(1, (1 - k) * 6, k * 4);
      if (G.banner.life <= 0) G.banner = null;
    }
    G.shake = Math.max(0, G.shake - dt * 1.8);
    if (G.state) {
      for (const u of G.state.units) {
        if (u.displayHp === undefined) u.displayHp = u.hp;
        u.displayHp += (u.hp - u.displayHp) * Math.min(1, dt * 7);
        if (Math.abs(u.hp - u.displayHp) < 0.05) u.displayHp = u.hp;
      }
    }
  }
  drawGame(ctx, G);
  requestAnimationFrame(frame);
}

// ------------------------------------------------------------ boot
G.state = createBattle(0, { difficulty: G.difficulty, rng: makeRng(SEED) });
for (const u of G.state.units) { u.vx = u.x; u.vy = u.y; u.displayHp = u.hp; u.facing = u.side === 'player' ? 1 : -1; }
if (SHOT) {
  document.body.classList.add('shot');
  stageShot(G, SHOT, SEED);
}
requestAnimationFrame(frame);
