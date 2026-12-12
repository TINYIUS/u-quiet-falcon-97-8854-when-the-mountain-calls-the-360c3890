// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred. The whole pass is always drawn — nine
// tinted regions of ASCII terrain that read at a glance — bright in the light around the
// adventurer, dimmer beyond it, and by lantern-glow after the pass changes and night falls.
// The sidebar names the seed, the region, the quest, the clue, the gear and the choice
// before you; the bottom bar carries the log, the legend, the controls and the credits.
import {
  CELL, FIELD, FONT, LOG_Y, MAP_H, MAP_W, MAP_X, MAP_Y, PALETTE, REGIONS, REGION_H,
  REGION_TINT, REGION_TINT_DUSK, REGION_W, SIDE_W, SIDE_X,
} from './config.js';
import {
  ITEM_BLADE, ITEM_CAIRN, ITEM_CLOAK, ITEM_CLUE, ITEM_HERB, ITEM_KEY, ITEM_RELIC, ITEM_ROPE,
  ITEM_SHRINE, ITEM_STONES, ITEM_WAYSTONE, regionAt,
} from './pass.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const TILE_COLOR = {
  '#': PALETTE.wall,
  '.': PALETTE.floor,
  ',': PALETTE.meadow,
  '"': PALETTE.flower,
  '^': PALETTE.pine,
  '~': PALETTE.stream,
  '*': PALETTE.snow,
  ':': PALETTE.scree,
  '+': PALETTE.gate,
  'X': PALETTE.rubble,
};
// A wash behind each terrain glyph, so the map reads as country, not dots on black.
const TILE_WASH = {
  '#': 'rgba(90,104,132,0.55)',
  ',': 'rgba(74,140,90,0.28)',
  '"': 'rgba(74,140,90,0.34)',
  '^': 'rgba(34,110,70,0.40)',
  '~': 'rgba(38,110,170,0.55)',
  '*': 'rgba(210,226,246,0.34)',
  ':': 'rgba(150,132,104,0.30)',
  '+': 'rgba(210,138,79,0.40)',
  'X': 'rgba(190,106,54,0.45)',
};
const ITEM_COLOR = {
  [ITEM_CLUE]: PALETTE.clue,
  [ITEM_HERB]: PALETTE.herb,
  [ITEM_CLOAK]: PALETTE.gear,
  [ITEM_KEY]: PALETTE.gear,
  [ITEM_BLADE]: PALETTE.gear,
  [ITEM_ROPE]: PALETTE.gear,
  [ITEM_STONES]: PALETTE.scree,
  [ITEM_WAYSTONE]: PALETTE.waystone,
  [ITEM_CAIRN]: PALETTE.cairn,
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
    text(title, x + 10, y + 17, 13, accent ?? PALETTE.gold, 'left', true);
    let cy = y + 36;
    for (const line of lines) {
      text(line, x + 10, cy, 14, PALETTE.text, 'left');
      cy += 18;
    }
    return cy + 2;
  }

  function drawTopBar(state) {
    text('WHEN THE MOUNTAIN CALLS', 8, 30, 22, PALETTE.text, 'left', true);
    text(`SEED ${state.seed}`, 560, 28, 16, PALETTE.muted, 'left');
    text(`TURN ${state.turns}`, 700, 28, 16, PALETTE.muted, 'left');
    if (state.passChanged) {
      text('THE PASS HAS CHANGED — NIGHT FALLS', 820, 28, 16, PALETTE.banner, 'left', true);
    } else {
      text('THE PASS IS UNCHANGED', 860, 28, 16, PALETTE.muted, 'left');
    }
  }

  function drawMap(state) {
    const dusk = state.passChanged;
    const tints = dusk ? REGION_TINT_DUSK : REGION_TINT;
    const p = state.player;
    // Region washes first: nine countries, each its own colour.
    for (let r = 0; r < 9; r += 1) {
      const rx = (r % 3) * REGION_W;
      const ry = Math.floor(r / 3) * REGION_H;
      context.fillStyle = tints[r];
      context.fillRect(MAP_X + rx * CELL, MAP_Y + ry * CELL, REGION_W * CELL, REGION_H * CELL);
    }
    // Terrain: a wash and a glyph in every cell. Dim beyond the light, never black.
    for (let y = 0; y < MAP_H; y += 1) {
      for (let x = 0; x < MAP_W; x += 1) {
        const glyph = state.tiles[y][x];
        const lit = state.visible.has(`${x},${y}`);
        const alpha = lit ? 1 : (dusk ? 0.42 : 0.58);
        const wash = TILE_WASH[glyph];
        if (wash !== undefined) {
          context.globalAlpha = alpha;
          context.fillStyle = wash;
          context.fillRect(MAP_X + x * CELL, MAP_Y + y * CELL, CELL, CELL);
        }
        let color = TILE_COLOR[glyph] ?? PALETTE.floor;
        if (glyph === '+') {
          const gate = state.gates.get(`${x},${y}`);
          color = gate !== undefined && gate.locked ? PALETTE.gateLocked : PALETTE.gate;
        }
        context.globalAlpha = glyph === '.' ? alpha * 0.75 : alpha;
        text(glyph, MAP_X + x * CELL + CELL / 2, MAP_Y + y * CELL + 13, 15, color, 'center', glyph !== '.');
      }
    }
    context.globalAlpha = 1;
    // The Beast's charge lane, marked before it moves: sidestep, brace, or be slammed.
    for (const enemy of state.enemies) {
      if (!enemy.alive || enemy.telegraph === null) continue;
      context.fillStyle = 'rgba(255,80,70,0.30)';
      for (let s = 1; s <= 6; s += 1) {
        const x = enemy.x + enemy.telegraph.dx * s;
        const y = enemy.y + enemy.telegraph.dy * s;
        if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) break;
        context.fillRect(MAP_X + x * CELL, MAP_Y + y * CELL, CELL, CELL);
        if (x === p.x && y === p.y) break;
      }
      text('!', MAP_X + enemy.x * CELL + CELL / 2, MAP_Y + enemy.y * CELL - 2, 16, PALETTE.blood, 'center', true);
    }
    // What lies on the ground, and what hunts on it: bright in the light, faint beyond.
    for (const item of state.items) {
      if (item.taken) continue;
      context.globalAlpha = state.visible.has(`${item.x},${item.y}`) ? 1 : 0.5;
      text(item.glyph, MAP_X + item.x * CELL + CELL / 2, MAP_Y + item.y * CELL + 13, 15, ITEM_COLOR[item.kind], 'center', true);
    }
    for (const enemy of state.enemies) {
      if (!enemy.alive) continue;
      context.globalAlpha = state.visible.has(`${enemy.x},${enemy.y}`) ? 1 : 0.55;
      text(ENEMY_GLYPH[enemy.kind], MAP_X + enemy.x * CELL + CELL / 2, MAP_Y + enemy.y * CELL + 13, 15, ENEMY_COLOR[enemy.kind], 'center', true);
      if (enemy.stunned > 0) {
        text('*', MAP_X + enemy.x * CELL + CELL - 3, MAP_Y + enemy.y * CELL + 8, 12, PALETTE.gold, 'center', true);
      }
    }
    context.globalAlpha = 1;
    // The choice made visible: a foe beside you is framed; the stream you could shove it
    // into is framed in blue.
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const foe = state.enemies.find((e) => e.alive && e.x === p.x + dx && e.y === p.y + dy);
      if (foe === undefined) continue;
      context.strokeStyle = PALETTE.foeFrame;
      context.lineWidth = 2;
      context.strokeRect(MAP_X + foe.x * CELL + 1, MAP_Y + foe.y * CELL + 1, CELL - 2, CELL - 2);
      const beyondX = foe.x + dx;
      const beyondY = foe.y + dy;
      if (state.tiles[beyondY]?.[beyondX] === '~') {
        context.strokeStyle = PALETTE.lureFrame;
        context.strokeRect(MAP_X + beyondX * CELL + 1, MAP_Y + beyondY * CELL + 1, CELL - 2, CELL - 2);
      }
    }
    // Lantern glow after dark; a soft halo by day.
    const glow = context.createRadialGradient(
      MAP_X + p.x * CELL + CELL / 2, MAP_Y + p.y * CELL + CELL / 2, CELL,
      MAP_X + p.x * CELL + CELL / 2, MAP_Y + p.y * CELL + CELL / 2, CELL * (dusk ? 7 : 5),
    );
    glow.addColorStop(0, dusk ? 'rgba(255,200,90,0.20)' : 'rgba(255,226,122,0.10)');
    glow.addColorStop(1, 'rgba(255,200,90,0)');
    context.fillStyle = glow;
    context.fillRect(MAP_X, MAP_Y, MAP_W * CELL, MAP_H * CELL);
    // The adventurer.
    text('@', MAP_X + p.x * CELL + CELL / 2, MAP_Y + p.y * CELL + 13, 16, PALETTE.player, 'center', true);
    context.strokeStyle = 'rgba(255,226,122,0.65)';
    context.lineWidth = 1;
    context.strokeRect(MAP_X + p.x * CELL + 0.5, MAP_Y + p.y * CELL + 0.5, CELL - 1, CELL - 1);
    // Region names along the top of each region, so the nine read at a glance. A dark
    // backing strip keeps them legible over the ridge glyphs they sit on.
    for (let r = 0; r < 9; r += 1) {
      const rx = (r % 3) * REGION_W;
      const ry = Math.floor(r / 3) * REGION_H;
      const label = `${r + 1} ${REGIONS[r].short}`;
      context.globalAlpha = state.region === r ? 0.95 : 0.6;
      context.fillStyle = 'rgba(9,13,24,0.78)';
      context.fillRect(MAP_X + (rx + 1) * CELL - 2, MAP_Y + ry * CELL + 1, label.length * 6.7 + 6, 15);
      text(label, MAP_X + (rx + 1) * CELL, MAP_Y + ry * CELL + 13, 11,
        state.region === r ? PALETTE.gold : PALETTE.muted, 'left', true);
    }
    context.globalAlpha = 1;
    // Legend under the map.
    text('@ you  w wolf  v crow  T troll  B beast  ? clue  ! herb  [ cloak  = key  ) blade  % rope  o stones  Y waystone  $ cairn  + gate  ~ stream  ^ pine  * snow  X rubble',
      MAP_X, MAP_Y + MAP_H * CELL + 20, 12, PALETTE.muted, 'left');
  }

  function tacticsLines(state) {
    const p = state.player;
    const beast = state.enemies.find((e) => e.alive && e.kind === 'beast' && e.telegraph !== null);
    if (beast !== undefined) {
      return [
        'THE BEAST CHARGES NEXT TURN!',
        'SIDESTEP out of the red lane, BRACE',
        '(G) to halve the slam and counter,',
        'or bait it into rock: it stuns itself.',
      ];
    }
    // An ordinary encounter with a real choice: name the foe beside you and the trade.
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const foe = state.enemies.find((e) => e.alive && e.x === p.x + dx && e.y === p.y + dy);
      if (foe === undefined) continue;
      const dmg = foe.kind === 'beast' ? (p.blade ? 9 : 2) : (p.blade ? 7 : 4);
      const beyond = state.tiles[foe.y + dy]?.[foe.x + dx];
      const lines = [`A ${foe.kind} (${foe.hp}/${foe.maxHp} HP) stands beside you!`];
      if (foe.kind === 'wolf') {
        const pack = state.enemies.filter((e) => e.alive && e.kind === 'wolf'
          && Math.abs(e.x - p.x) + Math.abs(e.y - p.y) === 1).length;
        lines.push(`FIGHT: you hit ${dmg}, it bites ${foe.dmg}${pack > 1 ? `+${Math.min(2, pack - 1)} flank` : ''}.`);
        if (beyond === '~') lines.push('SHOVE (V): into the stream — stunned!');
        else lines.push('SHOVE (V): break the flank, gain ground.');
        lines.push(p.stones > 0
          ? 'THROW (F): hits 3 or draws pack off.'
          : 'BRACE (G): halve the bite, counter +3.');
        if (pack > 1) lines.push('A gate at your back: one wolf only.');
      } else if (foe.kind === 'crow') {
        lines.push(p.herbs > 0
          ? 'It wants your herbs! FIGHT now, or it'
          : 'FIGHT: one good hit ends it.');
        if (p.herbs > 0) lines.push('snatches one and flees. THROW (F).');
        lines.push('Crows fly over pines and water.');
      } else if (foe.kind === 'troll') {
        lines.push(`FIGHT: you hit ${dmg}; it clubs ${foe.dmg} and`);
        lines.push('shoves you, every other turn only.');
        lines.push('Hit, step off, hit again. SHOVE (V)');
        lines.push('it into rock, THROW (F), BRACE (G).');
      } else {
        lines.push(p.blade ? `FIGHT: you hit ${dmg} with the blade.` : `FIGHT: you hit ${dmg} — fetch the blade!`);
        lines.push('Watch for the charge: sidestep the lane,');
        lines.push('bait it into rock, BRACE (G) to counter.');
      }
      return lines;
    }
    if (state.questDone) {
      return [
        'Quest done. Head home to Greenfoot',
        'Vale (region 1) — night has fallen,',
        'rubble blocks trails, a gate may be',
        'buried, packs prowl. Stones (F) draw',
        'wolves off; gates break their flank.',
      ];
    }
    if (!state.clueFound) {
      return ['Seek the Clue Stone in region 3,', 'the Shrine of the Old Road. Its', 'words are TRUE — trust them.'];
    }
    if (!p.cloak) return ['Follow the clue: the Warm Cloak on', 'the Goat Track (4) before the', 'Snowfield (6). Rope in Pinewood (2)', 'climbs ridges; cairns reward detours.'];
    if (!p.key) return ['The cloak is yours. The Iron Key in', 'the Snowfield (6) opens the High', 'Peak gates. Beasts flounder in snow', '— fight them there, every other turn.'];
    if (state.questKey === 'beast' && !p.blade) return ['The gates are open. The Silver Blade', 'in the Wolf Den (8) is what the', 'Grey Beast fears — fetch it first.', 'Chop pines with it for shortcuts.'];
    return ['The way is open. Cross to the High', 'Peak (9), settle the quest, then', 'come home to region 1 — changed.'];
  }

  function drawSidebar(state) {
    const x = SIDE_X;
    const w = SIDE_W;
    const p = state.player;
    let y = MAP_Y;
    // Seed, region, turn, and the health bar.
    panel(x, y, w, 66);
    text(`SEED ${state.seed}`, x + 10, y + 20, 15, PALETTE.text, 'left', true);
    text(`REGION ${state.region + 1}/9`, x + 128, y + 20, 15, PALETTE.gold, 'left', true);
    text(`TURN ${state.turns}`, x + 252, y + 20, 15, PALETTE.muted, 'left');
    text(`HP ${p.hp}/${p.maxHp}`, x + 10, y + 46, 14, PALETTE.text, 'left', true);
    const barX = x + 92;
    const barW = w - 92 - 12;
    context.fillStyle = '#2a1418';
    context.fillRect(barX, y + 34, barW, 12);
    context.fillStyle = p.hp <= 8 ? PALETTE.hpLow : PALETTE.hpGood;
    context.fillRect(barX, y + 34, Math.max(0, barW * (p.hp / p.maxHp)), 12);
    context.strokeStyle = PALETTE.panelLine;
    context.strokeRect(barX + 0.5, y + 34.5, barW - 1, 11);
    text(state.passChanged ? 'NIGHT — THE PASS HAS CHANGED' : REGIONS[state.region].name,
      x + 10, y + 62, 12, state.passChanged ? PALETTE.banner : PALETTE.muted, 'left', true);
    y += 74;
    // Quest.
    const questLines = wrap(state.quest.goal, 38);
    panel(x, y, w, 34 + questLines.length * 18 + 6);
    y = section(x, y, w, `QUEST — ${state.quest.name.toUpperCase()}`, questLines) + 6;
    // Clue.
    const clueLines = state.clueFound
      ? wrap(state.clueText, 38)
      : ['Not yet found. Seek the Clue Stone', 'in region 3 — the Shrine of the', 'Old Road. Its words are TRUE.'];
    panel(x, y, w, 34 + clueLines.length * 18 + 6);
    y = section(x, y, w, 'CLUE', clueLines, state.clueFound ? PALETTE.clue : PALETTE.muted) + 6;
    // Gear and stores.
    const gearLines = [
      `Warm Cloak   ${p.cloak ? 'carried' : '— Goat Track (4)'}`,
      `Iron Key     ${p.key ? 'carried' : '— Snowfield (6)'}`,
      `Silver Blade ${p.blade ? 'carried' : '— Wolf Den (8)'}`,
      `Rope ${p.rope} climbs · Stones ${p.stones} · Herbs ${p.herbs}`,
      `Kills ${state.kills} · Cairns ${state.treasures} · Seen ${state.visited.size}/9`,
    ];
    panel(x, y, w, 34 + gearLines.length * 18 + 6);
    y = section(x, y, w, 'GEAR', gearLines) + 6;
    // Tactics: the choice before you, with the numbers on it. Wrapped to the panel
    // width so no line can ever run off the edge.
    const tacLines = tacticsLines(state).flatMap((line) => wrap(line, 38));
    panel(x, y, w, 34 + tacLines.length * 18 + 6);
    section(x, y, w, 'TACTICS — THE CHOICE BEFORE YOU', tacLines, PALETTE.banner);
  }

  function drawLog(state) {
    const lines = state.log.slice(-2);
    text(lines[0] ?? '', 8, LOG_Y + 18, 15, PALETTE.muted, 'left');
    text(lines[1] ?? '', 8, LOG_Y + 38, 15, PALETTE.text, 'left');
    text('Move: arrows/WASD/HJKL · Bump: fight · Throw: F+dir · Shove: V+dir · Brace: G · Herb: P · Wait: Space · Pause: Esc',
      8, LOG_Y + 60, 13, PALETTE.muted, 'left');
    text('All art drawn in code; no external assets.', FIELD.width - 8, LOG_Y + 60, 13, PALETTE.muted, 'right');
  }

  function drawOverlay(title, titleColor, lines, prompt) {
    context.fillStyle = 'rgba(9, 13, 24, 0.84)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    const wrapped = [];
    for (const line of lines) {
      if (line === '') wrapped.push('');
      else wrapped.push(...wrap(line, 72));
    }
    const w = 820;
    const h = 130 + wrapped.length * 26 + 70;
    const x = (FIELD.width - w) / 2;
    const y = (FIELD.height - h) / 2;
    panel(x, y, w, h);
    text(title, FIELD.width / 2, y + 62, 36, titleColor, 'center', true);
    for (let i = 0; i < wrapped.length; i += 1) {
      text(wrapped[i], FIELD.width / 2, y + 108 + i * 26, 17, PALETTE.text, 'center');
    }
    text(prompt, FIELD.width / 2, y + h - 30, 16, PALETTE.gold, 'center');
  }

  const TITLE_ART = [
    '                         *',
    '                        /\\',
    '                       /  \\        v',
    '                      / ^^ \\',
    '                     / ^^^^ \\',
    '          ^         / ~~~~~~ \\          ^',
    '         ^^^       /  ^    ^  \\        ^^^',
    '        ^^^^^     /____________\\      ^^^^^',
    '       ^^^^^^^   @  .  .  w        ^^^^^^^',
  ];

  function drawTitle(state) {
    drawMap(state);
    drawSidebar(state);
    drawLog(state);
    context.fillStyle = 'rgba(9, 13, 24, 0.80)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    const w = 860;
    const h = 640;
    const x = (FIELD.width - w) / 2;
    const y = (FIELD.height - h) / 2;
    panel(x, y, w, h);
    for (let i = 0; i < TITLE_ART.length; i += 1) {
      text(TITLE_ART[i], FIELD.width / 2, y + 36 + i * 21, 17, PALETTE.snow, 'center');
    }
    text('WHEN THE MOUNTAIN CALLS', FIELD.width / 2, y + 252, 38, PALETTE.gold, 'center', true);
    text('An ASCII roguelike — nine regions, one @, one quest.', FIELD.width / 2, y + 288, 17, PALETTE.text, 'center');
    text(`SEED ${state.seed} — QUEST: ${state.quest.name}`, FIELD.width / 2, y + 318, 17, PALETTE.clue, 'center');
    const lines = [
      'Cross the seeded pass, region by region. Read the Clue Stone —',
      'its words are TRUE. Gear opens the way: a Warm Cloak for the',
      'snow, an Iron Key for the locked gates, a Silver Blade for the',
      'Beast, a Rope for the ridges. Fight smart: shove wolves into',
      'the stream, throw stones to draw the pack off, brace and counter,',
      'sidestep the Beast\'s charge. Then come home — night falls and',
      'the pass changes behind you. Death ends the run.',
      '',
      'Move: arrows / WASD / HJKL · Bump a foe to fight · Throw: F + dir',
      'Shove: V + dir · Brace: G · Herb: P · Wait: Space · Pause: Esc',
    ];
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], FIELD.width / 2, y + 352 + i * 23, 15, PALETTE.muted, 'center');
    }
    text('Press ENTER to climb', FIELD.width / 2, y + h - 32, 18, PALETTE.gold, 'center');
  }

  function drawOver(state) {
    const title = state.won ? 'QUEST COMPLETE' : 'YOU DIED';
    const color = state.won ? PALETTE.gold : PALETTE.blood;
    const lines = [
      state.outcome,
      '',
      `Seed ${state.seed} · Quest: ${state.quest.name} · Turns ${state.turns} · Kills ${state.kills}`,
      `Regions seen ${state.visited.size}/9 · Cairns ${state.treasures} · Herbs left ${state.player.herbs} · The pass ${state.passChanged ? 'had changed' : 'never changed'}`,
      `Score ${state.score} — Grade ${state.grade}`,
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
