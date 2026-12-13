// render.js — draws one frame of Emberline Command from the game object the
// shell (main.js) maintains: dusk backdrop, header, initiative turn-order
// bar, the 13x9 battlefield with move/range overlays, unit sprites with HP
// bars and status icons, the side panel (objective tracker, unit card,
// damage forecast, abilities, combat log), title/end screens and overlays.
// It also registers clickable button rectangles into G.buttons each frame;
// main.js dispatches the clicks. Drawing only — no rules live here.

import { CLASSES, ABILITIES, TERRAIN, MAPS } from './data.js';
import { drawTerrainTile, drawUnitSprite, drawPortrait, drawIcon, roundRectPath, tileHash } from './art.js';
import { currentUnit, livingUnits, key } from './logic.js';

export const VIEW_W = 1280;
export const VIEW_H = 800;
export const TILE = 62;
export const BOARD_X = 24;
export const BOARD_Y = 122;
export const PANEL_X = 848;
export const PANEL_W = 408;

export const tileCenter = (x, y) => ({
  x: BOARD_X + x * TILE + TILE / 2,
  y: BOARD_Y + y * TILE + TILE / 2,
});

const INK = '#f4ead8';
const DIM = '#b8aed0';
const AMBER = '#ffb454';
const PANEL = 'rgba(30,24,51,0.92)';
const PANEL_EDGE = 'rgba(255,180,84,0.35)';

function panel(ctx, x, y, w, h, fill = PANEL) {
  roundRectPath(ctx, x, y, w, h, 12);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

function text(ctx, str, x, y, { size = 16, color = INK, align = 'left', bold = false, font = 'Georgia, serif' } = {}) {
  ctx.font = `${bold ? 'bold ' : ''}${size}px ${font}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(str, x, y);
}

export function drawButton(ctx, G, { x, y, w, h, label, action, disabled = false, accent = false, size = 16 }) {
  const hover = !disabled && G.mouse.x >= x && G.mouse.x <= x + w && G.mouse.y >= y && G.mouse.y <= y + h;
  roundRectPath(ctx, x, y, w, h, 9);
  ctx.fillStyle = disabled ? 'rgba(70,62,95,0.55)'
    : accent ? (hover ? '#ffc06e' : AMBER)
    : hover ? 'rgba(96,80,140,0.95)' : 'rgba(56,46,88,0.92)';
  ctx.fill();
  ctx.strokeStyle = accent ? '#ffe0ae' : 'rgba(200,180,255,0.4)';
  ctx.lineWidth = 1.3;
  ctx.stroke();
  text(ctx, label, x + w / 2, y + h / 2 + size * 0.36, {
    size, align: 'center', bold: true,
    color: disabled ? '#8d84a8' : accent ? '#3a2410' : INK,
  });
  if (!disabled) G.buttons.push({ x, y, w, h, action });
}

function drawBackdrop(ctx, G) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  grad.addColorStop(0, '#17122b');
  grad.addColorStop(0.55, '#1f1838');
  grad.addColorStop(1, '#2a1c33');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Stars.
  for (let i = 0; i < 90; i++) {
    const sx = tileHash(i, 3, 1) * VIEW_W;
    const sy = tileHash(i, 7, 2) * VIEW_H * 0.7;
    ctx.globalAlpha = 0.25 + 0.55 * Math.abs(Math.sin(G.t * 0.7 + i));
    ctx.fillStyle = '#e8e2ff';
    ctx.fillRect(sx, sy, 1.8, 1.8);
  }
  ctx.globalAlpha = 1;
  // Drifting embers.
  for (let i = 0; i < 34; i++) {
    const speed = 9 + tileHash(i, 11, 3) * 16;
    const ex = (tileHash(i, 13, 4) * VIEW_W + Math.sin(G.t * 0.6 + i * 2) * 22 + VIEW_W) % VIEW_W;
    const ey = VIEW_H - ((tileHash(i, 17, 5) * VIEW_H + G.t * speed) % (VIEW_H + 30));
    ctx.globalAlpha = 0.35 + 0.4 * Math.sin(G.t * 2.2 + i * 1.7);
    ctx.fillStyle = i % 3 ? '#ffb454' : '#ff8a4c';
    ctx.beginPath(); ctx.arc(ex, ey, 1.7, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// --------------------------------------------------------------- battle HUD
function drawHeader(ctx, G) {
  const s = G.state;
  drawIcon(ctx, 'lantern', 42, 30, 30, AMBER);
  text(ctx, 'EMBERLINE COMMAND', 66, 38, { size: 25, bold: true, color: '#ffe0ae' });
  text(ctx, s.map.name, 430, 38, { size: 19, color: DIM });
  const diff = G.difficulty === 'hard' ? ' · HARD' : '';
  text(ctx, `Round ${s.round}${diff}`, VIEW_W - 24, 38, { size: 20, bold: true, align: 'right', color: AMBER });
}

function drawTurnOrder(ctx, G) {
  const s = G.state;
  panel(ctx, 24, 54, VIEW_W - 48, 58);
  text(ctx, 'TURN ORDER', 40, 78, { size: 13, bold: true, color: DIM });
  text(ctx, 'fastest acts first', 40, 97, { size: 12, color: '#8d84a8' });
  const chip = 46, gap = 8;
  let x = 168;
  s.order.forEach((id, i) => {
    const unit = s.units.find((u) => u.id === id);
    if (!unit) return;
    const isCurrent = i === s.turnIdx && s.phase === 'battle';
    const done = i < s.turnIdx;
    ctx.save();
    if (done || !unit.alive) ctx.globalAlpha = 0.38;
    if (isCurrent) {
      const pulse = 0.6 + 0.4 * Math.sin(G.t * 5);
      ctx.strokeStyle = `rgba(255,180,84,${pulse})`;
      ctx.lineWidth = 3;
      roundRectPath(ctx, x - 3, 57, chip + 6, chip + 6, 10);
      ctx.stroke();
    }
    drawPortrait(ctx, unit.classId, x, 60, chip, G.t);
    // Mini HP bar under the portrait.
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(x + 2, 60 + chip - 7, chip - 4, 5);
    ctx.fillStyle = unit.side === 'player' ? '#7fd08a' : '#ff7a6e';
    ctx.fillRect(x + 2, 60 + chip - 7, (chip - 4) * Math.max(0, unit.hp / unit.maxHp), 5);
    if (!unit.alive) drawIcon(ctx, 'skull', x + chip / 2, 60 + chip / 2, 24, '#e8e2ff');
    ctx.restore();
    if (i < s.order.length - 1) {
      text(ctx, '›', x + chip + 1, 60 + chip / 2 + 6, { size: 18, color: '#8d84a8' });
    }
    x += chip + gap;
  });
  const cur = currentUnit(s);
  if (cur && s.phase === 'battle') {
    text(ctx, cur.side === 'player' ? `${cur.name} — your move` : `${cur.name} acts…`,
      VIEW_W - 40, 90, { size: 17, bold: true, align: 'right', color: cur.side === 'player' ? '#a8e6a1' : '#ffb0a8' });
  }
}

function overlayTile(ctx, x, y, fill, edge) {
  const px = BOARD_X + x * TILE, py = BOARD_Y + y * TILE;
  ctx.fillStyle = fill;
  ctx.fillRect(px + 1.5, py + 1.5, TILE - 3, TILE - 3);
  if (edge) {
    ctx.strokeStyle = edge;
    ctx.lineWidth = 2;
    ctx.strokeRect(px + 2.5, py + 2.5, TILE - 5, TILE - 5);
  }
}

function drawBoard(ctx, G) {
  const s = G.state;
  // Board frame with a soft lantern glow.
  ctx.save();
  ctx.shadowColor = 'rgba(255,160,70,0.35)';
  ctx.shadowBlur = 26;
  roundRectPath(ctx, BOARD_X - 6, BOARD_Y - 6, TILE * 13 + 12, TILE * 9 + 12, 14);
  ctx.fillStyle = '#241c40';
  ctx.fill();
  ctx.restore();

  for (let y = 0; y < 9; y++) for (let x = 0; x < 13; x++) {
    drawTerrainTile(ctx, s.grid[y][x], x, y, BOARD_X + x * TILE, BOARD_Y + y * TILE, TILE, G.t);
  }

  // Move-range overlay (teal) with cost pips on expensive tiles.
  if (G.reach) {
    for (const node of G.reach.values()) {
      if (node.cost === 0) continue;
      overlayTile(ctx, node.x, node.y, 'rgba(64,200,190,0.24)', 'rgba(110,235,220,0.6)');
    }
  }
  // Attack-range overlay (red) — where the active unit could strike.
  if (G.attackTiles) {
    for (const t of G.attackTiles) overlayTile(ctx, t.x, t.y, 'rgba(255,90,80,0.26)', 'rgba(255,130,120,0.4)');
  }
  // Ability targeting overlay (amber) + blast footprint under the cursor.
  if (G.targeting) {
    for (const t of G.targeting.tiles) overlayTile(ctx, t.x, t.y, 'rgba(255,180,84,0.26)', 'rgba(255,205,130,0.6)');
    const ab = ABILITIES[G.targeting.abilityId];
    if (ab && ab.radius && G.hover) {
      for (let dy = -ab.radius; dy <= ab.radius; dy++) for (let dx = -ab.radius; dx <= ab.radius; dx++) {
        const tx = G.hover.x + dx, ty = G.hover.y + dy;
        if (tx >= 0 && ty >= 0 && tx < 13 && ty < 9) {
          overlayTile(ctx, tx, ty, 'rgba(255,120,50,0.45)', 'rgba(255,220,160,0.95)');
        }
      }
    }
    if (ab && ab.kind === 'line' && G.hover && G.active) {
      const dx = Math.sign(G.hover.x - G.active.x), dy = Math.sign(G.hover.y - G.active.y);
      let x = G.active.x + dx, y = G.active.y + dy;
      while (x >= 0 && y >= 0 && x < 13 && y < 9 && Math.abs(x - G.active.x) + Math.abs(y - G.active.y) <= ab.range[1] + 1) {
        overlayTile(ctx, x, y, 'rgba(255,120,50,0.45)', 'rgba(255,220,160,0.95)');
        if (x === G.hover.x && y === G.hover.y) break;
        x += dx; y += dy;
      }
    }
  }
  // Path preview: dotted route to the hovered tile.
  if (G.pathPreview && G.pathPreview.length > 1) {
    ctx.fillStyle = '#ffe9b8';
    for (const p of G.pathPreview.slice(1)) {
      const c = tileCenter(p.x, p.y);
      ctx.beginPath(); ctx.arc(c.x, c.y, 5, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(120,80,20,0.8)'; ctx.lineWidth = 1.4; ctx.stroke();
    }
    const end = G.pathPreview[G.pathPreview.length - 1];
    overlayTile(ctx, end.x, end.y, 'rgba(255,233,184,0.25)', '#ffe9b8');
  }
  // Forecast target brackets.
  if (G.forecast) {
    const d = G.forecast.defender;
    const px = BOARD_X + d.x * TILE, py = BOARD_Y + d.y * TILE;
    ctx.strokeStyle = '#ff5a50';
    ctx.lineWidth = 3.4;
    const L = 15;
    for (const [cx, cy, sx, sy] of [[px + 3, py + 3, 1, 1], [px + TILE - 3, py + 3, -1, 1], [px + 3, py + TILE - 3, 1, -1], [px + TILE - 3, py + TILE - 3, -1, -1]]) {
      ctx.beginPath();
      ctx.moveTo(cx + sx * L, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy + sy * L);
      ctx.stroke();
    }
  }
  // Keyboard cursor.
  if (G.cursor && G.screen === 'battle') {
    overlayTile(ctx, G.cursor.x, G.cursor.y, 'rgba(255,255,255,0.06)', 'rgba(255,255,255,0.75)');
  }

  // Units, back row first so fronts overlap correctly.
  const sorted = [...s.units].sort((a, b) => (a.vy ?? a.y) - (b.vy ?? b.y));
  for (const unit of sorted) {
    if (!unit.alive && !unit.dying) continue;
    drawUnitOnBoard(ctx, G, unit);
  }

  // Projectiles and particles above units.
  for (const p of G.projectiles) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.atan2(p.vy, p.vx));
    if (p.kind === 'arrow') {
      ctx.strokeStyle = '#f0e6cc'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(-11, 0); ctx.lineTo(9, 0); ctx.stroke();
      ctx.fillStyle = '#e8ecf4';
      ctx.beginPath(); ctx.moveTo(13, 0); ctx.lineTo(6, -3.4); ctx.lineTo(6, 3.4); ctx.closePath(); ctx.fill();
    } else {
      const grad = ctx.createRadialGradient(0, 0, 1, 0, 0, 13);
      grad.addColorStop(0, '#fff3cf');
      grad.addColorStop(0.5, '#ff9a3c');
      grad.addColorStop(1, 'rgba(255,90,40,0)');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(0, 0, 13, 0, 7); ctx.fill();
    }
    ctx.restore();
  }
  for (const p of G.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Floating combat numbers.
  for (const f of G.floaters) {
    ctx.globalAlpha = Math.min(1, f.life / 0.35);
    text(ctx, f.text, f.x, f.y, { size: f.size || 21, bold: true, align: 'center', color: f.color });
    ctx.globalAlpha = 1;
  }
}

function drawUnitOnBoard(ctx, G, unit) {
  const vx = unit.vx ?? unit.x, vy = unit.vy ?? unit.y;
  const cx = BOARD_X + vx * TILE + TILE / 2;
  const cy = BOARD_Y + vy * TILE + TILE / 2 + 4;
  const isActive = G.active && unit.id === G.active.id && G.state.phase === 'battle';
  const alpha = unit.dying ? Math.max(0, unit.dying) : 1;

  if (isActive) {
    const pulse = 0.65 + 0.35 * Math.sin(G.t * 5);
    ctx.strokeStyle = unit.side === 'player' ? `rgba(140,255,190,${pulse})` : `rgba(255,120,110,${pulse})`;
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.ellipse(cx, cy + TILE * 0.40, TILE * 0.42, TILE * 0.16, 0, 0, 7);
    ctx.stroke();
  }
  // Side marker: warm chevron for wardens, violet for wraiths.
  if (unit.side !== 'shrine' && unit.alive) {
    ctx.fillStyle = unit.side === 'player' ? '#ffd166' : '#b79ced';
    ctx.beginPath();
    ctx.moveTo(cx - 6, cy - TILE * 0.52);
    ctx.lineTo(cx + 6, cy - TILE * 0.52);
    ctx.lineTo(cx, cy - TILE * 0.40);
    ctx.closePath(); ctx.fill();
  }
  drawUnitSprite(ctx, unit.classId, cx, cy, TILE, {
    t: G.t + unit.id * 0.7, flash: unit.flash || 0, alpha,
    facing: unit.facing || 1,
  });
  if (!unit.alive) return;

  // HP bar with shield segment.
  const bw = TILE * 0.78, bx = cx - bw / 2, by = cy + TILE * 0.40;
  ctx.fillStyle = 'rgba(8,6,20,0.75)';
  roundRectPath(ctx, bx - 1.5, by - 1.5, bw + 3, 9, 4); ctx.fill();
  const frac = Math.max(0, (unit.displayHp ?? unit.hp) / unit.maxHp);
  ctx.fillStyle = frac > 0.5 ? '#7fd08a' : frac > 0.25 ? '#ffb454' : '#ff6e5e';
  if (unit.side === 'enemy') ctx.fillStyle = frac > 0.25 ? '#e86a8a' : '#ff6e5e';
  roundRectPath(ctx, bx, by, bw * frac, 6, 3); ctx.fill();
  if (unit.status.shield > 0) {
    ctx.fillStyle = '#9fd8ff';
    const sw = Math.min(bw - bw * frac, bw * unit.status.shield / unit.maxHp);
    roundRectPath(ctx, bx + bw * frac, by, sw, 6, 3); ctx.fill();
  }
  // Status icons.
  let sx = bx;
  const statusIcon = (icon, color, n) => {
    ctx.fillStyle = 'rgba(8,6,20,0.8)';
    ctx.beginPath(); ctx.arc(sx + 7, by - 10, 8, 0, 7); ctx.fill();
    drawIcon(ctx, icon, sx + 7, by - 10, 11, color);
    if (n > 1) text(ctx, String(n), sx + 13, by - 4, { size: 11, bold: true, color });
    sx += 19;
  };
  if (unit.status.burn > 0) statusIcon('flame', '#ff9a3c', unit.status.burn);
  if (unit.status.slow > 0) statusIcon('snow', '#a8d8ff', unit.status.slow);
  if (unit.status.shield > 0) statusIcon('shield', '#9fd8ff', unit.status.shield);
}

// --------------------------------------------------------------- side panel
function objectiveLine(G) {
  const s = G.state;
  if (s.map.objective === 'defend') {
    const shrine = s.units.find((u) => u.side === 'shrine');
    const left = Math.max(0, s.map.defendRounds - s.round + 1);
    return { main: s.map.objectiveText, sub: `Shrine ${shrine ? shrine.hp : 0}/${shrine ? shrine.maxHp : 0} HP · ${left} round${left === 1 ? '' : 's'} to dawn` };
  }
  if (s.map.objective === 'boss') {
    const boss = s.units.find((u) => u.boss);
    return { main: s.map.objectiveText, sub: `Pyre Tyrant ${boss ? Math.max(0, boss.hp) : 0}/${boss ? boss.maxHp : 0} HP · ${livingUnits(s, 'enemy').length} wraiths remain` };
  }
  return { main: s.map.objectiveText, sub: `${livingUnits(s, 'enemy').length} wraiths remain · ${livingUnits(s, 'player').length} wardens standing` };
}

function drawUnitCard(ctx, G, unit, y) {
  const c = CLASSES[unit.classId];
  panel(ctx, PANEL_X, y, PANEL_W, 196);
  drawPortrait(ctx, unit.classId, PANEL_X + 14, y + 14, 74, G.t);
  text(ctx, unit.name, PANEL_X + 100, y + 40, { size: 22, bold: true, color: c.color });
  text(ctx, unit.side === 'player' ? 'Lantern-warden' : unit.side === 'shrine' ? 'Objective' : 'Ash-wraith',
    PANEL_X + 100, y + 62, { size: 14, color: DIM });
  // HP bar + numbers.
  const bw = 272, bx = PANEL_X + 100, by = y + 72;
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  roundRectPath(ctx, bx, by, bw, 14, 6); ctx.fill();
  const frac = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = frac > 0.5 ? '#7fd08a' : frac > 0.25 ? '#ffb454' : '#ff6e5e';
  roundRectPath(ctx, bx, by, bw * frac, 14, 6); ctx.fill();
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.9)';
  ctx.shadowBlur = 4;
  text(ctx, `HP ${Math.max(0, unit.hp)}/${unit.maxHp}${unit.status.shield ? `  +${unit.status.shield} shield` : ''}`,
    bx + bw / 2, by + 12, { size: 13, bold: true, align: 'center', color: '#ffffff' });
  ctx.restore();
  // Stat grid.
  const stats = [
    ['ATK', unit.atk], ['DEF', unit.def], ['MOV', unit.move],
    ['SPD', unit.spd], ['RNG', unit.range[0] === unit.range[1] ? unit.range[0] : `${unit.range[0]}-${unit.range[1]}`],
    ['CRIT', unit.crit + '%'],
  ];
  stats.forEach(([label, value], i) => {
    const sx = PANEL_X + 16 + (i % 3) * 132;
    const sy = y + 118 + Math.floor(i / 3) * 34;
    text(ctx, label, sx, sy, { size: 13, bold: true, color: DIM });
    text(ctx, String(value), sx + 52, sy, { size: 18, bold: true });
  });
  const statuses = [];
  if (unit.status.burn) statuses.push(`burning ${unit.status.burn}`);
  if (unit.status.slow) statuses.push(`slowed ${unit.status.slow}`);
  if (unit.status.shield) statuses.push(`shield ${unit.status.shield}`);
  if (statuses.length) {
    text(ctx, statuses.join(' · '), PANEL_X + 16, y + 186, { size: 14, color: '#ffb0a8' });
  }
  return y + 196;
}

function drawForecastCard(ctx, G, y) {
  const { attacker, defender, f } = G.forecast;
  panel(ctx, PANEL_X, y, PANEL_W, 196, 'rgba(52,30,44,0.94)');
  text(ctx, 'ATTACK FORECAST', PANEL_X + 16, y + 28, { size: 14, bold: true, color: '#ffb0a8' });
  drawPortrait(ctx, attacker.classId, PANEL_X + 16, y + 40, 56, G.t);
  drawPortrait(ctx, defender.classId, PANEL_X + PANEL_W - 72, y + 40, 56, G.t);
  text(ctx, attacker.short, PANEL_X + 44, y + 114, { size: 14, bold: true, align: 'center' });
  text(ctx, defender.short, PANEL_X + PANEL_W - 44, y + 114, { size: 14, bold: true, align: 'center' });
  text(ctx, 'VS', PANEL_X + PANEL_W / 2, y + 76, { size: 20, bold: true, align: 'center', color: AMBER });
  const rows = [
    [`Hit ${f.hit}%`, `DMG ${f.dmg}`, `Crit ${f.crit}%`],
  ];
  rows[0].forEach((cell, i) => {
    text(ctx, cell, PANEL_X + 70 + i * 118, y + 140, { size: 18, bold: true, align: 'center', color: i === 1 ? '#ffd9a0' : INK });
  });
  let ly = y + 162;
  if (f.lethal) {
    text(ctx, 'LETHAL — this strike can finish it', PANEL_X + PANEL_W / 2, ly,
      { size: 15, bold: true, align: 'center', color: '#ff8a7a' });
    ly += 0;
  } else if (f.counter) {
    text(ctx, `Counter: ${f.counter.hit}% for ${f.counter.dmg} dmg`, PANEL_X + PANEL_W / 2, ly,
      { size: 15, align: 'center', color: '#ffb0a8' });
  } else {
    text(ctx, 'No counterattack possible', PANEL_X + PANEL_W / 2, ly,
      { size: 15, align: 'center', color: '#a8e6a1' });
  }
  if (f.notes.length) {
    text(ctx, f.notes.join(' · '), PANEL_X + PANEL_W / 2, y + 186,
      { size: 13, align: 'center', color: DIM });
  }
  return y + 196;
}

function drawAbilities(ctx, G, unit, y) {
  const canAct = G.mode === 'idle' && G.active && unit.id === G.active.id &&
    unit.side === 'player' && !unit.hasActed;
  unit.abilities.forEach((slot, i) => {
    const ab = ABILITIES[slot.id];
    const bx = PANEL_X + i * (PANEL_W / 2 + 4);
    const bw = PANEL_W / 2 - 4;
    const ready = slot.cdLeft <= 0;
    const selected = G.targeting && G.targeting.abilityId === ab.id;
    roundRectPath(ctx, bx, y, bw, 62, 10);
    ctx.fillStyle = selected ? 'rgba(255,170,80,0.9)' : ready && canAct ? 'rgba(70,56,110,0.95)' : 'rgba(44,38,70,0.9)';
    ctx.fill();
    ctx.strokeStyle = selected ? '#ffe0ae' : 'rgba(200,180,255,0.35)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    drawIcon(ctx, ab.icon, bx + 24, y + 24, 24, selected ? '#3a2410' : ready ? AMBER : '#8d84a8');
    text(ctx, ab.name, bx + 42, y + 29, {
      size: 15.5, bold: true, color: selected ? '#3a2410' : ready ? INK : '#8d84a8',
    });
    text(ctx, ready ? `range ${ab.range[0]}-${ab.range[1]} · cd ${ab.cd}` : `ready in ${slot.cdLeft}`,
      bx + 42, y + 50, { size: 12.5, color: selected ? '#5a3a1a' : DIM });
    if (canAct && ready) G.buttons.push({ x: bx, y, w: bw, h: 62, action: 'ability:' + ab.id });
  });
  return y + 62;
}

function drawSidePanel(ctx, G) {
  const s = G.state;
  let y = BOARD_Y;
  // Objective tracker.
  panel(ctx, PANEL_X, y, PANEL_W, 64);
  const obj = objectiveLine(G);
  drawIcon(ctx, 'lantern', PANEL_X + 28, y + 32, 30, AMBER);
  text(ctx, obj.main, PANEL_X + 52, y + 30, { size: 18, bold: true, color: '#ffe0ae' });
  text(ctx, obj.sub, PANEL_X + 52, y + 52, { size: 14.5, color: DIM });
  y += 74;

  const focus = G.forecast ? null : (G.inspect || G.active || currentUnit(s));
  if (G.forecast) y = drawForecastCard(ctx, G, y) + 10;
  else if (focus) y = drawUnitCard(ctx, G, focus, y) + 10;

  const abilityUnit = G.active && G.active.side === 'player' ? G.active : focus;
  if (abilityUnit && abilityUnit.abilities.length) {
    y = drawAbilities(ctx, G, abilityUnit, y) + 10;
    // Ability description / targeting hint.
    const shown = G.targeting ? ABILITIES[G.targeting.abilityId] : null;
    panel(ctx, PANEL_X, y, PANEL_W, 54);
    if (shown) {
      text(ctx, shown.name + ' — click a highlighted tile', PANEL_X + 14, y + 24, { size: 15, bold: true, color: AMBER });
      wrapText(ctx, shown.desc, PANEL_X + 14, y + 44, PANEL_W - 28, 13.5, DIM);
    } else if (G.hoverTerrain) {
      const t = G.hoverTerrain;
      text(ctx, t.name, PANEL_X + 14, y + 24, { size: 15, bold: true, color: '#ffe0ae' });
      text(ctx, t.blurb, PANEL_X + 14, y + 44, { size: 13.5, color: DIM });
    } else {
      text(ctx, 'Hover the board for terrain notes.', PANEL_X + 14, y + 24, { size: 14, color: DIM });
      text(ctx, 'Thicket = cover · Ridge = +range · Marsh = slow footing', PANEL_X + 14, y + 44, { size: 13.5, color: DIM });
    }
    y += 64;
  }

  // Combat log fills the rest of the panel.
  const logH = BOARD_Y + TILE * 9 - y;
  panel(ctx, PANEL_X, y, PANEL_W, logH);
  text(ctx, 'BATTLE LOG', PANEL_X + 14, y + 24, { size: 13, bold: true, color: DIM });
  const lines = G.log.slice(-Math.floor((logH - 40) / 21));
  lines.forEach((line, i) => {
    text(ctx, line.text, PANEL_X + 14, y + 48 + i * 21, { size: 14.5, color: line.color || INK });
  });
}

function wrapText(ctx, str, x, y, maxW, size, color) {
  ctx.font = `${size}px Georgia, serif`;
  const words = str.split(' ');
  let line = '';
  for (const w of words) {
    if (ctx.measureText(line + w).width > maxW && line) break;
    line += w + ' ';
  }
  text(ctx, line.trim(), x, y, { size, color });
}

function drawBottomBar(ctx, G) {
  const y = BOARD_Y + TILE * 9 + 16;
  panel(ctx, 24, y, VIEW_W - 48, 88);
  const hints = G.mode === 'forecast'
    ? 'Click the target again (or STRIKE) to attack · Esc to reconsider'
    : G.targeting
      ? 'Click a highlighted tile to unleash · Esc to cancel'
      : G.active && G.active.side === 'player'
        ? 'Teal = move · Red = attack range · Click a tile to move, a wraith to forecast'
        : 'The wraiths are moving…';
  text(ctx, hints, 42, y + 34, { size: 16.5, color: INK });
  text(ctx, 'Arrows/WASD cursor · Enter confirm · Tab next warden · Space wait · H help · M mute · Esc pause',
    42, y + 62, { size: 14, color: DIM });

  let bx = VIEW_W - 24;
  const btn = (label, action, opts = {}) => {
    const w = opts.w || 118;
    bx -= w;
    drawButton(ctx, G, { x: bx, y: y + 18, w, h: 52, label, action, ...opts });
    bx -= 10;
  };
  if (G.mode === 'forecast') {
    btn('Cancel', 'cancel', { w: 104 });
    btn('⚔ STRIKE', 'confirm-attack', { w: 132, accent: true });
  } else if (G.active && G.active.side === 'player' && G.mode === 'idle') {
    btn(G.muted ? 'Unmute' : 'Mute', 'mute', { w: 92 });
    btn('Help', 'help', { w: 84 });
    if (G.canUndo) btn('Undo move', 'undo', { w: 122 });
    btn('Wait ⏎', 'wait', { w: 108, accent: true });
  } else {
    btn(G.muted ? 'Unmute' : 'Mute', 'mute', { w: 92 });
    btn('Help', 'help', { w: 84 });
  }
}

function drawBanner(ctx, G) {
  if (!G.banner) return;
  const { text: main, sub, alpha } = G.banner;
  ctx.save();
  ctx.globalAlpha = alpha;
  const w = 620, x = (VIEW_W - w) / 2, y = 300;
  roundRectPath(ctx, x, y, w, sub ? 104 : 76, 16);
  ctx.fillStyle = 'rgba(20,14,38,0.88)';
  ctx.fill();
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, main, VIEW_W / 2, y + 50, { size: 34, bold: true, align: 'center', color: '#ffe0ae' });
  if (sub) text(ctx, sub, VIEW_W / 2, y + 82, { size: 17, align: 'center', color: DIM });
  ctx.restore();
}

// --------------------------------------------------------------- screens
function drawTitle(ctx, G) {
  // A dimmed battlefield behind the title: map 1 at dusk.
  const s = G.state;
  ctx.save();
  ctx.globalAlpha = 0.5;
  for (let y = 0; y < 9; y++) for (let x = 0; x < 13; x++) {
    drawTerrainTile(ctx, s.grid[y][x], x, y, BOARD_X + x * TILE + 200, BOARD_Y + y * TILE + 40, TILE, G.t);
  }
  for (const unit of s.units) {
    if (!unit.alive) continue;
    drawUnitSprite(ctx, unit.classId,
      BOARD_X + unit.x * TILE + TILE / 2 + 200, BOARD_Y + unit.y * TILE + TILE / 2 + 44,
      TILE, { t: G.t + unit.id });
  }
  ctx.restore();
  const shade = ctx.createLinearGradient(0, 0, VIEW_W, 0);
  shade.addColorStop(0, 'rgba(16,12,32,0.94)');
  shade.addColorStop(0.55, 'rgba(16,12,32,0.72)');
  shade.addColorStop(1, 'rgba(16,12,32,0.35)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  drawIcon(ctx, 'lantern', 84, 96, 54, AMBER);
  text(ctx, 'EMBERLINE', 124, 104, { size: 58, bold: true, color: '#ffe0ae' });
  text(ctx, 'COMMAND', 124, 162, { size: 58, bold: true, color: AMBER });
  text(ctx, 'Five lantern-wardens. Three nights. One line of light', 84, 200, { size: 19, color: INK });
  text(ctx, 'between the valley and the ash.', 84, 226, { size: 19, color: INK });
  text(ctx, 'Turn-based tactics: initiative order, terrain cover, flanking,', 84, 262, { size: 15.5, color: DIM });
  text(ctx, 'burning shrines and a king made of fire.', 84, 284, { size: 15.5, color: DIM });

  // Squad preview.
  ['blade', 'archer', 'pyro', 'mender', 'lancer'].forEach((cls, i) => {
    drawPortrait(ctx, cls, 84 + i * 76, 312, 64, G.t);
    text(ctx, CLASSES[cls].short, 84 + i * 76 + 32, 398, { size: 13, bold: true, align: 'center', color: CLASSES[cls].color });
  });

  // Map select cards.
  MAPS.forEach((map, i) => {
    const x = 84 + i * 252, y = 428, w = 238, h = 150;
    const locked = i > G.unlocked;
    panel(ctx, x, y, w, h, locked ? 'rgba(30,26,48,0.85)' : 'rgba(42,32,70,0.94)');
    text(ctx, map.name, x + 16, y + 34, { size: 17.5, bold: true, color: locked ? '#8d84a8' : '#ffe0ae' });
    text(ctx, map.objectiveText, x + 16, y + 60, { size: 14.5, color: DIM });
    text(ctx, locked ? '🔒 Win the previous night' : (G.cleared[i] ? '✓ Night held — replay' : '▶ Begin the night'),
      x + 16, y + 96, { size: 15, bold: true, color: locked ? '#8d84a8' : '#a8e6a1' });
    text(ctx, `${map.enemySpawns.length} wraiths${map.reinforcements.length ? ' + waves' : ''} · 13×9`,
      x + 16, y + 122, { size: 13.5, color: DIM });
    if (!locked) G.buttons.push({ x, y, w, h, action: 'map:' + i });
  });

  drawButton(ctx, G, {
    x: 84, y: 606, w: 238, h: 52,
    label: `Difficulty: ${G.difficulty === 'hard' ? 'HARD' : 'NORMAL'}`,
    action: 'difficulty',
  });
  drawButton(ctx, G, { x: 336, y: 606, w: 170, h: 52, label: 'How to play', action: 'help' });
  drawButton(ctx, G, { x: 520, y: 606, w: 150, h: 52, label: G.muted ? 'Unmute (M)' : 'Mute (M)', action: 'mute' });
  text(ctx, 'Mouse or keyboard · progress saves on this device · add ?seed=word for a fixed battle',
    84, 700, { size: 14, color: '#8d84a8' });
}

function drawEnd(ctx, G) {
  const won = G.screen === 'won';
  ctx.fillStyle = 'rgba(12,9,26,0.72)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const w = 640, x = (VIEW_W - w) / 2, y = 170;
  panel(ctx, x, y, w, 430, 'rgba(28,21,50,0.97)');
  drawIcon(ctx, won ? 'lantern' : 'flame', VIEW_W / 2, y + 66, 52, won ? AMBER : '#ff7a6e');
  text(ctx, won ? 'THE LIGHT HOLDS' : 'THE LINE GOES DARK', VIEW_W / 2, y + 138,
    { size: 40, bold: true, align: 'center', color: won ? '#ffe0ae' : '#ffb0a8' });
  text(ctx, G.endLine || '', VIEW_W / 2, y + 172, { size: 17, align: 'center', color: DIM });
  const s = G.state;
  const rows = [
    ['Rounds fought', s.round],
    ['Damage dealt', s.stats.dealt],
    ['Wraiths extinguished', s.stats.kills],
    ['Wardens fallen', s.stats.lost],
    ['Healing done', s.stats.heals],
  ];
  rows.forEach(([label, value], i) => {
    const ry = y + 216 + i * 34;
    text(ctx, label, x + 150, ry, { size: 17, color: DIM });
    text(ctx, String(value), x + w - 150, ry, { size: 19, bold: true, align: 'right', color: AMBER });
  });
  const nextMap = G.state.mapIndex + 1;
  if (won && nextMap < MAPS.length) {
    drawButton(ctx, G, { x: VIEW_W / 2 - 250, y: y + 352, w: 240, h: 54, label: 'Next night ▶', action: 'map:' + nextMap, accent: true });
    drawButton(ctx, G, { x: VIEW_W / 2 + 10, y: y + 352, w: 240, h: 54, label: 'Back to title', action: 'title' });
  } else {
    drawButton(ctx, G, { x: VIEW_W / 2 - 250, y: y + 352, w: 240, h: 54, label: won ? 'Play again' : 'Try again', action: 'map:' + G.state.mapIndex, accent: true });
    drawButton(ctx, G, { x: VIEW_W / 2 + 10, y: y + 352, w: 240, h: 54, label: 'Back to title', action: 'title' });
  }
}

function drawHelp(ctx, G) {
  ctx.fillStyle = 'rgba(12,9,26,0.78)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const w = 860, x = (VIEW_W - w) / 2, y = 84;
  panel(ctx, x, y, w, 632, 'rgba(28,21,50,0.98)');
  text(ctx, 'HOW TO HOLD THE LINE', VIEW_W / 2, y + 52, { size: 30, bold: true, align: 'center', color: '#ffe0ae' });
  const lines = [
    ['Turn order', 'Everyone acts in initiative order (fastest first), shown up top. On a warden\'s'],
    ['', 'activation they may move once and act once, in either order.'],
    ['Move', 'Teal tiles are reachable. Forest and ridge cost 2, marsh 3; rivers and ruins'],
    ['', 'block. Undo is free until you act.'],
    ['Attack', 'Red tiles are in range. Click a wraith for a forecast — hit %, damage, crit,'],
    ['', 'and the counterattack — then click again to strike.'],
    ['Terrain', 'Pine thicket: -20 to be hit, +1 DEF. Ember ridge: +1 range, +10 hit for'],
    ['', 'shooters. Cinder marsh: -10 hit. Flanking (ally beside the target): +10 hit each.'],
    ['Abilities', 'Two per warden, on cooldowns: burn, blast, pierce, heal, shield, knockback.'],
    ['', 'Knock a wraith into the Coldwater for 8 splash damage.'],
    ['Status', 'Burn ticks 3 at activation start. Slow cuts move by 2. Shields soak damage'],
    ['', 'before HP. The mender can heal and shield the shrine itself.'],
    ['Keys', 'Arrows/WASD cursor · Enter confirm · Esc cancel/pause · Tab inspect next'],
    ['', 'Space wait · 1/2 abilities · H help · M mute.'],
  ];
  lines.forEach(([head, body], i) => {
    const ly = y + 96 + i * 33;
    if (head) text(ctx, head, x + 44, ly, { size: 16.5, bold: true, color: AMBER });
    text(ctx, body, x + 190, ly, { size: 16, color: INK });
  });
  drawButton(ctx, G, { x: VIEW_W / 2 - 110, y: y + 556, w: 220, h: 52, label: 'Back to battle', action: 'close-help', accent: true });
}

function drawPause(ctx, G) {
  ctx.fillStyle = 'rgba(12,9,26,0.7)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const w = 420, x = (VIEW_W - w) / 2, y = 250;
  panel(ctx, x, y, w, 300, 'rgba(28,21,50,0.98)');
  text(ctx, 'PAUSED', VIEW_W / 2, y + 62, { size: 34, bold: true, align: 'center', color: '#ffe0ae' });
  drawButton(ctx, G, { x: x + 70, y: y + 96, w: 280, h: 52, label: 'Resume', action: 'resume', accent: true });
  drawButton(ctx, G, { x: x + 70, y: y + 160, w: 280, h: 52, label: 'Restart this night', action: 'map:' + G.state.mapIndex });
  drawButton(ctx, G, { x: x + 70, y: y + 224, w: 280, h: 52, label: 'Abandon to title', action: 'title' });
}

// Terrain blurbs for the hover note.
export const TERRAIN_BLURB = {
  plain: 'Open ground. No bonus, no mercy.',
  bridge: 'The only dry crossing. Hold it or lose it.',
  forest: 'Cover: -20 to be hit, +1 DEF. Costs 2 to enter.',
  ridge: 'High ground: +1 range and +10 hit for shooters, +1 DEF.',
  marsh: 'Unsteady footing: -10 hit, costs 3 to enter.',
  water: 'Impassable — but knockback loves it (8 splash).',
  ruin: 'Impassable, and blocks line of sight.',
  shrine: 'The Ember Shrine. If it falls, the night falls.',
  ash: 'Scorched earth. The wraiths feel at home here.',
};

// One frame. G.buttons is rebuilt for click dispatch.
export function drawGame(ctx, G) {
  G.buttons = [];
  ctx.save();
  if (G.shake > 0) {
    const m = G.shake * 7;
    ctx.translate((Math.random() - 0.5) * m, (Math.random() - 0.5) * m);
  }
  drawBackdrop(ctx, G);
  if (G.screen === 'title') {
    drawTitle(ctx, G);
  } else {
    drawHeader(ctx, G);
    drawTurnOrder(ctx, G);
    drawBoard(ctx, G);
    drawSidePanel(ctx, G);
    drawBottomBar(ctx, G);
    if (G.screen === 'won' || G.screen === 'lost') drawEnd(ctx, G);
  }
  drawBanner(ctx, G);
  if (G.help) drawHelp(ctx, G);
  else if (G.paused && G.screen === 'battle') drawPause(ctx, G);
  ctx.restore();
}
