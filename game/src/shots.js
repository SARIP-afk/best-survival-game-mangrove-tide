// The screenshot scenes behind ?shot=day|gather|night|dawn. Each one plays the real
// rules forward from a fresh world for a fixed number of steps, steered by a small
// autopilot (walk to the nearest thing it needs, use it, build before dusk), so
// the frame is what a real game looks like and the same seed always gives it.
import { DAY_LEN, CYCLE_LEN, STEP, USE_RANGE } from './config.js';
import { distance } from './random.js';
import { SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { spawnWave } from './creatures.js';

function nearestResource(state, kind) {
  let best = null;
  let bestD = Infinity;
  for (const r of state.resources) {
    if (kind && r.kind !== kind) continue;
    const d = distance(state.player.x, state.player.y, r.x, r.y);
    if (d < bestD) {
      bestD = d;
      best = r;
    }
  }
  return best;
}

function moveToward(state, x, y) {
  const dx = x - state.player.x;
  const dy = y - state.player.y;
  const d = Math.hypot(dx, dy);
  if (d < 4) return { x: 0, y: 0 };
  return { x: dx / d, y: dy / d };
}

function nearestCreature(state, maxD) {
  let best = null;
  let bestD = Infinity;
  for (const c of state.creatures) {
    const d = distance(state.player.x, state.player.y, c.x, c.y);
    if (d < maxD && d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}

// One pilot tick: fight anything close, eat and mend when hurt, build when the
// satchel allows, otherwise walk to the next thing the plan needs. A build
// that is not affordable yet falls through to gathering instead of idling.
function pilotTick(state, plan) {
  const p = state.player;
  const inv = state.inv;
  const input = {
    move: { x: 0, y: 0 }, mouseX: 0, mouseY: 0,
    worldX: p.x, worldY: p.y - 60,
    use: false, usePressed: false, eat: false, stoke: false, craft: 0,
  };
  // Eat when peckish, mend when hurt.
  if (p.hunger < 55 && (inv.fruit > 0 || inv.cooked > 0)) input.eat = true;
  if (p.hp < 55 && inv.fiber >= 2) {
    input.craft = 4;
    return input;
  }
  // Fight anything that closed in: two axe swings end a crab.
  const foe = nearestCreature(state, USE_RANGE);
  if (foe) {
    input.worldX = foe.x;
    input.worldY = foe.y;
    input.usePressed = true;
    input.use = true;
    return input;
  }
  // Build phase: craft the next structure when affordable, else keep gathering.
  if (plan.build.length > 0) {
    const next = plan.build[0];
    const need = { torch: { wood: 2, fiber: 1 }, campfire: { wood: 5, stone: 3 }, palisade: { wood: 4 } }[next];
    const afford = Object.entries(need).every(([k, v]) => inv[k] >= v);
    if (afford) {
      input.craft = { torch: 1, campfire: 2, palisade: 3 }[next];
      plan.build.shift();
      return input;
    }
  }
  // Gather phase: the next resource kind the plan still needs.
  for (const need of plan.gather) {
    const have = inv[need.key] ?? 0;
    if (have >= need.amount) continue;
    const target = nearestResource(state, need.kind);
    if (!target) continue;
    const d = distance(p.x, p.y, target.x, target.y);
    if (d > USE_RANGE - 20) {
      input.move = moveToward(state, target.x, target.y);
    } else {
      input.worldX = target.x;
      input.worldY = target.y;
      input.usePressed = true;
      input.use = true;
    }
    return input;
  }
  // Nothing left to do: stand beside the campfire, never on top of it.
  const fire = state.structures.find((s) => s.kind === 'campfire');
  if (fire) input.move = moveToward(state, fire.x + 70, fire.y + 50);
  return input;
}

function runPilot(world, seconds, plan) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    if (world.state.over) break;
    world.step(STEP, pilotTick(world.state, plan), false);
  }
}

function gatherPlan() {
  return {
    gather: [
      { kind: 'tree', key: 'wood', amount: 13 },
      { kind: 'rock', key: 'stone', amount: 3 },
      { kind: 'bush', key: 'fruit', amount: 2 },
      { kind: 'reed', key: 'fiber', amount: 3 },
    ],
    build: ['campfire', 'torch', 'palisade'],
  };
}

/**
 * Set `world` to the named scene (day, gather, night or dawn; any other name is
 * day) and return the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  world.reset();
  const state = world.state;
  if (name !== 'gather' && name !== 'night' && name !== 'dawn') {
    for (let i = 0; i < 4 / STEP; i += 1) {
      world.step(STEP, { move: { x: 0, y: 0 }, use: false, usePressed: false, eat: false, stoke: false, craft: 0 }, true);
    }
    return { screen: SCREEN_TITLE, best: 0 };
  }
  if (name === 'gather') {
    runPilot(world, 46, gatherPlan());
    state.time = 55;
    return { screen: SCREEN_PLAY, best: 2 };
  }
  if (name === 'night') {
    runPilot(world, 60, gatherPlan());
    state.time = DAY_LEN + 14;
    state.nightSpawned = false;
    spawnWave(state, 'eel', 3);
    spawnWave(state, 'crab', 2);
    runPilot(world, 7, { gather: [], build: [] });
    return { screen: SCREEN_PLAY, best: 2 };
  }
  // dawn: the morning after the third night, camp held, fire still lit.
  runPilot(world, 70, {
    gather: [
      { kind: 'tree', key: 'wood', amount: 21 },
      { kind: 'rock', key: 'stone', amount: 6 },
      { kind: 'bush', key: 'fruit', amount: 4 },
      { kind: 'reed', key: 'fiber', amount: 5 },
    ],
    build: ['campfire', 'torch', 'palisade', 'palisade', 'palisade'],
  });
  state.time = 2 * CYCLE_LEN + 6;
  state.day = 3;
  state.kills = 6;
  state.gathered = 14;
  state.built = 5;
  const fire = state.structures.find((s) => s.kind === 'campfire');
  if (fire) fire.fuel = 200;
  runPilot(world, 3, { gather: [], build: [] });
  return { screen: SCREEN_PLAY, best: 3 };
}
