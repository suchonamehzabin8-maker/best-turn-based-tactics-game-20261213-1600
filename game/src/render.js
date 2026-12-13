// render.js — every pixel of Cinder Banner. One job: draw the state main.js
// owns. All art is procedural canvas shapes; there are no image assets.

import { COLS, ROWS, TERRAIN, terrainCharAt, terrainAt, tileHash, tileKey, manhattan } from './board.js';
import { forecastAttack, effectiveMaxRange } from './units.js';

export const W = 1280, H = 720;
export const TILE = 76;
export const BOARD_X = 14, BOARD_Y = 72;
export const PANEL_X = 862, PANEL_W = 404;

export function tileCenter(x, y) {
  return { px: BOARD_X + x * TILE + TILE / 2, py: BOARD_Y + y * TILE + TILE / 2 };
}
export function pixelToTile(px, py) {
  const x = Math.floor((px - BOARD_X) / TILE), y = Math.floor((py - BOARD_Y) / TILE);
  return (x >= 0 && y >= 0 && x < COLS && y < ROWS) ? { x, y } : null;
}

const INK = '#f4ead8', DIM = '#c9bda6', GOLD = '#ffb35c', PANEL = 'rgba(24,18,28,0.92)';

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function panel(ctx, x, y, w, h, stroke) {
  rr(ctx, x, y, w, h, 10);
  ctx.fillStyle = PANEL; ctx.fill();
  ctx.strokeStyle = stroke || 'rgba(255,179,92,0.35)'; ctx.lineWidth = 1.5; ctx.stroke();
}
function text(ctx, str, x, y, size, color, align, weight) {
  ctx.font = (weight || 700) + ' ' + size + 'px Georgia, "Times New Roman", serif';
  ctx.fillStyle = color || INK; ctx.textAlign = align || 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillText(str, x, y);
}
function wrapText(ctx, str, x, y, maxW, size, color, lineH) {
  ctx.font = '600 ' + size + 'px Georgia, serif'; ctx.fillStyle = color; ctx.textAlign = 'left';
  const words = str.split(' '); let line = '', yy = y;
  for (const word of words) {
    const trial = line ? line + ' ' + word : word;
    if (ctx.measureText(trial).width > maxW && line) { ctx.fillText(line, x, yy); yy += lineH; line = word; }
    else line = trial;
  }
  if (line) { ctx.fillText(line, x, yy); yy += lineH; }
  return yy;
}

// ---------------------------------------------------------------- terrain ---
const TILE_BASE = {
  '.': ['#7d9b4e', '#74934a'], 'F': ['#4d7038', '#456634'], 'H': ['#9a8a55', '#8f7f4d'],
  '~': ['#2e6f8e', '#2a6582'], '=': ['#8a7a63', '#7d6e58'], 's': ['#5d97a3', '#548a95'],
  '#': ['#6b6259', '#60574f'], 'T': ['#8f8574', '#847a69'], '*': ['#5a3a34', '#51332e'],
  'B': ['#a8894e', '#9c7d46'],
};

function drawTile(ctx, map, x, y, time) {
  const ch = terrainCharAt(map, x, y);
  const px = BOARD_X + x * TILE, py = BOARD_Y + y * TILE;
  const base = TILE_BASE[ch] || TILE_BASE['.'];
  ctx.fillStyle = (x + y) % 2 === 0 ? base[0] : base[1];
  ctx.fillRect(px, py, TILE, TILE);
  const h1 = tileHash(x, y, 1), h2 = tileHash(x, y, 2), h3 = tileHash(x, y, 3);

  if (ch === '.' || ch === 'F' || ch === 'H') {           // grass flecks
    ctx.strokeStyle = 'rgba(30,50,20,0.35)'; ctx.lineWidth = 2;
    for (let i = 0; i < 5; i++) {
      const gx = px + 8 + tileHash(x, y, 10 + i) * 60, gy = py + 12 + tileHash(x, y, 20 + i) * 56;
      ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx - 3, gy - 8);
      ctx.moveTo(gx + 4, gy); ctx.lineTo(gx + 6, gy - 9); ctx.stroke();
    }
  }
  if (ch === 'F') {                                        // cinderwood pines
    for (const [ox, oy, s] of [[20, 44, 1], [48, 38, 1.2], [34, 58, 0.85]]) {
      const cx = px + ox, cy = py + oy;
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath(); ctx.ellipse(cx, cy + 12 * s, 15 * s, 5 * s, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#5a3d26'; ctx.fillRect(cx - 2.5 * s, cy + 2 * s, 5 * s, 12 * s);
      for (let i = 0; i < 3; i++) {
        const wdt = (20 - i * 5) * s, top = cy - 26 * s + i * 11 * s;
        ctx.fillStyle = ['#2e5d33', '#35703c', '#3f8347'][i];
        ctx.beginPath(); ctx.moveTo(cx - wdt / 2, top + 14 * s);
        ctx.lineTo(cx + wdt / 2, top + 14 * s); ctx.lineTo(cx, top); ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,140,60,0.8)';
      ctx.beginPath(); ctx.arc(cx + (h1 - 0.5) * 10, cy - 8 * s, 2, 0, 7); ctx.fill();
    }
  }
  if (ch === 'H') {                                        // hill contours + peak
    ctx.strokeStyle = 'rgba(90,70,35,0.55)'; ctx.lineWidth = 2.5;
    for (const r of [30, 21, 12]) {
      ctx.beginPath(); ctx.ellipse(px + 38, py + 46, r, r * 0.55, 0, Math.PI, 0); ctx.stroke();
    }
    ctx.fillStyle = '#b8a468';
    ctx.beginPath(); ctx.moveTo(px + 16, py + 52); ctx.lineTo(px + 38, py + 16);
    ctx.lineTo(px + 60, py + 52); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e8dcc0';
    ctx.beginPath(); ctx.moveTo(px + 31, py + 28); ctx.lineTo(px + 38, py + 16);
    ctx.lineTo(px + 45, py + 28); ctx.lineTo(px + 38, py + 33); ctx.closePath(); ctx.fill();
  }
  if (ch === '~' || ch === 's') {                          // animated water
    ctx.strokeStyle = ch === '~' ? 'rgba(170,225,245,0.55)' : 'rgba(220,245,250,0.6)';
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 3; i++) {
      const wy = py + 18 + i * 20, off = Math.sin(time / 700 + i * 2 + x) * 5;
      ctx.beginPath();
      ctx.moveTo(px + 10 + off, wy); ctx.quadraticCurveTo(px + 26 + off, wy - 6, px + 42 + off, wy);
      ctx.quadraticCurveTo(px + 54 + off, wy + 5, px + 66 + off, wy); ctx.stroke();
    }
    if (ch === 's') { ctx.fillStyle = 'rgba(200,190,160,0.7)';
      for (let i = 0; i < 4; i++) { ctx.beginPath();
        ctx.arc(px + 12 + tileHash(x, y, 30 + i) * 52, py + 12 + tileHash(x, y, 40 + i) * 52, 3.5, 0, 7); ctx.fill(); } }
  }
  if (ch === '=') {                                        // bridge planks over water
    ctx.fillStyle = '#2e6f8e'; ctx.fillRect(px, py, TILE, TILE);
    ctx.fillStyle = '#9a7c55'; ctx.fillRect(px + 4, py + 6, TILE - 8, TILE - 12);
    ctx.strokeStyle = 'rgba(70,48,28,0.7)'; ctx.lineWidth = 2;
    for (let i = 1; i < 5; i++) { ctx.beginPath();
      ctx.moveTo(px + 4, py + 6 + i * 13); ctx.lineTo(px + TILE - 4, py + 6 + i * 13); ctx.stroke(); }
    ctx.fillStyle = '#6e5638';
    ctx.fillRect(px + 2, py + 2, 7, TILE - 4); ctx.fillRect(px + TILE - 9, py + 2, 7, TILE - 4);
  }
  if (ch === '#') {                                        // ruined wall bricks
    ctx.fillStyle = '#7b7268'; ctx.fillRect(px + 3, py + 10, TILE - 6, TILE - 18);
    ctx.strokeStyle = 'rgba(40,34,28,0.65)'; ctx.lineWidth = 2;
    for (let r = 0; r < 4; r++) {
      const by = py + 10 + r * 14;
      ctx.beginPath(); ctx.moveTo(px + 3, by); ctx.lineTo(px + TILE - 3, by); ctx.stroke();
      for (let cix = 0; cix < 3; cix++) {
        const bx = px + 3 + ((cix + (r % 2) * 0.5) * 24) % (TILE - 6);
        ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx, by + 14); ctx.stroke();
      }
    }
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(px + 3, py + 10 + h2 * 30, 16 + h3 * 20, 10);
    ctx.fillStyle = '#5d7a44';
    ctx.beginPath(); ctx.ellipse(px + 14 + h1 * 44, py + 12, 10, 5, 0, 0, 7); ctx.fill();
  }
  if (ch === 'T') {                                        // watch fort
    ctx.fillStyle = '#9c9280'; ctx.fillRect(px + 8, py + 16, TILE - 16, TILE - 24);
    ctx.fillStyle = '#857b68';
    for (let i = 0; i < 4; i++) ctx.fillRect(px + 8 + i * 16, py + 8, 10, 12);
    ctx.fillStyle = '#4a3b2c'; rr(ctx, px + 30, py + 38, 16, 30, 7); ctx.fill();
    ctx.fillStyle = '#ffd98a'; ctx.fillRect(px + 18, py + 28, 8, 10); ctx.fillRect(px + 50, py + 28, 8, 10);
    ctx.strokeStyle = 'rgba(60,50,38,0.6)'; ctx.lineWidth = 2;
    ctx.strokeRect(px + 8, py + 16, TILE - 16, TILE - 24);
  }
  if (ch === '*') {                                        // ember vent
    const glow = 0.65 + Math.sin(time / 260 + x * 2 + y) * 0.25;
    const grad = ctx.createRadialGradient(px + 38, py + 40, 4, px + 38, py + 40, 36);
    grad.addColorStop(0, 'rgba(255,190,80,' + glow + ')');
    grad.addColorStop(0.55, 'rgba(240,90,40,0.75)');
    grad.addColorStop(1, 'rgba(90,40,30,0)');
    ctx.fillStyle = grad; ctx.fillRect(px, py, TILE, TILE);
    ctx.strokeStyle = '#2e1c18'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(px + 14, py + 56); ctx.lineTo(px + 32, py + 38);
    ctx.lineTo(px + 44, py + 50); ctx.lineTo(px + 62, py + 30); ctx.stroke();
    ctx.fillStyle = '#ffd98a';
    for (let i = 0; i < 3; i++) {
      const ex = px + 20 + tileHash(x, y, 50 + i) * 36;
      const ey = py + 58 - ((time / 14 + i * 22 + x * 9) % 42);
      ctx.globalAlpha = 0.85; ctx.beginPath(); ctx.arc(ex, ey, 2.2, 0, 7); ctx.fill(); ctx.globalAlpha = 1;
    }
  }
  if (ch === 'B') {                                        // the cinder banner
    ctx.fillStyle = 'rgba(255,200,90,0.28)';
    ctx.beginPath(); ctx.ellipse(px + 38, py + 62, 30, 10, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = '#5a4028'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(px + 38, py + 66); ctx.lineTo(px + 38, py + 8); ctx.stroke();
    const wave = Math.sin(time / 300) * 3;
    ctx.fillStyle = '#c63d2e';
    ctx.beginPath(); ctx.moveTo(px + 38, py + 9);
    ctx.quadraticCurveTo(px + 56, py + 12 + wave, px + 68, py + 18 + wave);
    ctx.quadraticCurveTo(px + 54, py + 26 + wave, px + 38, py + 30);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffb35c';
    ctx.beginPath(); ctx.arc(px + 48, py + 19 + wave * 0.6, 4.5, 0, 7); ctx.fill();
    ctx.fillStyle = '#8f8574';
    ctx.beginPath(); ctx.ellipse(px + 38, py + 67, 17, 6, 0, 0, 7); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(20,16,12,0.28)'; ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
}

// ---------------------------------------------------------------- sprites ---
// One readable silhouette per class: distinct outline, weapon and headgear,
// drawn at roughly tile size so the board reads at a glance when shrunk.
export function drawUnitSprite(ctx, unit, cx, cy, size, time, opts) {
  const o = opts || {};
  const s = size / 64;
  const bob = o.still ? 0 : Math.sin(time / 420 + unit.id * 1.7) * 1.6 * s;
  const lunge = o.lunge || 0;
  const dir = unit.facing || 1;
  ctx.save();
  ctx.translate(cx + lunge * dir, cy + bob);
  ctx.scale(s * (o.flip ? -1 : 1), s);
  const c = unit.color, a = unit.accent, skin = unit.skin;
  const dark = 'rgba(24,16,20,0.85)';

  // shadow + team ring are drawn by the caller on the board; here just body.
  const body = (wTop, wBot, top, bot, fill) => {
    ctx.fillStyle = fill; ctx.strokeStyle = dark; ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-wTop, top); ctx.lineTo(wTop, top);
    ctx.lineTo(wBot, bot); ctx.lineTo(-wBot, bot); ctx.closePath();
    ctx.fill(); ctx.stroke();
  };
  const head = (r, y) => {
    ctx.fillStyle = skin; ctx.strokeStyle = dark; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(0, y, r, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.arc(dir * r * 0.35, y - 1, 1.7, 0, 7); ctx.fill();
  };
  const blade = (x1, y1, x2, y2, wdt) => {
    ctx.strokeStyle = '#dfe6ee'; ctx.lineWidth = wdt || 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.strokeStyle = dark; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  };

  switch (unit.silhouette) {
    case 'knight': {
      body(13, 17, -6, 28, c);
      ctx.fillStyle = a; ctx.fillRect(-13, 6, 26, 5);                 // sash
      head(10, -16);
      ctx.fillStyle = '#b9c6d4'; ctx.strokeStyle = dark; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, -18, 11, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#c63d2e';                                       // plume
      ctx.beginPath(); ctx.moveTo(-2, -29); ctx.quadraticCurveTo(-16, -34, -20, -22);
      ctx.quadraticCurveTo(-9, -24, 0, -24); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#7fa6d9'; ctx.strokeStyle = dark; ctx.lineWidth = 2.4;  // shield
      ctx.beginPath(); ctx.moveTo(10, -10); ctx.lineTo(26, -6); ctx.lineTo(25, 16);
      ctx.quadraticCurveTo(18, 27, 11, 18); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = GOLD; ctx.beginPath(); ctx.arc(18, 4, 4.5, 0, 7); ctx.fill();
      blade(-14, 4, -26, -18, 4.5);                                    // sword
      break;
    }
    case 'archer': {
      body(11, 15, -6, 28, c);
      ctx.fillStyle = '#6e5638'; ctx.fillRect(-11, 8, 22, 4);
      head(9.5, -16);
      ctx.fillStyle = '#2e6b45'; ctx.strokeStyle = dark; ctx.lineWidth = 2;   // hood
      ctx.beginPath(); ctx.arc(0, -17, 12, Math.PI * 0.95, Math.PI * 2.05);
      ctx.quadraticCurveTo(10, -6, 4, -8); ctx.lineTo(-6, -8);
      ctx.quadraticCurveTo(-13, -8, -12, -17); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#8a5a33'; ctx.lineWidth = 4; ctx.lineCap = 'round';  // bow
      ctx.beginPath(); ctx.arc(16, 2, 19, -1.25, 1.25); ctx.stroke();
      ctx.strokeStyle = 'rgba(240,240,230,0.9)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(22, -16); ctx.lineTo(10, 2); ctx.lineTo(22, 20); ctx.stroke();
      blade(10, 2, 30, 2, 2.4);                                        // arrow
      ctx.fillStyle = '#8a5a33'; ctx.fillRect(-19, -12, 6, 16);        // quiver
      break;
    }
    case 'mage': {
      body(10, 19, -4, 29, c);                                         // robe
      ctx.fillStyle = a; ctx.beginPath(); ctx.moveTo(-4, -4); ctx.lineTo(4, -4);
      ctx.lineTo(0, 14); ctx.closePath(); ctx.fill();
      head(9.5, -15);
      ctx.fillStyle = '#6b4a9e'; ctx.strokeStyle = dark; ctx.lineWidth = 2;   // tall hat
      ctx.beginPath(); ctx.moveTo(-15, -20); ctx.lineTo(15, -20);
      ctx.quadraticCurveTo(6, -26, 2, -42); ctx.quadraticCurveTo(-4, -30, -8, -24);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = GOLD; ctx.beginPath(); ctx.arc(2, -42, 3.4, 0, 7); ctx.fill();
      ctx.strokeStyle = '#7a5230'; ctx.lineWidth = 4; ctx.lineCap = 'round';  // staff
      ctx.beginPath(); ctx.moveTo(17, 28); ctx.lineTo(21, -24); ctx.stroke();
      const glow = 0.7 + Math.sin(time / 200) * 0.3;
      ctx.fillStyle = 'rgba(255,150,60,' + glow + ')';
      ctx.beginPath(); ctx.arc(21, -29, 7, 0, 7); ctx.fill();
      ctx.fillStyle = '#ffe2a8'; ctx.beginPath(); ctx.arc(21, -29, 3.4, 0, 7); ctx.fill();
      break;
    }
    case 'cleric': {
      body(12, 18, -6, 29, '#e8dcc0');
      ctx.fillStyle = c; ctx.fillRect(-12, -6, 24, 7);
      ctx.fillStyle = c;                                               // sun cross
      ctx.fillRect(-2.4, 4, 4.8, 17); ctx.fillRect(-7, 9, 14, 4.8);
      head(9.5, -16);
      ctx.fillStyle = '#d9d2c2'; ctx.strokeStyle = dark; ctx.lineWidth = 2;   // coif
      ctx.beginPath(); ctx.arc(0, -18, 11.5, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#7a5230'; ctx.lineWidth = 4; ctx.lineCap = 'round';  // mace
      ctx.beginPath(); ctx.moveTo(14, 16); ctx.lineTo(24, -8); ctx.stroke();
      ctx.fillStyle = '#c9a44c'; ctx.strokeStyle = dark; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(25, -13, 7, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff3cf'; ctx.beginPath(); ctx.arc(25, -13, 2.6, 0, 7); ctx.fill();
      break;
    }
    case 'rogue': {
      body(10, 14, -6, 27, c);
      ctx.fillStyle = '#3a2c30'; ctx.fillRect(-10, 7, 20, 5);
      head(9, -15);
      ctx.fillStyle = '#8a3b2a'; ctx.strokeStyle = dark; ctx.lineWidth = 2;   // hood+mask
      ctx.beginPath(); ctx.arc(0, -16, 11.5, Math.PI * 0.9, Math.PI * 2.1);
      ctx.quadraticCurveTo(11, -4, 5, -7); ctx.lineTo(-7, -7);
      ctx.quadraticCurveTo(-13, -6, -11.5, -16); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#3a2c30'; ctx.fillRect(-8, -11, 16, 5.5);
      blade(12, 8, 27, -4, 3.6); blade(-12, 10, -25, 0, 3.6);          // twin daggers
      ctx.fillStyle = a; ctx.beginPath();                              // scarf tail
      ctx.moveTo(-8, -6); ctx.quadraticCurveTo(-22, 0, -19, 12);
      ctx.quadraticCurveTo(-12, 6, -6, 2); ctx.closePath(); ctx.fill();
      break;
    }
    case 'brute': {
      body(17, 21, -8, 29, c);
      ctx.fillStyle = '#6e4a34'; ctx.fillRect(-17, 4, 34, 8);
      head(11, -19);
      ctx.strokeStyle = '#e8dcc0'; ctx.lineWidth = 4.5; ctx.lineCap = 'round'; // horns
      ctx.beginPath(); ctx.moveTo(-9, -26); ctx.quadraticCurveTo(-20, -30, -21, -18); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(9, -26); ctx.quadraticCurveTo(20, -30, 21, -18); ctx.stroke();
      ctx.fillStyle = '#3a2c30'; ctx.fillRect(-8, -13, 16, 5);         // jaw guard
      ctx.strokeStyle = '#7a5230'; ctx.lineWidth = 5;                  // maul
      ctx.beginPath(); ctx.moveTo(18, 18); ctx.lineTo(28, -14); ctx.stroke();
      ctx.fillStyle = '#8d8578'; ctx.strokeStyle = dark; ctx.lineWidth = 2.2;
      rr(ctx, 19, -27, 19, 15, 3); ctx.fill(); ctx.stroke();
      break;
    }
    case 'skirmisher': {
      body(10, 14, -6, 27, c);
      ctx.fillStyle = a; ctx.beginPath(); ctx.moveTo(-10, -6); ctx.lineTo(10, -6);
      ctx.lineTo(0, 12); ctx.closePath(); ctx.fill();
      head(9, -15);
      ctx.fillStyle = '#7a2f22'; ctx.fillRect(-10, -24, 20, 6);        // headband
      ctx.fillStyle = a; ctx.beginPath(); ctx.moveTo(-10, -21);
      ctx.quadraticCurveTo(-22, -16, -20, -4); ctx.quadraticCurveTo(-13, -10, -9, -15);
      ctx.closePath(); ctx.fill();
      blade(12, 6, 26, -8, 3.4); blade(-12, 8, -24, -2, 3.4);
      break;
    }
    case 'hexer': {
      body(10, 18, -4, 29, c);
      ctx.fillStyle = a; ctx.beginPath(); ctx.arc(0, 8, 5, 0, 7); ctx.fill();
      head(9.5, -15);
      ctx.fillStyle = '#4a2440'; ctx.strokeStyle = dark; ctx.lineWidth = 2;   // wide hat
      ctx.beginPath(); ctx.ellipse(0, -21, 19, 5.5, 0, 0, 7); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-10, -22); ctx.quadraticCurveTo(-6, -40, 6, -38);
      ctx.quadraticCurveTo(11, -30, 10, -22); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#5a3d26'; ctx.lineWidth = 3.6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(17, 28); ctx.lineTo(20, -18); ctx.stroke();
      ctx.fillStyle = '#c86fd9'; ctx.beginPath(); ctx.arc(20, -23, 6, 0, 7); ctx.fill();
      ctx.fillStyle = '#f3d4fb'; ctx.beginPath(); ctx.arc(20, -23, 2.6, 0, 7); ctx.fill();
      break;
    }
    case 'marauder': {
      body(13, 17, -6, 28, c);
      ctx.fillStyle = '#4a3436'; ctx.fillRect(-13, 2, 26, 10);
      head(10, -16);
      ctx.fillStyle = '#5e3436'; ctx.strokeStyle = dark; ctx.lineWidth = 2;   // helm
      ctx.beginPath(); ctx.arc(0, -18, 11.5, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#e8dcc0'; ctx.fillRect(-1.6, -31, 3.2, 8);      // crest spike
      blade(14, 10, 29, -16, 4.4);                                     // sabre
      ctx.fillStyle = '#7a4a3a'; ctx.strokeStyle = dark; ctx.lineWidth = 2.2; // round shield
      ctx.beginPath(); ctx.arc(-17, 6, 12, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = GOLD; ctx.beginPath(); ctx.arc(-17, 6, 3.6, 0, 7); ctx.fill();
      break;
    }
    case 'boss': {
      ctx.fillStyle = '#3d1c28';                                       // cape
      ctx.beginPath(); ctx.moveTo(-14, -12); ctx.quadraticCurveTo(-30, 12, -24, 30);
      ctx.lineTo(24, 30); ctx.quadraticCurveTo(30, 10, 14, -12); ctx.closePath(); ctx.fill();
      body(15, 19, -8, 29, c);
      ctx.fillStyle = GOLD; ctx.fillRect(-15, 4, 30, 5);
      head(10.5, -19);
      ctx.fillStyle = '#2c2c34'; ctx.strokeStyle = dark; ctx.lineWidth = 2;   // crown helm
      ctx.beginPath(); ctx.arc(0, -21, 12, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = GOLD;
      for (const sx of [-10, -3.5, 3.5, 10]) {
        ctx.beginPath(); ctx.moveTo(sx - 2.6, -27); ctx.lineTo(sx, -38); ctx.lineTo(sx + 2.6, -27);
        ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = '#ff8a3c'; ctx.beginPath(); ctx.arc(dir * 4, -19, 2, 0, 7); ctx.fill();
      blade(16, 12, 32, -20, 5);                                       // greatsword
      ctx.fillStyle = '#ffb35c'; ctx.beginPath(); ctx.arc(0, 12, 4.5, 0, 7); ctx.fill();
      break;
    }
    default: body(12, 16, -6, 28, c); head(10, -16);
  }
  ctx.restore();
}

// ------------------------------------------------------------------ board ---
function drawOverlays(ctx, state, time) {
  const ov = state.overlays || {};
  const pulse = 0.5 + Math.sin(time / 280) * 0.14;
  const fillSet = (set, fill, stroke) => {
    if (!set) return;
    for (const k of set) {
      const [x, y] = k.split(',').map(Number);
      const px = BOARD_X + x * TILE, py = BOARD_Y + y * TILE;
      ctx.fillStyle = fill; ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2.5;
        ctx.strokeRect(px + 3, py + 3, TILE - 6, TILE - 6); }
    }
  };
  fillSet(ov.move, 'rgba(70,150,255,' + (0.34 * pulse + 0.18) + ')', 'rgba(150,205,255,0.75)');
  fillSet(ov.attack, 'rgba(255,70,50,0.20)', 'rgba(255,110,85,0.85)');
  fillSet(ov.heal, 'rgba(90,230,150,0.24)', 'rgba(150,255,190,0.9)');
  fillSet(ov.blast, 'rgba(255,120,20,0.66)', 'rgba(255,220,120,1)');
  // Path preview with step dots and total cost.
  if (state.pathPreview && state.pathPreview.path.length > 1) {
    ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.setLineDash([2, 9]);
    ctx.beginPath();
    state.pathPreview.path.forEach((p, i) => {
      const c = tileCenter(p.x, p.y);
      if (i === 0) ctx.moveTo(c.px, c.py); else ctx.lineTo(c.px, c.py);
    });
    ctx.stroke(); ctx.setLineDash([]);
    const end = state.pathPreview.path[state.pathPreview.path.length - 1];
    const c = tileCenter(end.x, end.y);
    ctx.fillStyle = 'rgba(24,18,28,0.9)';
    ctx.beginPath(); ctx.arc(c.px + 24, c.py - 26, 13, 0, 7); ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 2; ctx.stroke();
    text(ctx, String(state.pathPreview.cost), c.px + 24, c.py - 20, 16, '#ffe9a8', 'center', 800);
  }
  // Hover / keyboard cursor.
  const cur = state.hover || state.cursor;
  if (cur && state.screen === 'battle') {
    const px = BOARD_X + cur.x * TILE, py = BOARD_Y + cur.y * TILE;
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3;
    const L = 16;
    for (const [cx, cy, sx, sy] of [[px,py,1,1],[px+TILE,py,-1,1],[px,py+TILE,1,-1],[px+TILE,py+TILE,-1,-1]]) {
      ctx.beginPath(); ctx.moveTo(cx + sx * 3, cy + sy * (L + 3));
      ctx.lineTo(cx + sx * 3, cy + sy * 3); ctx.lineTo(cx + sx * (L + 3), cy + sy * 3); ctx.stroke();
    }
  }
}

function drawBoardUnit(ctx, state, unit, time) {
  if (unit.hp <= 0 && unit.deathT <= 0) return;
  const c = tileCenter(unit.drawX, unit.drawY);
  const isCurrent = state.current === unit && state.screen === 'battle';
  const alpha = unit.hp <= 0 ? Math.max(0, unit.deathT) : (unit.acted && !isCurrent ? 0.62 : 1);
  ctx.save(); ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.beginPath(); ctx.ellipse(c.px, c.py + 27, 25, 8, 0, 0, 7); ctx.fill();
  // Team ring: blue heroes, red enemies; gold pulsing ring for the actor.
  ctx.strokeStyle = unit.team === 'player' ? '#57b6ff' : '#ff5a47';
  ctx.lineWidth = 3.5;
  ctx.beginPath(); ctx.ellipse(c.px, c.py + 26, 27, 10, 0, 0, 7); ctx.stroke();
  if (isCurrent) {
    const r = 30 + Math.sin(time / 240) * 3;
    ctx.strokeStyle = GOLD; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(c.px, c.py + 26, r, r * 0.38, 0, 0, 7); ctx.stroke();
    ctx.fillStyle = GOLD;
    const ay = c.py - 52 + Math.sin(time / 240) * 3;
    ctx.beginPath(); ctx.moveTo(c.px - 9, ay); ctx.lineTo(c.px + 9, ay);
    ctx.lineTo(c.px, ay + 12); ctx.closePath(); ctx.fill();
  }
  const lunge = unit.lungeT > 0 ? Math.sin((1 - unit.lungeT) * Math.PI) * 16 : 0;
  drawUnitSprite(ctx, unit, c.px, c.py + 2, unit.classKey === 'boss' ? 74 : 66, time, { lunge });
  if (unit.flash > 0) {
    ctx.globalAlpha = alpha * unit.flash * 0.75;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.ellipse(c.px, c.py, 26, 32, 0, 0, 7); ctx.fill();
    ctx.globalAlpha = alpha;
  }
  // Glyph badge + HP bar with numbers.
  ctx.fillStyle = unit.team === 'player' ? '#1d4e79' : '#7c241c';
  ctx.beginPath(); ctx.arc(c.px - 27, c.py - 27, 11, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.8; ctx.stroke();
  text(ctx, unit.glyph, c.px - 27, c.py - 21.5, 14, '#ffffff', 'center', 800);
  const bw = 56, bx = c.px - bw / 2, by = c.py + 31;
  ctx.fillStyle = 'rgba(10,8,12,0.85)'; rr(ctx, bx - 2, by - 2, bw + 4, 13, 4); ctx.fill();
  const frac = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = frac > 0.5 ? '#5fce6e' : frac > 0.25 ? '#ffb35c' : '#ff5a47';
  if (frac > 0) { rr(ctx, bx, by, bw * frac, 9, 3); ctx.fill(); }
  text(ctx, unit.hp + '/' + unit.maxHp, c.px, by + 8.5, 11, '#ffffff', 'center', 800);
  if (unit.guarding) text(ctx, 'GUARD', c.px + 24, c.py - 24, 11, '#9fd0ff', 'center', 800);
  if (unit.withered > 0) text(ctx, 'HEX', c.px + 24, c.py - 24, 11, '#e5a6f5', 'center', 800);
  ctx.restore();
}

function drawBoard(ctx, state, time) {
  // Frame + drop shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  rr(ctx, BOARD_X - 6, BOARD_Y - 4, COLS * TILE + 14, ROWS * TILE + 16, 12); ctx.fill();
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) drawTile(ctx, state.map, x, y, time);
  drawOverlays(ctx, state, time);
  const sorted = [...state.units].sort((a, b) => a.drawY - b.drawY);
  for (const u of sorted) drawBoardUnit(ctx, state, u, time);
  // Projectiles.
  for (const p of state.projectiles || []) {
    const t = p.t;
    const px = p.x1 + (p.x2 - p.x1) * t;
    const py = p.y1 + (p.y2 - p.y1) * t - Math.sin(t * Math.PI) * p.arc;
    ctx.strokeStyle = p.color; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(px - (p.x2 - p.x1) * 0.06, py - (p.y2 - p.y1) * 0.06 + 4);
    ctx.lineTo(px, py); ctx.stroke();
    ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(px, py, p.r || 4, 0, 7); ctx.fill();
  }
  // Particles.
  for (const p of state.particles || []) {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Floating combat text.
  for (const f of state.floaters || []) {
    ctx.globalAlpha = Math.min(1, f.life * 1.6);
    ctx.font = '800 ' + f.size + 'px Georgia, serif'; ctx.textAlign = 'center';
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(16,10,14,0.9)';
    ctx.strokeText(f.str, f.x, f.y);
    ctx.fillStyle = f.color; ctx.fillText(f.str, f.x, f.y);
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = 'rgba(255,179,92,0.5)'; ctx.lineWidth = 2;
  rr(ctx, BOARD_X - 3, BOARD_Y - 3, COLS * TILE + 6, ROWS * TILE + 6, 8); ctx.stroke();
}

// -------------------------------------------------------------------- HUD ---
function drawTurnOrder(ctx, state, time) {
  panel(ctx, 8, 6, W - 16, 58, 'rgba(255,179,92,0.45)');
  text(ctx, 'TURN', 20, 30, 15, GOLD, 'left', 800);
  text(ctx, 'ORDER', 20, 50, 15, GOLD, 'left', 800);
  const order = state.turnOrder || [];
  const start = Math.max(0, state.turnIndex || 0);
  const upcoming = [];
  for (let i = 0; i < order.length; i++) {
    const u = order[(start + i) % order.length];
    if (u.hp > 0) upcoming.push(u);
  }
  upcoming.slice(0, 13).forEach((u, i) => {
    const x = 86 + i * 64, y = 10, w = 58, h = 50;
    const isNow = i === 0 && state.screen === 'battle';
    rr(ctx, x, y, w, h, 8);
    ctx.fillStyle = isNow ? 'rgba(255,179,92,0.32)' : 'rgba(255,255,255,0.06)'; ctx.fill();
    ctx.strokeStyle = isNow ? GOLD : (u.team === 'player' ? '#57b6ff' : '#ff5a47');
    ctx.lineWidth = isNow ? 3 : 2; ctx.stroke();
    ctx.save(); ctx.globalAlpha = u.acted && !isNow ? 0.45 : 1;
    drawUnitSprite(ctx, u, x + w / 2, y + 22, 38, time, { still: true });
    ctx.restore();
    ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(x + 5, y + h - 10, w - 10, 6);
    const frac = Math.max(0, u.hp / u.maxHp);
    ctx.fillStyle = frac > 0.5 ? '#5fce6e' : frac > 0.25 ? '#ffb35c' : '#ff5a47';
    ctx.fillRect(x + 5, y + h - 10, (w - 10) * frac, 6);
    text(ctx, u.glyph, x + 9, y + 15, 13, '#ffffff', 'center', 800);
    if (isNow) text(ctx, 'NOW', x + w - 15, y + 15, 10, GOLD, 'center', 800);
    if (i < Math.min(12, upcoming.length - 1)) text(ctx, '›', x + w + 3, y + 32, 18, DIM, 'center', 800);
  });
  text(ctx, 'ROUND ' + state.round, W - 24, 32, 19, INK, 'right', 800);
  text(ctx, (state.muted ? 'MUTED (M)' : 'SOUND ON (M)') + '   ·   H = HELP', W - 24, 53, 13, DIM, 'right', 700);
}

function statChip(ctx, x, y, label, value, color) {
  rr(ctx, x, y, 62, 34, 7);
  ctx.fillStyle = 'rgba(255,255,255,0.07)'; ctx.fill();
  text(ctx, label, x + 31, y + 14, 11, DIM, 'center', 800);
  text(ctx, value, x + 31, y + 30, 17, color || INK, 'center', 800);
}

function drawUnitCard(ctx, state, time) {
  const x = PANEL_X, y = 130, w = PANEL_W, h = 148;
  panel(ctx, x, y, w, h);
  const u = state.cardUnit || state.current;
  if (!u) { text(ctx, '—', x + 20, y + 40, 18, DIM); return; }
  const teamColor = u.team === 'player' ? '#57b6ff' : '#ff5a47';
  rr(ctx, x + 12, y + 12, 86, 100, 10);
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, u.color); grad.addColorStop(1, 'rgba(20,14,24,0.95)');
  ctx.fillStyle = grad; ctx.fill();
  ctx.strokeStyle = teamColor; ctx.lineWidth = 2.5; ctx.stroke();
  drawUnitSprite(ctx, u, x + 55, y + 58, 82, time, {});
  text(ctx, u.label.toUpperCase(), x + 55, y + 104, 13, '#ffffff', 'center', 800);
  text(ctx, u.name, x + 112, y + 34, 25, INK, 'left', 800);
  text(ctx, u.team === 'player' ? 'Banner hero' : 'Enemy', x + 112, y + 56, 15, teamColor, 'left', 700);
  // HP bar.
  const bx = x + 112, bw = w - 128;
  ctx.fillStyle = 'rgba(0,0,0,0.65)'; rr(ctx, bx, y + 64, bw, 18, 5); ctx.fill();
  const frac = Math.max(0, u.hp / u.maxHp);
  ctx.fillStyle = frac > 0.5 ? '#5fce6e' : frac > 0.25 ? '#ffb35c' : '#ff5a47';
  if (frac > 0) { rr(ctx, bx, y + 64, bw * frac, 18, 5); ctx.fill(); }
  text(ctx, 'HP ' + u.hp + ' / ' + u.maxHp, bx + bw / 2, y + 78, 15, '#ffffff', 'center', 800);
  const rangeStr = u.minR === u.maxR ? String(u.maxR) : u.minR + '-' + u.maxR;
  statChip(ctx, x + 112, y + 90, 'MOVE', String(u.move));
  statChip(ctx, x + 180, y + 90, 'RANGE', rangeStr);
  statChip(ctx, x + 248, y + 90, 'ATK', String(u.atk), '#ffb35c');
  statChip(ctx, x + 316, y + 90, 'DEF', String(u.def), '#9fd0ff');
  const cd = u.cooldown > 0 ? '  (ready in ' + u.cooldown + ')' : '  (READY)';
  text(ctx, '★ ' + u.ability.name + cd, x + 14, y + h - 10, 16,
    u.cooldown > 0 ? DIM : GOLD, 'left', 800);
  text(ctx, 'SPD ' + u.spd + ' · HIT ' + u.hit + '% · CRIT ' + u.crit + '%',
    x + w - 14, y + h - 10, 14, DIM, 'right', 700);
}

function forecastLines(state) {
  // Returns {title, lines:[{str,color,size}]} for the forecast/terrain panel.
  const f = state.forecast;
  if (f && f.kind === 'attack') {
    const d = f.data;
    const lines = [
      { str: f.attacker.name + '  →  ' + f.defender.name, color: INK, size: 19 },
      { str: 'Hit ' + d.hit + '%    Damage ' + d.dmgMin + '–' + d.dmgMax +
             '    Crit ' + d.crit + '%', color: '#ffe9a8', size: 18 },
    ];
    if (d.lethal) lines.push({ str: '☠ Lethal — this kills ' + f.defender.name + '!', color: '#ff8a75', size: 16 });
    else if (d.maybeLethal) lines.push({ str: '☠ May kill (' + f.defender.hp + ' HP left)', color: '#ffb35c', size: 16 });
    for (const n of d.notes.slice(0, 3)) lines.push({ str: '• ' + n, color: DIM, size: 15 });
    if (d.counter) lines.push({ str: '↩ Counter: ' + d.counter.hit + '% for ' +
      d.counter.dmgMin + '–' + d.counter.dmgMax + ' dmg', color: '#ff9d8a', size: 16 });
    else lines.push({ str: '↩ No counterattack — safe shot', color: '#8fe3a8', size: 16 });
    lines.push({ str: 'Click / Enter to strike · Esc to cancel', color: GOLD, size: 15 });
    return { title: f.ability ? '★ ' + f.attacker.ability.name.toUpperCase() + ' FORECAST' : 'DAMAGE FORECAST', lines };
  }
  if (f && f.kind === 'aoe') {
    const lines = [
      { str: 'Fireball at ' + f.tile.x + ',' + f.tile.y + ' — blast cross', color: INK, size: 19 },
    ];
    if (!f.victims.length) lines.push({ str: 'No one in the blast. Pick a crowd!', color: DIM, size: 16 });
    for (const v of f.victims.slice(0, 5)) {
      lines.push({ str: (v.unit.team === 'player' ? '⚠ ALLY ' : '☠ ') + v.unit.name +
        ': ' + v.data.hit + '% for ' + v.data.dmgMin + '–' + v.data.dmgMax +
        (v.data.lethal ? '  LETHAL' : ''),
        color: v.unit.team === 'player' ? '#ff8a75' : '#ffe9a8', size: 16 });
    }
    lines.push({ str: 'Click / Enter to unleash · Esc to cancel', color: GOLD, size: 15 });
    return { title: '★ FIREBALL FORECAST', lines };
  }
  if (f && f.kind === 'heal') {
    return { title: '★ MEND FORECAST', lines: [
      { str: f.attacker.name + '  →  ' + f.defender.name, color: INK, size: 19 },
      { str: 'Restores 15 HP (' + f.defender.hp + ' → ' +
        Math.min(f.defender.maxHp, f.defender.hp + 15) + ' / ' + f.defender.maxHp + ')',
        color: '#8fe3a8', size: 18 },
      { str: 'Click / Enter to heal · Esc to cancel', color: GOLD, size: 15 },
    ] };
  }
  return null;
}

function drawForecastPanel(ctx, state) {
  const x = PANEL_X, y = 284, w = PANEL_W, h = 196;
  const fc = forecastLines(state);
  panel(ctx, x, y, w, h, fc ? 'rgba(255,140,80,0.75)' : undefined);
  if (fc) {
    text(ctx, fc.title, x + 16, y + 28, 16, GOLD, 'left', 800);
    let yy = y + 58;
    for (const line of fc.lines) { text(ctx, line.str, x + 16, yy, line.size, line.color, 'left', 700); yy += 26; }
    return;
  }
  // No forecast: show phase guidance + hovered terrain.
  text(ctx, 'BATTLEFIELD', x + 16, y + 28, 16, GOLD, 'left', 800);
  let yy = wrapText(ctx, state.phaseHint || '', x + 16, y + 56, w - 32, 17, INK, 23);
  const cur = state.hover || state.cursor;
  if (cur) {
    const terr = terrainAt(state.map, cur.x, cur.y);
    yy += 6;
    text(ctx, '▸ ' + terr.name, x + 16, yy + 8, 18, '#ffe9a8', 'left', 800);
    yy = wrapText(ctx, terr.desc, x + 16, yy + 34, w - 32, 15, DIM, 20);
  }
  const u = state.current;
  if (u && u.team === 'player') {
    text(ctx, '★ ' + u.ability.name + ': ' + u.ability.desc, x + 16, y + h - 14, 14, DIM, 'left', 600);
  }
}

function drawButtons(ctx, state) {
  for (const b of state.buttons || []) {
    rr(ctx, b.x, b.y, b.w, b.h, 10);
    ctx.fillStyle = b.hot ? 'rgba(198,61,46,0.95)'
      : b.disabled ? 'rgba(70,62,72,0.85)' : 'rgba(46,74,110,0.95)';
    ctx.fill();
    ctx.strokeStyle = b.disabled ? 'rgba(255,255,255,0.18)' : GOLD;
    ctx.lineWidth = b.hot ? 2.6 : 1.8; ctx.stroke();
    text(ctx, b.label, b.x + b.w / 2, b.y + (b.sub ? 24 : 34), 18,
      b.disabled ? '#9a8f80' : '#ffffff', 'center', 800);
    if (b.sub) text(ctx, b.sub, b.x + b.w / 2, b.y + 43, 13,
      b.disabled ? '#8a7f70' : '#ffe9a8', 'center', 700);
  }
}

function drawLog(ctx, state) {
  const x = PANEL_X, y = 546, w = PANEL_W, h = 134;
  panel(ctx, x, y, w, h);
  text(ctx, 'WAR LOG', x + 16, y + 24, 14, GOLD, 'left', 800);
  const lines = (state.log || []).slice(-4);
  lines.forEach((line, i) => {
    ctx.globalAlpha = 0.55 + (i / Math.max(1, lines.length - 1)) * 0.45;
    text(ctx, line.str, x + 16, y + 50 + i * 23, 15, line.color || DIM, 'left', 600);
  });
  ctx.globalAlpha = 1;
}

function drawObjective(ctx, state) {
  const x = PANEL_X, y = 72, w = PANEL_W, h = 52;
  panel(ctx, x, y, w, h, 'rgba(255,179,92,0.6)');
  text(ctx, '⚑ OBJECTIVE', x + 14, y + 21, 13, GOLD, 'left', 800);
  const enemiesLeft = state.units.filter(u => u.team === 'enemy' && u.hp > 0).length;
  text(ctx, enemiesLeft + ' foes left', x + w - 14, y + 21, 14, '#ff9d8a', 'right', 800);
  text(ctx, state.map.objective, x + 14, y + 43, 16.5, INK, 'left', 700);
}

function drawBanner(ctx, state) {
  if (!state.banner || state.bannerT <= 0) return;
  ctx.globalAlpha = Math.min(1, state.bannerT * 2);
  const w = 560, x = (BOARD_X + COLS * TILE / 2) - w / 2, y = 300;
  rr(ctx, x, y, w, 74, 14);
  ctx.fillStyle = 'rgba(20,12,20,0.88)'; ctx.fill();
  ctx.strokeStyle = GOLD; ctx.lineWidth = 2.5; ctx.stroke();
  text(ctx, state.banner, x + w / 2, y + 48, 32, '#ffe9a8', 'center', 800);
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------- screens ---
function drawBackdrop(ctx, state, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#241a2e'); grad.addColorStop(0.55, '#33222e');
  grad.addColorStop(1, '#1c1420');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
  // Distant ember-lit hills + drifting sparks behind everything.
  ctx.fillStyle = 'rgba(60,38,52,0.8)';
  ctx.beginPath(); ctx.moveTo(0, 560);
  for (let x = 0; x <= W; x += 80) ctx.lineTo(x, 540 - Math.sin(x / 170) * 46 - (x % 160) * 0.08);
  ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
  for (let i = 0; i < 42; i++) {
    const sx = (tileHash(i, 7, 3) * W + time / (26 + i)) % W;
    const sy = H - ((tileHash(i, 9, 5) * H + time / 22) % H);
    ctx.globalAlpha = 0.25 + tileHash(i, 3, 8) * 0.5;
    ctx.fillStyle = '#ffb35c';
    ctx.beginPath(); ctx.arc(sx, sy, 1.6 + tileHash(i, 4, 2) * 1.8, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawTitle(ctx, state, time) {
  drawBackdrop(ctx, state, time);
  // The real board, dimmed, as the scene behind the title.
  ctx.save(); ctx.globalAlpha = 0.5;
  ctx.translate(210, 86); ctx.scale(0.98, 0.98);
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    ctx.save(); ctx.translate(-BOARD_X, -BOARD_Y); drawTile(ctx, state.map, x, y, time); ctx.restore();
  }
  for (const u of state.units) {
    const c = tileCenter(u.drawX, u.drawY);
    ctx.save(); ctx.translate(-BOARD_X, -BOARD_Y);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(c.px, c.py + 27, 25, 8, 0, 0, 7); ctx.fill();
    drawUnitSprite(ctx, u, c.px, c.py + 2, 66, time, {});
    ctx.restore();
  }
  ctx.restore();
  ctx.fillStyle = 'rgba(16,10,20,0.55)'; ctx.fillRect(0, 0, W, H);

  // Banner title.
  ctx.textAlign = 'center';
  ctx.font = '800 92px Georgia, serif';
  ctx.lineWidth = 10; ctx.strokeStyle = 'rgba(40,16,10,0.9)';
  ctx.strokeText('CINDER BANNER', W / 2, 138);
  const grad = ctx.createLinearGradient(0, 60, 0, 145);
  grad.addColorStop(0, '#ffe9a8'); grad.addColorStop(0.6, '#ffb35c'); grad.addColorStop(1, '#e06a35');
  ctx.fillStyle = grad; ctx.fillText('CINDER BANNER', W / 2, 138);
  text(ctx, '— a turn-based tactics tale of the Ashwater —', W / 2, 176, 21, INK, 'center', 600);
  // Flag poles either side.
  for (const fx of [150, W - 150]) {
    ctx.strokeStyle = '#5a4028'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(fx, 210); ctx.lineTo(fx, 60); ctx.stroke();
    const wave = Math.sin(time / 300 + fx) * 4;
    ctx.fillStyle = '#c63d2e';
    ctx.beginPath(); ctx.moveTo(fx, 62);
    ctx.quadraticCurveTo(fx + 44, 68 + wave, fx + 74, 84 + wave);
    ctx.quadraticCurveTo(fx + 40, 96 + wave, fx, 104); ctx.closePath(); ctx.fill();
    ctx.fillStyle = GOLD; ctx.beginPath(); ctx.arc(fx + 30, 82 + wave * 0.6, 8, 0, 7); ctx.fill();
  }
  // Hero lineup with class labels.
  const heroes = state.units.filter(u => u.team === 'player');
  heroes.forEach((u, i) => {
    const cx = W / 2 + (i - 2) * 150, cy = 262;
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath(); ctx.ellipse(cx, cy + 44, 40, 11, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = '#57b6ff'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(cx, cy + 44, 42, 12, 0, 0, 7); ctx.stroke();
    drawUnitSprite(ctx, u, cx, cy, 104, time, {});
    text(ctx, u.name, cx, cy + 78, 18, INK, 'center', 800);
    text(ctx, u.label, cx, cy + 99, 15, GOLD, 'center', 700);
  });
  // Map cards + buttons come from state.titleButtons (main owns the rects).
  for (const b of state.titleButtons || []) {
    rr(ctx, b.x, b.y, b.w, b.h, 12);
    ctx.fillStyle = b.selected ? 'rgba(198,61,46,0.92)' : 'rgba(30,22,38,0.92)'; ctx.fill();
    ctx.strokeStyle = b.selected ? GOLD : 'rgba(255,179,92,0.45)';
    ctx.lineWidth = b.selected ? 3 : 1.8; ctx.stroke();
    if (b.sub) {
      text(ctx, b.label, b.x + b.w / 2, b.y + 30, 19, '#ffffff', 'center', 800);
      wrapText(ctx, b.sub, b.x + 14, b.y + 54, b.w - 28, 14, '#f0dfc2', 18);
    } else {
      text(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2 + 9, b.big ? 30 : 20, '#ffffff', 'center', 800);
    }
  }
  text(ctx, 'Mouse or WASD/arrows + Enter · Tab cycle targets · H help · M mute',
    W / 2, H - 22, 16, DIM, 'center', 600);
}

function drawEndScreen(ctx, state, time) {
  drawBackdrop(ctx, state, time);
  ctx.save(); ctx.globalAlpha = 0.85; drawBoard(ctx, state, time); ctx.restore();
  ctx.fillStyle = 'rgba(14,9,18,0.62)'; ctx.fillRect(0, 0, W, H);
  const won = state.screen === 'victory';
  const x = W / 2 - 330, y = 120, w = 660, h = 440;
  panel(ctx, x, y, w, h, won ? GOLD : '#ff5a47');
  text(ctx, won ? '⚑ VICTORY!' : 'THE BANNER FALLS', W / 2, y + 82, 58,
    won ? '#ffe9a8' : '#ff9d8a', 'center', 800);
  text(ctx, won ? state.map.name + ' — won in ' + state.round + ' rounds'
                : 'Your squad was wiped out in round ' + state.round + '.',
    W / 2, y + 122, 20, INK, 'center', 600);
  const s = state.stats;
  const rows = [
    ['Rounds fought', String(state.round)],
    ['Enemies defeated', s.kills + ' / ' + s.enemyTotal],
    ['Damage dealt', String(s.damageDealt)],
    ['Damage taken', String(s.damageTaken)],
    ['Heroes standing', state.units.filter(u => u.team === 'player' && u.hp > 0).length + ' / 5'],
    ['MVP', s.mvp ? s.mvp.name + ' the ' + s.mvp.label + ' (' + s.mvp.damageDealt + ' dmg, ' + s.mvp.kills + ' kills)' : '—'],
  ];
  rows.forEach(([label, value], i) => {
    const yy = y + 162 + i * 36;
    text(ctx, label, x + 70, yy, 19, DIM, 'left', 600);
    text(ctx, value, x + w - 70, yy, 19, INK, 'right', 800);
    ctx.strokeStyle = 'rgba(255,179,92,0.18)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x + 70, yy + 10); ctx.lineTo(x + w - 70, yy + 10); ctx.stroke();
  });
  for (const b of state.buttons || []) {
    rr(ctx, b.x, b.y, b.w, b.h, 12);
    ctx.fillStyle = b.hot ? 'rgba(198,61,46,0.95)' : 'rgba(46,74,110,0.95)'; ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 2.2; ctx.stroke();
    text(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2 + 8, 21, '#ffffff', 'center', 800);
  }
}

function drawHelp(ctx, state) {
  ctx.fillStyle = 'rgba(10,7,14,0.78)'; ctx.fillRect(0, 0, W, H);
  const x = W / 2 - 400, y = 70, w = 800, h = 580;
  panel(ctx, x, y, w, h, GOLD);
  text(ctx, 'HOW TO PLAY', W / 2, y + 48, 34, '#ffe9a8', 'center', 800);
  const lines = [
    ['Turn order', 'Units activate one at a time, fastest first — see the strip at the top.'],
    ['Move, then act', 'Blue tiles are your move range (path + cost previewed). Then Attack, use your ★ ability, or Wait.'],
    ['Forecast first', 'Hover a target: hit %, damage, crit, counterattack and terrain reasons are all shown before you commit.'],
    ['Terrain matters', 'Forest = cover (-20% to be hit). Hills = +ATK and +range. Forts = +3 DEF. Ember vents burn. Rivers block.'],
    ['Combos', 'Knight aura shields neighbours · Rogue backstabs flanked foes · Mage fireball punishes crowds (allies too!)'],
    ['Archer rule', 'Wren shoots range 2-4 and cannot fire adjacent — keep enemies at arm’s length, or Deadeye through cover.'],
    ['Cleric', 'Ansel smites at range 1-2 and Mends allies for 15 HP. Protect him; enemies hunt him.'],
    ['Controls', 'Mouse click · WASD/arrows move cursor · Enter/Space confirm · Esc cancel · Tab cycle targets · H help · M mute'],
  ];
  let yy = y + 92;
  for (const [head, body] of lines) {
    text(ctx, head, x + 36, yy, 18, GOLD, 'left', 800);
    yy = wrapText(ctx, body, x + 200, yy, w - 236, 16.5, INK, 21) + 14;
  }
  text(ctx, 'Press H or Esc to close', W / 2, y + h - 26, 16, DIM, 'center', 700);
}

// ------------------------------------------------------------------- main ---
export function drawGame(ctx, state, time) {
  if (state.screen === 'title') { drawTitle(ctx, state, time); if (state.help) drawHelp(ctx, state); return; }
  drawBackdrop(ctx, state, time);
  drawTurnOrder(ctx, state, time);
  drawBoard(ctx, state, time);
  drawObjective(ctx, state);
  drawUnitCard(ctx, state, time);
  drawForecastPanel(ctx, state);
  drawButtons(ctx, state);
  drawLog(ctx, state);
  text(ctx, state.hintLine || '', BOARD_X + 4, H - 14, 15, DIM, 'left', 600);
  drawBanner(ctx, state);
  if (state.screen === 'victory' || state.screen === 'defeat') drawEndScreen(ctx, state, time);
  if (state.help) drawHelp(ctx, state);
}

// Re-exported for main.js convenience when building forecasts for the panel.
export { forecastAttack, effectiveMaxRange, manhattan, tileKey, TERRAIN };
