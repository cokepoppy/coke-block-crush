import {
  BOARD_SIZE,
  canPlace,
  createInitialState,
  fruitType,
  nextLevel,
  pieceDimensions,
  placePiece,
  removeCell,
  removeColor,
  restart,
  shuffleTray,
  switchPieceColor,
} from '../../src/engine.js';
import { audioSettings, playSound, toggleEffects, toggleMusic, unlockAudio } from './audio.js';

const DESIGN_W = 390;
const DESIGN_H = 844;
// Keep these on the CSS grid's inner edge: frame (18, 211, 354) + 4px
// padding + 1px board border, leaving an 8 x 43px board.
const BOARD_X = 23;
const BOARD_Y = 216;
const BOARD_SIZE_PX = 344;
const CELL = BOARD_SIZE_PX / BOARD_SIZE;
const PIECE_CELL = 22;
const MAGNET_RATIO = 0.4;
const COLORS = {
  green: [['#8cff75', 0], ['#66e354', 0.4], ['#4bd43f', 0.75], ['#2fae38', 1]],
  pink: [['#ff71d7', 0], ['#e43ec2', 0.4], ['#d42bad', 0.75], ['#af1c8a', 1]],
  blue: [['#76c6ff', 0], ['#318ef0', 0.4], ['#2670d9', 0.75], ['#194ea6', 1]],
  yellow: [['#fff17b', 0], ['#f8c92e', 0.4], ['#e6a821', 0.75], ['#bf7518', 1]],
};
const FRUIT_NAMES = { apple: 'Apples', pear: 'Pears', avocado: 'Avocados', plum: 'Plums' };
const TOOL_UNLOCK = { hammer: 2, rewind: 3, shuffle: 4, switcher: 5, lighting: 6 };
const TOOL_ICON = { hammer: '⚒', rewind: '↶', shuffle: '✦', switcher: '↻', lighting: '✺' };

const canvas = wx.createCanvas();
const ctx = canvas.getContext('2d');
const assets = {};
const USE_LOCAL_REFERENCE = __WECHAT_REFERENCE_ASSETS__;
for (const name of ['apple', 'pear', 'avocado', 'plum', 'cat-avatar', 'chest']) {
  const createImage = canvas.createImage?.bind(canvas) ?? wx.createImage.bind(wx);
  const image = createImage();
  image.onload = () => render();
  image.src = `assets/${name}.png`;
  assets[name] = image;
}
if (USE_LOCAL_REFERENCE) {
  const referenceFiles = {
    apple: 'apple',
    'cat-avatar': 'cat', chest: 'chest', hammer: 'hammer', rewind: 'rewind',
    shuffle: 'shuffle', switcher: 'switcher', lighting: 'lighting',
    lock: 'lock', 'power-up-frame': 'power-up-frame',
  };
  const createImage = canvas.createImage?.bind(canvas) ?? wx.createImage.bind(wx);
  for (const [name, file] of Object.entries(referenceFiles)) {
    const reference = createImage();
    reference.onload = () => { assets[name] = reference; render(); };
    reference.src = `local-reference/${file}.png`;
  }
}

let state = createInitialState(1);
let selectedPieceId = null;
let activeTool = null;
let drag = null;
let history = [];
let modal = null;
let toast = '';
let toastUntil = 0;
let effects = [];
let frameHandle = null;
let goalBumpAt = 0;
let goalBumpUntil = 0;
let windowWidth = 390;
let windowHeight = 844;
let pixelRatio = 1;
let scale = 1;
let offsetX = 0;
let offsetY = 0;
let customFont = 'system-ui';
try { customFont = wx.loadFont('assets/LilitaOne-Regular.ttf') || customFont; } catch {}

function bezierProgress(progress, x1, y1, x2, y2) {
  const x = Math.max(0, Math.min(1, progress));
  let low = 0;
  let high = 1;
  for (let i = 0; i < 18; i += 1) {
    const t = (low + high) / 2;
    const inverse = 1 - t;
    const curveX = 3 * inverse * inverse * t * x1 + 3 * inverse * t * t * x2 + t ** 3;
    if (curveX < x) low = t;
    else high = t;
  }
  const t = (low + high) / 2;
  const inverse = 1 - t;
  return 3 * inverse * inverse * t * y1 + 3 * inverse * t * t * y2 + t ** 3;
}

// Keep Canvas animation curves aligned with the browser version's CSS curves.
const easeOut = (progress) => bezierProgress(progress, 0, 0, 0.58, 1);
const tilePopEase = (progress) => bezierProgress(progress, 0.16, 1.6, 0.44, 1);
const shardEase = (progress) => bezierProgress(progress, 0.1, 0.55, 0.4, 1);
const fruitEase = (progress) => bezierProgress(progress, 0.25, 0.2, 0.28, 1);

function roundedRect(x, y, w, h, r, fill, stroke, lineWidth = 1) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); }
}

function text(value, x, y, size, color = '#fff', align = 'center', outline = null) {
  ctx.font = `bold ${size}px "${customFont}", system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  if (outline) {
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(2, size * 0.09);
    ctx.strokeText(String(value), x, y);
  }
  ctx.fillStyle = color;
  ctx.fillText(String(value), x, y);
}

function image(name, x, y, w, h) {
  const item = assets[name];
  if (item?.complete && item.width) ctx.drawImage(item, x, y, w, h);
}

function drawTile(x, y, size, color, fruit = null, alpha = 1) {
  const shades = COLORS[color] ?? COLORS.green;
  ctx.save();
  ctx.globalAlpha = alpha;
  const gradient = ctx.createLinearGradient(x, y, x + size, y + size);
  for (const [shade, stop] of shades) gradient.addColorStop(stop, shade);
  ctx.shadowColor = '#141c40';
  ctx.shadowBlur = 1;
  ctx.shadowOffsetY = 1;
  roundedRect(x + 0.75, y + 0.75, size - 1.5, size - 1.5, 2, gradient, '#24294e', 1.5);
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  // Match the CSS tile's inset bevel and narrow top highlight.
  ctx.beginPath();
  ctx.strokeStyle = '#ffffff75';
  ctx.lineWidth = 1.5;
  ctx.moveTo(x + 2, y + size - 3);
  ctx.lineTo(x + 2, y + 3);
  ctx.lineTo(x + size - 3, y + 3);
  ctx.stroke();
  ctx.beginPath();
  ctx.strokeStyle = '#17234466';
  ctx.lineWidth = 3;
  ctx.moveTo(x + 3, y + size - 2);
  ctx.lineTo(x + size - 2, y + size - 2);
  ctx.lineTo(x + size - 2, y + 3);
  ctx.stroke();

  ctx.fillStyle = '#ffffff47';
  roundedRect(x + 3, y + 2, Math.max(1, size - 7), 3, 1, '#ffffff47');
  if (fruit) {
    const small = size <= 22;
    image(fruit, x + size * (small ? 0.12 : 0.14), y + size * (small ? 0.06 : 0.07), size * (small ? 0.75 : 0.72), size * (small ? 0.83 : 0.82));
  }
  ctx.restore();
}

function drawHeader() {
  roundedRect(35, 59, 52, 53, 3, '#30305b', '#c8ad89', 2);
  image('cat-avatar', 37, 61, 48, 49);
  roundedRect(128, 61, 107, 18, 10, '#645b9a', '#d4c7e7', 2);
  const progress = Math.min(1, state.chestProgress / state.chestTarget);
  roundedRect(129, 62, Math.max(1, 103 * progress), 13, 7, '#e8d9ff');
  text(`${state.chestProgress}/${state.chestTarget}`, 181, 69, 12, '#fff', 'center', '#625278');
  image('chest', 234, 54, 35, 28);
  text(`Level ${state.level}`, 195, 108, 27, '#ffebfa', 'center', '#c6a7ed');
  const now = Date.now();
  const bumpProgress = now >= goalBumpAt && now <= goalBumpUntil ? (now - goalBumpAt) / 420 : -1;
  const bump = bumpProgress < 0
    ? 1
    : bumpProgress < 0.5
      ? 1 + 0.13 * easeOut(bumpProgress / 0.5)
      : 1.13 - 0.13 * easeOut((bumpProgress - 0.5) / 0.5);
  ctx.save();
  ctx.translate(193, 174);
  ctx.scale(bump, bump);
  ctx.translate(-193, -174);
  roundedRect(145, 146, 96, 56, 7, '#35346dbb');
  const objectives = state.objectives ?? [{ kind: 'apple', collected: state.apples, target: state.target }];
  if (objectives.length === 1) {
    image(objectives[0].kind, 157, 151, 36, 46);
    text(`${objectives[0].collected}/${objectives[0].target}`, 220, 174, 20);
  } else {
    objectives.forEach((objective, index) => {
      const x = index === 0 ? 102 : 205;
      image(objective.kind, x, 151, 34, 43);
      text(`${objective.collected}/${objective.target}`, x + 53, 174, 17);
    });
    roundedRect(96, 146, 198, 56, 7, null, '#ffffff25', 1);
  }
  ctx.restore();
  if (state.movesLeft !== null) {
    roundedRect(297, 146, 68, 56, 7, '#35346ddd');
    text('MOVES', 331, 160, 13);
    text(state.movesLeft, 331, 183, 24, '#fff6b2');
  }
}

function drawBoard() {
  ctx.save();
  ctx.shadowColor = '#272550aa';
  ctx.shadowBlur = 2;
  ctx.shadowOffsetY = 2;
  roundedRect(18, 211, 354, 354, 3, '#625f9f');
  ctx.restore();
  ctx.fillStyle = '#293255';
  ctx.fillRect(BOARD_X, BOARD_Y, BOARD_SIZE_PX, BOARD_SIZE_PX);
  for (let y = 0; y < BOARD_SIZE; y += 1) {
    for (let x = 0; x < BOARD_SIZE; x += 1) {
      const px = BOARD_X + x * CELL;
      const py = BOARD_Y + y * CELL;
      ctx.fillStyle = (x + y) % 2 ? '#2c305c' : '#2d315e';
      ctx.fillRect(px, py, CELL, CELL);
      ctx.strokeStyle = '#262a53';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(px + CELL, py);
      ctx.lineTo(px + CELL, py + CELL);
      ctx.lineTo(px, py + CELL);
      ctx.stroke();
      ctx.strokeStyle = '#39416a66';
      ctx.beginPath();
      ctx.moveTo(px + 1, py + CELL - 1);
      ctx.lineTo(px + 1, py + 1);
      ctx.lineTo(px + CELL - 1, py + 1);
      ctx.stroke();
      const cell = state.board[y * BOARD_SIZE + x];
      if (cell) {
        const pop = effects.find((effect) => effect.type === 'placed-pop' && effect.x === x && effect.y === y);
        if (pop) {
          const progress = Math.max(0, Math.min(1, (Date.now() - pop.start) / pop.duration));
          const eased = tilePopEase(progress);
          const scale = 0.55 + 0.45 * eased;
          ctx.save();
          ctx.translate(px + CELL / 2, py + CELL / 2);
          ctx.scale(scale, scale);
          drawTile(-CELL / 2, -CELL / 2, CELL, cell.color, fruitType(cell), 0.45 + 0.55 * eased);
          ctx.restore();
        } else drawTile(px, py, CELL, cell.color, fruitType(cell));
      }
    }
  }

  if (drag?.moved && drag.anchor) {
    const valid = canPlace(state.board, drag.piece, drag.anchor.x, drag.anchor.y);
    ctx.save();
    ctx.shadowColor = drag.magnetized ? '#ffe780' : valid ? '#fff09b' : '#f65d95';
    ctx.shadowBlur = drag.magnetized ? 16 : valid ? 12 : 6;
    for (const [dx, dy] of drag.piece.cells) {
      const x = drag.anchor.x + dx;
      const y = drag.anchor.y + dy;
      if (x < 0 || y < 0 || x >= BOARD_SIZE || y >= BOARD_SIZE) continue;
      const i = drag.piece.cells.findIndex((cell) => cell[0] === dx && cell[1] === dy);
      const fruit = drag.piece.fruitAt === i ? drag.piece.fruit : drag.piece.appleAt === i ? 'apple' : null;
      drawTile(BOARD_X + x * CELL, BOARD_Y + y * CELL, CELL, drag.piece.color, fruit, valid ? 0.78 : 0.36);
    }
    ctx.restore();
  }
}

function pieceOrigin(piece, slot) {
  const { width, height } = pieceDimensions(piece);
  const cx = [80, 195, 310][slot] ?? 195;
  return { x: cx - width * PIECE_CELL / 2, y: 624 - height * PIECE_CELL / 2 };
}

function drawPiece(piece, x, y, size = PIECE_CELL, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  piece.cells.forEach(([dx, dy], index) => {
    const fruit = piece.fruitAt === index ? piece.fruit : piece.appleAt === index ? 'apple' : null;
    drawTile(x + dx * size, y + dy * size, size, piece.color, fruit);
  });
  ctx.restore();
}

function drawTray() {
  ctx.save();
  ctx.shadowColor = '#272550aa';
  ctx.shadowBlur = 2;
  ctx.shadowOffsetY = 2;
  roundedRect(18, 573, 354, 102, 4, '#2c345f', '#625f9f', 4);
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.strokeStyle = '#20264e';
  ctx.lineWidth = 1;
  roundedRect(22, 577, 346, 94, 1, null, '#20264e', 1);
  ctx.restore();
  for (let slot = 0; slot < 3; slot += 1) {
    const piece = state.tray.find((item, index) => (item.slot ?? index) === slot);
    if (!piece) continue;
    const origin = pieceOrigin(piece, slot);
    const isDragging = drag?.piece.id === piece.id && drag.moved;
    if (selectedPieceId === piece.id) {
      ctx.save();
      ctx.shadowColor = '#fffad9';
      ctx.shadowBlur = 10;
      drawPiece(piece, origin.x, origin.y, PIECE_CELL);
      ctx.restore();
    } else if (!isDragging) drawPiece(piece, origin.x, origin.y, PIECE_CELL);
  }
  if (drag?.moved) {
    const { width, height } = pieceDimensions(drag.piece);
    const x = drag.anchor
      ? BOARD_X + drag.anchor.x * CELL
      : drag.point.x - drag.grabOffset.x;
    const y = drag.anchor
      ? BOARD_Y + drag.anchor.y * CELL
      : drag.point.y - drag.grabOffset.y;
    ctx.save();
    ctx.shadowColor = drag.magnetized ? '#ffe780' : '#13173599';
    ctx.shadowBlur = drag.magnetized ? 15 : 9;
    ctx.shadowOffsetY = 6;
    drawPiece(drag.piece, x, y, CELL, 0.9);
    ctx.restore();
  }
}

function drawFooter() {
  const village = ctx.createLinearGradient(0, 683, 0, 741);
  village.addColorStop(0, '#fff25a');
  village.addColorStop(0.44, '#f2d11a');
  village.addColorStop(1, '#dd9c09');
  ctx.save();
  ctx.translate(303.5, 712);
  ctx.rotate(-Math.PI / 180);
  ctx.shadowColor = '#2b2256aa';
  ctx.shadowBlur = 3;
  ctx.shadowOffsetY = 3;
  roundedRect(-66.5, -29, 133, 58, 25, village, '#a56013', 3);
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.fillStyle = '#fff3a1';
  roundedRect(-61, -25, 122, 4, 3, '#fff3a1');
  ctx.restore();
  ctx.save();
  ctx.translate(303.5, 712);
  ctx.rotate(-Math.PI / 180);
  text('Village', 0, 1, 23, '#e2d6f2', 'center', '#8f75b7');
  ctx.restore();
  ctx.save();
  const alert = ctx.createLinearGradient(0, 665, 0, 690);
  alert.addColorStop(0, '#f6671b');
  alert.addColorStop(1, '#d93612');
  ctx.shadowColor = '#76220e';
  ctx.shadowBlur = 2;
  roundedRect(246, 665, 25, 25, 13, alert, '#a64b18', 2);
  ctx.restore();
  text('!', 258.5, 677.5, 19, '#fff', 'center', '#76220e');
  const tools = Object.keys(TOOL_UNLOCK);
  tools.forEach((tool, i) => {
    const x = 30 + i * 81;
    const unlocked = state.level >= TOOL_UNLOCK[tool];
    const active = activeTool === tool;
    const buttonFill = ctx.createLinearGradient(0, 760, 0, 826);
    buttonFill.addColorStop(0, active ? '#454176' : '#313062');
    buttonFill.addColorStop(0.9, active ? '#3b356c' : '#25254c');
    ctx.save();
    ctx.shadowColor = active ? '#ffe780' : '#20183d99';
    ctx.shadowBlur = active ? 12 : 5;
    ctx.shadowOffsetY = 5;
    roundedRect(x, 760, 67, 66, 17, buttonFill, active ? '#ffe780' : unlocked ? '#b99548' : '#252348', 3);
    if (assets['power-up-frame']?.complete && assets['power-up-frame']?.width) image('power-up-frame', x, 760, 67, 66);
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    roundedRect(x + 5, 764, 57, 5, 3, '#615a8d88');
    ctx.restore();
    ctx.save();
    ctx.translate(x + 33.5, 791);
    ctx.rotate(-8 * Math.PI / 180);
    if (assets[tool]?.complete && assets[tool]?.width) image(tool, -21, -21, 42, 42);
    else text(TOOL_ICON[tool], 0, 0, 34, unlocked ? '#ffe889' : '#87819e');
    ctx.restore();
    if (!unlocked) {
      if (assets.lock?.complete && assets.lock?.width) image('lock', x + 23, 785, 21, 25);
      else text('🔒', x + 33.5, 798, 20);
    }
  });
}

function drawToast(now) {
  if (!toast || now > toastUntil) return;
  roundedRect(63, 638, 264, 35, 12, '#2d275de8', '#9e8ad0', 2);
  text(toast, 195, 656, 14);
}

function requestFrame(callback) {
  if (typeof requestAnimationFrame === 'function') return requestAnimationFrame(callback);
  if (typeof wx.requestAnimationFrame === 'function') return wx.requestAnimationFrame(callback);
  return setTimeout(() => callback(Date.now()), 16);
}

function cancelFrame(handle) {
  if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(handle);
  else if (typeof wx.cancelAnimationFrame === 'function') wx.cancelAnimationFrame(handle);
  else clearTimeout(handle);
}

function animate() {
  if (frameHandle !== null) return;
  frameHandle = requestFrame(() => {
    frameHandle = null;
    const now = Date.now();
    render(now);
    effects = effects.filter((effect) => now < effect.start + effect.duration);
    if (effects.length || Date.now() < toastUntil) animate();
  });
}

function queueEffect(effect, delay = 0, duration = 760) {
  effects.push({ ...effect, start: Date.now() + delay, duration });
}

function queueBurst(x, y, count = 9, color = '#fff5b5', delay = 0) {
  for (let i = 0; i < count; i += 1) {
    queueEffect({ type: 'spark', x, y, angle: (i / count) * Math.PI * 2, distance: 22 + (i % 3) * 10, color }, delay, 700);
  }
}

function objectivePoint(kind) {
  const objectives = state.objectives ?? [];
  if (objectives.length < 2) return { x: 193, y: 174 };
  const index = objectives.findIndex((item) => item.kind === kind);
  return { x: index === 0 ? 141 : 245, y: 174 };
}

function queueClearEffects(event) {
  if ((state.objectives?.length ?? 1) < 2) queueEffect({ type: 'board-glow', early: state.level <= 3 }, 0, 780);
  for (const row of event.rows ?? []) queueEffect({ type: 'line-beam', axis: 'x', row, fruit: Boolean(event.fruitCells?.length) }, 0, 650);
  for (const column of event.columns ?? []) queueEffect({ type: 'line-beam', axis: 'y', column, fruit: Boolean(event.fruitCells?.length) }, 0, 650);
  queueEffect({ type: 'clear-banner', combo: event.combo ?? 0, count: event.cells.length, multi: (state.objectives?.length ?? 1) > 1 }, 0, 1200);
  event.cells.forEach((cell, index) => {
    const delay = index * 17;
    queueEffect({ type: 'clear-flash', x: cell.x, y: cell.y }, delay, 380);
    for (let i = 0; i < 7; i += 1) {
      const angle = ((cell.x * 11 + cell.y * 7 + i * 13) % 29) / 29 * Math.PI * 2;
      const distance = 23 + ((cell.x * 17 + cell.y * 13 + i * 19) % 49);
      const color = { pink: '#e42faf', blue: '#298eed', yellow: '#f5bd27', green: '#6eec4b' }[cell.color] ?? '#6eec4b';
      queueEffect({ type: 'shard', x: cell.x, y: cell.y, angle, distance, color, rotation: (i % 2 ? -1 : 1) * (95 + i * 28) }, delay, 820);
    }
    if (index % 2 === 0) queueBurst(BOARD_X + cell.x * CELL + CELL / 2, BOARD_Y + cell.y * CELL + CELL / 2, 4, index % 4 === 0 ? '#5beaff' : '#fff0b8', delay);
  });
  const fruitCells = event.fruitCells ?? (event.appleCells ?? []).map((cell) => ({ ...cell, fruit: 'apple' }));
  for (const cell of fruitCells) queueEffect({ type: 'fruit-flight', x: cell.x, y: cell.y, fruit: cell.fruit ?? 'apple', destination: objectivePoint(cell.fruit ?? 'apple') }, 0, 720);
  if (fruitCells.length || event.apples) {
    goalBumpAt = Date.now() + 270;
    goalBumpUntil = goalBumpAt + 420;
    queueEffect({ type: 'goal-bump' }, 270, 420);
  }
}

function playEffects(events) {
  for (const event of events) {
    if (event.type === 'placed') {
      for (const { x, y } of event.cells) {
        queueEffect({ type: 'placed-pop', x, y }, 0, 260);
        queueBurst(BOARD_X + x * CELL + CELL / 2, BOARD_Y + y * CELL + CELL / 2, 4, '#e0ff9c');
      }
    }
    if (event.type === 'cleared' || event.type === 'rainbow') queueClearEffects(event);
    if (event.type === 'hammer') {
      for (const { x, y } of event.cells) {
        queueEffect({ type: 'clear-flash', x, y }, 0, 380);
        queueBurst(BOARD_X + x * CELL + CELL / 2, BOARD_Y + y * CELL + CELL / 2, 12);
        const fruit = event.fruitCells?.find((item) => item.x === x && item.y === y)?.fruit;
        if (fruit) queueEffect({ type: 'fruit-flight', x, y, fruit, destination: objectivePoint(fruit) }, 0, 720);
      }
    }
    if (event.type === 'shuffle') showToast('Blocks shuffled!');
    if (event.type === 'won') {
      for (let i = 0; i < 30; i += 1) {
        queueEffect({ type: 'spark', x: 35 + ((i * 71) % 320), y: 95 + ((i * 47) % 520), angle: -Math.PI / 2 + (i % 7) * 0.35, distance: 60 + (i % 5) * 16, color: ['#ffdf6e', '#ff79d2', '#66e9ff', '#7dff80'][i % 4] }, i * 30, 700);
      }
      setTimeout(() => { if (state.status === 'won') { modal = 'won'; render(); } }, 720);
    }
    if (event.type === 'lost') setTimeout(() => { if (state.status === 'lost') { modal = 'lost'; render(); } }, 420);
  }
  if (effects.length) animate();
}

function drawEffects(now) {
  for (const effect of effects) {
    if (now < effect.start) continue;
    const progress = Math.max(0, Math.min(1, (now - effect.start) / effect.duration));
    if (effect.type === 'spark') {
      const eased = easeOut(progress);
      const distance = effect.distance * eased;
      const x = effect.x + Math.cos(effect.angle) * distance;
      const y = effect.y + Math.sin(effect.angle) * distance;
      ctx.save();
      ctx.globalAlpha = 1 - eased;
      ctx.shadowColor = effect.color;
      ctx.shadowBlur = 9;
      ctx.fillStyle = effect.color;
      ctx.beginPath();
      ctx.arc(x, y, 4.5 * (1 - eased * 0.8), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (effect.type === 'board-glow') {
      const alpha = progress < 0.3 ? 1 : 1 - easeOut((progress - 0.3) / 0.7);
      const color = effect.early ? '#ffaaf6' : '#c4fbff';
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.shadowColor = effect.early ? '#ed42e5' : '#4ba5ff';
      ctx.shadowBlur = 21;
      ctx.strokeStyle = effect.early ? '#ffe1ff' : '#d9ffff';
      ctx.lineWidth = 3;
      roundedRect(19.5, 212.5, 351, 351, 7, null, effect.early ? '#ffe1ff' : '#d9ffff', 3);
      ctx.restore();
    } else if (effect.type === 'line-beam') {
      const segment = progress < 0.25 ? easeOut(progress / 0.25) : easeOut((progress - 0.25) / 0.75);
      const alpha = progress < 0.25 ? segment : 1 - segment;
      const scaleX = progress < 0.25 ? 0.25 + 0.75 * segment : 1 + 0.12 * segment;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.shadowColor = effect.fruit ? '#ffd957' : '#efd8ff';
      ctx.shadowBlur = effect.fruit ? 16 : 15;
      if (effect.axis === 'x') {
        const centerX = BOARD_X + BOARD_SIZE_PX / 2;
        const y = BOARD_Y + effect.row * CELL + CELL / 2;
        const gradient = ctx.createLinearGradient(BOARD_X, y, BOARD_X + BOARD_SIZE_PX, y);
        if (effect.fruit) {
          gradient.addColorStop(0, '#ffdc62aa'); gradient.addColorStop(0.5, '#fff'); gradient.addColorStop(1, '#ffcf36aa');
        } else {
          gradient.addColorStop(0, '#fff9'); gradient.addColorStop(0.5, '#fff'); gradient.addColorStop(1, '#fff9');
        }
        ctx.translate(centerX, y);
        ctx.scale(scaleX, 1);
        ctx.fillStyle = gradient;
        ctx.fillRect(-BOARD_SIZE_PX / 2, -3, BOARD_SIZE_PX, 6);
      } else {
        const x = BOARD_X + effect.column * CELL + CELL / 2;
        const centerY = BOARD_Y + BOARD_SIZE_PX / 2;
        const gradient = ctx.createLinearGradient(x, BOARD_Y, x, BOARD_Y + BOARD_SIZE_PX);
        gradient.addColorStop(0, '#fff9'); gradient.addColorStop(0.5, '#fff'); gradient.addColorStop(1, '#fff9');
        ctx.translate(x, centerY);
        ctx.scale(scaleX, 1);
        ctx.fillStyle = gradient;
        ctx.fillRect(-3, -BOARD_SIZE_PX / 2, 6, BOARD_SIZE_PX);
      }
      ctx.restore();
    } else if (effect.type === 'clear-flash') {
      const eased = easeOut(progress);
      const size = CELL * (1 + eased * 0.5);
      const centerX = BOARD_X + effect.x * CELL + CELL / 2;
      const centerY = BOARD_Y + effect.y * CELL + CELL / 2;
      ctx.save();
      ctx.globalAlpha = 1 - eased;
      ctx.translate(centerX, centerY);
      ctx.rotate((12 * eased * Math.PI) / 180);
      ctx.shadowColor = '#fffba9';
      ctx.shadowBlur = 20;
      roundedRect(-size / 2, -size / 2, size, size, 3, '#fffad6');
      ctx.restore();
    } else if (effect.type === 'shard') {
      const eased = shardEase(progress);
      const x = BOARD_X + effect.x * CELL + CELL / 2 + Math.cos(effect.angle) * effect.distance * eased;
      const y = BOARD_Y + effect.y * CELL + CELL / 2 + (Math.sin(effect.angle) * effect.distance + 25) * eased;
      ctx.save();
      ctx.globalAlpha = 1 - eased;
      ctx.translate(x, y);
      ctx.rotate(effect.rotation * Math.PI / 180 * eased);
      ctx.scale(1 - eased * 0.65, 1 - eased * 0.65);
      ctx.fillStyle = effect.color;
      ctx.shadowColor = effect.color;
      ctx.shadowBlur = 5;
      ctx.beginPath();
      ctx.moveTo(-6, -5); ctx.lineTo(4, -5); ctx.lineTo(6, 2); ctx.lineTo(-2, 6); ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else if (effect.type === 'fruit-flight') {
      const originX = BOARD_X + effect.x * CELL + CELL / 2;
      const originY = BOARD_Y + effect.y * CELL + CELL / 2;
      const dx = effect.destination.x - originX;
      const dy = effect.destination.y - originY;
      const waypointX = dx * 0.55;
      const waypointY = dy * 0.35 - 35;
      let xOffset;
      let yOffset;
      let size;
      let alpha;
      if (progress < 0.55) {
        const segment = fruitEase(progress / 0.55);
        xOffset = waypointX * segment;
        yOffset = waypointY * segment;
        size = 1 + 0.16 * segment;
        alpha = 1;
      } else {
        const segment = fruitEase((progress - 0.55) / 0.45);
        xOffset = waypointX + (dx - waypointX) * segment;
        yOffset = waypointY + (dy - waypointY) * segment;
        size = 1.16 - 0.91 * segment;
        alpha = 1 - segment;
      }
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(originX + xOffset, originY + yOffset);
      ctx.scale(size, size);
      ctx.shadowColor = '#ffe87d';
      ctx.shadowBlur = 8;
      image(effect.fruit, -21.5, -25, 43, 50);
      ctx.restore();
    } else if (effect.type === 'clear-banner') {
      let alpha = 1;
      let scale = 1;
      let y = effect.multi ? 391 : 348;
      if (progress < 0.15) {
        const t = easeOut(progress / 0.15);
        scale = 0.55 + 0.53 * t;
        y += 24 * (1 - t);
        alpha = t;
      } else if (progress > 0.68) {
        const t = easeOut((progress - 0.68) / 0.32);
        scale = 1.08 - 0.08 * t;
        y -= 18 * t;
        alpha = 1 - t;
      }
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(195, y);
      ctx.scale(scale, scale);
      if (effect.multi) {
        const total = state.objectives.reduce((sum, item) => sum + item.target, 0);
        const done = state.objectives.reduce((sum, item) => sum + item.collected, 0);
        roundedRect(-113, -18, 46, 42, 11, '#302957', '#b6a9ff', 4);
        text('•ᴗ•', -90, 3, 16, '#a7ffcb');
        const ribbon = ctx.createLinearGradient(-65, -15, 80, 20);
        ribbon.addColorStop(0, '#ffe45a'); ribbon.addColorStop(0.65, '#ffb719'); ribbon.addColorStop(1, '#f07d13');
        ctx.fillStyle = ribbon;
        ctx.beginPath(); ctx.moveTo(-67, -15); ctx.lineTo(116, -15); ctx.lineTo(91, 3); ctx.lineTo(116, 21); ctx.lineTo(-67, 21); ctx.closePath(); ctx.fill();
        text(`${Math.round((done / total) * 100)}% DONE`, 17, 4, 23, '#8df547', 'center', '#526222');
      } else {
        if (effect.combo > 1) {
          text('Combo', -7, -14, 30, '#87ccff', 'right', '#fff');
          text(effect.combo, 34, -12, 43, '#ffae56', 'left', '#fff');
        }
        text(effect.count >= 16 ? 'Perfect!' : 'Good!', 0, 25, 31, effect.count >= 16 ? '#ff615d' : '#62d8ff', 'center', '#fff');
      }
      ctx.restore();
    }
  }
}

function drawModal() {
  if (!modal) return;
  ctx.fillStyle = '#1b1743b8';
  ctx.fillRect(0, 0, DESIGN_W, DESIGN_H);
  roundedRect(38, 278, 314, 286, 22, '#504987', '#d9bd7c', 5);
  const title = { settings: 'Settings', chest: 'Treasure Chest', village: 'Village', won: 'Level Complete!', lost: 'No More Moves' }[modal];
  text(title, 195, 318, 29, '#fff7d2', 'center', '#a45c71');
  if (modal === 'settings') {
    const settings = audioSettings();
    text(`Music  ${settings.musicEnabled ? 'ON' : 'OFF'}`, 195, 378, 20);
    text(`Sounds  ${settings.effectsEnabled ? 'ON' : 'OFF'}`, 195, 425, 20);
    button('Restart Level', 80, 472, 230, 45, 'restart');
  } else if (modal === 'chest') {
    image('chest', 150, 342, 90, 69);
    text(`${state.chestProgress}/${state.chestTarget} blocks to treasure`, 195, 438, 16);
    button('Keep Playing', 80, 480, 230, 43, 'close');
  } else if (modal === 'village') {
    text('Collect fruit and clear levels', 195, 386, 17);
    text('to help the village grow.', 195, 412, 17);
    button('Back to Puzzle', 80, 472, 230, 45, 'close');
  } else if (modal === 'won') {
    const collected = state.objectives.map((item) => `${item.collected}/${item.target} ${FRUIT_NAMES[item.kind] ?? 'fruit'}`).join(' · ');
    text(collected, 195, 387, 15);
    text(`Score ${state.score}`, 195, 422, 18, '#fff6b2');
    button('Next Level', 80, 472, 230, 45, 'next');
  } else {
    const remaining = state.objectives.map((item) => `${item.target - item.collected} ${FRUIT_NAMES[item.kind] ?? 'fruit'}`).join(' and ');
    text(`Try another route for ${remaining}.`, 195, 395, 15);
    button('Retry Level', 80, 472, 230, 45, 'restart');
  }
  if (modal === 'settings' || modal === 'chest' || modal === 'village') text('×', 324, 301, 25, '#fff');
}

function button(label, x, y, w, h, action) {
  roundedRect(x, y, w, h, 14, action === 'close' ? '#40c0e6' : '#ffc831', '#9b590e', 3);
  text(label, x + w / 2, y + h / 2, 20, action === 'close' ? '#fff' : '#75503e');
}

function render(now = Date.now()) {
  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  ctx.clearRect(0, 0, windowWidth, windowHeight);
  ctx.setTransform(pixelRatio * scale, 0, 0, pixelRatio * scale, pixelRatio * offsetX, pixelRatio * offsetY);
  const bg = ctx.createLinearGradient(0, 0, 0, DESIGN_H);
  bg.addColorStop(0, '#3c396e');
  bg.addColorStop(0.13, '#494583');
  bg.addColorStop(0.51, '#514d97');
  bg.addColorStop(0.76, '#5751a0');
  bg.addColorStop(0.94, '#49417e');
  bg.addColorStop(1, '#322b5e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, DESIGN_W, DESIGN_H);
  ctx.save();
  ctx.globalAlpha = 0.07;
  ctx.translate(203, 523);
  ctx.scale(1, 2);
  const glow = ctx.createRadialGradient(0, 0, 12, 0, 0, 300);
  glow.addColorStop(0, '#817ad0');
  glow.addColorStop(1, 'transparent');
  ctx.fillStyle = glow;
  ctx.fillRect(-203, -262, DESIGN_W, 422);
  ctx.restore();
  drawHeader();
  drawBoard();
  drawTray();
  drawFooter();
  drawEffects(now);
  drawToast(now);
  drawModal();
}

function fit() {
  const info = wx.getSystemInfoSync();
  windowWidth = info.windowWidth;
  windowHeight = info.windowHeight;
  pixelRatio = info.pixelRatio || 1;
  scale = Math.min(windowWidth / DESIGN_W, windowHeight / DESIGN_H);
  offsetX = (windowWidth - DESIGN_W * scale) / 2;
  offsetY = (windowHeight - DESIGN_H * scale) / 2;
  canvas.width = windowWidth * pixelRatio;
  canvas.height = windowHeight * pixelRatio;
  render();
}

function toGamePoint(touch) {
  const clientX = touch.clientX ?? touch.x ?? touch.pageX;
  const clientY = touch.clientY ?? touch.y ?? touch.pageY;
  return { x: (clientX - offsetX) / scale, y: (clientY - offsetY) / scale };
}

function showToast(message) {
  toast = message;
  toastUntil = Date.now() + 1700;
  render();
  animate();
}

function clearEffects() {
  effects = [];
  goalBumpAt = 0;
  goalBumpUntil = 0;
  if (frameHandle !== null) cancelFrame(frameHandle);
  frameHandle = null;
}

function applyResult(result) {
  if (result.events?.[0]?.type === 'invalid' && result.state === state) {
    playSound('invalid');
    showToast('That block does not fit.');
    return;
  }
  if (result.state !== state && ['placed', 'hammer', 'rainbow', 'shuffle', 'switcher'].includes(result.events[0]?.type)) {
    history.push(state);
    if (history.length > 20) history.shift();
  }
  const previousState = state;
  state = result.state;
  selectedPieceId = null;
  activeTool = null;
  for (const event of result.events) {
    if (event.type === 'placed') playSound('place');
    if (event.type === 'cleared' || event.type === 'rainbow') {
      playSound('clear');
      if (event.fruitCells?.length || event.apples) playSound('apple');
    }
    if (event.type === 'hammer') {
      playSound('button');
      if (event.fruitCells?.length || event.apples) playSound('apple');
    }
    if (event.type === 'won') playSound('win');
    if (event.type === 'lost') playSound('lose');
  }
  render();
  playEffects(result.events.map((event) => event.type === 'rainbow'
    ? { ...event, cells: event.cells.map((cell) => ({ ...cell, color: previousState.board[cell.y * BOARD_SIZE + cell.x]?.color })) }
    : event));
}

function boardCell(point) {
  if (point.x < BOARD_X || point.y < BOARD_Y || point.x >= BOARD_X + BOARD_SIZE_PX || point.y >= BOARD_Y + BOARD_SIZE_PX) return null;
  return { x: Math.floor((point.x - BOARD_X) / CELL), y: Math.floor((point.y - BOARD_Y) / CELL) };
}

function trayPieceAt(point) {
  if (point.y < 573 || point.y > 675) return null;
  const slot = Math.max(0, Math.min(2, Math.floor((point.x - 18) / 118)));
  return state.tray.find((piece, index) => (piece.slot ?? index) === slot) ?? null;
}

function nearestPieceCell(piece, origin, point) {
  return piece.cells.reduce((best, [x, y]) => {
    const centerX = origin.x + (x + 0.5) * PIECE_CELL;
    const centerY = origin.y + (y + 0.5) * PIECE_CELL;
    const distance = (point.x - centerX) ** 2 + (point.y - centerY) ** 2;
    return !best || distance < best.distance ? { cell: { x, y }, distance, centerX, centerY } : best;
  }, null);
}

function placementAt(point) {
  if (!drag) return { anchor: null, valid: false, magnetized: false };
  const cell = boardCell(point);
  if (cell) {
    const anchor = { x: cell.x - drag.grabCell.x, y: cell.y - drag.grabCell.y };
    return { anchor, valid: canPlace(state.board, drag.piece, anchor.x, anchor.y), magnetized: false };
  }
  let closest = null;
  for (let y = 0; y < BOARD_SIZE; y += 1) {
    for (let x = 0; x < BOARD_SIZE; x += 1) {
      if (!canPlace(state.board, drag.piece, x, y)) continue;
      const gx = x + drag.grabCell.x;
      const gy = y + drag.grabCell.y;
      const left = BOARD_X + gx * CELL;
      const top = BOARD_Y + gy * CELL;
      const dx = Math.max(left - point.x, 0, point.x - left - CELL);
      const dy = Math.max(top - point.y, 0, point.y - top - CELL);
      const distance = Math.hypot(dx, dy);
      if (!closest || distance < closest.distance) closest = { anchor: { x, y }, distance };
    }
  }
  if (closest && closest.distance <= CELL * MAGNET_RATIO) return { ...closest, valid: true, magnetized: true };
  return { anchor: null, valid: false, magnetized: false };
}

function beginDrag(piece, point) {
  const slot = piece.slot ?? state.tray.indexOf(piece);
  const origin = pieceOrigin(piece, slot);
  const nearest = nearestPieceCell(piece, origin, point);
  const fractionX = Math.max(0, Math.min(1, (point.x - (origin.x + nearest.cell.x * PIECE_CELL)) / PIECE_CELL));
  const fractionY = Math.max(0, Math.min(1, (point.y - (origin.y + nearest.cell.y * PIECE_CELL)) / PIECE_CELL));
  drag = {
    piece,
    start: point,
    point,
    grabCell: nearest.cell,
    grabOffset: { x: (nearest.cell.x + fractionX) * CELL, y: (nearest.cell.y + fractionY) * CELL },
    moved: false,
    anchor: null,
  };
}

function endDrag(point) {
  if (!drag) return;
  const current = drag;
  const moved = current.moved;
  const placement = moved ? placementAt(point) : null;
  drag = null;
  if (moved && placement?.valid && placement.anchor) {
    applyResult(placePiece(state, current.piece.id, placement.anchor.x, placement.anchor.y));
    return;
  }
  if (moved) {
    showToast('Drop a block on the board.');
    return;
  }
  if (activeTool === 'switcher') {
    applyResult(switchPieceColor(state, current.piece.id));
    return;
  }
  selectedPieceId = selectedPieceId === current.piece.id ? null : current.piece.id;
  activeTool = null;
  playSound('button');
  render();
}

function restartLevel(goNext = false) {
  clearEffects();
  state = goNext ? nextLevel(state) : restart(state);
  history = [];
  selectedPieceId = null;
  activeTool = null;
  modal = null;
  drag = null;
  playSound('button');
  render();
}

function handleModal(point) {
  if (point.x > 306 && point.y > 280 && point.y < 330) { modal = null; render(); return; }
  if (modal === 'settings') {
    if (point.y > 350 && point.y < 403) { toggleMusic(); playSound('button'); render(); return; }
    if (point.y > 404 && point.y < 452) { toggleEffects(); playSound('button'); render(); return; }
    if (point.y > 460 && point.y < 530) { restartLevel(); return; }
  } else if (modal === 'won') {
    if (point.y > 460 && point.y < 530) restartLevel(true);
  } else if (modal === 'lost') {
    if (point.y > 460 && point.y < 530) restartLevel();
  } else if (point.y > 460 && point.y < 535) {
    modal = null;
    render();
  }
}

function handleTap(point) {
  if (point.y >= 760 && point.y < 826 && point.x >= 24 && point.x < 374) {
    const index = Math.max(0, Math.min(4, Math.floor((point.x - 26) / 70)));
    const tool = Object.keys(TOOL_UNLOCK)[index];
    const required = TOOL_UNLOCK[tool];
    if (state.level < required) { showToast(`Unlocks at Level ${required}`); playSound('invalid'); return; }
    playSound('button');
    if (tool === 'rewind') {
      const previous = history.pop();
      if (!previous) return showToast('No move to rewind.');
      clearEffects();
      state = previous;
      selectedPieceId = null;
      activeTool = null;
      render();
      return;
    }
    if (tool === 'shuffle') return applyResult(shuffleTray(state));
    activeTool = activeTool === tool ? null : tool;
    selectedPieceId = null;
    render();
    return;
  }
  if (point.x < 100 && point.y < 125) { modal = 'settings'; render(); return; }
  if (point.x > 230 && point.x < 290 && point.y < 108) { modal = 'chest'; render(); return; }
  if (point.x > 230 && point.y > 675 && point.y < 750) { modal = 'village'; render(); return; }
  const cell = boardCell(point);
  if (cell) {
    const index = cell.y * BOARD_SIZE + cell.x;
    if (activeTool === 'hammer') return applyResult(removeCell(state, cell.x, cell.y));
    if (activeTool === 'lighting') return applyResult(removeColor(state, cell.x, cell.y));
    if (selectedPieceId !== null) return applyResult(placePiece(state, selectedPieceId, cell.x, cell.y));
    if (state.tray.length === 1 && !state.board[index]) return applyResult(placePiece(state, state.tray[0].id, cell.x, cell.y));
    if (state.board[index]) showToast('Select a block from the tray.');
  }
}

wx.onTouchStart((event) => {
  const touch = event.changedTouches?.[0] ?? event.touches?.[0];
  if (!touch) return;
  const point = toGamePoint(touch);
  unlockAudio();
  if (modal) { handleModal(point); return; }
  const piece = trayPieceAt(point);
  if (piece && state.status === 'playing') { beginDrag(piece, point); return; }
  drag = null;
  handleTap(point);
});

wx.onTouchMove((event) => {
  if (!drag) return;
  const touch = event.changedTouches?.[0] ?? event.touches?.[0];
  if (!touch) return;
  const point = toGamePoint(touch);
  drag.point = point;
  if (!drag.moved && Math.hypot(point.x - drag.start.x, point.y - drag.start.y) < 4) return;
  drag.moved = true;
  const placement = placementAt(point);
  drag.anchor = placement.anchor;
  drag.magnetized = placement.magnetized;
  render();
});

wx.onTouchEnd((event) => {
  const touch = event.changedTouches?.[0] ?? event.touches?.[0];
  if (drag && touch) endDrag(toGamePoint(touch));
});
wx.onTouchCancel(() => { if (drag) { drag = null; render(); } });
wx.onWindowResize?.(fit);

fit();
