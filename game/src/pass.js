// The seeded mountain pass: nine connected regions, the quest, the true clue, the gear that
// gates the danger, the optional gear that rewards a detour, and the creatures that live in
// it. Generation only — no drawing, no input.
// Tiles are single characters: '#' rock, '.' trail, ',' meadow, '"' flowers, '^' pine,
// '~' stream, '*' snow, ':' scree, '+' a gate (open or locked), 'X' rubble (the return
// journey's rockfall, placed by the world when the pass changes).
// Things on the ground: '?' clue stone, '!' healing herb, '[' warm cloak, '=' iron key,
// ')' silver blade, '%' rope, 'o' a pile of throwing stones, 'Y' waystone, '$' treasure
// cairn, '*' the Sun Relic (gold, in the quest's own cell), '&' the Cursed Shrine.
import { MAP_H, MAP_W, QUESTS, REGIONS, REGION_H, REGION_W } from './config.js';
import { randInt, randPick } from './rng.js';

export const TILE_WALL = '#';
export const TILE_FLOOR = '.';
export const TILE_MEADOW = ',';
export const TILE_FLOWER = '"';
export const TILE_PINE = '^';
export const TILE_STREAM = '~';
export const TILE_SNOW = '*';
export const TILE_SCREE = ':';
export const TILE_GATE = '+';
export const TILE_RUBBLE = 'X';

export const ITEM_CLUE = 'clue';
export const ITEM_HERB = 'herb';
export const ITEM_CLOAK = 'cloak';
export const ITEM_KEY = 'key';
export const ITEM_BLADE = 'blade';
export const ITEM_ROPE = 'rope';
export const ITEM_STONES = 'stones';
export const ITEM_WAYSTONE = 'waystone';
export const ITEM_CAIRN = 'cairn';
export const ITEM_RELIC = 'relic';
export const ITEM_SHRINE = 'shrine';

export const ITEM_GLYPH = {
  [ITEM_CLUE]: '?',
  [ITEM_HERB]: '!',
  [ITEM_CLOAK]: '[',
  [ITEM_KEY]: '=',
  [ITEM_BLADE]: ')',
  [ITEM_ROPE]: '%',
  [ITEM_STONES]: 'o',
  [ITEM_WAYSTONE]: 'Y',
  [ITEM_CAIRN]: '$',
  [ITEM_RELIC]: '*',
  [ITEM_SHRINE]: '&',
};

export const ITEM_NAME = {
  [ITEM_CLUE]: 'Clue Stone',
  [ITEM_HERB]: 'Healing Herb',
  [ITEM_CLOAK]: 'Warm Cloak',
  [ITEM_KEY]: 'Iron Key',
  [ITEM_BLADE]: 'Silver Blade',
  [ITEM_ROPE]: 'Rope',
  [ITEM_STONES]: 'Throwing Stones',
  [ITEM_WAYSTONE]: 'Waystone',
  [ITEM_CAIRN]: 'Treasure Cairn',
  [ITEM_RELIC]: 'Sun Relic',
  [ITEM_SHRINE]: 'Cursed Shrine',
};

/** Region number (0-8) of a tile, 1-based in what the player reads. */
export function regionAt(x, y) {
  return Math.min(2, Math.floor(y / REGION_H)) * 3 + Math.min(2, Math.floor(x / REGION_W));
}

function regionBounds(r) {
  const rx = r % 3;
  const ry = Math.floor(r / 3);
  return {
    x0: rx * REGION_W,
    y0: ry * REGION_H,
    x1: rx * REGION_W + REGION_W - 1,
    y1: ry * REGION_H + REGION_H - 1,
  };
}

/** A walkable floor tile inside region `r`, at least `pad` tiles from its ridges. */
function openTile(random, tiles, r, pad) {
  const b = regionBounds(r);
  for (let tries = 0; tries < 300; tries += 1) {
    const x = randInt(random, b.x0 + pad, b.x1 - pad + 1);
    const y = randInt(random, b.y0 + pad, b.y1 - pad + 1);
    if (tiles[y][x] === TILE_FLOOR) return { x, y };
  }
  return { x: b.x0 + 2, y: b.y0 + 2 };
}

/** Tiles that stop a walker: rock, pine, rubble. Everything else can be stood on. */
export function isBlocker(tile) {
  return tile === TILE_WALL || tile === TILE_PINE || tile === TILE_RUBBLE;
}

/**
 * Build the pass for `seed`. Returns the tiles, the gates (keyed "x,y"), the items, the
 * enemies, the quest and the true clue — everything the world needs, nothing it draws.
 * Decoration is retried until a flood fill proves the clue, the gear and the quest's target
 * all reachable, so no seed can wall the player out of the game.
 */
export function generatePass(random, seed) {
  const questKey = randPick(random, ['relic', 'curse', 'beast']);
  const quest = QUESTS[questKey];
  const start = { x: 3, y: 3 };

  for (let attempt = 0; attempt < 60; attempt += 1) {
    const built = buildOnce(random, seed, quest, questKey, start);
    if (built !== null) return built;
  }
  // The retry loop is seeded, so this is unreachable in practice; build bare rather than fail.
  return buildOnce(random, seed, quest, questKey, start, true);
}

function buildOnce(random, seed, quest, questKey, start, bare) {
  // The bare pass: trail everywhere, rock around the outside.
  const tiles = [];
  for (let y = 0; y < MAP_H; y += 1) {
    const row = [];
    for (let x = 0; x < MAP_W; x += 1) {
      row.push(x === 0 || y === 0 || x === MAP_W - 1 || y === MAP_H - 1 ? TILE_WALL : TILE_FLOOR);
    }
    tiles.push(row);
  }

  // The ridges between regions: a wall along each shared edge, opened by one gate per
  // region pair. Walls run the full height and width first, so no corner leaks; gates
  // sit inside their pair's span, never on an intersection.
  const gates = new Map();
  const gateTiles = [];
  for (let rx = 0; rx < 2; rx += 1) {
    const gx = (rx + 1) * REGION_W - 1;
    for (let y = 1; y < MAP_H - 1; y += 1) tiles[y][gx] = TILE_WALL;
  }
  for (let ry = 0; ry < 2; ry += 1) {
    const gy = (ry + 1) * REGION_H - 1;
    for (let x = 1; x < MAP_W - 1; x += 1) tiles[gy][x] = TILE_WALL;
  }
  for (let ry = 0; ry < 3; ry += 1) {
    for (let rx = 0; rx < 2; rx += 1) {
      const gx = (rx + 1) * REGION_W - 1;
      const gy = randInt(random, ry * REGION_H + 2, ry * REGION_H + REGION_H - 2);
      tiles[gy][gx] = TILE_GATE;
      gateTiles.push({ x: gx, y: gy });
    }
  }
  for (let ry = 0; ry < 2; ry += 1) {
    for (let rx = 0; rx < 3; rx += 1) {
      const gy = (ry + 1) * REGION_H - 1;
      const gx = randInt(random, rx * REGION_W + 2, rx * REGION_W + REGION_W - 2);
      tiles[gy][gx] = TILE_GATE;
      gateTiles.push({ x: gx, y: gy });
    }
  }
  // Both gates into the High Peak (region 9) are locked: the Iron Key opens them. A gate is
  // locked when either region it joins is region 9.
  for (const g of gateTiles) {
    const horizontal = g.x % REGION_W === REGION_W - 1;
    const a = horizontal ? regionAt(g.x - 1, g.y) : regionAt(g.x, g.y - 1);
    const b = horizontal ? regionAt(g.x + 1, g.y) : regionAt(g.x, g.y + 1);
    gates.set(`${g.x},${g.y}`, { x: g.x, y: g.y, locked: a === 8 || b === 8 });
  }

  // Keep the ground around every gate and the start clear of decoration.
  const clear = new Set();
  const reserve = (x, y) => {
    for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) clear.add(`${x + dx},${y + dy}`);
  };
  for (const g of gateTiles) reserve(g.x, g.y);
  reserve(start.x, start.y);

  if (!bare) decorate(random, tiles, clear);

  // Where things lie: the clue stone, the gear that gates the way, the optional gear that
  // rewards a detour, the herbs, the quest's own target.
  const items = [];
  const placeItem = (kind, region, pad) => {
    const at = openTile(random, tiles, region, pad);
    const item = { kind, x: at.x, y: at.y, glyph: ITEM_GLYPH[kind], name: ITEM_NAME[kind] };
    items.push(item);
    reserve(at.x, at.y);
    return item;
  };
  const clueStone = placeItem(ITEM_CLUE, 2, 2);
  const cloak = placeItem(ITEM_CLOAK, 3, 2);
  const key = placeItem(ITEM_KEY, 5, 2);
  const blade = placeItem(ITEM_BLADE, 7, 2);
  const rope = placeItem(ITEM_ROPE, 1, 2);
  placeItem(ITEM_WAYSTONE, 4, 2);
  placeItem(ITEM_WAYSTONE, 6, 2);
  placeItem(ITEM_CAIRN, 1, 2);
  placeItem(ITEM_CAIRN, 5, 2);
  for (const region of [3, 4, 7]) placeItem(ITEM_STONES, region, 2);
  for (const region of [0, 1, 4, 6, 7, 2]) placeItem(ITEM_HERB, region, 2);
  let questTarget = null;
  if (questKey === 'relic') questTarget = placeItem(ITEM_RELIC, 8, 3);
  else if (questKey === 'curse') questTarget = placeItem(ITEM_SHRINE, 8, 3);

  // The true clue, written from the real quest and the real places: it names the High Peak,
  // the locked gate, the key in the Snowfield and the cloak on the Goat Track.
  const clueText = `TRUE CLUE: ${quest.targetName} waits on the HIGH PEAK (region 9). Its gates are locked — the Iron Key lies in the SNOWFIELD (region 6), and the snow bites without a Warm Cloak, hung on the GOAT TRACK (region 4).`;

  // The creatures: wolves hunt in packs on the col and in the den, pairs on the ledges,
  // singles low down; crows drift the low country and steal; trolls guard the den and the
  // peak — and the Grey Beast itself, when the seed sets that quest.
  const enemies = [];
  const placeEnemy = (kind, region, near) => {
    let at = null;
    for (let tries = 0; tries < 60; tries += 1) {
      const cand = near
        ? { x: near.x + randInt(random, -2, 3), y: near.y + randInt(random, -2, 3) }
        : openTile(random, tiles, region, 2);
      if (cand.x < 1 || cand.y < 1 || cand.x >= MAP_W - 1 || cand.y >= MAP_H - 1) continue;
      if (tiles[cand.y][cand.x] !== TILE_FLOOR) continue;
      if (regionAt(cand.x, cand.y) !== region) continue;
      if (Math.abs(cand.x - start.x) + Math.abs(cand.y - start.y) < 6) continue;
      if (enemies.some((e) => e.x === cand.x && e.y === cand.y)) continue;
      at = cand;
      break;
    }
    if (at === null) return null;
    const enemy = { kind, x: at.x, y: at.y, alive: true };
    enemies.push(enemy);
    return enemy;
  };
  const pack = (region, size) => {
    const first = placeEnemy('wolf', region, null);
    if (first === null) return;
    for (let i = 1; i < size; i += 1) placeEnemy('wolf', region, first);
  };
  pack(4, 3);
  pack(7, 3);
  pack(3, 2);
  pack(6, 2);
  placeEnemy('wolf', 1, null);
  placeEnemy('wolf', 2, null);
  placeEnemy('wolf', 5, null);
  for (const region of [0, 1, 2, 5]) placeEnemy('crow', region, null);
  placeEnemy('crow', 4, null);
  placeEnemy('troll', 7, null);
  placeEnemy('troll', 8, null);
  let beast = null;
  if (questKey === 'beast') beast = placeEnemy('beast', 8, null);

  const pass = {
    seed, tiles, gates, items, enemies, quest, questKey, questTarget, beast,
    clueStone, cloak, key, blade, rope, start, clueText,
    regionName: (r) => REGIONS[r].name,
  };
  if (!bare && !reachable(pass)) return null;
  return pass;
}

/** Each region's own ground: meadow and flowers low down, pine forest, scree, snow, the
 * stream down the Goat Track, boulder clusters that make chokepoints to fight in. */
function decorate(random, tiles, clear) {
  const sprinkle = (r, glyph, chance) => {
    const b = regionBounds(r);
    for (let y = b.y0 + 1; y <= b.y1 - 1; y += 1) {
      for (let x = b.x0 + 1; x <= b.x1 - 1; x += 1) {
        if (tiles[y][x] === TILE_FLOOR && !clear.has(`${x},${y}`) && random() < chance) tiles[y][x] = glyph;
      }
    }
  };
  // Low country: meadow, flowers, the first pines.
  sprinkle(0, TILE_MEADOW, 0.30);
  sprinkle(0, TILE_FLOWER, 0.08);
  sprinkle(0, TILE_PINE, 0.03);
  sprinkle(1, TILE_PINE, 0.16);
  sprinkle(1, TILE_MEADOW, 0.14);
  sprinkle(2, TILE_MEADOW, 0.20);
  sprinkle(2, TILE_FLOWER, 0.06);
  sprinkle(2, TILE_PINE, 0.05);
  // The ledges and the col: scree, scattered pines, boulders.
  sprinkle(3, TILE_SCREE, 0.18);
  sprinkle(3, TILE_PINE, 0.05);
  sprinkle(4, TILE_SCREE, 0.14);
  sprinkle(4, TILE_PINE, 0.09);
  sprinkle(4, TILE_MEADOW, 0.06);
  // The snowfield and the peak: deep snow, rock.
  sprinkle(5, TILE_SNOW, 0.42);
  sprinkle(5, TILE_PINE, 0.04);
  sprinkle(8, TILE_SNOW, 0.26);
  sprinkle(8, TILE_SCREE, 0.16);
  // The hollow and the den: dark pines, scree, bones would be here if bones were tiles.
  sprinkle(6, TILE_PINE, 0.15);
  sprinkle(6, TILE_MEADOW, 0.10);
  sprinkle(7, TILE_PINE, 0.12);
  sprinkle(7, TILE_SCREE, 0.12);

  // Boulder clusters: two to four rocks together, the chokepoints a pack cannot flank.
  const boulders = (r, clusters) => {
    const b = regionBounds(r);
    for (let c = 0; c < clusters; c += 1) {
      let x = randInt(random, b.x0 + 2, b.x1 - 2);
      let y = randInt(random, b.y0 + 2, b.y1 - 2);
      const size = randInt(random, 2, 5);
      for (let i = 0; i < size; i += 1) {
        if (tiles[y][x] === TILE_FLOOR && !clear.has(`${x},${y}`)) tiles[y][x] = TILE_WALL;
        x += randPick(random, [-1, 0, 1]);
        y += randPick(random, [-1, 0, 1]);
        x = Math.max(b.x0 + 1, Math.min(b.x1 - 1, x));
        y = Math.max(b.y0 + 1, Math.min(b.y1 - 1, y));
      }
    }
  };
  boulders(3, 2);
  boulders(4, 3);
  boulders(6, 2);
  boulders(7, 3);
  boulders(8, 3);

  // The stream: meltwater off the snowfield, winding down the Goat Track. Wolves slip in
  // it; a shove into it stuns. It is the ledge's whole tactical argument.
  let sx = randInt(random, 5, 14);
  for (let y = REGION_H + 1; y < REGION_H * 2 - 1; y += 1) {
    if (tiles[y][sx] === TILE_FLOOR && !clear.has(`${sx},${y}`)) tiles[y][sx] = TILE_STREAM;
    if (random() < 0.35) {
      const bx = sx + randPick(random, [-1, 1]);
      if (tiles[y][bx] === TILE_FLOOR && !clear.has(`${bx},${y}`)) tiles[y][bx] = TILE_STREAM;
    }
    sx += randPick(random, [-1, 0, 0, 1]);
    sx = Math.max(2, Math.min(16, sx));
  }
  // A second, shorter run across the Windy Col, so the pack there has water to fear too.
  let cx = REGION_W + randInt(random, 3, 8);
  for (let y = REGION_H + 1; y < REGION_H * 2 - 1; y += 1) {
    if (tiles[y][cx] === TILE_FLOOR && !clear.has(`${cx},${y}`)) tiles[y][cx] = TILE_STREAM;
    cx += randPick(random, [-1, 0, 1]);
    cx = Math.max(REGION_W + 2, Math.min(REGION_W * 2 - 3, cx));
  }
}

/** Flood fill from the start: clue, cloak, key and blade reachable bare-handed; the quest's
 * target reachable with the key. Pines and rock block; snow and stream do not. */
function reachable(pass) {
  const flood = (hasKey) => {
    const seen = new Set([`${pass.start.x},${pass.start.y}`]);
    const queue = [pass.start];
    while (queue.length > 0) {
      const { x, y } = queue.pop();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= MAP_W || ny >= MAP_H) continue;
        const k = `${nx},${ny}`;
        if (seen.has(k)) continue;
        const tile = pass.tiles[ny][nx];
        if (isBlocker(tile)) continue;
        if (tile === TILE_GATE) {
          const gate = pass.gates.get(k);
          if (gate !== undefined && gate.locked && !hasKey) continue;
        }
        seen.add(k);
        queue.push({ x: nx, y: ny });
      }
    }
    return seen;
  };
  const bare = flood(false);
  for (const item of [pass.clueStone, pass.cloak, pass.key, pass.blade, pass.rope]) {
    if (!bare.has(`${item.x},${item.y}`)) return false;
  }
  if (pass.questTarget !== null) {
    if (!flood(true).has(`${pass.questTarget.x},${pass.questTarget.y}`)) return false;
  }
  if (pass.beast !== null) {
    // The Beast must be reachable on the peak, and the peak must be enterable with the key.
    const withKey = flood(true);
    let peakSeen = false;
    for (const k of withKey) {
      const [x, y] = k.split(',').map(Number);
      if (regionAt(x, y) === 8) { peakSeen = true; break; }
    }
    if (!peakSeen) return false;
  }
  return true;
}
