// Keyboard and mouse, read fresh every frame. The world never reads the DOM
// itself: main.js asks this module for one input snapshot per step.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;

export function createInput(canvas) {
  const keys = new Set();
  const mouse = { x: 0, y: 0, down: false, clicked: false };
  let actions = 0;
  let eatPressed = false;
  let stokePressed = false;
  let craftPressed = 0;

  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    keys.add(event.code);
    if (event.code === 'Space' || event.code === 'Enter') actions |= ACTION_CONFIRM;
    if (event.code === 'KeyP' || event.code === 'Escape') actions |= ACTION_PAUSE;
    if (event.code === 'KeyQ') eatPressed = true;
    if (event.code === 'KeyF') stokePressed = true;
    if (event.code === 'Digit1') craftPressed = 1;
    if (event.code === 'Digit2') craftPressed = 2;
    if (event.code === 'Digit3') craftPressed = 3;
    if (event.code === 'Digit4') craftPressed = 4;
    if (event.code === 'Digit5') craftPressed = 5;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
  });
  window.addEventListener('keyup', (event) => keys.delete(event.code));
  window.addEventListener('blur', () => keys.clear());

  canvas.addEventListener('mousemove', (event) => {
    const rect = canvas.getBoundingClientRect();
    mouse.x = event.clientX - rect.left;
    mouse.y = event.clientY - rect.top;
  });
  canvas.addEventListener('mousedown', (event) => {
    if (event.button !== 0) return;
    mouse.down = true;
    mouse.clicked = true;
    const rect = canvas.getBoundingClientRect();
    mouse.x = event.clientX - rect.left;
    mouse.y = event.clientY - rect.top;
  });
  window.addEventListener('mouseup', () => {
    mouse.down = false;
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  function direction() {
    let x = 0;
    let y = 0;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) y -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) y += 1;
    if (x !== 0 && y !== 0) {
      x *= Math.SQRT1_2;
      y *= Math.SQRT1_2;
    }
    return { x, y };
  }

  // One snapshot per step; edge-triggered flags are consumed here.
  function take() {
    const snap = {
      move: direction(),
      mouseX: mouse.x,
      mouseY: mouse.y,
      use: mouse.clicked || mouse.down,
      usePressed: mouse.clicked,
      eat: eatPressed,
      stoke: stokePressed,
      craft: craftPressed,
      muted: keys.has('KeyM'),
    };
    mouse.clicked = false;
    eatPressed = false;
    stokePressed = false;
    craftPressed = 0;
    return snap;
  }

  function takeActions() {
    const taken = actions;
    actions = 0;
    return taken;
  }

  return { take, takeActions };
}
