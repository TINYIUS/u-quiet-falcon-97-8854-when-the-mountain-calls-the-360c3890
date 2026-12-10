// The seeded mountain pass: nine connected regions, the quest, the true clue, the gear that
// gates the danger, and the creatures that live in it. Generation only — no drawing, no input.
// Tiles are single characters: '#' rock, '.' trail, ',' meadow, '^' pine, '~' stream, '*' snow,
// '+' a gate (open or locked), '?' clue stone, '!' healing herb, '[' warm cloak, '=' iron key,
// ')' silver blade, '*' the Sun Relic (gold, in the quest's own cell), '&' the Cursed Shrine.
import { MAP_H, MAP_W, QUESTS, REGIONS, REGION_H, REGION_W } from './config.js';
import { randInt, randPick } from './rng.js';

export const TILE_WALL = '#';
export const TILE_FLOOR = '.';
export const TILE_MEADOW = ',';
export const TILE_PINE = '^';
export const TILE_STREAM = '~';
export const TILE_SNOW = '*';
export const TILE_GATE = '+';
export const TILE_BOULDER = '#';

export const ITEM_CLUE = 'clue';
export const ITEM_HERB = 'herb';
export const ITEM_CLOAK = 'cloak';
export const ITEM_KEY = 'key';
export const ITEM_BLADE = 'blade';
export const ITEM_RELIC = 'relic';
export const ITEM_SHRINE = 'shrine';

export const ITEM_GLYPH = {
  [ITEM_CLUE]: '?',
  [ITEM_HERB]: '!',
  [ITEM_CLOAK]: '[',
  [ITEM_KEY]: '=',
  [ITEM_BLADE]: ')',
  [ITEM_RELIC]: '*',
  [ITEM_SHRINE]: '&',
};

export const ITEM_NAME = {
  [ITEM_CLUE]: 'Clue Stone',
  [ITEM_HERB]: 'Healing Herb',
  [ITEM_CLOAK]: 'Warm Cloak',
  [ITEM_KEY]: 'Iron Key',
  [ITEM_BLADE]: 'Silver Blade',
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
  for (let tries = 0; tries < 200; tries += 1) {
    const x = randInt(random, b.x0 + pad, b.x1 - pad + 1);
    const y = randInt(random, b.y0 + pad, b.y1 - pad + 1);
    if (tiles[y][x] === TILE_FLOOR) return { x, y };
  }
  return { x: b.x0 + 2, y: b.y0 + 2 };
}

/**
 * Build the pass for `seed`. Returns the tiles, the gates (keyed "x,y"), the items, the
 * enemies, the quest and the true clue — everything the world needs, nothing it draws.
 */
export function generatePass(random, seed) {
  const questKey = randPick(random, ['relic', 'curse', 'beast']);
  const quest = QUESTS[questKey];

  // The bare pass: trail everywhere, rock around the outside.
  const tiles = [];
  for (let y = 0; y < MAP_H; y += 1) {
    const row = [];
    for (let x = 0; x < MAP_W; x += 1) {
      row.push(x === 0 || y === 0 || x === MAP_W - 1 || y === MAP_H - 1 ? TILE_WALL : TILE_FLOOR);
    }
    tiles.push(row);
  }

  // The ridges between regions: a wall along each shared edge, opened by one gate.
  const gates = new Map();
  const gateTiles = [];
  for (let ry = 0; ry < 3; ry += 1) {
    for (let rx = 0; rx < 3; rx += 1) {
      if (rx < 2) {
        const gx = rx * REGION_W + REGION_W - 1;
        for (let y = ry * REGION_H + 1; y < (ry + 1) * REGION_H - 1; y += 1) tiles[y][gx] = TILE_WALL;
        const gy = randInt(random, ry * REGION_H + 2, (ry + 1) * REGION_H - 2);
        tiles[gy][gx] = TILE_GATE;
        gateTiles.push({ x: gx, y: gy });
      }
      if (ry < 2) {
        const gy = ry * REGION_H + REGION_H - 1;
        for (let x = rx * REGION_W + 1; x < (rx + 1) * REGION_W - 1; x += 1) tiles[gy][x] = TILE_WALL;
        const gx = randInt(random, rx * REGION_W + 2, (rx + 1) * REGION_W - 2);
        tiles[gy][gx] = TILE_GATE;
        gateTiles.push({ x: gx, y: gy });
      }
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
  const start = { x: 3, y: 3 };
  reserve(start.x, start.y);

  // Each region's own ground: meadow, pines, a stream, snow, boulders.
  const sprinkle = (r, glyph, chance) => {
    const b = regionBounds(r);
    for (let y = b.y0 + 1; y <= b.y1 - 1; y += 1) {
      for (let x = b.x0 + 1; x <= b.x1 - 1; x += 1) {
        if (tiles[y][x] === TILE_FLOOR && !clear.has(`${x},${y}`) && random() < chance) tiles[y][x] = glyph;
      }
    }
  };
  sprinkle(0, TILE_MEADOW, 0.14);
  sprinkle(1, TILE_PINE, 0.09);
  sprinkle(1, TILE_MEADOW, 0.06);
  sprinkle(2, TILE_MEADOW, 0.07);
  sprinkle(4, TILE_PINE, 0.08);
  sprinkle(5, TILE_SNOW, 0.26);
  sprinkle(6, TILE_PINE, 0.10);
  sprinkle(7, TILE_PINE, 0.08);
  sprinkle(8, TILE_SNOW, 0.12);
  sprinkle(8, TILE_WALL, 0.08);

  // The stream: one winding line of water down through the Goat Track and the Windy Col.
  let sx = randInt(random, 4, 14);
  for (let y = REGION_H + 1; y < REGION_H * 2 - 1; y += 1) {
    if (tiles[y][sx] === TILE_FLOOR && !clear.has(`${sx},${y}`)) tiles[y][sx] = TILE_STREAM;
    sx += randPick(random, [-1, 0, 0, 1]);
    sx = Math.max(2, Math.min(16, sx));
  }

  // Where things lie: the clue stone, the gear, the herbs, the quest's own target.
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
  for (const region of [0, 1, 4, 6, 7, 2]) placeItem(ITEM_HERB, region, 2);
  let questTarget = null;
  if (questKey === 'relic') questTarget = placeItem(ITEM_RELIC, 8, 3);
  else if (questKey === 'curse') questTarget = placeItem(ITEM_SHRINE, 8, 3);

  // The true clue, written from the real quest and the real places: it names the High Peak,
  // the locked gate, the key in the Snowfield and the cloak on the Goat Track.
  const clueText = `TRUE CLUE: ${quest.targetName} waits on the HIGH PEAK (region 9). Its gates are locked — the Iron Key lies in the SNOWFIELD (region 6), and the snow bites without a Warm Cloak, hung on the GOAT TRACK (region 4).`;

  // The creatures: wolves hunt the middle regions, crows drift the low ones, trolls guard the
  // den and the peak — and the Grey Beast itself, when the seed sets that quest.
  const enemies = [];
  const placeEnemy = (kind, region, hp, atk, dmg) => {
    const at = openTile(random, tiles, region, 2);
    if (Math.abs(at.x - start.x) + Math.abs(at.y - start.y) < 5) return null;
    const enemy = { kind, x: at.x, y: at.y, hp, maxHp: hp, atk, dmg, alive: true };
    enemies.push(enemy);
    return enemy;
  };
  for (const region of [1, 3, 4, 6, 7]) { placeEnemy('wolf', region, 4, 2, 2); placeEnemy('wolf', region, 4, 2, 2); }
  placeEnemy('wolf', 2, 4, 2, 2);
  placeEnemy('wolf', 5, 4, 2, 2);
  for (const region of [0, 2, 5]) { placeEnemy('crow', region, 3, 1, 1); placeEnemy('crow', region, 3, 1, 1); }
  placeEnemy('troll', 7, 14, 4, 4);
  placeEnemy('troll', 8, 14, 4, 4);
  let beast = null;
  if (questKey === 'beast') {
    beast = placeEnemy('beast', 8, 18, 4, 4);
  }

  return {
    seed, tiles, gates, items, enemies, quest, questKey, questTarget, beast,
    clueStone, cloak, key, blade, start, clueText,
    regionName: (r) => REGIONS[r].name,
  };
}
