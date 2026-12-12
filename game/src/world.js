// The game's rules and state, with no drawing and no browser in it: one keyboard turn at a
// time. The player moves, bumps to fight, throws stones, shoves foes into streams and rock,
// braces for a counter-strike, chops pines with the blade, climbs ridges with the rope, reads
// the clue stone, and finishes the quest — then the pass changes behind them (rubble, a
// collapsed gate, a flooded stream, wolf packs, nightfall) and they must come home.
// Every creature fights its own way: wolves flank in packs and slip in streams, crows steal
// herbs and flee, trolls are slow but shove you, the Grey Beast telegraphs its charge.
// Actions return what happened as bit flags, so the caller can react without the world
// knowing about screens or sound.
import {
  BEAST_BARE_DMG, BEAST_BLADE_DMG, BEAST_CHARGE_DMG, BEAST_DMG, BEAST_HP, BLADE_DMG,
  COUNTER_BONUS, CROW_DMG, CROW_HP, FLANK_BONUS, HERB_HEAL, HERB_START, HUNT_R, LIGHT_R,
  LIGHT_R_DUSK, MAP_H, MAP_W, PLAYER_DMG, PLAYER_HP, ROPE_USES, SHOVE_SLAM_DMG,
  SHOVE_STREAM_DMG, SNOW_DMG, STONE_DMG, STONE_RANGE, STONE_START, TROLL_DMG, TROLL_HP,
  WAYSTONE_HEAL, WOLF_DMG, WOLF_HP,
} from './config.js';
import {
  ITEM_BLADE, ITEM_CAIRN, ITEM_CLOAK, ITEM_CLUE, ITEM_HERB, ITEM_KEY, ITEM_RELIC, ITEM_ROPE,
  ITEM_SHRINE, ITEM_STONES, ITEM_WAYSTONE, TILE_GATE, TILE_PINE, TILE_RUBBLE, TILE_SNOW,
  TILE_STREAM, TILE_WALL, isBlocker, regionAt,
} from './pass.js';
import { randInt } from './rng.js';

export const EVENT_NONE = 0;
export const EVENT_MOVE = 1;
export const EVENT_HIT = 2;
export const EVENT_KILL = 4;
export const EVENT_PICKUP = 8;
export const EVENT_CLUE = 16;
export const EVENT_QUEST = 32;
export const EVENT_CHANGE = 64;
export const EVENT_OVER = 128;
export const EVENT_WIN = 256;
export const EVENT_THROW = 512;
export const EVENT_SHOVE = 1024;

const ENEMY_NAME = { wolf: 'wolf', crow: 'crow', troll: 'troll', beast: 'the Grey Beast' };
const ENEMY_GLYPH = { wolf: 'w', crow: 'v', troll: 'T', beast: 'B' };
const ENEMY_STATS = {
  wolf: { hp: WOLF_HP, dmg: WOLF_DMG },
  crow: { hp: CROW_HP, dmg: CROW_DMG },
  troll: { hp: TROLL_HP, dmg: TROLL_DMG },
  beast: { hp: BEAST_HP, dmg: BEAST_DMG },
};
const DIRS4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DIRS8 = [...DIRS4, [1, 1], [1, -1], [-1, 1], [-1, -1]];

function keyOf(x, y) {
  return `${x},${y}`;
}

export function createWorld(pass, random) {
  const tiles = pass.tiles.map((row) => row.slice());
  const gates = new Map();
  for (const [k, g] of pass.gates) gates.set(k, { ...g });
  const items = pass.items.map((i) => ({ ...i, taken: false }));
  const enemies = pass.enemies.map((e) => {
    const stats = ENEMY_STATS[e.kind];
    return {
      ...e, hp: stats.hp, maxHp: stats.hp, dmg: stats.dmg,
      stunned: 0, stolen: false, fleeing: false, distract: null, distractTurns: 0,
      telegraph: null, slowParity: false, snowSkip: false,
    };
  });

  const player = {
    x: pass.start.x, y: pass.start.y, hp: PLAYER_HP, maxHp: PLAYER_HP,
    herbs: HERB_START, stones: STONE_START, rope: 0,
    cloak: false, key: false, blade: false, braced: false, counter: false,
  };
  const state = {
    tiles, gates, items, enemies, player,
    seed: pass.seed, quest: pass.quest, questKey: pass.questKey, clueText: pass.clueText,
    turns: 0, kills: 0, treasures: 0, clueFound: false, questDone: false, passChanged: false,
    over: false, won: false, deathCause: '', outcome: '', grade: '', score: 0,
    region: 0, visited: new Set([0]), changedRegions: new Set(),
    log: [], visible: new Set(), collapsedGate: null,
  };
  const seenKinds = new Set();

  function log(message) {
    state.log.push(message);
    if (state.log.length > 60) state.log.shift();
  }

  function tileAt(x, y) {
    if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return TILE_WALL;
    return tiles[y][x];
  }

  function enemyAt(x, y) {
    for (const e of enemies) if (e.alive && e.x === x && e.y === y) return e;
    return null;
  }

  function itemAt(x, y) {
    for (const i of items) if (!i.taken && i.x === x && i.y === y) return i;
    return null;
  }

  /** Whether the player may stand on (x, y): open ground, a gate they can use, never rock. */
  function walkable(x, y, hasKey) {
    const t = tileAt(x, y);
    if (isBlocker(t)) return false;
    if (t === TILE_GATE) {
      const gate = gates.get(keyOf(x, y));
      return gate !== undefined && (!gate.locked || hasKey);
    }
    return true;
  }

  /** Creatures hunt inside their own region: a gate is a boundary even for them. Crows fly
   * over pines and water; nothing crosses rock, rubble or a gate. */
  function creatureWalkable(enemy, x, y) {
    const t = tileAt(x, y);
    if (t === TILE_WALL || t === TILE_RUBBLE || t === TILE_GATE) return false;
    if (t === TILE_PINE && enemy.kind !== 'crow') return false;
    return true;
  }

  function regionName(r) {
    return pass.regionName(r);
  }

  /** Light around the adventurer: full by day, a lantern's glow after the pass changes.
   * The whole pass is always drawn; this set is what burns bright. */
  function computeVisible() {
    const radius = state.passChanged ? LIGHT_R_DUSK : LIGHT_R;
    const seen = new Set();
    const px = player.x;
    const py = player.y;
    for (let y = Math.max(0, py - radius); y <= Math.min(MAP_H - 1, py + radius); y += 1) {
      for (let x = Math.max(0, px - radius); x <= Math.min(MAP_W - 1, px + radius); x += 1) {
        const dx = x - px;
        const dy = y - py;
        if (dx * dx + dy * dy > radius * radius) continue;
        let blocked = false;
        const steps = Math.max(Math.abs(dx), Math.abs(dy));
        for (let s = 1; s < steps; s += 1) {
          const ix = Math.round(px + (dx * s) / steps);
          const iy = Math.round(py + (dy * s) / steps);
          if (tileAt(ix, iy) === TILE_WALL) { blocked = true; break; }
        }
        if (!blocked) seen.add(keyOf(x, y));
      }
    }
    state.visible = seen;
  }

  function playerDamageAgainst(enemy) {
    let dmg;
    if (enemy.kind === 'beast') dmg = player.blade ? BEAST_BLADE_DMG : BEAST_BARE_DMG;
    else dmg = player.blade ? BLADE_DMG : PLAYER_DMG;
    if (player.counter) dmg += COUNTER_BONUS;
    return dmg;
  }

  /** Is there still a road from (sx, sy) home to Greenfoot Vale (region 1)? */
  function roadHome(sx, sy) {
    const seen = new Set([keyOf(sx, sy)]);
    const queue = [{ x: sx, y: sy }];
    while (queue.length > 0) {
      const { x, y } = queue.pop();
      // The start tile itself, not just region 1 by coordinates: a gate tile on the
      // ridge counts as region 1, and rubble beyond it could still seal the meadow.
      if (x === 3 && y === 3) return true;
      for (const [dx, dy] of DIRS4) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= MAP_W || ny >= MAP_H) continue;
        const k = keyOf(nx, ny);
        if (seen.has(k) || !walkable(nx, ny, player.key)) continue;
        seen.add(k);
        queue.push({ x: nx, y: ny });
      }
    }
    return false;
  }

  /** The return journey: night falls, rockfall rubbles the old trails, one gate collapses,
   * the stream floods its banks, and wolf packs move into the regions you crossed. Every
   * blockage is checked against the road home, so the mountain is changed, never sealed. */
  function changeThePass() {
    state.passChanged = true;
    for (const r of state.visited) {
      if (r === state.region || r === 8) continue;
      state.changedRegions.add(r);
      let falls = 0;
      for (let tries = 0; tries < 90 && falls < 8; tries += 1) {
        const x = randInt(random, (r % 3) * 19 + 1, (r % 3) * 19 + 18);
        const y = randInt(random, Math.floor(r / 3) * 12 + 1, Math.floor(r / 3) * 12 + 11);
        const t = tiles[y][x];
        if (t !== '.' && t !== ',' && t !== ':') continue;
        if (Math.abs(x - player.x) + Math.abs(y - player.y) < 4) continue;
        if (enemyAt(x, y) || itemAt(x, y)) continue;
        tiles[y][x] = TILE_RUBBLE;
        if (!roadHome(player.x, player.y)) {
          tiles[y][x] = t;
          continue;
        }
        falls += 1;
      }
      // A pack moves in: two wolves together, hunting the way home.
      let anchor = null;
      for (let n = 0; n < 2; n += 1) {
        for (let tries = 0; tries < 40; tries += 1) {
          const x = anchor
            ? anchor.x + randInt(random, -2, 3)
            : randInt(random, (r % 3) * 19 + 2, (r % 3) * 19 + 17);
          const y = anchor
            ? anchor.y + randInt(random, -2, 3)
            : randInt(random, Math.floor(r / 3) * 12 + 2, Math.floor(r / 3) * 12 + 10);
          if (x < 1 || y < 1 || x >= MAP_W - 1 || y >= MAP_H - 1) continue;
          if (regionAt(x, y) !== r) continue;
          if (isBlocker(tiles[y][x]) || tiles[y][x] === TILE_GATE) continue;
          if (enemyAt(x, y) || (x === player.x && y === player.y)) continue;
          if (Math.abs(x - player.x) + Math.abs(y - player.y) < 6) continue;
          const wolf = {
            kind: 'wolf', x, y, hp: WOLF_HP, maxHp: WOLF_HP, dmg: WOLF_DMG, alive: true,
            stunned: 0, stolen: false, fleeing: false, distract: null, distractTurns: 0,
            telegraph: null, slowParity: false, snowSkip: false,
          };
          enemies.push(wolf);
          anchor = wolf;
          break;
        }
      }
    }
    // One gate on the way down collapses — if another road home exists without it.
    const candidates = [...gates.values()].filter((g) => {
      if (g.locked) return false;
      const a = regionAt(g.x - 1, g.y);
      const b = regionAt(g.x + 1, g.y);
      const c = regionAt(g.x, g.y - 1);
      const d = regionAt(g.x, g.y + 1);
      return state.visited.has(a) || state.visited.has(b) || state.visited.has(c) || state.visited.has(d);
    });
    for (const gate of candidates) {
      tiles[gate.y][gate.x] = TILE_RUBBLE;
      if (roadHome(player.x, player.y)) {
        state.collapsedGate = { x: gate.x, y: gate.y };
        gates.delete(keyOf(gate.x, gate.y));
        log('Rockfall has buried a gate on the way down — you must find another road home.');
        break;
      }
      tiles[gate.y][gate.x] = TILE_GATE;
    }
    // The stream floods its banks with meltwater.
    const banks = [];
    for (let y = 1; y < MAP_H - 1; y += 1) {
      for (let x = 1; x < MAP_W - 1; x += 1) {
        if (tiles[y][x] !== TILE_STREAM) continue;
        for (const [dx, dy] of DIRS4) {
          const nx = x + dx;
          const ny = y + dy;
          const t = tiles[ny][nx];
          if ((t === '.' || t === ',') && !itemAt(nx, ny) && !(nx === player.x && ny === player.y)) {
            banks.push({ x: nx, y: ny });
          }
        }
      }
    }
    for (const bank of banks) {
      if (random() < 0.45) tiles[bank.y][bank.x] = TILE_STREAM;
    }
    log('THE PASS HAS CHANGED — night falls, rockfall blocks the old trails, the stream floods, and wolf packs prowl the way home.');
  }

  function finishQuest() {
    state.questDone = true;
    log(state.quest.done);
    changeThePass();
    return EVENT_QUEST | EVENT_CHANGE;
  }

  function gradeRun() {
    state.score = state.kills * 10 + state.treasures * 25 + player.herbs * 5
      + Math.max(0, 320 - state.turns);
    state.grade = state.score >= 320 ? 'S' : state.score >= 250 ? 'A'
      : state.score >= 180 ? 'B' : 'C';
  }

  function die(cause) {
    state.over = true;
    state.won = false;
    state.deathCause = cause;
    state.outcome = `YOU DIED — ${cause}. The mountain keeps its secret.`;
    gradeRun();
    log(state.outcome);
  }

  function win() {
    state.over = true;
    state.won = true;
    state.outcome = state.quest.win;
    gradeRun();
    log(state.outcome);
  }

  /** Damage to the player, halved while braced. Returns true if it killed. */
  function hurtPlayer(dmg, cause) {
    const taken = player.braced ? Math.ceil(dmg / 2) : dmg;
    player.hp -= taken;
    if (player.hp <= 0) {
      player.hp = 0;
      die(cause);
      return true;
    }
    return false;
  }

  function attackPlayer(enemy, dmg, verb) {
    const taken = player.braced ? Math.ceil(dmg / 2) : dmg;
    log(`${ENEMY_NAME[enemy.kind]} ${verb} you for ${taken}${player.braced ? ' (braced)' : ''}.`);
    hurtPlayer(dmg, enemy.kind === 'beast'
      ? 'torn apart by the Grey Beast'
      : `slain by a ${ENEMY_NAME[enemy.kind]}`);
  }

  /** Move a creature one step; entering the stream stuns a wolf where it stands. */
  function moveEnemy(enemy, nx, ny) {
    const wasStream = tileAt(enemy.x, enemy.y) === TILE_STREAM;
    enemy.x = nx;
    enemy.y = ny;
    if (enemy.kind === 'wolf' && !wasStream && tileAt(nx, ny) === TILE_STREAM) {
      enemy.stunned = Math.max(enemy.stunned, 1);
      log('A wolf plunges into the stream and flounders — it loses its next turn!');
    }
  }

  /** One greedy step toward (tx, ty) over ground this creature can cross. */
  function stepToward(enemy, tx, ty, dirs) {
    let best = null;
    let bestDist = Math.abs(enemy.x - tx) + Math.abs(enemy.y - ty);
    for (const [dx, dy] of dirs) {
      const nx = enemy.x + dx;
      const ny = enemy.y + dy;
      if (!creatureWalkable(enemy, nx, ny) || enemyAt(nx, ny)) continue;
      if (nx === player.x && ny === player.y) continue;
      const dist = Math.abs(nx - tx) + Math.abs(ny - ty);
      if (dist < bestDist) {
        bestDist = dist;
        best = { x: nx, y: ny };
      }
    }
    if (best !== null) moveEnemy(enemy, best.x, best.y);
    return best !== null;
  }

  function wolfAct(wolf) {
    const dx = player.x - wolf.x;
    const dy = player.y - wolf.y;
    const dist = Math.abs(dx) + Math.abs(dy);
    if (wolf.distractTurns > 0 && wolf.distract !== null) {
      wolf.distractTurns -= 1;
      if (dist > 1) {
        stepToward(wolf, wolf.distract.x, wolf.distract.y, DIRS4);
        return;
      }
    }
    if (dist === 1) {
      // The pack bites harder together: every other wolf beside you adds its weight.
      let flankers = 0;
      for (const other of enemies) {
        if (other === wolf || !other.alive || other.kind !== 'wolf') continue;
        if (Math.abs(other.x - player.x) + Math.abs(other.y - player.y) === 1) flankers += 1;
      }
      const bonus = Math.min(2, flankers * FLANK_BONUS);
      if (bonus > 0 && !seenKinds.has('flank')) {
        seenKinds.add('flank');
        log('The pack flanks you! Fight in a gate or against rock so only one can reach you.');
      }
      attackPlayer(wolf, wolf.dmg + bonus, 'bites');
      return;
    }
    if (dist <= HUNT_R) {
      // Hunt, preferring a tile beside you that no packmate already holds — the flank.
      let best = null;
      let bestScore = Infinity;
      for (const [mx, my] of DIRS4) {
        const nx = wolf.x + mx;
        const ny = wolf.y + my;
        if (!creatureWalkable(wolf, nx, ny) || enemyAt(nx, ny)) continue;
        if (nx === player.x && ny === player.y) continue;
        const nd = Math.abs(nx - player.x) + Math.abs(ny - player.y);
        let score = nd * 10;
        if (nd === 1) {
          const held = enemies.some((o) => o !== wolf && o.alive && o.kind === 'wolf'
            && Math.abs(o.x - player.x) + Math.abs(o.y - player.y) === 1
            && Math.sign(o.x - player.x) === Math.sign(nx - player.x)
            && Math.sign(o.y - player.y) === Math.sign(ny - player.y));
          score -= held ? 2 : 6;
        }
        if (tileAt(nx, ny) === TILE_STREAM) score += 25; // wolves know the water
        if (score < bestScore) {
          bestScore = score;
          best = { x: nx, y: ny };
        }
      }
      if (best !== null && bestScore < dist * 10 + 25) moveEnemy(wolf, best.x, best.y);
      return;
    }
    wander(wolf, DIRS4);
  }

  function crowAct(crow) {
    const dx = player.x - crow.x;
    const dy = player.y - crow.y;
    const dist = Math.max(Math.abs(dx), Math.abs(dy));
    if (crow.fleeing) {
      // Away with its prize: the step that puts the most sky between it and you.
      let best = null;
      let bestDist = dist;
      for (const [mx, my] of DIRS8) {
        const nx = crow.x + mx;
        const ny = crow.y + my;
        if (!creatureWalkable(crow, nx, ny) || enemyAt(nx, ny)) continue;
        if (nx === player.x && ny === player.y) continue;
        const nd = Math.max(Math.abs(nx - player.x), Math.abs(ny - player.y));
        if (nd > bestDist) {
          bestDist = nd;
          best = { x: nx, y: ny };
        }
      }
      if (best !== null) moveEnemy(crow, best.x, best.y);
      return;
    }
    if (Math.abs(dx) + Math.abs(dy) === 1) {
      if (player.herbs > 0 && !crow.stolen) {
        crow.stolen = true;
        crow.fleeing = true;
        player.herbs -= 1;
        log('A crow snatches a Healing Herb from your pack and flees! Kill it to win it back.');
      } else {
        attackPlayer(crow, crow.dmg, 'pecks');
      }
      return;
    }
    if (dist <= HUNT_R) {
      stepToward(crow, player.x, player.y, DIRS8);
      return;
    }
    wander(crow, DIRS8);
  }

  function trollAct(troll) {
    // Slow and terrible: it acts every other turn, and its blow shoves you.
    troll.slowParity = !troll.slowParity;
    if (!troll.slowParity) return;
    const dx = player.x - troll.x;
    const dy = player.y - troll.y;
    const dist = Math.abs(dx) + Math.abs(dy);
    if (dist === 1) {
      attackPlayer(troll, troll.dmg, 'clubs');
      if (!state.over) {
        const nx = player.x + Math.sign(dx);
        const ny = player.y + Math.sign(dy);
        if (walkable(nx, ny, player.key) && !enemyAt(nx, ny)) {
          player.x = nx;
          player.y = ny;
          log('The troll shoves you back!');
          terrainHarm();
        } else {
          log('Slammed against the rock by the troll\'s shove!');
          hurtPlayer(2, 'crushed against the rock by a troll');
        }
      }
      return;
    }
    if (dist <= HUNT_R - 1) {
      stepToward(troll, player.x, player.y, DIRS4);
      return;
    }
    wander(troll, DIRS4);
  }

  function beastAct(beast) {
    const enraged = beast.hp <= beast.maxHp / 2;
    if (beast.telegraph !== null) {
      const { dx, dy } = beast.telegraph;
      beast.telegraph = null;
      log('THE GREY BEAST CHARGES!');
      for (let stepCount = 0; stepCount < 6; stepCount += 1) {
        const nx = beast.x + dx;
        const ny = beast.y + dy;
        if (nx === player.x && ny === player.y) {
          attackPlayer(beast, BEAST_CHARGE_DMG + (enraged ? 1 : 0), 'slams into');
          if (!state.over) {
            const px = player.x + dx;
            const py = player.y + dy;
            if (walkable(px, py, player.key) && !enemyAt(px, py)) {
              player.x = px;
              player.y = py;
              terrainHarm();
            }
          }
          return;
        }
        const foe = enemyAt(nx, ny);
        if (foe !== null) {
          log(`The Beast crashes through a ${ENEMY_NAME[foe.kind]}!`);
          damageEnemy(foe, 4, 'crushed by the Beast');
          return;
        }
        if (!creatureWalkable(beast, nx, ny)) {
          beast.stunned = Math.max(beast.stunned, 2);
          log('The Beast smashes into the rock and staggers, stunned! Strike now!');
          return;
        }
        moveEnemy(beast, nx, ny);
      }
      return;
    }
    const dx = player.x - beast.x;
    const dy = player.y - beast.y;
    const dist = Math.abs(dx) + Math.abs(dy);
    if (dist === 1) {
      attackPlayer(beast, beast.dmg + (enraged ? 1 : 0), 'mauls');
      return;
    }
    // Aligned with a clear run: it paws the ground. Sidestep, or brace, or be slammed.
    const reach = enraged ? 5 : 4;
    if ((dx === 0 || dy === 0) && dist >= 2 && dist <= reach) {
      const sx = Math.sign(dx);
      const sy = Math.sign(dy);
      let clear = true;
      for (let s = 1; s < dist; s += 1) {
        if (!creatureWalkable(beast, beast.x + sx * s, beast.y + sy * s)) { clear = false; break; }
      }
      if (clear) {
        beast.telegraph = { dx: sx, dy: sy };
        log('The Grey Beast paws the ground, eyes fixed on you — SIDESTEP, or brace (G)!');
        return;
      }
    }
    if (dist <= HUNT_R + 2) {
      stepToward(beast, player.x, player.y, DIRS4);
    }
  }

  function wander(enemy, dirs) {
    if (random() >= 0.5) return;
    const [mx, my] = dirs[randInt(random, 0, dirs.length)];
    const nx = enemy.x + mx;
    const ny = enemy.y + my;
    if (creatureWalkable(enemy, nx, ny) && !enemyAt(nx, ny) && !(nx === player.x && ny === player.y)) {
      moveEnemy(enemy, nx, ny);
    }
  }

  function enemiesAct() {
    for (const enemy of enemies) {
      if (!enemy.alive || state.over) continue;
      if (enemy.stunned > 0) {
        enemy.stunned -= 1;
        continue;
      }
      // Deep snow flounders beasts as it bites bare skin: a creature in snow acts
      // every other turn. Your cloak has snowshoes; theirs do not.
      if (tileAt(enemy.x, enemy.y) === TILE_SNOW && enemy.kind !== 'crow') {
        enemy.snowSkip = !enemy.snowSkip;
        if (enemy.snowSkip) continue;
      }
      if (enemy.kind === 'wolf') wolfAct(enemy);
      else if (enemy.kind === 'crow') crowAct(enemy);
      else if (enemy.kind === 'troll') trollAct(enemy);
      else beastAct(enemy);
    }
    player.braced = false;
  }

  /** Snow bites the uncloaked; called whenever the player lands on a tile. */
  function terrainHarm() {
    const t = tileAt(player.x, player.y);
    if (t === TILE_STREAM) log('Cold water tugs at your boots.');
    if (t === TILE_SNOW && !player.cloak) {
      log(`The snow bites. (-${SNOW_DMG} HP)`);
      hurtPlayer(SNOW_DMG, 'frozen in the Snowfield');
    }
  }

  function pickUp(item) {
    item.taken = true;
    let events = EVENT_PICKUP;
    if (item.kind === ITEM_HERB) {
      player.herbs += 1;
      log(`Picked up a Healing Herb. (Herbs: ${player.herbs})`);
    } else if (item.kind === ITEM_CLOAK) {
      player.cloak = true;
      log('Picked up the Warm Cloak. The snowfield will not bite you now.');
    } else if (item.kind === ITEM_KEY) {
      player.key = true;
      log('Picked up the Iron Key. The locked gates of the High Peak will open.');
      for (const gate of gates.values()) gate.locked = false;
    } else if (item.kind === ITEM_BLADE) {
      player.blade = true;
      log('Picked up the Silver Blade. Your strikes hit harder, pines fall to it — and the Beast fears it.');
    } else if (item.kind === ITEM_ROPE) {
      player.rope += ROPE_USES;
      log(`Picked up a Rope. Bump a ridge wall to climb over it. (${player.rope} climbs)`);
    } else if (item.kind === ITEM_STONES) {
      player.stones += 3;
      log(`Picked up Throwing Stones. (Stones: ${player.stones}) Throw with F, then a direction.`);
    } else if (item.kind === ITEM_WAYSTONE) {
      const healed = Math.min(WAYSTONE_HEAL, player.maxHp - player.hp);
      player.hp += healed;
      log(healed > 0
        ? `The waystone hums; warmth knits your wounds. (+${healed} HP)`
        : 'The waystone hums, but you are already hale. Its gift is spent.');
    } else if (item.kind === ITEM_CAIRN) {
      state.treasures += 1;
      player.herbs += 1;
      player.stones += 2;
      log('A treasure cairn! Inside: a Healing Herb and two stones, left by a climber who never came down.');
    } else if (item.kind === ITEM_CLUE) {
      state.clueFound = true;
      log('You read the Clue Stone. Its words are TRUE — see the panel.');
      events |= EVENT_CLUE;
    } else if (item.kind === ITEM_RELIC) {
      log('You lift the Sun Relic from its cairn.');
      events |= finishQuest();
    } else if (item.kind === ITEM_SHRINE) {
      log('You strike the Cursed Shrine — it splits with a sound like ice breaking.');
      events |= finishQuest();
    }
    return events;
  }

  /** Damage a creature; handle death, drops and the quest. Returns event flags. */
  function damageEnemy(enemy, dmg, how) {
    enemy.hp -= dmg;
    let events = EVENT_HIT;
    if (enemy.hp <= 0) {
      enemy.alive = false;
      state.kills += 1;
      events |= EVENT_KILL;
      log(`${how} — the ${ENEMY_NAME[enemy.kind]} falls.`);
      if (enemy.kind === 'crow' && enemy.stolen) {
        player.herbs += 1;
        log('Your stolen herb drops from its beak. (Herbs: ' + player.herbs + ')');
      }
      if (enemy.kind === 'beast') {
        log('The Grey Beast is driven out!');
        events |= finishQuest();
      }
    }
    return events;
  }

  function attack(enemy) {
    const dmg = playerDamageAgainst(enemy);
    const wasCounter = player.counter;
    player.counter = false;
    let events = damageEnemy(enemy, dmg,
      `You strike ${ENEMY_NAME[enemy.kind]} for ${dmg}${wasCounter ? ' (counter!)' : ''}`);
    if (enemy.alive) {
      log(`(${ENEMY_NAME[enemy.kind]} ${enemy.hp}/${enemy.maxHp} HP)`);
      // A struck wolf forgets any distraction; a struck crow drops its plan and flees.
      enemy.distractTurns = 0;
      if (enemy.kind === 'crow') enemy.fleeing = true;
    }
    return events;
  }

  function afterPlayerTurn(events) {
    const region = regionAt(player.x, player.y);
    if (region !== state.region) {
      state.region = region;
      if (!state.visited.has(region)) {
        state.visited.add(region);
        log(`Region ${region + 1}/9 — ${regionName(region)}. ${passRegionBlurb(region)}`);
        if (state.passChanged && !state.changedRegions.has(region)) {
          state.changedRegions.add(region);
          log('This ground is changed — rubble where the trail used to run.');
        }
      } else if (state.passChanged) {
        log(`Back through region ${region + 1} — the pass is not the pass you climbed.`);
      }
    }
    if (!state.over) enemiesAct();
    if (!state.over && state.questDone && state.region === 0) {
      win();
      events |= EVENT_WIN | EVENT_OVER;
    }
    if (state.over) events |= EVENT_OVER;
    computeVisible();
    return events;
  }

  function passRegionBlurb(region) {
    return [
      'The climb begins among old stone walls.',
      'Pines crowd the trail; crows watch from the branches.',
      'A worn stone waits beside the path.',
      'A narrow ledge above the stream. Wolves slip in the water.',
      'Wind tears across the open saddle; the pack hunts here.',
      'Snow lies deep. Without a cloak, it bites; beasts flounder in it.',
      'The air tastes of old magic.',
      'Bones line the trail. The pack is near.',
      "The mountain's crown, and the end of the quest.",
    ][region];
  }

  /**
   * One keyboard turn. (dx, dy) is the step, (0, 0) waits. Bumping a foe fights it; bumping
   * a pine with the blade chops it; bumping a ridge with the rope climbs it. A bump into
   * rock, rubble or a locked gate costs no turn. Returns EVENT_* flags.
   */
  function step(dx, dy) {
    if (state.over) return EVENT_NONE;
    if (dx === 0 && dy === 0) {
      state.turns += 1;
      return afterPlayerTurn(EVENT_MOVE);
    }
    const nx = player.x + dx;
    const ny = player.y + dy;
    const tile = tileAt(nx, ny);
    const foeThere = enemyAt(nx, ny);
    if (foeThere !== null) {
      // A foe in a pine is still a foe: bump to fight, whatever it stands on.
      state.turns += 1;
      return afterPlayerTurn(EVENT_MOVE | attack(foeThere));
    }
    if (tile === TILE_PINE && player.blade) {
      tiles[ny][nx] = '.';
      state.turns += 1;
      log('You chop through the pine. A shortcut opens.');
      return afterPlayerTurn(EVENT_MOVE);
    }
    if (tile === TILE_WALL && player.rope > 0 && !enemyAt(nx, ny)) {
      const lx = nx + dx;
      const ly = ny + dy;
      // The High Peak's ridges are sheer: no rope climbs into region 9. The key or nothing.
      if (regionAt(lx, ly) === 8 && state.region !== 8) {
        log('The High Peak\'s ridges are sheer — no rope climbs them. The Iron Key or nothing.');
        return EVENT_NONE;
      }
      if (walkable(lx, ly, player.key) && !enemyAt(lx, ly)) {
        player.rope -= 1;
        player.x = lx;
        player.y = ly;
        state.turns += 1;
        log(`You climb the ridge on your rope. (${player.rope} climbs left)`);
        terrainHarm();
        const item = itemAt(lx, ly);
        const events = EVENT_MOVE | (item !== null ? pickUp(item) : 0);
        return afterPlayerTurn(events);
      }
      log('No landing beyond that rock — the rope needs open ground on the far side.');
      return EVENT_NONE;
    }
    if (isBlocker(tile)) {
      if (tile === TILE_RUBBLE) log('Rockfall rubble bars the way. The pass is changed.');
      return EVENT_NONE;
    }
    if (tile === TILE_GATE) {
      const gate = gates.get(keyOf(nx, ny));
      if (gate !== undefined && gate.locked && !player.key) {
        log('A locked gate bars the High Peak. The Iron Key opens it.');
        return EVENT_NONE;
      }
    }
    const foe = enemyAt(nx, ny);
    state.turns += 1;
    let events = EVENT_MOVE;
    if (foe !== null) {
      events |= attack(foe);
    } else {
      player.x = nx;
      player.y = ny;
      terrainHarm();
      if (!state.over) {
        const item = itemAt(nx, ny);
        if (item !== null) events |= pickUp(item);
      }
    }
    return afterPlayerTurn(events);
  }
  /**
   * Throw a stone in a direction: the first foe in the line takes STONE_DMG; a stone that
   * lands empty draws wolves to the sound. Costs a stone and a turn. False if no stones.
   */
  function throwStone(dx, dy) {
    if (state.over || player.stones <= 0) return EVENT_NONE;
    player.stones -= 1;
    state.turns += 1;
    let events = EVENT_THROW;
    let landX = player.x;
    let landY = player.y;
    let hit = null;
    for (let s = 1; s <= STONE_RANGE; s += 1) {
      const x = player.x + dx * s;
      const y = player.y + dy * s;
      const foe = enemyAt(x, y);
      if (foe !== null) { hit = foe; break; }
      if (isBlocker(tileAt(x, y)) || tileAt(x, y) === TILE_GATE) break;
      landX = x;
      landY = y;
    }
    if (hit !== null) {
      events |= damageEnemy(hit, STONE_DMG, `Your stone cracks into ${ENEMY_NAME[hit.kind]} for ${STONE_DMG}`);
      if (hit.alive) {
        hit.distractTurns = 0;
        if (hit.kind === 'crow') hit.fleeing = true;
        log(`(${ENEMY_NAME[hit.kind]} ${hit.hp}/${hit.maxHp} HP)`);
      }
    } else {
      let drawn = 0;
      for (const enemy of enemies) {
        if (!enemy.alive || enemy.kind !== 'wolf') continue;
        if (Math.abs(enemy.x - landX) + Math.abs(enemy.y - landY) <= 6
          && Math.abs(enemy.x - player.x) + Math.abs(enemy.y - player.y) > 1) {
          enemy.distract = { x: landX, y: landY };
          enemy.distractTurns = 2;
          drawn += 1;
        }
      }
      log(drawn > 0
        ? 'Your stone clatters on the rock — wolf ears prick toward the sound.'
        : 'Your stone clatters away into the pass.');
    }
    return afterPlayerTurn(events);
  }

  /**
   * Shove the foe beside you: into open ground it stumbles back; into the stream it is
   * stunned; into rock or pine it slams. Costs a turn. False if no foe there.
   */
  function shove(dx, dy) {
    if (state.over) return EVENT_NONE;
    const foe = enemyAt(player.x + dx, player.y + dy);
    if (foe === null) return EVENT_NONE;
    state.turns += 1;
    let events = EVENT_SHOVE;
    const nx = foe.x + dx;
    const ny = foe.y + dy;
    const dest = tileAt(nx, ny);
    if (creatureWalkable(foe, nx, ny) && !enemyAt(nx, ny)) {
      foe.x = nx;
      foe.y = ny;
      if (dest === TILE_STREAM) {
        foe.stunned = Math.max(foe.stunned, 1);
        events |= damageEnemy(foe, SHOVE_STREAM_DMG,
          `You shove ${ENEMY_NAME[foe.kind]} into the stream for ${SHOVE_STREAM_DMG} — it flounders, stunned`);
      } else {
        log(`You shove ${ENEMY_NAME[foe.kind]} back.`);
        if (dest === TILE_SNOW) foe.snowSkip = true;
      }
    } else {
      events |= damageEnemy(foe, SHOVE_SLAM_DMG,
        `You slam ${ENEMY_NAME[foe.kind]} against the rock for ${SHOVE_SLAM_DMG}`);
    }
    if (foe.alive && foe.kind === 'crow') foe.fleeing = true;
    return afterPlayerTurn(events);
  }

  /** Brace: halve the damage you take this turn, and your next strike counters harder. */
  function brace() {
    if (state.over) return EVENT_NONE;
    player.braced = true;
    player.counter = true;
    state.turns += 1;
    log('You brace behind your pack, ready to counter.');
    return afterPlayerTurn(EVENT_MOVE);
  }

  /** Drink a Healing Herb: +10 HP, one turn. False when there is nothing to drink. */
  function drink() {
    if (state.over || player.herbs <= 0 || player.hp >= player.maxHp) return false;
    player.herbs -= 1;
    player.hp = Math.min(player.maxHp, player.hp + HERB_HEAL);
    state.turns += 1;
    log(`You drink a Healing Herb. (+${HERB_HEAL} HP, ${player.hp}/${player.maxHp})`);
    afterPlayerTurn(EVENT_MOVE);
    return true;
  }

  log(`Seed ${pass.seed}. Quest: ${state.quest.name}.`);
  log('Find the Clue Stone at the Shrine of the Old Road — its words are true.');
  computeVisible();

  return {
    state, step, drink, throwStone, shove, brace, walkable, tileAt, enemyAt, itemAt, regionAt,
    glyphOf: (kind) => ENEMY_GLYPH[kind],
    nameOf: (kind) => ENEMY_NAME[kind],
  };
}
