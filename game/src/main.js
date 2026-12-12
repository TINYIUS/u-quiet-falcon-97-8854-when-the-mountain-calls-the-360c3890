// Boot and the one loop: a turn-based game, so the loop only repaints — every key press is
// one turn, handled at once. The game moves between four screens: title, play, paused and
// game over. A fresh world is built for each climb from the seed. F (throw) and V (shove)
// arm an aim; the next direction key looses it, Esc cancels.
//
// ?seed=N fixes the pass. ?shot=cover|encounter|return|end (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.
import { createRandom } from './rng.js';
import { generatePass } from './pass.js';
import { createWorld } from './world.js';
import { createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const renderer = createRenderer(canvas);

let screen = SCREEN_TITLE;
let world = buildWorld();
let aim = null; // 'throw' | 'shove' | null: the next direction key looses it

// The world the page exposes for a quick check in the console: window.__game.world.state.
window.__game = {
  get world() { return world; },
  get screen() { return screen; },
};

function buildWorld() {
  return createWorld(generatePass(createRandom(seed), seed), createRandom(seed ^ 0x9e3779b9));
}

function announce(message) {
  status.textContent = message;
}

function draw() {
  renderer.draw(world.state, screen);
}

function runShot(name) {
  const scene = stageShot(name, world);
  screen = scene.screen;
  let painted = 0;
  function paint() {
    draw();
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  createInput({
    onMove(dx, dy) {
      if (screen !== SCREEN_PLAY) return;
      if (aim === 'throw') {
        aim = null;
        if (world.throwStone(dx, dy) === 0) announce('No stones left to throw.');
      } else if (aim === 'shove') {
        aim = null;
        if (world.shove(dx, dy) === 0) announce('Nothing beside you to shove that way.');
      } else {
        world.step(dx, dy);
      }
      afterTurn();
    },
    onAim(kind) {
      if (screen !== SCREEN_PLAY) return;
      if (kind === 'throw' && world.state.player.stones <= 0) {
        announce('No stones left. Scree country and cairns hold more.');
        return;
      }
      aim = kind;
      announce(kind === 'throw'
        ? 'Throw a stone: pick a direction. A stone that lands empty draws wolves.'
        : 'Shove: pick a direction. Streams stun, rock slams.');
    },
    onBrace() {
      if (screen !== SCREEN_PLAY) return;
      aim = null;
      world.brace();
      afterTurn();
    },
    onWait() {
      if (screen !== SCREEN_PLAY) return;
      aim = null;
      world.step(0, 0);
      afterTurn();
    },
    onDrink() {
      if (screen !== SCREEN_PLAY) return;
      aim = null;
      if (world.drink()) afterTurn();
      else announce('Nothing to drink — no herbs, or already hale.');
    },
    onConfirm() {
      if (screen === SCREEN_TITLE || screen === SCREEN_OVER) startGame();
    },
    onPause() {
      if (aim !== null) {
        aim = null;
        announce('Aim cancelled.');
        return;
      }
      if (screen === SCREEN_PLAY) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
        draw();
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Playing.');
        draw();
      }
    },
    onBlur() {
      if (screen === SCREEN_PLAY) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
        draw();
      }
    },
  });

  function startGame() {
    world = buildWorld();
    aim = null;
    screen = SCREEN_PLAY;
    announce(`Playing. Quest: ${world.state.quest.name}.`);
    draw();
  }

  function afterTurn() {
    const state = world.state;
    if (state.over) {
      screen = SCREEN_OVER;
      announce(state.won ? `Quest complete. ${state.outcome}` : `You died. ${state.outcome}`);
    } else {
      const last = state.log[state.log.length - 1];
      if (last !== undefined) announce(last);
    }
    draw();
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
      draw();
    }
  });

  announce('When the Mountain Calls. Press Enter to climb.');
  requestAnimationFrame(draw);
}

if (shot) runShot(shot);
else runGame();
