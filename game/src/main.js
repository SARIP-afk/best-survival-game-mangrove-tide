// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps, and the renderer paints what is there. The game moves between
// four screens: title, play, paused and game over.
//
// ?seed=N fixes the island. ?shot=day|gather|night|dawn (with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, STEP, DAY_LEN, CYCLE_LEN } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_HIT, EVENT_OVER, EVENT_WIN } from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { createSfx } from './audio.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const sfx = createSfx();
// A read handle for play-testing from the console; the game never reads it.
window.__world = world;

function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
window.addEventListener('resize', resize);
resize();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let wasNight = false;

  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    wasNight = false;
    announce('Playing. Gather by day, keep a fire lit at night.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    const day = world.state.day;
    if (day > best) {
      best = day;
      saveBest(best);
    }
    sfx.setCrackle(false);
    announce(`Game over. ${world.state.cause}. Score ${world.state.score}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { move: { x: 0, y: 0 }, use: false, usePressed: false, eat: false, stoke: false, craft: 0 }, true);
      return;
    }
    const snap = input.take();
    // The mouse aims on screen; the world acts where the mouse points.
    const cam = renderer.cameraFor(world.state);
    snap.worldX = cam.x + snap.mouseX * (canvas.width / canvas.getBoundingClientRect().width);
    snap.worldY = cam.y + snap.mouseY * (canvas.height / canvas.getBoundingClientRect().height);
    if (snap.muted) sfx.setMuted(true);
    sfx.unlock();
    const before = { kills: world.state.kills, wood: world.state.inv.wood, hp: world.state.player.hp };
    const events = world.step(STEP, snap, false);
    if (world.state.kills > before.kills) sfx.kill();
    else if (world.state.player.hp < before.hp) sfx.hurt();
    if (events & EVENT_HIT) announce('Hit!');
    if (events & EVENT_WIN) {
      sfx.dawn();
      announce('You held the tide!');
    }
    const night = world.state.time % CYCLE_LEN >= DAY_LEN;
    if (night && !wasNight) {
      sfx.nightfall();
      announce('Night falls — the gloom eels are out.');
    }
    if (!night && wasNight) sfx.dawn();
    wasNight = night;
    const nearFire = world.state.structures.some((s) => s.fuel > 0 && Math.hypot(s.x - world.state.player.x, s.y - world.state.player.y) < 300);
    sfx.setCrackle(nearFire && screen === SCREEN_PLAY);
    if (events & EVENT_OVER) endGame();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Mangrove Tide. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
