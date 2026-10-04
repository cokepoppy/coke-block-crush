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
const BOARD_X = 22;
const BOARD_Y = 215;
const BOARD_SIZE_PX = 346;
const CELL = BOARD_SIZE_PX / BOARD_SIZE;
const PIECE_CELL = 22;
const MAGNET_RATIO = 0.4;
const COLORS = {
  green: ['#91ff78', '#4ad43d', '#2fae38'],
  pink: ['#ff79dc', '#df37bd', '#af1c8a'],
  blue: ['#82ceff', '#3189ed', '#194ea6'],
  yellow: ['#fff28a', '#f5bd27', '#bd7215'],
};
const FRUIT_NAMES = { apple: 'Apples', pear: 'Pears', avocado: 'Avocados', plum: 'Plums' };
const TOOL_UNLOCK = { hammer: 2, rewind: 3, shuffle: 4, switcher: 5, lighting: 6 };
const TOOL_ICON = { hammer: '⚒', rewind: '↶', shuffle: '✦', switcher: '↻', lighting: '✺' };

const canvas = wx.createCanvas();
const ctx = canvas.getContext('2d');
const assets = {};
for (const name of ['apple', 'pear', 'avocado', 'plum', 'cat-avatar', 'chest']) {
  const createImage = canvas.createImage?.bind(canvas) ?? wx.createImage.bind(wx);
  const image = createImage();
  image.onload = () => render();
  image.src = `assets/${name}.png`;
  assets[name] = image;
}

let state = createInitialState(1);
let selectedPieceId = null;
let activeTool = null;
let drag = null;
let history = [];
let modal = null;
let toast = '';
let toastUntil = 0;
let windowWidth = 390;
let windowHeight = 844;
let pixelRatio = 1;
let scale = 1;
let offsetX = 0;
let offsetY = 0;
let customFont = 'system-ui';
try { customFont = wx.loadFont('assets/LilitaOne-Regular.ttf') || customFont; } catch {}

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
  gradient.addColorStop(0, shades[0]);
  gradient.addColorStop(0.62, shades[1]);
  gradient.addColorStop(1, shades[2]);
  roundedRect(x + 1, y + 1, size - 2, size - 2, Math.max(2, size * 0.055), gradient, '#24294e', size > 30 ? 1.5 : 1);
  ctx.fillStyle = '#ffffff65';
  roundedRect(x + size * 0.1, y + size * 0.08, size * 0.72, Math.max(2, size * 0.07), 2, '#ffffff55');
  if (fruit) image(fruit, x + size * 0.13, y + size * 0.06, size * 0.74, size * 0.84);
  ctx.restore();
}

function drawHeader() {
  roundedRect(34, 58, 54, 54, 4, '#30305b', '#c8ad89', 2);
  image('cat-avatar', 36, 60, 50, 50);
  roundedRect(128, 61, 107, 18, 10, '#645b9a', '#d4c7e7', 2);
  const progress = Math.min(1, state.chestProgress / state.chestTarget);
  roundedRect(131, 64, Math.max(3, 100 * progress), 11, 6, '#e8d9ff');
  text(`${state.chestProgress}/${state.chestTarget}`, 181, 70, 12, '#fff', 'center', '#625278');
  image('chest', 239, 50, 36, 31);
  text(`Level ${state.level}`, 195, 107, 27, '#ffebfa', 'center', '#806bb0');
  roundedRect(145, 146, 96, 56, 7, '#35346ddd');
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
  if (state.movesLeft !== null) {
    roundedRect(297, 146, 68, 56, 7, '#35346ddd');
    text('MOVES', 331, 160, 13);
    text(state.movesLeft, 331, 183, 24, '#fff6b2');
  }
}

function drawBoard() {
  roundedRect(18, 211, 354, 354, 4, '#625f9f');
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
      ctx.strokeRect(px, py, CELL, CELL);
      const cell = state.board[y * BOARD_SIZE + x];
      if (cell) drawTile(px + 0.5, py + 0.5, CELL - 1, cell.color, fruitType(cell));
    }
  }

  if (drag?.moved && drag.anchor) {
    const valid = canPlace(state.board, drag.piece, drag.anchor.x, drag.anchor.y);
    ctx.save();
    ctx.shadowColor = valid ? '#fff09b' : '#f65d95';
    ctx.shadowBlur = valid ? 12 : 6;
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
  const cx = [71, 195, 319][slot] ?? 195;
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
  roundedRect(18, 573, 354, 102, 4, '#2c345f', '#625f9f', 4);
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
    ctx.shadowColor = '#13173599';
    ctx.shadowBlur = 9;
    ctx.shadowOffsetY = 6;
    drawPiece(drag.piece, x, y, CELL, 0.9);
    ctx.restore();
  }
}

function drawFooter() {
  roundedRect(237, 683, 133, 58, 25, '#f2c72a', '#a56013', 3);
  text('Village', 304, 713, 23, '#e2d6f2', 'center', '#8f75b7');
  text('!', 250, 685, 18, '#fff', 'center', '#a64b18');
  const tools = Object.keys(TOOL_UNLOCK);
  tools.forEach((tool, i) => {
    const x = 26 + i * 70;
    const unlocked = state.level >= TOOL_UNLOCK[tool];
    const active = activeTool === tool;
    roundedRect(x, 760, 58, 62, 14, active ? '#60588b' : '#292853', active ? '#ffe780' : unlocked ? '#b99548' : '#252348', 3);
    text(TOOL_ICON[tool], x + 29, 789, 29, unlocked ? '#ffe889' : '#87819e');
    if (!unlocked) text('🔒', x + 29, 811, 12);
  });
}

function drawToast(now) {
  if (!toast || now > toastUntil) return;
  roundedRect(63, 638, 264, 35, 12, '#2d275de8', '#9e8ad0', 2);
  text(toast, 195, 656, 14);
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
  bg.addColorStop(0.52, '#514d97');
  bg.addColorStop(0.78, '#5751a0');
  bg.addColorStop(1, '#322b5e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, DESIGN_W, DESIGN_H);
  drawHeader();
  drawBoard();
  drawTray();
  drawFooter();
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
  state = result.state;
  selectedPieceId = null;
  activeTool = null;
  for (const event of result.events) {
    if (event.type === 'placed') playSound('place');
    if (event.type === 'cleared') playSound('clear');
    if (event.type === 'won') {
      playSound('win');
      setTimeout(() => { if (state.status === 'won') { modal = 'won'; render(); } }, 500);
    }
    if (event.type === 'lost') {
      playSound('lose');
      setTimeout(() => { if (state.status === 'lost') { modal = 'lost'; render(); } }, 350);
    }
  }
  render();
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
  drag.anchor = placementAt(point).anchor;
  render();
});

wx.onTouchEnd((event) => {
  const touch = event.changedTouches?.[0] ?? event.touches?.[0];
  if (drag && touch) endDrag(toGamePoint(touch));
});
wx.onTouchCancel(() => { if (drag) { drag = null; render(); } });
wx.onWindowResize?.(fit);

fit();
