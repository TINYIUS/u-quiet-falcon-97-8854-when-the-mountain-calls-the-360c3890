// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred. The map is ASCII in a monospace font;
// the sidebar names the seed, the region, the quest, the clue and the gear; the bottom bar
// carries the log, the controls and the credits line.
import {
  CELL, FIELD, FONT, LOG_Y, MAP_H, MAP_W, MAP_X, MAP_Y, PALETTE, SIDE_W, SIDE_X,
} from './config.js';
import { ITEM_BLADE, ITEM_CLOAK, ITEM_CLUE, ITEM_HERB, ITEM_KEY, ITEM_RELIC, ITEM_SHRINE } from './pass.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const TILE_COLOR = {
  '#': PALETTE.wall,
  '.': PALETTE.floor,
  ',': PALETTE.meadow,
  '^': PALETTE.pine,
  '~': PALETTE.stream,
  '*': PALETTE.snow,
  '+': PALETTE.gate,
};
const ITEM_COLOR = {
  [ITEM_CLUE]: PALETTE.clue,
  [ITEM_HERB]: PALETTE.herb,
  [ITEM_CLOAK]: PALETTE.gear,
  [ITEM_KEY]: PALETTE.gear,
  [ITEM_BLADE]: PALETTE.gear,
  [ITEM_RELIC]: PALETTE.relic,
  [ITEM_SHRINE]: PALETTE.shrine,
};
const ENEMY_COLOR = { wolf: PALETTE.wolf, crow: PALETTE.crow, troll: PALETTE.troll, beast: PALETTE.beast };
const ENEMY_GLYPH = { wolf: 'w', crow: 'v', troll: 'T', beast: 'B' };

function wrap(text, maxChars) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    if (line.length > 0 && line.length + 1 + word.length > maxChars) {
      lines.push(line);
      line = word;
    } else {
      line = line.length > 0 ? `${line} ${word}` : word;
    }
  }
  if (line.length > 0) lines.push(line);
  return lines;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const fonts = new Map();

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function font(size, bold) {
    const key = `${size}${bold ? 'b' : ''}`;
    if (!fonts.has(key)) fonts.set(key, `${bold ? 'bold ' : ''}${size}px ${FONT}`);
    return fonts.get(key);
  }

  function text(value, x, y, size, color, align, bold) {
    context.font = font(size, bold);
    context.fillStyle = color;
    context.textAlign = align ?? 'left';
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function panel(x, y, w, h) {
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, w, h);
    context.strokeStyle = PALETTE.panelLine;
    context.lineWidth = 1;
    context.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  }

  function section(x, y, w, title, lines, accent) {
    text(title, x + 10, y + 18, 13, accent ?? PALETTE.gold, 'left', true);
    let cy = y + 38;
    for (const line of lines) {
      text(line, x + 10, cy, 14, PALETTE.text, 'left');
      cy += 19;
    }
    return cy + 6;
  }

  function drawTopBar(state) {
    text('WHEN THE MOUNTAIN CALLS', 8, 30, 22, PALETTE.text, 'left', true);
    text(`SEED ${state.seed}`, 560, 28, 16, PALETTE.muted, 'left');
    text(`TURN ${state.turns}`, 700, 28, 16, PALETTE.muted, 'left');
    if (state.passChanged) {
      text('THE PASS HAS CHANGED', 860, 28, 16, PALETTE.banner, 'left', true);
    } else {
      text('THE PASS IS UNCHANGED', 860, 28, 16, PALETTE.muted, 'left');
    }
  }

  function drawMap(state) {
    context.fillStyle = '#0b101c';
    context.fillRect(MAP_X, MAP_Y, MAP_W * CELL, MAP_H * CELL);
    const visible = state.visible;
    const explored = state.explored;
    for (let y = 0; y < MAP_H; y += 1) {
      for (let x = 0; x < MAP_W; x += 1) {
        const k = `${x},${y}`;
        if (!explored.has(k)) continue;
        const seen = visible.has(k);
        const glyph = state.tiles[y][x];
        context.globalAlpha = seen ? 1 : 0.38;
        let color = TILE_COLOR[glyph] ?? PALETTE.floor;
        if (glyph === '+') {
          const gate = state.gates.get(k);
          color = gate !== undefined && gate.locked ? PALETTE.gateLocked : PALETTE.gate;
        }
        text(glyph, MAP_X + x * CELL + CELL / 2, MAP_Y + y * CELL + 13, 15, color, 'center');
      }
    }
    // What lies on the ground: only where the eye reaches.
    for (const item of state.items) {
      if (item.taken) continue;
      const k = `${item.x},${item.y}`;
      if (!visible.has(k)) continue;
      context.globalAlpha = 1;
      text(item.glyph, MAP_X + item.x * CELL + CELL / 2, MAP_Y + item.y * CELL + 13, 15, ITEM_COLOR[item.kind], 'center', true);
    }
    for (const enemy of state.enemies) {
      if (!enemy.alive) continue;
      const k = `${enemy.x},${enemy.y}`;
      if (!visible.has(k)) continue;
      context.globalAlpha = 1;
      text(ENEMY_GLYPH[enemy.kind], MAP_X + enemy.x * CELL + CELL / 2, MAP_Y + enemy.y * CELL + 13, 15, ENEMY_COLOR[enemy.kind], 'center', true);
    }
    // The adventurer.
    context.globalAlpha = 1;
    const p = state.player;
    text('@', MAP_X + p.x * CELL + CELL / 2, MAP_Y + p.y * CELL + 13, 15, PALETTE.player, 'center', true);
    context.globalAlpha = 1;
    // Region numbers along the ridges, faint, so the nine regions read at a glance.
    for (let r = 0; r < 9; r += 1) {
      const rx = r % 3;
      const ry = Math.floor(r / 3);
      text(String(r + 1), MAP_X + (rx * 19 + 1) * CELL, MAP_Y + (ry * 12 + 1) * CELL + 2, 11, PALETTE.dim, 'left');
    }
  }

  function tacticsLines(state) {
    const p = state.player;
    // An ordinary encounter with a real choice: name the foe beside you and the trade.
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const foe = state.enemies.find((e) => e.alive && e.x === p.x + dx && e.y === p.y + dy);
      if (foe !== undefined) {
        const dmg = foe.kind === 'beast' ? (p.blade ? 9 : 2) : (p.blade ? 7 : 4);
        const lines = [
          `A ${foe.kind} stands beside you!`,
          `FIGHT: bump it — you hit ${dmg}, it hits`,
          `back ${foe.dmg} if it lives.`,
        ];
        if (foe.kind === 'wolf') {
          lines.push('LURE: step onto the stream —');
          lines.push('wolves slip there and lose a turn.');
        } else {
          lines.push('WAIT: step back — it may wander off,');
          lines.push('or drink a herb (P) before you strike.');
        }
        return lines;
      }
    }
    if (state.questDone) {
      return ['Quest done. Head home to Greenfoot', 'Vale (region 1) — but the pass has', 'changed: rockfall, new wolves, fog.'];
    }
    if (!state.clueFound) {
      return ['Seek the Clue Stone in region 3,', 'the Shrine of the Old Road. Its', 'words are TRUE — trust them.'];
    }
    if (!p.cloak) return ['Follow the clue: find the Warm Cloak', 'on the Goat Track (region 4) before', 'the Snowfield (region 6).'];
    if (!p.key) return ['The cloak is yours. Now the Iron Key', 'in the Snowfield (region 6) opens', 'the locked gates of the High Peak.'];
    if (state.questKey === 'beast' && !p.blade) return ['The gates are open. The Silver Blade', 'in the Wolf Den (region 8) is what', 'the Grey Beast fears — fetch it first.'];
    return ['The way is open. Cross to the High', 'Peak (region 9), settle the quest,', 'then come home to region 1.'];
  }

  function drawSidebar(state) {
    const x = SIDE_X;
    const w = SIDE_W;
    let y = MAP_Y;
    // Seed and region.
    panel(x, y, w, 52);
    text(`SEED ${state.seed}`, x + 10, y + 21, 15, PALETTE.text, 'left', true);
    text(`REGION ${state.region + 1}/9`, x + 130, y + 21, 15, PALETTE.gold, 'left', true);
    text(`TURN ${state.turns}`, x + 250, y + 21, 15, PALETTE.muted, 'left');
    y += 62;
    // Quest.
    const questLines = wrap(state.quest.goal, 38);
    const questH = 34 + questLines.length * 19 + 10;
    panel(x, y, w, questH);
    y = section(x, y, w, `QUEST — ${state.quest.name.toUpperCase()}`, questLines);
    y += 8;
    // Clue.
    const clueLines = state.clueFound ? wrap(state.clueText, 38) : ['Not yet found. Seek the Clue Stone', 'in region 3 — the Shrine of the', 'Old Road. Its words are TRUE.'];
    const clueH = 34 + clueLines.length * 19 + 10;
    panel(x, y, w, clueH);
    y = section(x, y, w, 'CLUE', clueLines, state.clueFound ? PALETTE.clue : PALETTE.muted);
    y += 8;
    // Gear and health.
    const gearLines = [
      `Warm Cloak  ${state.player.cloak ? 'carried' : '— Goat Track (4)'}`,
      `Iron Key    ${state.player.key ? 'carried' : '— Snowfield (6)'}`,
      `Silver Blade ${state.player.blade ? 'carried' : '— Wolf Den (8)'}`,
      `Herbs ${state.player.herbs}  ·  HP ${state.player.hp}/${state.player.maxHp}`,
      `Kills ${state.kills}  ·  Regions seen ${state.visited.size}/9`,
    ];
    const gearH = 34 + gearLines.length * 19 + 10;
    panel(x, y, w, gearH);
    y = section(x, y, w, 'GEAR', gearLines);
    y += 8;
    // Tactics.
    const tacLines = tacticsLines(state);
    const tacH = 34 + tacLines.length * 19 + 10;
    panel(x, y, w, tacH);
    y = section(x, y, w, 'TACTICS — THE CHOICE BEFORE YOU', tacLines, PALETTE.banner);
    y += 8;
    // The pass.
    const passLines = state.passChanged
      ? ['CHANGED — rockfall blocks old trails,', 'new wolves prowl, fog closes in.']
      : ['UNCHANGED — for now. It changes when', 'you turn back after the quest.'];
    const passH = 34 + passLines.length * 19 + 10;
    panel(x, y, w, passH);
    section(x, y, w, 'THE PASS', passLines, state.passChanged ? PALETTE.banner : PALETTE.muted);
  }

  function drawLog(state) {
    const lines = state.log.slice(-2);
    text(lines[0] ?? '', 8, LOG_Y + 18, 15, PALETTE.muted, 'left');
    text(lines[1] ?? '', 8, LOG_Y + 38, 15, PALETTE.text, 'left');
    text('Move: arrows / WASD / HJKL   ·   Wait: Space or .   ·   Drink herb: P   ·   Pause: Esc', 8, LOG_Y + 62, 14, PALETTE.muted, 'left');
    text('All art drawn in code; no external assets.', FIELD.width - 8, LOG_Y + 62, 14, PALETTE.muted, 'right');
  }

  function drawOverlay(title, titleColor, lines, prompt) {
    context.fillStyle = 'rgba(11, 16, 28, 0.82)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    const w = 780;
    const h = 130 + lines.length * 26 + 70;
    const x = (FIELD.width - w) / 2;
    const y = (FIELD.height - h) / 2;
    panel(x, y, w, h);
    text(title, FIELD.width / 2, y + 62, 34, titleColor, 'center', true);
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], FIELD.width / 2, y + 108 + i * 26, 17, PALETTE.text, 'center');
    }
    text(prompt, FIELD.width / 2, y + h - 30, 16, PALETTE.gold, 'center');
  }

  const TITLE_ART = [
    '            /\\',
    '           /  \\',
    '          / ^^ \\',
    '         / ^^^^ \\',
    '        / ~~~~~~ \\',
    '       /__________\\',
  ];

  function drawTitle(state) {
    drawMap(state);
    drawSidebar(state);
    drawLog(state);
    context.fillStyle = 'rgba(11, 16, 28, 0.78)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    const w = 820;
    const h = 560;
    const x = (FIELD.width - w) / 2;
    const y = (FIELD.height - h) / 2;
    panel(x, y, w, h);
    for (let i = 0; i < TITLE_ART.length; i += 1) {
      text(TITLE_ART[i], FIELD.width / 2, y + 40 + i * 22, 18, PALETTE.snow, 'center');
    }
    text('WHEN THE MOUNTAIN CALLS', FIELD.width / 2, y + 200, 38, PALETTE.gold, 'center', true);
    text('An ASCII roguelike — nine regions, one @, one quest.', FIELD.width / 2, y + 240, 17, PALETTE.text, 'center');
    text(`SEED ${state.seed} — QUEST: ${state.quest.name}`, FIELD.width / 2, y + 272, 17, PALETTE.clue, 'center');
    const lines = [
      'Cross the seeded pass, region by region. Read the',
      'Clue Stone — its words are TRUE. Gear opens the way:',
      'a Warm Cloak for the snow, an Iron Key for the locked',
      'gates, a Silver Blade for the Beast. Then come home —',
      'the pass changes behind you. Death ends the run.',
      '',
      'Move: arrows / WASD / HJKL · Bump a foe to fight ·',
      'Wait: Space or . · Drink a Healing Herb: P · Pause: Esc',
    ];
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], FIELD.width / 2, y + 312 + i * 24, 16, PALETTE.muted, 'center');
    }
    text('Press ENTER to climb', FIELD.width / 2, y + h - 36, 18, PALETTE.gold, 'center');
  }

  function drawOver(state) {
    const title = state.won ? 'QUEST COMPLETE' : 'YOU DIED';
    const color = state.won ? PALETTE.gold : PALETTE.blood;
    const lines = [
      state.outcome,
      '',
      `Seed ${state.seed} · Quest: ${state.quest.name} · Turns ${state.turns} · Kills ${state.kills}`,
      `Regions seen ${state.visited.size}/9 · Herbs left ${state.player.herbs} · The pass ${state.passChanged ? 'had changed' : 'never changed'}`,
      state.won ? 'You came down the mountain alive.' : 'The mountain keeps its secret.',
    ];
    drawOverlay(title, color, lines, 'Press ENTER to climb again');
  }

  /** Paint one frame: the field, then the sidebar and the log, then the screen's panel. */
  function draw(state, screen) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawTopBar(state);
    if (screen === SCREEN_TITLE) {
      drawTitle(state);
      return;
    }
    drawMap(state);
    drawSidebar(state);
    drawLog(state);
    if (screen === SCREEN_PAUSED) {
      drawOverlay('PAUSED', PALETTE.text, ['The mountain waits.'], 'Press Esc to go on');
    } else if (screen === SCREEN_OVER) {
      drawOver(state);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
