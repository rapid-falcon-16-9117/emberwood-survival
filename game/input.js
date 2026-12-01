// input.js — keyboard + mouse state for Emberwood, plus the blank input shape the
// screenshot scenes feed the real step function so a staged frame is a real frame.
// Move: A/D or arrows. Jump: W / Up / Space. Gather/swing: E or mouse click.
// Eat a berry: Q. Craft: 1 campfire, 2 shelter, 3 torch. Crafting panel: C.
// Start / restart: Enter / R.
const held = new Set();
const pressed = new Set();
const mouse = { x: 640, y: 360, clicked: false, down: false };

/** Wire keyboard + mouse listeners; `onFirstGesture` starts audio on first input. */
export function initInput(onFirstGesture) {
  let gestured = false;
  const gesture = () => {
    if (!gestured) {
      gestured = true;
      onFirstGesture?.();
    }
  };
  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!e.repeat) pressed.add(e.code);
    held.add(e.code);
    gesture();
  });
  window.addEventListener('keyup', (e) => held.delete(e.code));
  window.addEventListener('blur', () => {
    held.clear();
    pressed.clear();
    mouse.down = false;
  });
  window.addEventListener('mousemove', (e) => {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
  });
  window.addEventListener('mousedown', (e) => {
    if (e.button === 0) {
      mouse.down = true;
      mouse.clicked = true;
      mouse.x = e.clientX;
      mouse.y = e.clientY;
      gesture();
    }
  });
  window.addEventListener('mouseup', (e) => {
    if (e.button === 0) mouse.down = false;
  });
}

function has(...codes) {
  return codes.some((c) => held.has(c));
}

function wasPressed(...codes) {
  return codes.some((c) => pressed.has(c));
}

/** The live input for this frame, from the keyboard and mouse. */
export function readLiveInput() {
  return {
    left: has('KeyA', 'ArrowLeft'),
    right: has('KeyD', 'ArrowRight'),
    jump: wasPressed('KeyW', 'ArrowUp', 'Space'),
    swing: wasPressed('KeyE') || mouse.clicked,
    eat: wasPressed('KeyQ'),
    craftFire: wasPressed('Digit1'),
    craftShelter: wasPressed('Digit2'),
    craftTorch: wasPressed('Digit3'),
    craftMenu: wasPressed('KeyC'),
    start: wasPressed('Enter'),
    restart: wasPressed('KeyR'),
    mouseX: mouse.x,
    mouseY: mouse.y,
  };
}

/** Clear edge-triggered presses (and the mouse click) after a frame has read them. */
export function consumeEdges() {
  pressed.clear();
  mouse.clicked = false;
}

/** A blank input — the shape every frame of the game expects. */
export function emptyInput() {
  return {
    left: false, right: false, jump: false, swing: false, eat: false,
    craftFire: false, craftShelter: false, craftTorch: false, craftMenu: false,
    start: false, restart: false, mouseX: 640, mouseY: 360,
  };
}
