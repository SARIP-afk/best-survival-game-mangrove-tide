// Everything the eye sees: the island painted once to an offscreen canvas, the
// things on it, the night with its holes of firelight, and the HUD in the same
// art as the world. It reads state and never writes it.
import {
  WORLD_W, WORLD_H, DAY_LEN, CYCLE_LEN, RECIPES, CAMPFIRE_LIGHT, TORCH_LIGHT, PLAYER_LIGHT,
} from './config.js';
import { clamp, distance } from './random.js';
import { groundAt, isNight, daylight, dayNumber, litFires } from './world.js';
import { canCraft, craftCostText } from './crafting.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const groundCache = new WeakMap();

function paintGround(state) {
  const off = document.createElement('canvas');
  off.width = WORLD_W;
  off.height = WORLD_H;
  const g = off.getContext('2d');
  // Open water, deep at the edges.
  const water = g.createRadialGradient(1200, 900, 500, 1200, 900, 1500);
  water.addColorStop(0, '#1d6f7a');
  water.addColorStop(1, '#0d3d52');
  g.fillStyle = water;
  g.fillRect(0, 0, WORLD_W, WORLD_H);
  // Wave rings around the shore.
  g.strokeStyle = 'rgba(255,255,255,0.10)';
  g.lineWidth = 3;
  for (let i = 0; i < 5; i += 1) {
    g.beginPath();
    g.ellipse(1200, 900, 1080 + i * 26, 805 + i * 20, 0, 0, Math.PI * 2);
    g.stroke();
  }
  // The island: a sand shore, then grass, in soft ellipses — no tile grid.
  g.fillStyle = '#d9c184';
  g.beginPath();
  g.ellipse(1200, 900, 1050, 780, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#5d8a46';
  g.beginPath();
  g.ellipse(1200, 900, 968, 706, 0, 0, Math.PI * 2);
  g.fill();
  // Mud flats: soft blobs where the noise field runs high.
  for (let gy = 0; gy < 36; gy += 1) {
    for (let gx = 0; gx < 48; gx += 1) {
      const x = (gx + 0.5) * (WORLD_W / 48);
      const y = (gy + 0.5) * (WORLD_H / 36);
      const n = state.noise(x, y);
      if (n < 0.62) continue;
      const dx = (x - 1200) / 968;
      const dy = (y - 900) / 706;
      if (dx * dx + dy * dy > 0.95) continue;
      const r = 60 + (n - 0.62) * 320;
      const blob = g.createRadialGradient(x, y, 4, x, y, r);
      blob.addColorStop(0, 'rgba(109,91,63,0.6)');
      blob.addColorStop(1, 'rgba(109,91,63,0)');
      g.fillStyle = blob;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
  }
  // Grass tufts and pebbles, seeded by position so the island never shifts.
  for (let i = 0; i < 2600; i += 1) {
    const x = ((i * 7919) % WORLD_W);
    const y = ((i * 104729) % WORLD_H);
    const ground = groundAt(state, x, y);
    if (ground !== 'grass' && ground !== 'mud') continue;
    g.fillStyle = ground === 'mud' ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.07)';
    g.fillRect(x, y, 3, 5);
  }
  return off;
}

function groundCanvas(state) {
  let canvas = groundCache.get(state.noise);
  if (!canvas) {
    canvas = paintGround(state);
    groundCache.set(state.noise, canvas);
  }
  return canvas;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const light = document.createElement('canvas');

  function cameraFor(state) {
    const w = canvas.width;
    const h = canvas.height;
    return {
      x: clamp(state.player.x - w / 2, 0, Math.max(0, WORLD_W - w)),
      y: clamp(state.player.y - h / 2, 0, Math.max(0, WORLD_H - h)),
      w, h,
    };
  }

  function drawResource(r, time) {
    const sway = Math.sin(time * 1.2 + r.sway) * 2;
    if (r.kind === 'tree') {
      // Mangrove: stilt roots in the mud, a low wide canopy.
      ctx.strokeStyle = '#6b4a26';
      ctx.lineWidth = 5;
      for (const [dx, dy] of [[-14, 12], [0, 16], [14, 12], [-7, 14], [7, 14]]) {
        ctx.beginPath();
        ctx.moveTo(r.x + dx, r.y + dy);
        ctx.lineTo(r.x, r.y - 8);
        ctx.stroke();
      }
      ctx.fillStyle = '#4a7a33';
      ctx.beginPath();
      ctx.arc(r.x - 16 + sway, r.y - 34, 20, 0, Math.PI * 2);
      ctx.arc(r.x + 16 + sway, r.y - 34, 20, 0, Math.PI * 2);
      ctx.arc(r.x + sway, r.y - 52, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#6fae4e';
      ctx.beginPath();
      ctx.arc(r.x - 8 + sway, r.y - 44, 12, 0, Math.PI * 2);
      ctx.arc(r.x + 10 + sway, r.y - 48, 10, 0, Math.PI * 2);
      ctx.fill();
      if (r.hp < r.maxHp) drawHpBar(r.x, r.y - 72, r.hp / r.maxHp);
    } else if (r.kind === 'rock') {
      ctx.fillStyle = '#8b939c';
      ctx.beginPath();
      ctx.moveTo(r.x - 26, r.y + 12);
      ctx.lineTo(r.x - 14, r.y - 20);
      ctx.lineTo(r.x + 10, r.y - 26);
      ctx.lineTo(r.x + 28, r.y + 10);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#aab2bb';
      ctx.beginPath();
      ctx.moveTo(r.x - 14, r.y - 20);
      ctx.lineTo(r.x + 10, r.y - 26);
      ctx.lineTo(r.x + 16, r.y - 6);
      ctx.lineTo(r.x - 6, r.y - 2);
      ctx.closePath();
      ctx.fill();
      if (r.hp < r.maxHp) drawHpBar(r.x, r.y - 36, r.hp / r.maxHp);
    } else if (r.kind === 'bush') {
      ctx.fillStyle = '#3f6d2a';
      ctx.beginPath();
      ctx.arc(r.x - 10, r.y - 6, 13, 0, Math.PI * 2);
      ctx.arc(r.x + 10, r.y - 6, 13, 0, Math.PI * 2);
      ctx.arc(r.x, r.y - 14, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e2506e';
      for (const [dx, dy] of [[-8, -12], [6, -16], [12, -6], [-2, -4]]) {
        ctx.beginPath();
        ctx.arc(r.x + dx, r.y + dy, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
      if (r.hp < r.maxHp) drawHpBar(r.x, r.y - 32, r.hp / r.maxHp);
    } else {
      // Reed: tall thin stalks the wind bends.
      ctx.strokeStyle = '#7fae56';
      ctx.lineWidth = 3;
      for (const [dx, h] of [[-8, 34], [0, 44], [8, 36]]) {
        ctx.beginPath();
        ctx.moveTo(r.x + dx, r.y + 8);
        ctx.quadraticCurveTo(r.x + dx + sway, r.y - h / 2, r.x + dx + sway * 2, r.y - h);
        ctx.stroke();
      }
    }
  }

  function drawHpBar(x, y, frac) {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(x - 18, y, 36, 5);
    ctx.fillStyle = frac > 0.5 ? '#7ec850' : '#e0a13c';
    ctx.fillRect(x - 17, y + 1, 34 * clamp(frac, 0, 1), 3);
  }

  function drawStructure(s, time) {
    if (s.kind === 'campfire') {
      ctx.fillStyle = '#7a7d84';
      for (const [dx, dy] of [[-16, 8], [0, 12], [16, 8], [-8, -2], [8, -2]]) {
        ctx.beginPath();
        ctx.arc(s.x + dx, s.y + dy, 7, 0, Math.PI * 2);
        ctx.fill();
      }
      if (s.fuel > 0) {
        const flick = Math.sin(time * 11 + s.x) * 3 + Math.sin(time * 23) * 2;
        const flame = ctx.createRadialGradient(s.x, s.y - 8, 2, s.x, s.y - 8, 30);
        flame.addColorStop(0, '#ffe9a8');
        flame.addColorStop(0.5, '#ff9d3c');
        flame.addColorStop(1, 'rgba(255,80,20,0)');
        ctx.fillStyle = flame;
        ctx.beginPath();
        ctx.arc(s.x, s.y - 8, 28 + flick, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff3c4';
        ctx.beginPath();
        ctx.moveTo(s.x, s.y - 34 + flick);
        ctx.quadraticCurveTo(s.x + 9, s.y - 14, s.x, s.y - 2);
        ctx.quadraticCurveTo(s.x - 9, s.y - 14, s.x, s.y - 34 + flick);
        ctx.fill();
      } else {
        ctx.fillStyle = '#3a3a3a';
        ctx.beginPath();
        ctx.arc(s.x, s.y - 6, 10, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (s.kind === 'torch') {
      ctx.strokeStyle = '#6b4a26';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y + 12);
      ctx.lineTo(s.x, s.y - 12);
      ctx.stroke();
      if (s.fuel > 0) {
        const flick = Math.sin(time * 13 + s.y) * 2;
        ctx.fillStyle = '#ffcf5e';
        ctx.beginPath();
        ctx.arc(s.x, s.y - 18 + flick * 0.4, 7 + flick * 0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff3c4';
        ctx.beginPath();
        ctx.arc(s.x, s.y - 18, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Palisade stake: sharpened driftwood, lashed together.
      ctx.fillStyle = '#8a5a2b';
      ctx.beginPath();
      ctx.moveTo(s.x - 12, s.y + 14);
      ctx.lineTo(s.x - 12, s.y - 16);
      ctx.lineTo(s.x, s.y - 28);
      ctx.lineTo(s.x + 12, s.y - 16);
      ctx.lineTo(s.x + 12, s.y + 14);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#a9743c';
      ctx.fillRect(s.x - 12, s.y - 4, 24, 4);
      if (s.hp < 60) drawHpBar(s.x, s.y - 36, s.hp / 60);
    }
  }

  function drawCreature(c, time) {
    if (c.kind === 'crab') {
      const bob = Math.sin(time * 6 + c.phase) * 2;
      ctx.fillStyle = '#d95f2e';
      ctx.beginPath();
      ctx.ellipse(c.x, c.y + bob, 20, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#b34a20';
      ctx.beginPath();
      ctx.arc(c.x - 14, c.y - 8 + bob, 6, 0, Math.PI * 2);
      ctx.arc(c.x + 14, c.y - 8 + bob, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1a1a1a';
      ctx.beginPath();
      ctx.arc(c.x - 6, c.y - 6 + bob, 2.5, 0, Math.PI * 2);
      ctx.arc(c.x + 6, c.y - 6 + bob, 2.5, 0, Math.PI * 2);
      ctx.fill();
      // Legs scuttle.
      ctx.strokeStyle = '#b34a20';
      ctx.lineWidth = 3;
      for (const side of [-1, 1]) {
        for (let i = 0; i < 3; i += 1) {
          const lx = c.x + side * (10 + i * 5);
          const wig = Math.sin(time * 10 + c.phase + i) * 3;
          ctx.beginPath();
          ctx.moveTo(lx, c.y + 4 + bob);
          ctx.lineTo(lx + side * 8, c.y + 12 + wig);
          ctx.stroke();
        }
      }
      if (c.hp < 40) drawHpBar(c.x, c.y - 26, c.hp / 40);
    } else {
      // Gloom eel: a ribbon of dark violet with two cold eyes.
      const wig = Math.sin(time * 5 + c.phase) * 6;
      ctx.strokeStyle = '#4a2f8f';
      ctx.lineWidth = 12;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(c.x - 22, c.y + wig);
      ctx.quadraticCurveTo(c.x, c.y - wig, c.x + 22, c.y + wig * 0.5);
      ctx.stroke();
      ctx.strokeStyle = '#7a5cff';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(c.x - 22, c.y + wig);
      ctx.quadraticCurveTo(c.x, c.y - wig, c.x + 22, c.y + wig * 0.5);
      ctx.stroke();
      const hx = c.x + 24;
      const hy = c.y + wig * 0.5;
      ctx.fillStyle = '#2a1a55';
      ctx.beginPath();
      ctx.arc(hx, hy, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#bfe9ff';
      ctx.beginPath();
      ctx.arc(hx + 3, hy - 3, 2.5, 0, Math.PI * 2);
      ctx.arc(hx + 3, hy + 3, 2.5, 0, Math.PI * 2);
      ctx.fill();
      if (c.hp < 60) drawHpBar(c.x, c.y - 26, c.hp / 60);
    }
    if (c.hurtT > 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath();
      ctx.arc(c.x, c.y, 24, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawPlayer(p, time) {
    const bob = p.moving ? Math.sin(p.walkT * 10) * 3 : Math.sin(time * 2) * 1.5;
    ctx.save();
    ctx.translate(p.x, p.y + bob * 0.3);
    if (p.hurtT > 0 && Math.floor(time * 12) % 2 === 0) ctx.globalAlpha = 0.45;
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(0, 14, 16, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    // Body: a warden in a moss-green cloak.
    ctx.fillStyle = '#3e6b34';
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2c4f26';
    ctx.fillRect(-15, 2, 30, 12);
    // Hood and face.
    ctx.fillStyle = '#557f40';
    ctx.beginPath();
    ctx.arc(0, -4, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f2c9a0';
    ctx.beginPath();
    ctx.arc(Math.cos(p.face) * 4, -4 + Math.sin(p.face) * 4, 7, 0, Math.PI * 2);
    ctx.fill();
    // Axe, raised while swinging.
    const swingA = p.swing > 0 ? (0.28 - p.swing) / 0.28 : 0;
    const axeAngle = p.face - 0.9 + swingA * 1.9;
    ctx.save();
    ctx.rotate(axeAngle);
    ctx.strokeStyle = '#6b4a26';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(10, 0);
    ctx.lineTo(26, 0);
    ctx.stroke();
    ctx.fillStyle = '#c8ccd2';
    ctx.beginPath();
    ctx.moveTo(26, -7);
    ctx.lineTo(36, 0);
    ctx.lineTo(26, 7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.restore();
    // Swing arc flash.
    if (p.swing > 0) {
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 46, p.face - 1.1, p.face + 0.6);
      ctx.stroke();
    }
  }

  function drawBar(x, y, w, frac, color, label) {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(x, y, w, 16);
    ctx.fillStyle = color;
    ctx.fillRect(x + 2, y + 2, (w - 4) * clamp(frac, 0, 1), 12);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + 6, y + 9);
  }

  function drawHud(state, screen, best) {
    const p = state.player;
    const pad = 16;
    // Top-left: health, hunger, day.
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(pad - 6, pad - 6, 250, 86);
    ctx.fillStyle = '#ff5d4d';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillText('MANGROVE TIDE', pad, pad + 12);
    drawBar(pad, pad + 20, 220, p.hp / 100, '#e0483c', `HP ${Math.ceil(p.hp)}`);
    drawBar(pad, pad + 42, 220, p.hunger / 100, '#e0a13c', `FOOD ${Math.ceil(p.hunger)}`);
    ctx.fillStyle = '#fff';
    ctx.font = '12px system-ui, sans-serif';
    const phase = isNight(state) ? 'NIGHT — the eels are out' : state.time % CYCLE_LEN < 12 ? 'DAWN' : state.time % CYCLE_LEN > DAY_LEN - 12 ? 'DUSK — light a fire' : 'DAY';
    ctx.fillText(`Day ${dayNumber(state)} · ${phase} · Score ${state.score}`, pad, pad + 76);

    // Top-right: sun and moon dial.
    const cx = canvas.width - 60;
    const cy = 56;
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 34, Math.PI, 0);
    ctx.stroke();
    const t = (state.time % CYCLE_LEN) / CYCLE_LEN;
    const ang = Math.PI + t * Math.PI;
    const bx = cx + Math.cos(ang) * 34;
    const by = cy - Math.sin(ang) * 34;
    ctx.fillStyle = isNight(state) ? '#dfe9ff' : '#ffd94d';
    ctx.beginPath();
    ctx.arc(bx, by, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(isNight(state) ? 'NIGHT' : 'DAY', cx, cy + 52);
    ctx.textAlign = 'left';

    // Bottom: inventory hotbar.
    const items = [
      ['wood', '#8a5a2b'], ['stone', '#9aa3ad'], ['fiber', '#7fae56'],
      ['fruit', '#e2506e'], ['meat', '#d95f2e'], ['cooked', '#e0a13c'],
    ];
    const bw = 74;
    const total = items.length * bw + 10;
    const bx0 = (canvas.width - total) / 2;
    const by0 = canvas.height - 54;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(bx0, by0, total, 42);
    items.forEach(([key, color], i) => {
      const x = bx0 + 5 + i * bw;
      ctx.fillStyle = color;
      ctx.fillRect(x + 6, by0 + 8, 14, 14);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.fillText(`${state.inv[key]}`, x + 24, by0 + 21);
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.font = '10px system-ui, sans-serif';
      ctx.fillText(key, x + 6, by0 + 35);
    });

    // Right: crafting panel.
    const px = canvas.width - 218;
    const py = 120;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(px, py, 202, 26 + RECIPES.length * 34);
    ctx.fillStyle = '#ffe9a8';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillText('CRAFT  (keys 1–5)', px + 10, py + 17);
    RECIPES.forEach((recipe, i) => {
      const y = py + 26 + i * 34;
      const ok = canCraft(state, recipe);
      ctx.fillStyle = ok ? '#fff' : 'rgba(255,255,255,0.45)';
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.fillText(`${recipe.key}  ${recipe.name}`, px + 10, y + 12);
      ctx.fillStyle = ok ? '#9be36d' : 'rgba(255,255,255,0.45)';
      ctx.font = '11px system-ui, sans-serif';
      ctx.fillText(craftCostText(recipe), px + 10, y + 26);
    });

    // Message line.
    if (state.messageT > 0) {
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      const w = ctx.measureText(state.message).width + 24;
      ctx.fillRect((canvas.width - w) / 2, canvas.height - 104, w, 26);
      ctx.fillStyle = '#ffe9a8';
      ctx.font = '13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(state.message, canvas.width / 2, canvas.height - 86);
      ctx.textAlign = 'left';
    }

    // Objective.
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText('Survive to the dawn of Day 4. Gather by day, keep a fire lit at night.', pad, canvas.height - 66);
    if (screen === SCREEN_PLAY && state.day === 1 && state.time < 20) {
      ctx.fillText('WASD move · mouse aim · click to chop, mine and fight · Q eat · F stoke fire', pad, canvas.height - 84);
    }
    void best;
  }

  function drawOverlay(state, screen, best) {
    ctx.fillStyle = 'rgba(6,24,32,0.72)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.textAlign = 'center';
    if (screen === SCREEN_TITLE) {
      ctx.fillStyle = '#ffe9a8';
      ctx.font = 'bold 54px Georgia, serif';
      ctx.fillText('MANGROVE TIDE', canvas.width / 2, 210);
      ctx.fillStyle = '#bfe9ff';
      ctx.font = 'italic 20px Georgia, serif';
      ctx.fillText('Survive the drowned forest', canvas.width / 2, 248);
      ctx.fillStyle = '#fff';
      ctx.font = '16px system-ui, sans-serif';
      ctx.fillText('Gather driftwood, stone and fruit by day. Build a campfire before dusk.', canvas.width / 2, 310);
      ctx.fillText('At night the gloom eels come for your light — and for you.', canvas.width / 2, 336);
      ctx.fillStyle = '#ffe9a8';
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.fillText('WASD move · mouse aim · CLICK chop / mine / fight · Q eat · 1–5 craft · F stoke fire', canvas.width / 2, 400);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.fillText('Click or press Space to begin', canvas.width / 2, 470);
      if (best > 0) {
        ctx.font = '14px system-ui, sans-serif';
        ctx.fillStyle = 'rgba(255,255,255,0.8)';
        ctx.fillText(`Best run: survived to day ${best}`, canvas.width / 2, 510);
      }
    } else if (screen === SCREEN_PAUSED) {
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 40px Georgia, serif';
      ctx.fillText('Paused', canvas.width / 2, 330);
      ctx.font = '16px system-ui, sans-serif';
      ctx.fillText('Press P or Space to keep surviving', canvas.width / 2, 372);
    } else {
      const won = state.won && state.over;
      ctx.fillStyle = won ? '#ffe9a8' : '#ff8a7a';
      ctx.font = 'bold 44px Georgia, serif';
      ctx.fillText(won ? 'YOU HELD THE TIDE' : 'THE TIDE TOOK YOU', canvas.width / 2, 300);
      ctx.fillStyle = '#fff';
      ctx.font = '18px system-ui, sans-serif';
      ctx.fillText(state.cause || `You survived to day ${state.day}`, canvas.width / 2, 344);
      ctx.font = '16px system-ui, sans-serif';
      ctx.fillText(`Score ${state.score} · ${state.kills} creatures driven off · ${state.built} things built · ${state.gathered} gathered`, canvas.width / 2, 386);
      ctx.fillStyle = '#ffe9a8';
      ctx.font = 'bold 18px system-ui, sans-serif';
      ctx.fillText('Click or press Space to try again', canvas.width / 2, 440);
    }
    ctx.textAlign = 'left';
  }

  function draw(state, screen, best) {
    const time = state.time;
    const cam = cameraFor(state);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.translate(-cam.x, -cam.y);
    ctx.drawImage(groundCanvas(state), 0, 0);
    // Depth order: structures and resources by y, then creatures, then player.
    const drawables = [];
    for (const r of state.resources) drawables.push({ y: r.y, fn: () => drawResource(r, time) });
    for (const s of state.structures) drawables.push({ y: s.y, fn: () => drawStructure(s, time) });
    drawables.sort((a, b) => a.y - b.y);
    for (const d of drawables) d.fn();
    const creatures = [...state.creatures].sort((a, b) => a.y - b.y);
    for (const c of creatures) drawCreature(c, time);
    drawPlayer(state.player, time);
    // Particles and floating text.
    for (const pt of state.particles) {
      ctx.globalAlpha = clamp(pt.life * 2, 0, 1);
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
    }
    ctx.globalAlpha = 1;
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (const f of state.floaters) {
      ctx.globalAlpha = clamp(f.life, 0, 1);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
    ctx.restore();

    // Night: darkness with holes of light around fires, torches and the player.
    const dark = 1 - daylight(state);
    if (dark > 0.03) {
      light.width = canvas.width;
      light.height = canvas.height;
      const lctx = light.getContext('2d');
      lctx.clearRect(0, 0, light.width, light.height);
      lctx.fillStyle = `rgba(4,10,28,${0.62 * dark})`;
      lctx.fillRect(0, 0, light.width, light.height);
      lctx.globalCompositeOperation = 'destination-out';
      const holes = [];
      for (const f of litFires(state)) {
        holes.push({ x: f.x - cam.x, y: f.y - cam.y, r: (f.kind === 'campfire' ? CAMPFIRE_LIGHT : TORCH_LIGHT) * (0.85 + Math.sin(time * 9 + f.x) * 0.06) });
      }
      holes.push({ x: state.player.x - cam.x, y: state.player.y - cam.y, r: PLAYER_LIGHT });
      for (const h of holes) {
        const grad = lctx.createRadialGradient(h.x, h.y, 10, h.x, h.y, h.r);
        grad.addColorStop(0, 'rgba(0,0,0,1)');
        grad.addColorStop(0.7, 'rgba(0,0,0,0.85)');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        lctx.fillStyle = grad;
        lctx.beginPath();
        lctx.arc(h.x, h.y, h.r, 0, Math.PI * 2);
        lctx.fill();
      }
      ctx.drawImage(light, 0, 0);
      // Fireflies drift in the dark.
      ctx.fillStyle = 'rgba(220,255,170,0.8)';
      for (let i = 0; i < 24; i += 1) {
        const fx = (Math.sin(time * 0.4 + i * 2.7) * 0.5 + 0.5) * canvas.width;
        const fy = (Math.sin(time * 0.6 + i * 4.1) * 0.5 + 0.5) * canvas.height;
        ctx.globalAlpha = 0.3 + 0.5 * Math.abs(Math.sin(time * 2 + i));
        ctx.fillRect(fx, fy, 2.5, 2.5);
      }
      ctx.globalAlpha = 1;
    }

    // Rain dims the world a little more.
    if (state.rain > 0.05) {
      ctx.fillStyle = `rgba(120,150,190,${0.08 * state.rain})`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    if (screen === SCREEN_PLAY) drawHud(state, screen, best);
    else drawOverlay(state, screen, best);
  }

  return { draw, cameraFor };
}
