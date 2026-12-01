// The island and everything that lives, grows and burns on it: terrain, resources,
// the player, day and night, weather, and the rules that spend one resource to
// save another. Rendering never mutates this state; it only reads it.
import {
  WORLD_W, WORLD_H, ISLAND_CX, ISLAND_CY, ISLAND_RX, ISLAND_RY,
  DAY_LEN, CYCLE_LEN, WIN_DAY, PLAYER_SPEED, PLAYER_RADIUS, USE_RANGE,
  SWING_COOLDOWN, SWING_DAMAGE, HUNGER_DRAIN, STARVE_DAMAGE, FIRE_REGEN,
  FIRE_REGEN_RANGE, COUNTS, RESOURCE_HP, RESOURCE_YIELD, RESOURCE_RADIUS,
  CRAB, EEL,
} from './config.js';
import { clamp, distance, pick, range } from './random.js';
import { updateCreatures, spawnWave } from './creatures.js';
import { tryCraft } from './crafting.js';

export const EVENT_HIT = 1;
export const EVENT_OVER = 2;
export const EVENT_DAY = 4;
export const EVENT_WIN = 8;

const SPAWN = { x: ISLAND_CX, y: ISLAND_CY + 260 };

// A coarse value-noise field, built once per world, for mud patches and reeds.
function makeNoiseField(rng) {
  const cols = 48;
  const rows = 36;
  const grid = [];
  for (let i = 0; i < (cols + 1) * (rows + 1); i += 1) grid.push(rng());
  function at(gx, gy) {
    const x = clamp(gx, 0, cols);
    const y = clamp(gy, 0, rows);
    return grid[y * (cols + 1) + x];
  }
  return function noise(x, y) {
    const fx = (x / WORLD_W) * cols;
    const fy = (y / WORLD_H) * rows;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = fx - x0;
    const ty = fy - y0;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const a = at(x0, y0);
    const b = at(x0 + 1, y0);
    const c = at(x0, y0 + 1);
    const d = at(x0 + 1, y0 + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
}

export function groundAt(state, x, y) {
  const dx = (x - ISLAND_CX) / ISLAND_RX;
  const dy = (y - ISLAND_CY) / ISLAND_RY;
  const d = dx * dx + dy * dy;
  if (d > 1) return 'water';
  if (d > 0.84) return 'sand';
  if (state.noise(x, y) > 0.62) return 'mud';
  return 'grass';
}

export function isNight(state) {
  return (state.time % CYCLE_LEN) >= DAY_LEN;
}

export function daylight(state) {
  // 1 at noon, 0 in deep night, with soft dawn and dusk shoulders.
  const t = state.time % CYCLE_LEN;
  if (t < DAY_LEN - 12) return 1;
  if (t < DAY_LEN + 6) return 1 - (t - (DAY_LEN - 12)) / 18;
  if (t < CYCLE_LEN - 6) return 0;
  return (t - (CYCLE_LEN - 6)) / 18;
}

export function dayNumber(state) {
  return Math.floor(state.time / CYCLE_LEN) + 1;
}

function scatterResources(state, rng) {
  const kinds = [];
  for (const [kind, count] of Object.entries(COUNTS)) {
    for (let i = 0; i < count; i += 1) kinds.push(kind);
  }
  const placed = [];
  let guard = 0;
  while (kinds.length > 0 && guard < 20000) {
    guard += 1;
    // Peek at the next kind: a failed spot retries the same kind instead of
    // dropping it, so the island grows the full forest it was dealt.
    const kind = kinds[kinds.length - 1];
    const x = range(rng, 90, WORLD_W - 90);
    const y = range(rng, 90, WORLD_H - 90);
    const ground = groundAt(state, x, y);
    if (kind === 'tree' && ground !== 'grass' && ground !== 'mud') continue;
    if (kind === 'bush' && ground !== 'grass') continue;
    if (kind === 'reed' && ground !== 'sand' && ground !== 'mud') continue;
    if (kind === 'rock' && ground === 'water') continue;
    if (distance(x, y, SPAWN.x, SPAWN.y) < 120) continue;
    if (placed.some((r) => distance(x, y, r.x, r.y) < 70)) continue;
    kinds.pop();
    placed.push({
      kind, x, y,
      hp: RESOURCE_HP[kind],
      maxHp: RESOURCE_HP[kind],
      sway: rng() * Math.PI * 2,
      variant: Math.floor(rng() * 3),
    });
  }
  return placed;
}

function freshPlayer() {
  return {
    x: SPAWN.x, y: SPAWN.y, face: -Math.PI / 2,
    hp: 100, hunger: 100, swing: 0, swingT: 0, hurtT: 0, walkT: 0, moving: false,
  };
}

export function createWorld(rng) {
  const state = {
    rng, seed: 0,
    noise: makeNoiseField(rng),
    time: 0, day: 1,
    player: freshPlayer(),
    inv: { wood: 0, stone: 0, fiber: 0, fruit: 0, meat: 0, cooked: 0 },
    resources: [],
    structures: [],
    creatures: [],
    particles: [],
    floaters: [],
    rain: 0, rainTimer: 34, rainTarget: 0,
    kills: 0, built: 0, gathered: 0, score: 0,
    over: false, won: false, cause: '',
    message: '', messageT: 0,
    nightSpawned: false, dawnHandled: true,
  };
  state.resources = scatterResources(state, rng);
  const world = {
    state,
    reset() {
      const fresh = createWorld(state.rng);
      // Keep the same rng stream position by reusing the fresh world's fields.
      Object.assign(state, fresh.state, { rng: state.rng });
      state.resources = fresh.state.resources;
      state.noise = fresh.state.noise;
    },
    step(dt, input, ambient) {
      return step(state, dt, input, ambient);
    },
  };
  return world;
}

function say(state, text) {
  state.message = text;
  state.messageT = 3;
}

function addFloater(state, x, y, text, color) {
  state.floaters.push({ x, y, text, color: color ?? '#fff', life: 1.4 });
}

function burst(state, x, y, color, n, speed) {
  for (let i = 0; i < n; i += 1) {
    const a = state.rng() * Math.PI * 2;
    const v = range(state.rng, speed * 0.4, speed);
    state.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: range(state.rng, 0.3, 0.7), color, size: range(state.rng, 2, 4) });
  }
}

function collideCircle(state, x, y, radius) {
  // Push a moving circle out of trees, rocks, palisades and lit campfires.
  let nx = x;
  let ny = y;
  const solids = [];
  for (const r of state.resources) {
    if (r.kind === 'tree' || r.kind === 'rock') solids.push({ x: r.x, y: r.y, r: RESOURCE_RADIUS[r.kind] });
  }
  for (const s of state.structures) solids.push({ x: s.x, y: s.y, r: s.kind === 'campfire' ? 26 : 20 });
  for (const s of solids) {
    const d = distance(nx, ny, s.x, s.y);
    const min = radius + s.r * 0.85;
    if (d > 0.01 && d < min) {
      const push = (min - d) / d;
      nx += (nx - s.x) * push;
      ny += (ny - s.y) * push;
    }
  }
  return { x: nx, y: ny };
}

function nearestTarget(state, wx, wy) {
  // The thing a click means: the closest resource or creature to the click
  // point, but only when the player can actually reach it.
  let best = null;
  let bestD = Infinity;
  const consider = (x, y, ref) => {
    const dClick = distance(wx, wy, x, y);
    const dPlayer = distance(state.player.x, state.player.y, x, y);
    if (dPlayer > USE_RANGE + 30) return;
    const score = dClick + dPlayer * 0.25;
    if (score < bestD) {
      bestD = score;
      best = ref;
    }
  };
  for (const r of state.resources) consider(r.x, r.y, { type: 'resource', ref: r });
  for (const c of state.creatures) consider(c.x, c.y, { type: 'creature', ref: c });
  return best;
}

function useAt(state, wx, wy) {
  const p = state.player;
  if (p.swingT > 0) return;
  const target = nearestTarget(state, wx, wy);
  if (!target) return;
  p.swingT = SWING_COOLDOWN;
  p.swing = 0.28;
  p.face = Math.atan2(wy - p.y, wx - p.x);
  if (target.type === 'creature') {
    const c = target.ref;
    c.hp -= SWING_DAMAGE;
    const a = Math.atan2(c.y - p.y, c.x - p.x);
    c.x += Math.cos(a) * 26;
    c.y += Math.sin(a) * 26;
    c.hurtT = 0.25;
    burst(state, c.x, c.y, '#ffd34d', 8, 120);
    if (c.hp <= 0) killCreature(state, c);
    return;
  }
  const r = target.ref;
  r.hp -= 1;
  burst(state, r.x, r.y, r.kind === 'tree' ? '#8a5a2b' : r.kind === 'rock' ? '#9aa3ad' : '#7ec850', 7, 90);
  if (r.hp <= 0) {
    const yields = RESOURCE_YIELD[r.kind];
    for (const [key, amount] of Object.entries(yields)) {
      state.inv[key] += amount;
      addFloater(state, r.x, r.y - 20, `+${amount} ${key}`, '#ffe9a8');
    }
    state.gathered += 1;
    state.resources = state.resources.filter((item) => item !== r);
    // The island regrows slowly, so a long run never runs dry.
    if (state.rng() < 0.5) {
      const angle = state.rng() * Math.PI * 2;
      const nx = clamp(r.x + Math.cos(angle) * 260, 90, WORLD_W - 90);
      const ny = clamp(r.y + Math.sin(angle) * 260, 90, WORLD_H - 90);
      if (groundAt(state, nx, ny) !== 'water') {
        state.resources.push({ kind: r.kind, x: nx, y: ny, hp: RESOURCE_HP[r.kind], maxHp: RESOURCE_HP[r.kind], sway: state.rng() * 6, variant: 0 });
      }
    }
  }
}

function killCreature(state, c) {
  state.creatures = state.creatures.filter((item) => item !== c);
  state.kills += 1;
  const score = c.kind === 'eel' ? EEL.score : CRAB.score;
  state.score += score;
  state.inv.meat += c.kind === 'eel' ? 1 : 2;
  addFloater(state, c.x, c.y - 24, `+${c.kind === 'eel' ? 1 : 2} meat  +${score}`, '#ffb3a0');
  burst(state, c.x, c.y, c.kind === 'eel' ? '#7a5cff' : '#e0703a', 14, 150);
}

function eatFood(state) {
  const p = state.player;
  if (state.inv.fruit > 0) {
    state.inv.fruit -= 1;
    p.hunger = clamp(p.hunger + 18, 0, 100);
    addFloater(state, p.x, p.y - 30, '+18 food', '#9be36d');
    return;
  }
  if (state.inv.cooked > 0) {
    state.inv.cooked -= 1;
    p.hunger = clamp(p.hunger + 45, 0, 100);
    p.hp = clamp(p.hp + 10, 0, 100);
    addFloater(state, p.x, p.y - 30, '+45 food  +10 hp', '#9be36d');
    return;
  }
  if (state.inv.meat > 0) {
    state.inv.meat -= 1;
    p.hunger = clamp(p.hunger + 8, 0, 100);
    p.hp = clamp(p.hp - 5, 0, 100);
    addFloater(state, p.x, p.y - 30, '+8 food  -5 hp (raw!)', '#ff9d7a');
    return;
  }
  say(state, 'Nothing to eat — pick berries from bushes.');
}

function stokeFire(state) {
  const p = state.player;
  const fire = state.structures.find((s) => s.kind === 'campfire' && s.fuel > 0 && distance(p.x, p.y, s.x, s.y) < 130);
  if (!fire) {
    say(state, 'No lit campfire nearby to stoke.');
    return;
  }
  if (state.inv.wood < 1) {
    say(state, 'Need 1 wood to stoke the fire.');
    return;
  }
  state.inv.wood -= 1;
  fire.fuel = Math.min(fire.fuel + 45, 300);
  burst(state, fire.x, fire.y - 10, '#ff9d3c', 10, 80);
  addFloater(state, fire.x, fire.y - 34, 'Fire roars back', '#ffb347');
}

export function litFires(state) {
  return state.structures.filter((s) => (s.kind === 'campfire' || s.kind === 'torch') && s.fuel > 0);
}

function step(state, dt, input, ambient) {
  const p = state.player;
  if (state.over) return 0;
  let events = 0;

  state.time += dt;
  const day = dayNumber(state);
  if (day !== state.day) {
    state.day = day;
    events |= EVENT_DAY;
    if (day >= WIN_DAY && !state.won) {
      state.won = true;
      events |= EVENT_WIN;
      say(state, `Dawn of day ${WIN_DAY} — you held the tide!`);
    }
  }

  // Weather: rain squalls roll in, dim the light and drink the fires.
  state.rainTimer -= dt;
  if (state.rainTimer <= 0) {
    state.rainTarget = state.rainTarget > 0 ? 0 : 1;
    state.rainTimer = state.rainTarget > 0 ? range(state.rng, 10, 16) : range(state.rng, 30, 55);
  }
  state.rain += (state.rainTarget - state.rain) * dt * 0.8;
  if (state.rain > 0.4) {
    for (let i = 0; i < 2; i += 1) {
      state.particles.push({
        x: p.x + range(state.rng, -640, 640), y: p.y + range(state.rng, -420, 420),
        vx: -40, vy: 520, life: 0.5, color: '#9db8d6', size: 1.5,
      });
    }
  }

  // Night brings the eels; dawn dissolves them.
  if (isNight(state) && !state.nightSpawned) {
    state.nightSpawned = true;
    spawnWave(state, 'eel', 1 + Math.min(state.day, 3));
    spawnWave(state, 'crab', 1);
  }
  if (!isNight(state)) {
    if (state.nightSpawned) {
      state.nightSpawned = false;
      for (const c of state.creatures.filter((c) => c.kind === 'eel')) {
        burst(state, c.x, c.y, '#7a5cff', 10, 90);
      }
      state.creatures = state.creatures.filter((c) => c.kind !== 'eel');
    }
    // A couple of crabs wander the shore by day.
    if (state.creatures.filter((c) => c.kind === 'crab').length < 2 && state.rng() < dt * 0.05) {
      spawnWave(state, 'crab', 1);
    }
  }

  // Movement, with the island's edge and the solid things in the way.
  const speed = PLAYER_SPEED * (state.rain > 0.5 ? 0.92 : 1);
  const nx = p.x + input.move.x * speed * dt;
  const ny = p.y + input.move.y * speed * dt;
  const clamped = collideCircle(state, clamp(nx, 40, WORLD_W - 40), clamp(ny, 40, WORLD_H - 40), PLAYER_RADIUS);
  p.x = clamped.x;
  p.y = clamped.y;
  if (groundAt(state, p.x, p.y) === 'water') {
    // Wade back: the tide is not a road.
    const a = Math.atan2(ISLAND_CY - p.y, ISLAND_CX - p.x);
    p.x += Math.cos(a) * speed * dt;
    p.y += Math.sin(a) * speed * dt;
  }
  p.moving = input.move.x !== 0 || input.move.y !== 0;
  if (p.moving) p.walkT += dt;
  if (input.mouseX !== undefined) {
    // Face the mouse while standing still; face travel while moving.
    if (!p.moving) p.face = Math.atan2(input.worldY - p.y, input.worldX - p.x);
    else p.face = Math.atan2(input.move.y, input.move.x);
  }
  p.swingT = Math.max(0, p.swingT - dt);
  p.swing = Math.max(0, p.swing - dt);
  p.hurtT = Math.max(0, p.hurtT - dt);

  if (!ambient) {
    if (input.usePressed) useAt(state, input.worldX, input.worldY);
    else if (input.use && p.swingT <= 0) useAt(state, input.worldX, input.worldY);
    if (input.eat) eatFood(state);
    if (input.stoke) stokeFire(state);
    if (input.craft) tryCraft(state, input.craft);
  }

  // Hunger, starving, and the campfire's slow mend.
  p.hunger = clamp(p.hunger - HUNGER_DRAIN * dt, 0, 100);
  if (p.hunger <= 0) {
    p.hp -= STARVE_DAMAGE * dt;
    if (state.rng() < dt * 0.5) addFloater(state, p.x, p.y - 30, 'Starving!', '#ff7a6b');
  }
  const nearFire = litFires(state).some((f) => distance(p.x, p.y, f.x, f.y) < FIRE_REGEN_RANGE);
  if (nearFire && p.hp < 100 && p.hunger > 20) p.hp = clamp(p.hp + FIRE_REGEN * dt, 0, 100);

  // Fires burn down; rain hurries them.
  for (const s of state.structures) {
    if (s.fuel > 0) s.fuel -= dt * (state.rain > 0.5 ? 1.8 : 1);
    if (s.fuel <= 0 && s.kind === 'campfire' && !s.spent) {
      s.spent = true;
      say(state, 'The campfire burned out — stoke it with wood (F) or build another.');
    }
  }
  state.structures = state.structures.filter((s) => !(s.kind === 'torch' && s.fuel <= -20));

  const hit = updateCreatures(state, dt);
  if (hit) events |= EVENT_HIT;

  // Particles and floating text age out.
  for (const pt of state.particles) {
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.life -= dt;
  }
  state.particles = state.particles.filter((pt) => pt.life > 0);
  for (const f of state.floaters) {
    f.y -= 22 * dt;
    f.life -= dt;
  }
  state.floaters = state.floaters.filter((f) => f.life > 0);
  state.messageT = Math.max(0, state.messageT - dt);

  state.score = state.day * 100 + state.kills * 10 + state.built * 15 + state.gathered * 2;
  if (p.hp <= 0) {
    p.hp = 0;
    state.over = true;
    state.cause = p.hunger <= 0 ? 'Starved on the tide flats' : 'Taken by the night';
    events |= EVENT_OVER;
  }
  return events;
}
