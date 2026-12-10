// The game's rules and state, with no drawing and no browser in it: one keyboard turn at a
// time. The player moves, bumps to fight, picks gear up by walking over it, reads the clue
// stone, and finishes the quest — then the pass changes behind them, and they must come home.
// step() advances one turn and returns what happened as bit flags, so the caller can react
// without the world knowing about screens or sound.
import {
  BEAST_BARE_DMG, BEAST_BLADE_DMG, BLADE_DMG, HERB_HEAL, HERB_START, MAP_H, MAP_W,
  PLAYER_DMG, PLAYER_HP, SNOW_DMG,
} from './config.js';
import { ITEM_BLADE, ITEM_CLOAK, ITEM_CLUE, ITEM_HERB, ITEM_KEY, ITEM_RELIC, ITEM_SHRINE, regionAt } from './pass.js';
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

const ENEMY_NAME = { wolf: 'wolf', crow: 'crow', troll: 'troll', beast: 'the Grey Beast' };
const ENEMY_GLYPH = { wolf: 'w', crow: 'v', troll: 'T', beast: 'B' };

function keyOf(x, y) {
  return `${x},${y}`;
}

export function createWorld(pass, random) {
  const tiles = pass.tiles.map((row) => row.slice());
  const gates = new Map();
  for (const [k, g] of pass.gates) gates.set(k, { ...g });
  const items = pass.items.map((i) => ({ ...i, taken: false }));
  const enemies = pass.enemies.map((e) => ({ ...e }));

  const player = {
    x: pass.start.x, y: pass.start.y, hp: PLAYER_HP, maxHp: PLAYER_HP,
    herbs: HERB_START, cloak: false, key: false, blade: false,
  };
  const state = {
    tiles, gates, items, enemies, player,
    seed: pass.seed, quest: pass.quest, questKey: pass.questKey, clueText: pass.clueText,
    turns: 0, kills: 0, clueFound: false, questDone: false, passChanged: false,
    over: false, won: false, deathCause: '', outcome: '',
    region: 0, visited: new Set([0]), changedRegions: new Set(),
    log: [], explored: new Set(), visible: new Set(),
  };

  function log(message) {
    state.log.push(message);
    if (state.log.length > 40) state.log.shift();
  }

  function tileAt(x, y) {
    if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return '#';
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

  /** Whether a creature may stand on (x, y): open ground, a gate it can use, never a wall. */
  function walkable(x, y, hasKey) {
    const t = tileAt(x, y);
    if (t === '#' || t === '^') return false;
    if (t === '+') {
      const gate = gates.get(keyOf(x, y));
      return gate !== undefined && (!gate.locked || hasKey);
    }
    return true;
  }

  /** Creatures hunt inside their own region: a gate is a boundary even for them. */
  function creatureWalkable(x, y) {
    const t = tileAt(x, y);
    return t !== '#' && t !== '^' && t !== '+';
  }

  function regionName(r) {
    return pass.regionName(r);
  }

  /** Line of sight for the visibility radius: walls stop the eye, gates and pines do not. */
  function computeVisible() {
    const radius = state.passChanged ? 7 : 10;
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
          if (tileAt(ix, iy) === '#') { blocked = true; break; }
        }
        if (!blocked) {
          seen.add(keyOf(x, y));
          state.explored.add(keyOf(x, y));
        }
      }
    }
    state.visible = seen;
  }

  function playerDamageAgainst(enemy) {
    if (enemy.kind === 'beast') return player.blade ? BEAST_BLADE_DMG : BEAST_BARE_DMG;
    return player.blade ? BLADE_DMG : PLAYER_DMG;
  }

  /** The return journey: rockfall blocks the old trails and fresh wolves move in. */
  function changeThePass() {
    state.passChanged = true;
    for (const r of state.visited) {
      if (r === state.region || r === 8) continue;
      state.changedRegions.add(r);
      let falls = 0;
      for (let tries = 0; tries < 60 && falls < 6; tries += 1) {
        const x = randInt(random, (r % 3) * 19 + 1, (r % 3) * 19 + 18);
        const y = randInt(random, Math.floor(r / 3) * 12 + 1, Math.floor(r / 3) * 12 + 11);
        if (tiles[y][x] !== '.' && tiles[y][x] !== ',') continue;
        if (Math.abs(x - player.x) + Math.abs(y - player.y) < 4) continue;
        if (enemyAt(x, y) || itemAt(x, y)) continue;
        tiles[y][x] = '#';
        falls += 1;
      }
      for (let n = 0; n < 1; n += 1) {
        const x = randInt(random, (r % 3) * 19 + 2, (r % 3) * 19 + 17);
        const y = randInt(random, Math.floor(r / 3) * 12 + 2, Math.floor(r / 3) * 12 + 10);
        if (!creatureWalkable(x, y) || enemyAt(x, y) || (x === player.x && y === player.y)) continue;
        enemies.push({ kind: 'wolf', x, y, hp: 4, maxHp: 4, atk: 2, dmg: 2, alive: true });
      }
    }
    log('THE PASS HAS CHANGED — rockfall blocks the old trails, and new wolves prowl.');
  }

  function finishQuest() {
    state.questDone = true;
    log(state.quest.done);
    changeThePass();
    return EVENT_QUEST | EVENT_CHANGE;
  }

  function die(cause) {
    state.over = true;
    state.won = false;
    state.deathCause = cause;
    state.outcome = `YOU DIED — ${cause}. The mountain keeps its secret.`;
    log(state.outcome);
  }

  function win() {
    state.over = true;
    state.won = true;
    state.outcome = state.quest.win;
    log(state.outcome);
  }

  function attackPlayer(enemy) {
    player.hp -= enemy.dmg;
    log(`${ENEMY_NAME[enemy.kind]} hits you for ${enemy.dmg}.`);
    if (player.hp <= 0) {
      player.hp = 0;
      die(enemy.kind === 'beast' ? 'torn apart by the Grey Beast' : `slain by ${ENEMY_NAME[enemy.kind] === 'the Grey Beast' ? 'the Grey Beast' : `a ${ENEMY_NAME[enemy.kind]}`}`);
    }
  }

  function enemiesAct() {
    for (const enemy of enemies) {
      if (!enemy.alive || state.over) continue;
      const dx = player.x - enemy.x;
      const dy = player.y - enemy.y;
      const dist = Math.abs(dx) + Math.abs(dy);
      // A wolf standing in the stream may slip and lose its turn — lure them onto the water.
      if (enemy.kind === 'wolf' && tileAt(enemy.x, enemy.y) === '~' && random() < 0.5) {
        log('A wolf slips on the stream and flounders.');
        continue;
      }
      if (dist === 1) {
        attackPlayer(enemy);
        continue;
      }
      if (dist > 5) {
        if (random() < 0.5) {
          const mx = randInt(random, -1, 2);
          const my = mx === 0 ? randInt(random, -1, 2) : 0;
          const nx = enemy.x + mx;
          const ny = enemy.y + my;
          if (creatureWalkable(nx, ny) && !enemyAt(nx, ny) && !(nx === player.x && ny === player.y)) {
            enemy.x = nx;
            enemy.y = ny;
          }
        }
        continue;
      }
      // Hunt: close the bigger gap first, never through rock or another creature.
      const steps = Math.abs(dx) >= Math.abs(dy)
        ? [{ x: Math.sign(dx), y: 0 }, { x: 0, y: Math.sign(dy) }]
        : [{ x: 0, y: Math.sign(dy) }, { x: Math.sign(dx), y: 0 }];
      for (const s of steps) {
        const nx = enemy.x + s.x;
        const ny = enemy.y + s.y;
        if (creatureWalkable(nx, ny) && !enemyAt(nx, ny) && !(nx === player.x && ny === player.y)) {
          enemy.x = nx;
          enemy.y = ny;
          break;
        }
      }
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
      log('Picked up the Silver Blade. Your strikes hit harder — and the Beast fears it.');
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

  function attack(enemy) {
    const dmg = playerDamageAgainst(enemy);
    enemy.hp -= dmg;
    let events = EVENT_HIT;
    if (enemy.hp <= 0) {
      enemy.alive = false;
      state.kills += 1;
      events |= EVENT_KILL;
      log(`You strike ${ENEMY_NAME[enemy.kind]} for ${dmg}. It falls.`);
      if (enemy.kind === 'beast') {
        log('The Grey Beast is driven out!');
        events |= finishQuest();
      }
    } else {
      log(`You strike ${ENEMY_NAME[enemy.kind]} for ${dmg}. (${enemy.hp}/${enemy.maxHp})`);
    }
    return events;
  }

  /**
   * One keyboard turn. (dx, dy) is the step, (0, 0) waits. A bump into rock or a locked gate
   * costs no turn. Returns EVENT_* flags.
   */
  function step(dx, dy) {
    if (state.over) return EVENT_NONE;
    if (dx === 0 && dy === 0) {
      state.turns += 1;
      enemiesAct();
      computeVisible();
      return EVENT_MOVE;
    }
    const nx = player.x + dx;
    const ny = player.y + dy;
    const tile = tileAt(nx, ny);
    if (tile === '#' || tile === '^') return EVENT_NONE;
    if (tile === '+') {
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
      const stepped = tileAt(nx, ny);
      if (stepped === '~') log('Cold water tugs at your boots.');
      if (stepped === '*' && !player.cloak) {
        player.hp -= SNOW_DMG;
        log(`The snow bites. (-${SNOW_DMG} HP)`);
        if (player.hp <= 0) {
          player.hp = 0;
          die('frozen in the Snowfield');
          computeVisible();
          return events | EVENT_OVER;
        }
      }
      const item = itemAt(nx, ny);
      if (item !== null) events |= pickUp(item);
    }
    const region = regionAt(player.x, player.y);
    if (region !== state.region) {
      state.region = region;
      if (!state.visited.has(region)) {
        state.visited.add(region);
        log(`Region ${region + 1}/9 — ${regionName(region)}. ${passRegionBlurb(region)}`);
        if (state.passChanged && !state.changedRegions.has(region)) {
          state.changedRegions.add(region);
          log('This ground is changed — rockfall where the trail used to run.');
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
      'Pines crowd the trail; something moves between them.',
      'A worn stone waits beside the path.',
      'A narrow ledge above the stream.',
      'Wind tears across the open saddle.',
      'Snow lies deep. Without a cloak, it bites.',
      'The air tastes of old magic.',
      'Bones line the trail. The pack is near.',
      "The mountain's crown, and the end of the quest.",
    ][region];
  }

  /** Drink a Healing Herb: +8 HP, one turn. False when there is nothing to drink. */
  function drink() {
    if (state.over || player.herbs <= 0 || player.hp >= player.maxHp) return false;
    player.herbs -= 1;
    player.hp = Math.min(player.maxHp, player.hp + HERB_HEAL);
    state.turns += 1;
    log(`You drink a Healing Herb. (+${HERB_HEAL} HP, ${player.hp}/${player.maxHp})`);
    enemiesAct();
    computeVisible();
    return true;
  }

  log(`Seed ${pass.seed}. Quest: ${state.quest.name}.`);
  log('Find the Clue Stone at the Shrine of the Old Road — its words are true.');
  computeVisible();

  return {
    state, step, drink, walkable, tileAt, enemyAt, itemAt, regionAt,
    glyphOf: (kind) => ENEMY_GLYPH[kind],
    nameOf: (kind) => ENEMY_NAME[kind],
  };
}
