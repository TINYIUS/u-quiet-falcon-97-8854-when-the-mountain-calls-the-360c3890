// The screenshot scenes behind ?shot=cover|encounter|return|end. Each one plays the real
// rules forward from a fresh world, steered by an autopilot that pathfinds to its next goal
// (the clue stone, the gear, the quest's target, the way home), fights what blocks the path
// and drinks a herb when it is hurt — so every frame is what a real game looks like, and the
// same seed always gives the same frame.
import { SCREEN_OVER, SCREEN_PLAY } from './render.js';

/** Whether the autopilot will fight `enemy`: wolves and crows always; anything with the
 * Silver Blade; a troll bare-handed only with the health to take its hits. The Beast
 * without the blade is never worth it — two damage a swing against eighteen health. */
function canFight(world, enemy) {
  const s = world.state;
  if (enemy.kind === 'wolf' || enemy.kind === 'crow') return true;
  if (s.player.blade) return true;
  // A troll bare-handed: commit when you can take its hits — your health, or your
  // health plus a herb in hand, against the twelve damage of the fight.
  return enemy.kind === 'troll' && (s.player.hp >= 16 || (s.player.hp >= 8 && s.player.herbs >= 1));
}

/** Dijkstra over the pass: 1 a step, 4 over snow without a cloak, never through rock, pines or a locked gate. A creature on the road costs 6 to step through — you fight it, not walk around the mountain for it — except a troll or the Beast without the Silver Blade, which stays a wall. A peaceful leg never steps through a creature at all. */
export function findPath(world, tx, ty, peaceful) {
  const s = world.state;
  const startKey = `${s.player.x},${s.player.y}`;
  const targetKey = `${tx},${ty}`;
  const dist = new Map([[startKey, 0]]);
  const prev = new Map();
  // A small binary heap, keyed by distance: the pass is 2,052 tiles, so a list scan is slow.
  const heap = [];
  const heapPush = (x, y, d) => {
    heap.push({ x, y, d });
    let i = heap.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (heap[parent].d <= heap[i].d) break;
      [heap[parent], heap[i]] = [heap[i], heap[parent]];
      i = parent;
    }
  };
  const heapPop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length > 0) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const left = i * 2 + 1;
        const right = left + 1;
        let smallest = i;
        if (left < heap.length && heap[left].d < heap[smallest].d) smallest = left;
        if (right < heap.length && heap[right].d < heap[smallest].d) smallest = right;
        if (smallest === i) break;
        [heap[smallest], heap[i]] = [heap[i], heap[smallest]];
        i = smallest;
      }
    }
    return top;
  };
  heapPush(s.player.x, s.player.y, 0);
  while (heap.length > 0) {
    const cur = heapPop();
    if (dist.get(`${cur.x},${cur.y}`) < cur.d) continue;
    if (cur.x === tx && cur.y === ty) {
      const steps = [];
      let k = targetKey;
      while (k !== startKey) {
        const [x, y] = k.split(',').map(Number);
        steps.unshift({ x, y });
        const [px, py] = prev.get(k);
        k = `${px},${py}`;
      }
      return steps;
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (!world.walkable(nx, ny, s.player.key)) continue;
      let cost = world.tileAt(nx, ny) === '*' && !s.player.cloak ? 4 : 1;
      const foe = world.enemyAt(nx, ny);
      if (foe !== null) {
        if (peaceful === true) continue;
        if (!canFight(world, foe)) continue;
        cost += 6;
      }
      const nk = `${nx},${ny}`;
      const nd = cur.d + cost;
      if (dist.has(nk) && dist.get(nk) <= nd) continue;
      dist.set(nk, nd);
      prev.set(nk, [cur.x, cur.y]);
      heapPush(nx, ny, nd);
    }
  }
  return null;
}

/** One autopilot turn toward (tx, ty): fight what stands beside you, else walk the road. */
export function autoStep(world, tx, ty, peaceful) {
  const s = world.state;
  if (s.over) return false;
  if (s.player.hp <= 8 && s.player.herbs > 0) {
    world.drink();
    return true;
  }
  // A foe beside you is a fight, not a detour: bump it until it falls, then walk on.
  // Wolves and crows are always worth fighting. A troll or the Beast is not — not without
  // the Silver Blade: walk around those, and let the road carry you past them. A peaceful
  // leg never strikes: it walks up to a foe and stops, for the encounter's portrait.
  let foe = null;
  let foeDx = 0;
  let foeDy = 0;
  let brute = null;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const e = world.enemyAt(s.player.x + dx, s.player.y + dy);
    if (e === null) continue;
    const fightable = !peaceful && canFight(world, e);
    if (fightable && (foe === null || e.hp < foe.hp)) {
      foe = e;
      foeDx = dx;
      foeDy = dy;
    } else if (!fightable && !peaceful) {
      brute = e;
    }
  }
  if (foe !== null) {
    world.step(foeDx, foeDy);
    return true;
  }
  if (brute !== null) {
    // Back away from what you cannot yet fight: the step that puts the most ground
    // between you and it, and the least between you and the road.
    let best = null;
    let bestScore = -Infinity;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = s.player.x + dx;
      const ny = s.player.y + dy;
      if (!world.walkable(nx, ny, s.player.key) || world.enemyAt(nx, ny) !== null) continue;
      const dist = Math.abs(nx - brute.x) + Math.abs(ny - brute.y);
      const toward = Math.abs(nx - tx) + Math.abs(ny - ty);
      const score = dist * 10 - toward;
      if (score > bestScore) {
        bestScore = score;
        best = { dx, dy };
      }
    }
    if (best !== null) {
      world.step(best.dx, best.dy);
      return true;
    }
    world.step(0, 0);
    return true;
  }
  let path = findPath(world, tx, ty, peaceful);
  if (path === null || path.length === 0) {
    // No road: hit what is beside you, if it is worth fighting, or wait for it to move.
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const e = world.enemyAt(s.player.x + dx, s.player.y + dy);
      if (!peaceful && e !== null && canFight(world, e)) {
        world.step(dx, dy);
        return true;
      }
    }
    if (path === null) {
      // Try a tile beside the target instead (a foe may stand on the target itself).
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const alt = findPath(world, tx + dx, ty + dy, peaceful);
        if (alt !== null && alt.length > 0) {
          path = alt;
          break;
        }
      }
    }
    if (path === null || path.length === 0) {
      world.step(0, 0);
      return true;
    }
  }
  const next = path[0];
  world.step(next.x - s.player.x, next.y - s.player.y);
  return true;
}

/** Walk the autopilot until `done()` is true, at most `maxTurns` turns. */
export function runTo(world, tx, ty, done, maxTurns, peaceful) {
  for (let turn = 0; turn < maxTurns; turn += 1) {
    if (done() || world.state.over) return;
    autoStep(world, tx, ty, peaceful === true);
  }
}

function itemOf(world, kind) {
  return world.state.items.find((i) => i.kind === kind);
}

function regionTile(world, region) {
  const rx = region % 3;
  const ry = Math.floor(region / 3);
  for (let y = ry * 12 + 2; y < ry * 12 + 10; y += 1) {
    for (let x = rx * 19 + 2; x < rx * 19 + 17; x += 1) {
      if (world.walkable(x, y, true) && world.enemyAt(x, y) === null) return { x, y };
    }
  }
  return { x: rx * 19 + 2, y: ry * 12 + 2 };
}

/** The full climb: cloak, clue, key, blade, the quest's target — the way the game is won. */
function playQuest(world) {
  const s = world.state;
  // Hurt and low on herbs: detour to the nearest herb before the next leg.
  const fetchHerb = () => {
    if (s.player.hp > 12 || s.player.herbs > 1) return;
    let best = null;
    let bestPath = null;
    for (const herb of s.items) {
      if (herb.kind !== 'herb' || herb.taken) continue;
      const path = findPath(world, herb.x, herb.y);
      if (path !== null && path.length < 60 && (bestPath === null || path.length < bestPath.length)) {
        best = herb;
        bestPath = path;
      }
    }
    if (best !== null) runTo(world, best.x, best.y, () => best.taken, 120);
  };
  const cloak = itemOf(world, 'cloak');
  runTo(world, cloak.x, cloak.y, () => s.player.cloak, 900);
  fetchHerb();
  const clue = itemOf(world, 'clue');
  runTo(world, clue.x, clue.y, () => s.clueFound, 900);
  fetchHerb();
  const key = itemOf(world, 'key');
  runTo(world, key.x, key.y, () => s.player.key, 900);
  fetchHerb();
  const blade = itemOf(world, 'blade');
  runTo(world, blade.x, blade.y, () => s.player.blade, 900);
  fetchHerb();
  if (s.questKey === 'beast') {
    const beast = s.enemies.find((e) => e.kind === 'beast');
    if (beast !== undefined) {
      runTo(world, beast.x, beast.y, () => s.questDone || !beast.alive, 1200);
    }
  } else {
    const target = s.items.find((i) => i.kind === 'relic' || i.kind === 'shrine');
    if (target !== undefined) {
      runTo(world, target.x, target.y, () => s.questDone, 1200);
    }
  }
}

/**
 * Set `world` to the named scene and return the screen to draw over it. Any other name is
 * the cover: the climb as far as the clue and the cloak, the panel full of the quest.
 */
export function stageShot(name, world) {
  const s = world.state;
  if (name === 'encounter') {
    const cloak = itemOf(world, 'cloak');
    runTo(world, cloak.x, cloak.y, () => s.player.cloak, 900);
    // A wolf beside a stream, so the tactics box can name the lure as well as the fight.
    let wolf = null;
    for (const e of s.enemies) {
      if (e.kind !== 'wolf' || !e.alive) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (world.tileAt(e.x + dx, e.y + dy) === '~') { wolf = e; break; }
      }
      if (wolf !== null) break;
    }
    if (wolf === null) {
      let best = Infinity;
      for (const e of s.enemies) {
        if (e.kind !== 'wolf' || !e.alive) continue;
        const d = Math.abs(e.x - s.player.x) + Math.abs(e.y - s.player.y);
        if (d < best) { best = d; wolf = e; }
      }
    }
    if (wolf !== null) {
      // Walk up to the wolf without striking: the shot must catch the choice
      // still open — fight, lure, or wait — with the wolf alive beside you.
      // Re-target every turn: the wolf hunts, so a fixed spot goes stale.
      for (let turn = 0; turn < 1200; turn += 1) {
        if (s.over) break;
        if (wolf.alive && Math.abs(s.player.x - wolf.x) + Math.abs(s.player.y - wolf.y) === 1) break;
        if (!wolf.alive) {
          wolf = null;
          for (const e of s.enemies) {
            if (e.kind !== 'wolf' || !e.alive) continue;
            if (wolf === null || Math.abs(e.x - s.player.x) + Math.abs(e.y - s.player.y) < Math.abs(wolf.x - s.player.x) + Math.abs(wolf.y - s.player.y)) wolf = e;
          }
          if (wolf === null) break;
        }
        let spot = null;
        let spotPath = null;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const ax = wolf.x + dx;
          const ay = wolf.y + dy;
          if (!world.walkable(ax, ay, true)) continue;
          const path = findPath(world, ax, ay, true);
          if (path !== null && (spotPath === null || path.length < spotPath.length)) {
            spot = { x: ax, y: ay };
            spotPath = path;
          }
        }
        if (spot === null) {
          world.step(0, 0);
          continue;
        }
        autoStep(world, spot.x, spot.y, true);
      }
    }
    return { screen: s.over ? SCREEN_OVER : SCREEN_PLAY };
  }
  if (name === 'return') {
    playQuest(world);
    if (!s.over) {
      const home = regionTile(world, 4);
      runTo(world, home.x, home.y, () => s.region === 4, 1500);
    }
    return { screen: s.over ? SCREEN_OVER : SCREEN_PLAY };
  }
  if (name === 'end') {
    playQuest(world);
    if (!s.over) {
      const start = { x: 3, y: 3 };
      runTo(world, start.x, start.y, () => s.over, 3000);
    }
    return { screen: s.over ? SCREEN_OVER : SCREEN_PLAY };
  }
  // Cover: the climb as far as the clue stone and the cloak.
  const clue = itemOf(world, 'clue');
  runTo(world, clue.x, clue.y, () => s.clueFound, 900);
  const cloak = itemOf(world, 'cloak');
  runTo(world, cloak.x, cloak.y, () => s.player.cloak, 900);
  return { screen: s.over ? SCREEN_OVER : SCREEN_PLAY };
}
