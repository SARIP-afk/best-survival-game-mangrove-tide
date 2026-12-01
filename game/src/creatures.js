// What hunts the player: mud crabs by day, gloom eels by night. Both wander until
// the player comes close, then chase, and both keep their distance from a lit fire.
import { WORLD_W, WORLD_H, CRAB, EEL, EEL_FIRE_KEEPOUT } from './config.js';
import { clamp, distance, range } from './random.js';
import { groundAt, litFires } from './world.js';

function spawnAtEdge(state, kind) {
  const p = state.player;
  for (let tries = 0; tries < 20; tries += 1) {
    const a = state.rng() * Math.PI * 2;
    const d = range(state.rng, 420, 620);
    const x = clamp(p.x + Math.cos(a) * d, 80, WORLD_W - 80);
    const y = clamp(p.y + Math.sin(a) * d, 80, WORLD_H - 80);
    if (groundAt(state, x, y) === 'water') continue;
    return { kind, x, y, hp: kind === 'eel' ? EEL.hp : CRAB.hp, tx: x, ty: y, wanderT: 0, atkT: 0, hurtT: 0, phase: state.rng() * 6 };
  }
  return { kind, x: p.x + 420, y: p.y, hp: kind === 'eel' ? EEL.hp : CRAB.hp, tx: p.x + 420, ty: p.y, wanderT: 0, atkT: 0, hurtT: 0, phase: 0 };
}

export function spawnWave(state, kind, count) {
  for (let i = 0; i < count; i += 1) state.creatures.push(spawnAtEdge(state, kind));
}

function steer(c, tx, ty, speed, dt) {
  const d = distance(c.x, c.y, tx, ty);
  if (d < 1) return;
  c.x += ((tx - c.x) / d) * speed * dt;
  c.y += ((ty - c.y) / d) * speed * dt;
}

function updateOne(state, c, dt) {
  const p = state.player;
  const spec = c.kind === 'eel' ? EEL : CRAB;
  c.atkT = Math.max(0, c.atkT - dt);
  c.hurtT = Math.max(0, c.hurtT - dt);
  c.phase += dt;

  const fires = litFires(state);
  const dPlayer = distance(c.x, c.y, p.x, p.y);
  let tx = c.tx;
  let ty = c.ty;
  let speed = spec.speed;

  if (c.kind === 'eel') {
    // Eels will not cross a campfire's light to reach you: the fire is a wall.
    const nearFire = fires.find((f) => distance(c.x, c.y, f.x, f.y) < EEL_FIRE_KEEPOUT);
    if (nearFire && dPlayer > 130) {
      const a = Math.atan2(c.y - nearFire.y, c.x - nearFire.x);
      tx = nearFire.x + Math.cos(a) * (EEL_FIRE_KEEPOUT + 40);
      ty = nearFire.y + Math.sin(a) * (EEL_FIRE_KEEPOUT + 40);
    } else if (dPlayer < spec.aggro) {
      tx = p.x;
      ty = p.y;
      speed *= 1.15;
    }
  } else if (dPlayer < spec.aggro) {
    tx = p.x;
    ty = p.y;
  }

  c.wanderT -= dt;
  if (c.wanderT <= 0 && dPlayer >= spec.aggro) {
    c.wanderT = range(state.rng, 2, 4.5);
    const a = state.rng() * Math.PI * 2;
    c.tx = clamp(c.x + Math.cos(a) * 160, 80, WORLD_W - 80);
    c.ty = clamp(c.y + Math.sin(a) * 160, 80, WORLD_H - 80);
    tx = c.tx;
    ty = c.ty;
  }

  steer(c, tx, ty, speed, dt);
  if (groundAt(state, c.x, c.y) === 'water') {
    const a = Math.atan2(900 - c.y, 1200 - c.x);
    c.x += Math.cos(a) * speed * dt;
    c.y += Math.sin(a) * speed * dt;
  }

  // Attack when close enough, with a short wind-up the player can read.
  if (dPlayer < spec.range + 14 && c.atkT <= 0) {
    c.atkT = 1;
    p.hp -= spec.damage;
    p.hurtT = 0.4;
    return true;
  }
  return false;
}

// Move every creature one step; returns true when the player was hit.
export function updateCreatures(state, dt) {
  let hit = false;
  for (const c of state.creatures) {
    if (updateOne(state, c, dt)) hit = true;
  }
  // Creatures keep out of each other's way.
  for (let i = 0; i < state.creatures.length; i += 1) {
    for (let j = i + 1; j < state.creatures.length; j += 1) {
      const a = state.creatures[i];
      const b = state.creatures[j];
      const d = distance(a.x, a.y, b.x, b.y);
      if (d > 0.01 && d < 44) {
        const push = (44 - d) / d / 2;
        a.x += (a.x - b.x) * push;
        a.y += (a.y - b.y) * push;
        b.x += (b.x - a.x) * push;
        b.y += (b.y - a.y) * push;
      }
    }
  }
  return hit;
}
