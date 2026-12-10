// Every tuning number, name and colour in one place. The playfield is a fixed 1280x720 logical
// area; the renderer scales it to the window, so no rule below depends on the screen size.
export const FIELD = { width: 1280, height: 720 };

// The pass: 57 wide, 36 tall, cut into nine regions of 19x12 in a 3x3 grid. Region r sits at
// column (r % 3) and row ((r / 3) | 0); its right column and bottom row are the ridge that
// separates it from its neighbour, opened by one gate per shared edge.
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

export const VIEW_R = 10;
export const VIEW_R_CHANGED = 7;

export const PLAYER_HP = 26;
export const PLAYER_DMG = 4;
export const BLADE_DMG = 7;
export const BEAST_BLADE_DMG = 9;
export const BEAST_BARE_DMG = 2;
export const HERB_HEAL = 10;
export const HERB_START = 2;
export const SNOW_DMG = 1;

export const REGIONS = [
  { name: 'Greenfoot Vale', blurb: 'The climb begins among old stone walls.' },
  { name: 'Pinewood Rise', blurb: 'Pines crowd the trail; something moves between them.' },
  { name: 'Shrine of the Old Road', blurb: 'A worn stone waits beside the path.' },
  { name: 'Goat Track', blurb: 'A narrow ledge above the stream.' },
  { name: 'The Windy Col', blurb: 'Wind tears across the open saddle.' },
  { name: 'The Snowfield', blurb: 'Snow lies deep. Without a cloak, it bites.' },
  { name: 'The Cursed Hollow', blurb: 'The air tastes of old magic.' },
  { name: 'The Wolf Den', blurb: 'Bones line the trail. The pack is near.' },
  { name: 'The High Peak', blurb: "The mountain's crown, and the end of the quest." },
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
  backdrop: '#10151f',
  panel: '#1a2233',
  panelLine: '#2c3a52',
  text: '#e8e4d8',
  muted: '#9aa3b2',
  dim: '#5b6472',
  gold: '#ffd75e',
  player: '#ffd75e',
  wall: '#8a93a6',
  floor: '#9aa3b2',
  meadow: '#6fae7e',
  pine: '#4caf7d',
  stream: '#4fa3d1',
  snow: '#dfe9f5',
  gate: '#d18a4f',
  gateLocked: '#e5534b',
  herb: '#e5534b',
  gear: '#7dd3fc',
  clue: '#7dd3fc',
  relic: '#ffd75e',
  shrine: '#c792ea',
  wolf: '#c98a5a',
  crow: '#b8b0a0',
  troll: '#a9805e',
  beast: '#e5534b',
  blood: '#e5534b',
  banner: '#ffd75e',
};

export const FONT = '"DejaVu Sans Mono", "Courier New", monospace';
