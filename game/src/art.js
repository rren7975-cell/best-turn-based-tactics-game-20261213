// art.js — all of Emberline Command's drawing: terrain tiles with texture,
// canvas-drawn unit sprites (a distinct silhouette per class), portraits for
// the turn-order bar and unit card, and ability icons. No image files: every
// pixel is paths and gradients, warmed by lantern light against dusk violet.

import { CLASSES } from './data.js';

// Deterministic per-tile hash so speckles and trees never swim between frames.
export function tileHash(x, y, salt = 0) {
  let h = (x * 374761393 + y * 668265263 + salt * 2246822519) >>> 0;
  h = Math.imul(h ^ (h >> 13), 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
export { rr as roundRectPath };

const TILE_BASE = {
  '.': ['#3a5c4c', '#33523f'],
  'B': ['#7a5a38', '#6d4f30'],
  'F': ['#24402f', '#1f3829'],
  'R': ['#96754a', '#86663e'],
  'M': ['#3e5548', '#364c3f'],
  'W': ['#274b6b', '#21425f'],
  '#': ['#4c4658', '#423d4e'],
  'S': ['#6b5a44', '#5f4f3c'],
  'A': ['#5d4f6e', '#52455f'],
};

// Draws one terrain tile. (px, py) is the tile's top-left, s its size,
// t seconds for water shimmer and shrine flame.
export function drawTerrainTile(ctx, ch, gx, gy, px, py, s, t) {
  const [base, alt] = TILE_BASE[ch] || TILE_BASE['.'];
  ctx.fillStyle = (gx + gy) % 2 ? base : alt;
  ctx.fillRect(px, py, s, s);

  // Speckle texture, seeded per tile.
  for (let i = 0; i < 7; i++) {
    const hx = tileHash(gx, gy, i * 2), hy = tileHash(gx, gy, i * 2 + 1);
    ctx.fillStyle = i % 2 ? 'rgba(255,240,200,0.05)' : 'rgba(0,0,0,0.10)';
    ctx.fillRect(px + 4 + hx * (s - 10), py + 4 + hy * (s - 10), 3, 2);
  }

  if (ch === '.') {
    ctx.strokeStyle = 'rgba(190,230,160,0.35)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 4; i++) {
      const bx = px + 8 + tileHash(gx, gy, 20 + i) * (s - 16);
      const by = py + s - 8 - tileHash(gx, gy, 30 + i) * 14;
      ctx.beginPath();
      ctx.moveTo(bx, by); ctx.lineTo(bx - 2, by - 6);
      ctx.moveTo(bx + 3, by); ctx.lineTo(bx + 4, by - 7);
      ctx.stroke();
    }
  } else if (ch === 'F') {
    drawPine(ctx, px + s * 0.30, py + s * 0.86, s * 0.62);
    drawPine(ctx, px + s * 0.68, py + s * 0.90, s * 0.78);
    drawPine(ctx, px + s * 0.50, py + s * 0.62, s * 0.46);
  } else if (ch === 'R') {
    // Faceted rock shelf: sunlit top face, shadowed south cliff, cracks.
    ctx.fillStyle = 'rgba(255,214,150,0.34)';
    ctx.beginPath();
    ctx.moveTo(px + 4, py + s * 0.34);
    ctx.lineTo(px + s * 0.34, py + 5);
    ctx.lineTo(px + s - 6, py + 8);
    ctx.lineTo(px + s - 3, py + s * 0.40);
    ctx.lineTo(px + s * 0.55, py + s * 0.52);
    ctx.lineTo(px + 6, py + s * 0.48);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(70,45,20,0.5)';
    ctx.beginPath();
    ctx.moveTo(px + 6, py + s * 0.48);
    ctx.lineTo(px + s * 0.55, py + s * 0.52);
    ctx.lineTo(px + s - 3, py + s * 0.40);
    ctx.lineTo(px + s - 4, py + s - 4);
    ctx.lineTo(px + 5, py + s - 4);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(60,38,18,0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px + s * 0.3, py + s * 0.55); ctx.lineTo(px + s * 0.42, py + s * 0.78);
    ctx.moveTo(px + s * 0.68, py + s * 0.5); ctx.lineTo(px + s * 0.6, py + s * 0.72);
    ctx.stroke();
    ctx.fillStyle = '#ffe2b0';
    ctx.font = `bold ${Math.round(s * 0.19)}px Georgia, serif`;
    ctx.textAlign = 'right';
    ctx.fillText('▲', px + s - 4, py + s * 0.26);
  } else if (ch === 'W') {
    ctx.strokeStyle = 'rgba(160,220,255,0.5)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const wy = py + s * (0.28 + i * 0.24);
      const off = Math.sin(t * 1.6 + gx * 1.3 + i * 2.1) * 4;
      ctx.beginPath();
      ctx.moveTo(px + 6 + off, wy);
      ctx.quadraticCurveTo(px + s * 0.35 + off, wy - 4, px + s * 0.58 + off, wy);
      ctx.quadraticCurveTo(px + s * 0.8 + off, wy + 4, px + s - 6 + off, wy);
      ctx.stroke();
    }
  } else if (ch === 'B') {
    ctx.fillStyle = '#8a683f';
    for (let i = 0; i < 4; i++) ctx.fillRect(px + 2, py + 4 + i * (s / 4), s - 4, s / 4 - 4);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(px + 2, py, 4, s);
    ctx.fillRect(px + s - 6, py, 4, s);
    ctx.fillStyle = '#5d4226';
    for (const [nx, ny] of [[8, 8], [s - 10, 8], [8, s - 10], [s - 10, s - 10]]) {
      ctx.beginPath(); ctx.arc(px + nx, py + ny, 2, 0, 7); ctx.fill();
    }
  } else if (ch === 'M') {
    // Murky pools with reed tufts and a slow bubble or two.
    ctx.fillStyle = 'rgba(70,120,125,0.5)';
    ctx.beginPath();
    ctx.ellipse(px + s * 0.38, py + s * 0.66, s * 0.3, s * 0.15, 0, 0, 7);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(px + s * 0.72, py + s * 0.3, s * 0.2, s * 0.1, 0, 0, 7);
    ctx.fill();
    ctx.strokeStyle = 'rgba(190,225,165,0.75)';
    ctx.lineWidth = 1.8;
    for (let i = 0; i < 3; i++) {
      const bx = px + s * (0.2 + i * 0.3) + tileHash(gx, gy, 40 + i) * 6;
      const by = py + s - 7 - tileHash(gx, gy, 44 + i) * 8;
      ctx.beginPath();
      ctx.moveTo(bx, by); ctx.quadraticCurveTo(bx - 3, by - 13, bx - 6, by - 20);
      ctx.moveTo(bx + 3, by); ctx.quadraticCurveTo(bx + 4, by - 14, bx + 8, by - 19);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(220,245,230,0.5)';
    const bub = 0.5 + 0.5 * Math.sin(t * 1.8 + gx * 2 + gy);
    ctx.beginPath(); ctx.arc(px + s * 0.42, py + s * 0.64, 1.6 + bub * 1.4, 0, 7); ctx.fill();
  } else if (ch === '#') {
    // Broken ruin: two snapped columns and rubble.
    drawColumn(ctx, px + s * 0.30, py + s * 0.88, s * 0.2, s * 0.52);
    drawColumn(ctx, px + s * 0.68, py + s * 0.90, s * 0.2, s * 0.34);
    ctx.fillStyle = '#5d566e';
    for (let i = 0; i < 5; i++) {
      const bx = px + 6 + tileHash(gx, gy, 50 + i) * (s - 14);
      const by = py + s - 8 - tileHash(gx, gy, 60 + i) * 12;
      ctx.beginPath();
      ctx.moveTo(bx, by); ctx.lineTo(bx + 7, by - 3); ctx.lineTo(bx + 11, by + 2); ctx.lineTo(bx + 3, by + 4);
      ctx.closePath(); ctx.fill();
    }
  } else if (ch === 'A') {
    ctx.fillStyle = 'rgba(255,140,80,0.5)';
    for (let i = 0; i < 4; i++) {
      const bx = px + 6 + tileHash(gx, gy, 70 + i) * (s - 12);
      const by = py + 8 + tileHash(gx, gy, 80 + i) * (s - 16);
      const glow = 0.5 + 0.5 * Math.sin(t * 2.4 + i * 1.7 + gx);
      ctx.globalAlpha = 0.25 + glow * 0.5;
      ctx.beginPath(); ctx.arc(bx, by, 1.8, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else if (ch === 'S') {
    ctx.strokeStyle = 'rgba(255,209,102,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(px + s / 2, py + s / 2, s * 0.4, 0, 7); ctx.stroke();
    ctx.beginPath(); ctx.arc(px + s / 2, py + s / 2, s * 0.3, 0, 7); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(10,8,24,0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, s - 1, s - 1);
}

function drawPine(ctx, cx, baseY, h) {
  ctx.fillStyle = '#4a3520';
  ctx.fillRect(cx - 2, baseY - h * 0.14, 4, h * 0.14);
  const layers = [['#1f4d33', 0.52], ['#27603f', 0.38], ['#2f7350', 0.24]];
  layers.forEach(([color, w], i) => {
    const ly = baseY - h * (0.1 + i * 0.26);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(cx - h * w * 0.5, ly);
    ctx.lineTo(cx, ly - h * 0.42);
    ctx.lineTo(cx + h * w * 0.5, ly);
    ctx.closePath(); ctx.fill();
  });
  ctx.fillStyle = 'rgba(255,220,150,0.25)';
  ctx.beginPath();
  ctx.moveTo(cx, baseY - h * 0.94);
  ctx.lineTo(cx + h * 0.1, baseY - h * 0.62);
  ctx.lineTo(cx, baseY - h * 0.62);
  ctx.closePath(); ctx.fill();
}

function drawColumn(ctx, cx, baseY, w, h) {
  ctx.fillStyle = '#6a637c';
  ctx.fillRect(cx - w / 2, baseY - h, w, h);
  ctx.fillStyle = '#7d7592';
  ctx.fillRect(cx - w / 2, baseY - h, w * 0.38, h);
  ctx.fillStyle = '#57506a';
  ctx.fillRect(cx - w * 0.62, baseY - 4, w * 1.24, 4);
  ctx.beginPath();
  ctx.moveTo(cx - w / 2, baseY - h);
  ctx.lineTo(cx - w * 0.1, baseY - h - 5);
  ctx.lineTo(cx + w * 0.3, baseY - h - 2);
  ctx.lineTo(cx + w / 2, baseY - h);
  ctx.closePath(); ctx.fill();
}

// ------------------------------------------------------------------ sprites
// Draws a unit centred at (cx, cy) with feet near cy + s*0.42. s is the tile
// size. opts: {t, flash (0..1 white hit-flash), alpha, scale, facing}
export function drawUnitSprite(ctx, classId, cx, cy, s, opts = {}) {
  const c = CLASSES[classId];
  const t = opts.t || 0;
  const scale = (opts.scale || 1) * (c.boss ? 1.45 : 1);
  const bob = Math.sin(t * 2.6 + cx * 0.05) * s * 0.02;
  ctx.save();
  ctx.globalAlpha = opts.alpha ?? 1;
  ctx.translate(cx, cy + bob);
  ctx.scale(scale * (opts.facing || 1), scale);
  const u = s / 62; // unit scale relative to the design tile
  ctx.scale(u, u);

  // Ground shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.beginPath(); ctx.ellipse(0, 24, 17, 5.5, 0, 0, 7); ctx.fill();

  if (c.side === 'player') drawWarden(ctx, classId, c, t);
  else if (classId === 'shrine') drawShrine(ctx, t);
  else drawWraith(ctx, classId, c, t);

  if (opts.flash > 0) {
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = `rgba(255,255,255,${opts.flash * 0.75})`;
    ctx.fillRect(-34, -44, 68, 76);
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.restore();
}

function lanternGlow(ctx, x, y, r, t) {
  const flicker = 0.85 + 0.15 * Math.sin(t * 7 + x);
  const grad = ctx.createRadialGradient(x, y, 1, x, y, r * flicker);
  grad.addColorStop(0, 'rgba(255,205,110,0.85)');
  grad.addColorStop(0.35, 'rgba(255,160,70,0.35)');
  grad.addColorStop(1, 'rgba(255,140,60,0)');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(x, y, r * flicker, 0, 7); ctx.fill();
  ctx.fillStyle = '#ffe6b0';
  ctx.beginPath(); ctx.arc(x, y, 3, 0, 7); ctx.fill();
  ctx.strokeStyle = '#8a5a2b';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(x - 4, y - 6, 8, 11);
}

function drawWarden(ctx, classId, c, t) {
  // Cloak body.
  ctx.fillStyle = c.cloak;
  ctx.beginPath();
  ctx.moveTo(-13, 24);
  ctx.quadraticCurveTo(-15, -6, -8, -16);
  ctx.lineTo(8, -16);
  ctx.quadraticCurveTo(15, -6, 13, 24);
  ctx.quadraticCurveTo(0, 28, -13, 24);
  ctx.closePath(); ctx.fill();
  // Cloak shading + trim.
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.beginPath();
  ctx.moveTo(2, -16); ctx.lineTo(8, -16);
  ctx.quadraticCurveTo(15, -6, 13, 24);
  ctx.quadraticCurveTo(6, 26, 2, 25);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = c.color;
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-12, 21); ctx.quadraticCurveTo(0, 25, 12, 21); ctx.stroke();
  // Belt + tunic front.
  ctx.fillStyle = c.color;
  ctx.fillRect(-7, -4, 14, 15);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(-7, 4, 14, 3.4);
  // Head + hood.
  ctx.fillStyle = '#f2c79b';
  ctx.beginPath(); ctx.arc(0, -21, 8, 0, 7); ctx.fill();
  ctx.fillStyle = c.cloak;
  ctx.beginPath();
  ctx.arc(0, -22, 9.5, Math.PI * 0.95, Math.PI * 2.05);
  ctx.quadraticCurveTo(0, -30, -9.5, -22);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#2b2135';
  ctx.beginPath(); ctx.arc(-3, -20, 1.3, 0, 7); ctx.arc(3, -20, 1.3, 0, 7); ctx.fill();

  if (classId === 'blade') {
    // Plume, shield, raised sword.
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, -31); ctx.quadraticCurveTo(6, -38, 11, -35); ctx.stroke();
    ctx.fillStyle = '#8a5a2b';
    ctx.beginPath();
    ctx.moveTo(-20, -8); ctx.lineTo(-10, -10); ctx.lineTo(-10, 6);
    ctx.quadraticCurveTo(-15, 14, -20, 6);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = c.color;
    ctx.beginPath(); ctx.arc(-15, -1, 3.4, 0, 7); ctx.fill();
    ctx.strokeStyle = '#e8ecf4'; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(11, -2); ctx.lineTo(23, -22); ctx.stroke();
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(8, -6); ctx.lineTo(14, 1); ctx.stroke();
  } else if (classId === 'archer') {
    // Pointed hood, bow, quiver.
    ctx.fillStyle = c.cloak;
    ctx.beginPath();
    ctx.moveTo(-8, -27); ctx.quadraticCurveTo(2, -40, 12, -34);
    ctx.quadraticCurveTo(4, -30, 6, -24);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#a4713a'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(14, -6, 15, -1.25, 1.25); ctx.stroke();
    ctx.strokeStyle = 'rgba(240,240,230,0.8)'; ctx.lineWidth = 1.2;
    const bx = 14 + 15 * Math.cos(1.25), by = 15 * Math.sin(1.25);
    ctx.beginPath(); ctx.moveTo(bx, -6 - by); ctx.lineTo(6, -6); ctx.lineTo(bx, -6 + by); ctx.stroke();
    ctx.strokeStyle = '#e8ecf4'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(2, -6); ctx.lineTo(24, -6); ctx.stroke();
    ctx.fillStyle = '#6d4f30';
    ctx.save(); ctx.translate(-11, -12); ctx.rotate(0.5);
    ctx.fillRect(-3, 0, 6, 15); ctx.restore();
  } else if (classId === 'pyro') {
    // Wide robe, caged sun orb.
    ctx.fillStyle = c.cloak;
    ctx.beginPath();
    ctx.moveTo(-17, 25); ctx.quadraticCurveTo(-14, -8, -8, -15);
    ctx.lineTo(8, -15); ctx.quadraticCurveTo(14, -8, 17, 25);
    ctx.quadraticCurveTo(0, 29, -17, 25);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-15, 20); ctx.quadraticCurveTo(0, 25, 15, 20); ctx.stroke();
    const oy = -16 + Math.sin(t * 3) * 2;
    lanternGlow(ctx, 17, oy, 17, t);
    ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(17, oy, 7.5, 0, 7); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(17, oy - 7.5); ctx.lineTo(17, oy + 7.5); ctx.stroke();
    ctx.fillStyle = '#ff9a3c';
    ctx.beginPath(); ctx.arc(17, oy, 4.6, 0, 7); ctx.fill();
  } else if (classId === 'mender') {
    // Tall lantern staff, circlet.
    ctx.strokeStyle = '#7a5a38'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(14, 24); ctx.lineTo(14, -26); ctx.stroke();
    lanternGlow(ctx, 14, -30, 21, t);
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(0, -24, 8.4, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath(); ctx.arc(0, -31, 2.4, 0, 7); ctx.fill();
  } else if (classId === 'lancer') {
    // Long lance with pennant, crested helm.
    ctx.strokeStyle = '#c8cfdd'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-16, 16); ctx.lineTo(26, -26); ctx.stroke();
    ctx.fillStyle = '#e8ecf4';
    ctx.beginPath();
    ctx.moveTo(26, -26); ctx.lineTo(19, -25); ctx.lineTo(24, -18);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = c.color;
    ctx.beginPath();
    ctx.moveTo(20, -21); ctx.lineTo(9, -14); ctx.lineTo(17, -13);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#9fb4cc';
    ctx.beginPath(); ctx.arc(0, -23, 9, Math.PI, 0); ctx.fill();
    ctx.fillRect(-9, -23, 18, 3);
    ctx.strokeStyle = c.color; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-7, -29); ctx.quadraticCurveTo(0, -36, 8, -30); ctx.stroke();
  }
  // Every warden carries a small belt lantern — the Emberline's mark.
  lanternGlow(ctx, -13, 10, 11, t + 2);
}

function drawWraith(ctx, classId, c, t) {
  const sway = Math.sin(t * 2.2 + 1) * 2;
  // Smoky body: layered translucent cloak with a wispy hem.
  for (let layer = 0; layer < 2; layer++) {
    ctx.fillStyle = layer ? c.cloak : 'rgba(30,22,48,0.55)';
    const grow = layer ? 0 : 4;
    ctx.beginPath();
    ctx.moveTo(-14 - grow, 24);
    for (let i = 0; i <= 4; i++) {
      const hx = -14 - grow + i * (28 + grow * 2) / 4;
      ctx.quadraticCurveTo(hx + 3.5, 24 + ((i % 2) ? 5 : -2) + sway * 0.4, hx + 7, 24);
    }
    ctx.quadraticCurveTo(16 + grow, -8, 9, -18);
    ctx.lineTo(-9, -18);
    ctx.quadraticCurveTo(-16 - grow, -8, -14 - grow, 24);
    ctx.closePath(); ctx.fill();
  }
  // Chest glow / cracks.
  ctx.strokeStyle = c.color;
  ctx.lineWidth = 1.8;
  ctx.globalAlpha *= 0.85;
  ctx.beginPath();
  ctx.moveTo(-4, -8); ctx.lineTo(0, 0); ctx.lineTo(-3, 9);
  ctx.moveTo(0, 0); ctx.lineTo(6, 5);
  ctx.stroke();
  ctx.globalAlpha /= 0.85;
  // Head: pale mask, burning eyes.
  ctx.fillStyle = '#cfc4e8';
  ctx.beginPath(); ctx.ellipse(0, -22, 7.5, 9, 0, 0, 7); ctx.fill();
  ctx.fillStyle = c.cloak;
  ctx.beginPath(); ctx.arc(0, -24, 9.5, Math.PI * 0.9, Math.PI * 2.1);
  ctx.quadraticCurveTo(0, -33, -9.5, -24);
  ctx.closePath(); ctx.fill();
  const eyeGlow = 0.75 + 0.25 * Math.sin(t * 5);
  ctx.fillStyle = c.color;
  ctx.globalAlpha *= eyeGlow;
  ctx.beginPath(); ctx.arc(-3, -21, 1.9, 0, 7); ctx.arc(3, -21, 1.9, 0, 7); ctx.fill();
  ctx.globalAlpha /= eyeGlow;

  if (classId === 'brute') {
    // Massive arms, shoulder plates, furnace mouth.
    ctx.fillStyle = c.cloak;
    ctx.beginPath(); ctx.ellipse(-17, 2, 7, 15, 0.25, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(17, 2, 7, 15, -0.25, 0, 7); ctx.fill();
    ctx.fillStyle = '#57477a';
    ctx.beginPath(); ctx.arc(-14, -13, 7, 0, 7); ctx.arc(14, -13, 7, 0, 7); ctx.fill();
    ctx.fillStyle = '#ff8a4c';
    ctx.beginPath(); ctx.ellipse(0, -14, 3.4, 2, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = '#ff8a4c'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-8, 12); ctx.lineTo(0, 17); ctx.lineTo(8, 12); ctx.stroke();
  } else if (classId === 'spitter') {
    // Glowing throat sac, hunched hood.
    const pulse = 1 + 0.12 * Math.sin(t * 4);
    ctx.fillStyle = '#ff7a3c';
    ctx.beginPath(); ctx.ellipse(0, -10, 6.5 * pulse, 5.5 * pulse, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffd166';
    ctx.beginPath(); ctx.ellipse(0, -10, 3 * pulse, 2.4 * pulse, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = c.color; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(-13, 4); ctx.quadraticCurveTo(-20, -4, -15, -14); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(13, 4); ctx.quadraticCurveTo(20, -4, 15, -14); ctx.stroke();
  } else if (classId === 'flanker') {
    // Slim, twin daggers, trailing scarf.
    ctx.strokeStyle = '#dfe6f4'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(-12, 2); ctx.lineTo(-21, -9); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(12, 2); ctx.lineTo(21, -9); ctx.stroke();
    ctx.fillStyle = c.color;
    ctx.beginPath();
    ctx.moveTo(-4, -15);
    ctx.quadraticCurveTo(-20, -12 + sway, -24, -2 + sway);
    ctx.quadraticCurveTo(-13, -4, -5, -8);
    ctx.closePath(); ctx.fill();
  } else if (classId === 'tyrant') {
    // Horns, crown of flame, tattered cape, great claw.
    ctx.fillStyle = '#2e1a33';
    ctx.beginPath();
    ctx.moveTo(-13, -14);
    ctx.quadraticCurveTo(-30, 6, -24, 26);
    ctx.lineTo(24, 26);
    ctx.quadraticCurveTo(30, 6, 13, -14);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#e8dcc8'; ctx.lineWidth = 3.6;
    ctx.beginPath(); ctx.moveTo(-7, -29); ctx.quadraticCurveTo(-17, -34, -18, -43); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(7, -29); ctx.quadraticCurveTo(17, -34, 18, -43); ctx.stroke();
    for (let i = -2; i <= 2; i++) {
      const fx = i * 5, fh = 11 - Math.abs(i) * 2.4 + Math.sin(t * 6 + i * 2) * 2;
      ctx.fillStyle = i % 2 ? '#ff7a3c' : '#ffb454';
      ctx.beginPath();
      ctx.moveTo(fx - 3, -30);
      ctx.quadraticCurveTo(fx, -30 - fh, fx + 3, -30);
      ctx.closePath(); ctx.fill();
    }
    ctx.strokeStyle = '#cfc4e8'; ctx.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(15, 6 + i * 4);
      ctx.quadraticCurveTo(24, 8 + i * 4, 27, 15 + i * 3);
      ctx.stroke();
    }
    lanternGlow(ctx, 0, -2, 15, t);
  }
}

function drawShrine(ctx, t) {
  // Stone plinth, posts, hanging bell, great flame.
  ctx.fillStyle = '#7d7592';
  ctx.fillRect(-17, 16, 34, 9);
  ctx.fillStyle = '#948cae';
  ctx.fillRect(-13, 8, 26, 9);
  ctx.fillStyle = '#6d4f30';
  ctx.fillRect(-14, -22, 4.5, 32);
  ctx.fillRect(9.5, -22, 4.5, 32);
  ctx.fillRect(-17, -26, 34, 5);
  ctx.fillStyle = '#8a5a2b';
  ctx.fillRect(-17, -29, 34, 3.4);
  lanternGlow(ctx, 0, -4, 26, t);
  ctx.fillStyle = '#ffb454';
  ctx.beginPath();
  ctx.moveTo(-6, 8);
  ctx.quadraticCurveTo(-7, -8, 0, -16 + Math.sin(t * 5) * 1.6);
  ctx.quadraticCurveTo(7, -8, 6, 8);
  ctx.quadraticCurveTo(0, 12, -6, 8);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffe6b0';
  ctx.beginPath();
  ctx.moveTo(-3, 8);
  ctx.quadraticCurveTo(-3, -4, 0, -9);
  ctx.quadraticCurveTo(3, -4, 3, 8);
  ctx.closePath(); ctx.fill();
  // Bell.
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.moveTo(-4.5, -13); ctx.lineTo(4.5, -13); ctx.lineTo(6, -6); ctx.lineTo(-6, -6);
  ctx.closePath(); ctx.fill();
}

// Portrait chip for the turn-order bar / unit card: class colour field with
// the sprite's head and shoulders.
export function drawPortrait(ctx, classId, x, y, size, t = 0) {
  const c = CLASSES[classId];
  ctx.save();
  rr(ctx, x, y, size, size, size * 0.18);
  ctx.clip();
  const grad = ctx.createLinearGradient(x, y, x, y + size);
  grad.addColorStop(0, c.side === 'enemy' ? '#3a2b52' : '#4a3a5e');
  grad.addColorStop(1, '#1c1630');
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, size, size);
  ctx.fillStyle = c.color;
  ctx.globalAlpha = 0.25;
  ctx.beginPath(); ctx.arc(x + size / 2, y + size * 0.42, size * 0.36, 0, 7); ctx.fill();
  ctx.globalAlpha = 1;
  drawUnitSprite(ctx, classId, x + size / 2, y + size * 0.62, size * 1.35, { t, scale: 0.92 });
  ctx.restore();
  ctx.strokeStyle = c.color;
  ctx.lineWidth = 2;
  rr(ctx, x + 1, y + 1, size - 2, size - 2, size * 0.18);
  ctx.stroke();
}

// Small line icons for abilities and status effects.
export function drawIcon(ctx, icon, cx, cy, size, color = '#ffd9a0') {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(1.6, size * 0.11);
  ctx.lineCap = 'round';
  const r = size / 2;
  if (icon === 'flame' || icon === 'ember') {
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(r * 0.8, -r * 0.1, r * 0.55, r * 0.6);
    ctx.quadraticCurveTo(r * 0.3, r, 0, r);
    ctx.quadraticCurveTo(-r * 0.3, r, -r * 0.55, r * 0.6);
    ctx.quadraticCurveTo(-r * 0.8, -r * 0.1, 0, -r);
    ctx.fill();
  } else if (icon === 'shield') {
    ctx.beginPath();
    ctx.moveTo(0, -r); ctx.lineTo(r * 0.8, -r * 0.6); ctx.lineTo(r * 0.8, r * 0.2);
    ctx.quadraticCurveTo(r * 0.8, r * 0.8, 0, r);
    ctx.quadraticCurveTo(-r * 0.8, r * 0.8, -r * 0.8, r * 0.2);
    ctx.lineTo(-r * 0.8, -r * 0.6);
    ctx.closePath(); ctx.stroke();
  } else if (icon === 'arrow') {
    ctx.beginPath(); ctx.moveTo(-r, r * 0.6); ctx.lineTo(r * 0.7, -r * 0.7); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(r, -r); ctx.lineTo(r * 0.35, -r * 0.95); ctx.lineTo(r * 0.95, -r * 0.35);
    ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-r, r * 0.6); ctx.lineTo(-r * 0.95, r * 0.05); ctx.moveTo(-r, r * 0.6); ctx.lineTo(-r * 0.45, r * 0.95); ctx.stroke();
  } else if (icon === 'wind') {
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(-r, i * r * 0.45);
      ctx.quadraticCurveTo(r * 0.3, i * r * 0.45 - r * 0.3, r * (0.7 - Math.abs(i) * 0.25), i * r * 0.45);
      ctx.stroke();
    }
  } else if (icon === 'sun') {
    ctx.beginPath(); ctx.arc(0, 0, r * 0.45, 0, 7); ctx.fill();
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62);
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      ctx.stroke();
    }
  } else if (icon === 'cross') {
    ctx.fillRect(-r * 0.28, -r, r * 0.56, r * 2);
    ctx.fillRect(-r, -r * 0.28, r * 2, r * 0.56);
  } else if (icon === 'lantern') {
    ctx.strokeRect(-r * 0.55, -r * 0.7, r * 1.1, r * 1.5);
    ctx.beginPath(); ctx.arc(0, r * 0.05, r * 0.32, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-r * 0.3, -r * 0.7); ctx.lineTo(0, -r); ctx.lineTo(r * 0.3, -r * 0.7); ctx.stroke();
  } else if (icon === 'lance') {
    ctx.beginPath(); ctx.moveTo(-r, r); ctx.lineTo(r * 0.55, -r * 0.55); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(r, -r); ctx.lineTo(r * 0.3, -r * 0.8); ctx.lineTo(r * 0.8, -r * 0.3);
    ctx.closePath(); ctx.fill();
  } else if (icon === 'arc') {
    ctx.beginPath(); ctx.arc(0, r * 0.5, r * 0.95, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, r * 0.5, r * 0.6, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
  } else if (icon === 'snow') {
    for (let i = 0; i < 3; i++) {
      const a = i * Math.PI / 3;
      ctx.beginPath();
      ctx.moveTo(-Math.cos(a) * r, -Math.sin(a) * r);
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      ctx.stroke();
    }
  } else if (icon === 'skull') {
    ctx.beginPath(); ctx.arc(0, -r * 0.15, r * 0.72, 0, 7); ctx.fill();
    ctx.fillStyle = '#1c1630';
    ctx.beginPath(); ctx.arc(-r * 0.3, -r * 0.2, r * 0.18, 0, 7); ctx.arc(r * 0.3, -r * 0.2, r * 0.18, 0, 7); ctx.fill();
  } else {
    ctx.beginPath(); ctx.arc(0, 0, r * 0.6, 0, 7); ctx.stroke();
  }
  ctx.restore();
}
