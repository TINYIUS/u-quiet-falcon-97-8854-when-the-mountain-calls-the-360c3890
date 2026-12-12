// Keyboard input for a turn-based game: each press is one turn, delivered at once through
// the callbacks, so a key between two frames is never lost and never counted twice. Arrows,
// WASD and HJKL move (and aim, after F or V); F throws a stone, V shoves, G braces, Space
// or . waits a turn, P drinks a herb, Enter confirms, Esc pauses or cancels an aim.

const MOVES = {
  ArrowUp: [0, -1], KeyW: [0, -1], KeyK: [0, -1],
  ArrowDown: [0, 1], KeyS: [0, 1], KeyJ: [0, 1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0], KeyH: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0], KeyL: [1, 0],
};
const CONFIRM = new Set(['Enter']);
const WAIT = new Set(['Period', 'Space']);
const DRINK = new Set(['KeyP']);
const PAUSE = new Set(['Escape']);
const THROW = new Set(['KeyF']);
const SHOVE = new Set(['KeyV']);
const BRACE = new Set(['KeyG']);

export function createInput(handlers) {
  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    const move = MOVES[event.code];
    if (move !== undefined) {
      handlers.onMove(move[0], move[1]);
      event.preventDefault();
      return;
    }
    if (THROW.has(event.code)) {
      handlers.onAim('throw');
      event.preventDefault();
      return;
    }
    if (SHOVE.has(event.code)) {
      handlers.onAim('shove');
      event.preventDefault();
      return;
    }
    if (BRACE.has(event.code)) {
      handlers.onBrace();
      event.preventDefault();
      return;
    }
    if (WAIT.has(event.code)) {
      handlers.onWait();
      event.preventDefault();
      return;
    }
    if (DRINK.has(event.code)) {
      handlers.onDrink();
      event.preventDefault();
      return;
    }
    if (CONFIRM.has(event.code)) {
      handlers.onConfirm();
      event.preventDefault();
      return;
    }
    if (PAUSE.has(event.code)) {
      handlers.onPause();
      event.preventDefault();
    }
  });
  window.addEventListener('blur', () => {
    handlers.onBlur();
  });
}
