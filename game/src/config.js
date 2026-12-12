// Every tuning number, name and colour in one place. The playfield is a fixed 1280x720 logical
// area; the renderer scales it to the window, so no rule below depends on the screen size.
export const FIELD = { width: 1280, height: 720 };

// The pass: 57 wide, 36 tall, cut into nine regions of 19x12 in a 3x3 grid. Region r sits at
// column (r % 3) and row ((r / 3) | 0); its right column and bottom row are the ridge that
// separates it from its neighbour, opened by gates on each shared edge.
export const MAP_W = 57;
export const MAP_H = 36;
export const REGION_W = 19;
export const REGION_H = 12;
export const CELL = 16;
export const MAP_X = 8;
export const MAP_Y = 46;
export const SIDE_X = 936;
export const SIDE_W = 336;
export const LOG_Y = 656;

export const LIGHT_R = 11; // full daylight around the adventurer; the rest of the pass is dimmer
export const LIGHT_R_DUSK = 7; // after the pass changes, night falls and the glow shrinks

export const PLAYER_HP = 26;
export const PLAYER_DMG = 4;
export const BLADE_DMG = 7;
export const BEAST_BLADE_DMG = 9;
export const BEAST_BARE_DMG = 2;
export const COUNTER_BONUS = 3; // extra damage on the strike after bracing
export const HERB_HEAL = 10;
export const HERB_START = 2;
export const SNOW_DMG = 1;
export const STONE_DMG = 3;
export const STONE_RANGE = 5;
export const STONE_START = 2;
export const SHOVE_SLAM_DMG = 3; // shoving a foe into rock or pine
export const SHOVE_STREAM_DMG = 2; // shoving a foe into the stream, which also stuns it
export const ROPE_USES = 2;
export const WAYSTONE_HEAL = 8;

export const WOLF_HP = 6;
export const WOLF_DMG = 2;
export const FLANK_BONUS = 1; // per extra wolf beside you, capped at +2
export const CROW_HP = 3;
export const CROW_DMG = 1;
export const TROLL_HP = 14;
export const TROLL_DMG = 4;
export const BEAST_HP = 18;
export const BEAST_DMG = 4;
export const BEAST_CHARGE_DMG = 6;
export const HUNT_R = 6;

export const REGIONS = [
  { name: 'Greenfoot Vale', short: 'GREENFOOT VALE', blurb: 'The climb begins among old stone walls and meadow flowers.' },
  { name: 'Pinewood Rise', short: 'PINEWOOD RISE', blurb: 'Pines crowd the trail; crows watch from the branches.' },
  { name: 'Shrine of the Old Road', short: 'OLD ROAD SHRINE', blurb: 'A worn clue stone waits beside the path. Its words are true.' },
  { name: 'Goat Track', short: 'GOAT TRACK', blurb: 'A narrow ledge above the stream. Wolves slip on wet stone.' },
  { name: 'The Windy Col', short: 'THE WINDY COL', blurb: 'Wind tears across the open saddle; the pack hunts here.' },
  { name: 'The Snowfield', short: 'THE SNOWFIELD', blurb: 'Snow lies deep. Without a cloak it bites; beasts flounder in it.' },
  { name: 'The Cursed Hollow', short: 'CURSED HOLLOW', blurb: 'The air tastes of old magic. A waystone hums faintly.' },
  { name: 'The Wolf Den', short: 'THE WOLF DEN', blurb: 'Bones line the trail. The pack is near, and something silver glints.' },
  { name: 'The High Peak', short: 'THE HIGH PEAK', blurb: "The mountain's crown, and the end of the quest." },
];

// A wash of colour per region, so the nine regions read at a glance even shrunk: green low
// country rising through pine-dark and scree-grey to snow-white and the cursed violet hollow.
export const REGION_TINT = [
  '#16241a', '#12211c', '#1c2118',
  '#1a2027', '#1d222b', '#232c3d',
  '#211a2e', '#241d18', '#2a3040',
];
export const REGION_TINT_DUSK = [
  '#101a20', '#0e1a1e', '#141a1c',
  '#141c26', '#161e2a', '#1b2436',
  '#1a1626', '#1c1714', '#222a3c',
];

export const QUESTS = {
  relic: {
    key: 'relic',
    name: 'Recover the Sun Relic',
    targetGlyph: '*',
    targetName: 'the Sun Relic',
    goal: 'Take the Sun Relic from the High Peak and bring it home to Greenfoot Vale.',
    done: 'The Sun Relic is yours — its warmth cuts the cold. Now get down the mountain alive.',
    win: 'QUEST COMPLETE — the Sun Relic hangs in Greenfoot Vale again, and you came down alive.',
  },
  curse: {
    key: 'curse',
    name: 'Break the Mountain Curse',
    targetGlyph: '&',
    targetName: 'the Cursed Shrine',
    goal: 'Break the Cursed Shrine on the High Peak, then come home to Greenfoot Vale.',
    done: 'The shrine cracks. The curse lifts like morning fog. Now get down the mountain alive.',
    win: 'QUEST COMPLETE — the curse is broken, the hollow is quiet, and you came down alive.',
  },
  beast: {
    key: 'beast',
    name: 'Drive Out the Grey Beast',
    targetGlyph: 'B',
    targetName: 'the Grey Beast',
    goal: 'Slay the Grey Beast on the High Peak, then come home to Greenfoot Vale.',
    done: 'The Grey Beast falls. The pass is safe — for now. Now get down the mountain alive.',
    win: 'QUEST COMPLETE — the Grey Beast is driven out, and you came down alive.',
  },
};

export const PALETTE = {
  backdrop: '#0d1220',
  panel: '#182136',
  panelLine: '#33456b',
  text: '#f0ead8',
  muted: '#a8b2c4',
  dim: '#6b7688',
  gold: '#ffd75e',
  player: '#ffe27a',
  wall: '#aab4c8',
  wallFace: '#39445c',
  floor: '#8d99ae',
  meadow: '#7fc98b',
  flower: '#f2a7c3',
  pine: '#3fae72',
  stream: '#57b6e8',
  streamDeep: '#2e7fb8',
  snow: '#eef4fc',
  scree: '#b0a08c',
  rubble: '#e08a4c',
  gate: '#e09a52',
  gateLocked: '#ff6b5e',
  herb: '#ff7a6e',
  gear: '#8fdcff',
  clue: '#8fdcff',
  relic: '#ffd75e',
  shrine: '#d8a7ff',
  waystone: '#9fe8c9',
  cairn: '#ffd75e',
  wolf: '#e0a05e',
  crow: '#d8d2c2',
  troll: '#c49a6c',
  beast: '#ff6b5e',
  blood: '#ff6b5e',
  banner: '#ffd75e',
  foeFrame: '#ff6b5e',
  lureFrame: '#57b6e8',
  hpGood: '#5fd68a',
  hpLow: '#ff6b5e',
};

export const FONT = '"DejaVu Sans Mono", "Courier New", monospace';
