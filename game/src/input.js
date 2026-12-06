// Voidlight Survey — keyboard and mouse input, kept separate from the sim.
export function createInput() {
  return {
    keys: new Set(),
    thrust: false,
    left: false,
    right: false,
    scan: false,
    fire: false,
    // one-shot actions, consumed by the main loop each frame
    pressed: new Set(),
    mouse: { x: 0, y: 0, clicked: false, clickX: 0, clickY: 0 },
  };
}

const KEYMAP = {
  KeyW: 'thrust', ArrowUp: 'thrust',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  KeyS: 'brake',
  KeyE: 'scan',
  Space: 'fire',
};

export function attachInput(input, canvas) {
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') e.preventDefault();
    if (e.repeat) return;
    input.keys.add(e.code);
    input.pressed.add(e.code);
    const action = KEYMAP[e.code];
    if (action) input[action] = true;
  });
  window.addEventListener('keyup', (e) => {
    input.keys.delete(e.code);
    const action = KEYMAP[e.code];
    if (action) input[action] = false;
  });
  window.addEventListener('blur', () => {
    input.keys.clear();
    input.thrust = input.left = input.right = input.scan = input.fire = false;
  });
  canvas.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    input.mouse.x = e.clientX - rect.left;
    input.mouse.y = e.clientY - rect.top;
  });
  canvas.addEventListener('mousedown', (e) => {
    const rect = canvas.getBoundingClientRect();
    input.mouse.clicked = true;
    input.mouse.clickX = e.clientX - rect.left;
    input.mouse.clickY = e.clientY - rect.top;
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
}

export function consumePress(input, code) {
  if (input.pressed.has(code)) {
    input.pressed.delete(code);
    return true;
  }
  return false;
}

export function endFrame(input) {
  input.pressed.clear();
  input.mouse.clicked = false;
}
