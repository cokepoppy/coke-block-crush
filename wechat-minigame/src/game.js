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
import { REWARDED_VIDEO_AD_UNIT_ID } from './ad-config.js';
import { createRewardedAdPlayer } from './ads.js';
import { ZH } from '../../src/locale-zh.js';

const DESIGN_W = 390;
const DESIGN_H = 844;
const MAX_PIXEL_RATIO = 2;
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
const TOOL_UNLOCK = { hammer: 2, rewind: 3, shuffle: 4, switcher: 5, lighting: 6 };
const TOOL_ICON = { hammer: '⚒', rewind: '↶', shuffle: '✦', switcher: '↻', lighting: '✺' };
const MODAL_LAYOUTS = {
  settings: { x: 37.5, y: 291, w: 315, h: 262, titleY: 335.5, closeY: 306, button: { x: 63.5, y: 476, w: 263, h: 50, label: ZH.restart, action: 'secondary' } },
  chest: { x: 37.5, y: 265.5, w: 315, h: 313, titleY: 310, closeY: 280.5, button: { x: 63.5, y: 501.5, w: 263, h: 50, label: ZH.keepPlaying, action: 'primary' } },
  village: { x: 37.5, y: 248.5, w: 315, h: 347, titleY: 293, closeY: 263.5, button: { x: 63.5, y: 518.5, w: 263, h: 50, label: ZH.backToPuzzle, action: 'primary' } },
  won: { x: 37.5, y: 277, w: 315, h: 290, titleY: 321.5, button: { x: 63.5, y: 490, w: 263, h: 50, label: ZH.nextLevel, action: 'primary' } },
  lost: { x: 37.5, y: 326, w: 315, h: 192, titleY: 370.5, button: { x: 63.5, y: 441, w: 263, h: 50, label: ZH.retryLevel, action: 'primary' } },
};

const canvas = wx.createCanvas();
const ctx = canvas.getContext('2d');
const rewardedAd = createRewardedAdPlayer(wx, REWARDED_VIDEO_AD_UNIT_ID);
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
    'cat-avatar': 'cat', chest: 'chest',
    // Web styles apply saturate(1.25) to booster art; the builder bakes it in.
    hammer: 'hammer-saturated', rewind: 'rewind-saturated',
    shuffle: 'shuffle-saturated', switcher: 'switcher-saturated', lighting: 'lighting-saturated',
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
const adUnlockedTools = new Set();
let drag = null;
let history = [];
let modal = null;
let toast = '';
let toastUntil = 0;
let effects = [];
let frameHandle = null;
let goalBumpAt = 0;
let goalBumpUntil = 0;
let modalOpenedAt = 0;
let windowWidth = 390;
let windowHeight = 844;
let pixelRatio = 1;
let scale = 1;
let offsetX = 0;
let offsetY = 0;
let modalBackdropCanvas = null;
let modalBackdropContext = null;
let customFont = 'system-ui';
try { customFont = wx.loadFont('assets/CokeRoundX.ttf') || customFont; } catch {}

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

function text(value, x, y, size, color = '#fff', align = 'center', outline = null, style = {}) {
  const weight = style.weight ?? 'normal';
  const family = style.family ? `"${style.family}", "PingFang SC", system-ui, sans-serif` : `"${customFont}", "PingFang SC", system-ui, sans-serif`;
  ctx.font = `${weight} ${size}px ${family}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const draw = () => drawTrackedText(value, x, y, style.letterSpacing ?? 0);
  for (const shadow of style.shadows ?? []) {
    ctx.save();
    ctx.shadowColor = shadow.color;
    ctx.shadowBlur = shadow.blur ?? 0;
    ctx.shadowOffsetX = shadow.x ?? 0;
    ctx.shadowOffsetY = shadow.y ?? 0;
    ctx.fillStyle = shadow.color;
    draw();
    ctx.restore();
  }
  if (outline) {
    ctx.strokeStyle = outline;
    ctx.lineWidth = style.outlineWidth ?? 1;
    if (style.letterSpacing) {
      drawTrackedText(value, x, y, style.letterSpacing, true);
    } else ctx.strokeText(String(value), x, y);
  }
  ctx.fillStyle = color;
  draw();
}

function drawTrackedText(value, x, y, spacing = 0, stroke = false) {
  const characters = [...String(value)];
  if (!spacing || characters.length < 2) {
    if (stroke) ctx.strokeText(String(value), x, y);
    else ctx.fillText(String(value), x, y);
    return;
  }

  const widths = characters.map((character) => ctx.measureText(character).width);
  const totalWidth = widths.reduce((sum, width) => sum + width, 0) + spacing * (characters.length - 1);
  let cursor = x;
  if (ctx.textAlign === 'center') cursor -= totalWidth / 2;
  else if (ctx.textAlign === 'right' || ctx.textAlign === 'end') cursor -= totalWidth;
  const alignment = ctx.textAlign;
  ctx.textAlign = 'left';
  characters.forEach((character, index) => {
    if (stroke) ctx.strokeText(character, cursor, y);
    else ctx.fillText(character, cursor, y);
    cursor += widths[index] + spacing;
  });
  ctx.textAlign = alignment;
}

function measureTextWidth(value, size, spacing = 0, weight = 'normal') {
  ctx.save();
  ctx.font = `${weight} ${size}px "${customFont}", system-ui, sans-serif`;
  const widths = [...String(value)].map((character) => ctx.measureText(character).width);
  ctx.restore();
  return widths.reduce((sum, width) => sum + width, 0) + spacing * Math.max(0, widths.length - 1);
}

function image(name, x, y, w, h, shadow = null) {
  const item = assets[name];
  if (!item?.complete || !item.width) return;
  if (shadow) {
    ctx.save();
    ctx.shadowColor = shadow.color;
    ctx.shadowBlur = shadow.blur ?? 0;
    ctx.shadowOffsetX = shadow.x ?? 0;
    ctx.shadowOffsetY = shadow.y ?? 0;
    ctx.drawImage(item, x, y, w, h);
    ctx.restore();
    return;
  }
  ctx.drawImage(item, x, y, w, h);
}

function imageContained(name, x, y, w, h, shadow = null) {
  const item = assets[name];
  if (!item?.complete || !item.width || !item.height) return;
  const scale = Math.min(w / item.width, h / item.height);
  const drawWidth = item.width * scale;
  const drawHeight = item.height * scale;
  image(name, x + (w - drawWidth) / 2, y + (h - drawHeight) / 2, drawWidth, drawHeight, shadow);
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

  // Recreate the browser tile's inset bevels with clipped strips. A Canvas
  // stroke sits on both sides of its path, while CSS inset shadows stay
  // inside the tile border.
  ctx.save();
  roundedRect(x + 0.75, y + 0.75, size - 1.5, size - 1.5, 2);
  ctx.clip();
  ctx.fillStyle = '#ffffff75';
  ctx.fillRect(x + 1.5, y + 1.5, size - 3, 2);
  ctx.fillRect(x + 1.5, y + 1.5, 2, size - 3);
  ctx.fillStyle = '#17234466';
  ctx.fillRect(x + 2, y + size - 4, size - 4, 3);
  ctx.fillRect(x + size - 5, y + 2, 3, size - 4);
  ctx.restore();

  ctx.fillStyle = '#ffffff47';
  roundedRect(x + 3, y + 2, Math.max(1, size - 7), 3, 1, '#ffffff47');
  if (fruit) {
    const small = size <= 22;
    const contentSize = size - 2;
    // Absolute CSS children are positioned from the tile's padding edge, one
    // pixel inside its border box.
    const boxX = x + 1 + contentSize * (small ? 0.12 : 0.14);
    const boxY = y + 1 + contentSize * (small ? 0.06 : 0.07);
    const boxWidth = contentSize * (small ? 0.75 : 0.72);
    const boxHeight = contentSize * (small ? 0.83 : 0.82);
    const fruitImage = assets[fruit];
    if (fruitImage?.width && fruitImage?.height) {
      // The web tile uses object-fit:contain; don't stretch square reference
      // sprites to the taller fruit-image box on Canvas.
      const fitScale = Math.min(boxWidth / fruitImage.width, boxHeight / fruitImage.height);
      const drawWidth = fruitImage.width * fitScale;
      const drawHeight = fruitImage.height * fitScale;
      image(fruit, boxX + (boxWidth - drawWidth) / 2, boxY + (boxHeight - drawHeight) / 2,
        drawWidth, drawHeight, { color: '#3a2b3a', blur: 1, x: 1, y: 1 });
    }
  }
  ctx.restore();
}

function drawHeader() {
  ctx.save();
  ctx.shadowColor = '#2523538a';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 3;
  roundedRect(36, 60, 50, 51, 2, '#30305b', '#c8ad89', 2);
  ctx.restore();
  image('cat-avatar', 37, 61, 48, 49);
  ctx.save();
  ctx.shadowColor = '#302a6866';
  ctx.shadowBlur = 2;
  ctx.shadowOffsetY = 2;
  roundedRect(129, 62, 105, 15, 11, '#645b9a', '#d4c7e7', 2);
  ctx.restore();
  const progress = Math.min(1, state.chestProgress / state.chestTarget);
  const fill = ctx.createLinearGradient(129, 62, 232, 75);
  fill.addColorStop(0, '#bba8f1');
  fill.addColorStop(1, '#f4e7ff');
  ctx.save();
  ctx.globalAlpha = 0.82;
  roundedRect(129, 62, Math.max(1, 103 * progress), 13, 7, fill);
  ctx.restore();
  text(`${state.chestProgress}/${state.chestTarget}`, 181.5, 69.5, 13, '#fff', 'center', null, {
    letterSpacing: 0.2,
    shadows: [{ x: 1, y: 2, blur: 1, color: '#625278' }],
  });
  image('chest', 234, 54, 35, 28, { color: '#30215488', blur: 2, y: 3 });
  text(ZH.level(state.level), 195, 108, 27, '#ffebfa', 'center', '#c6a7ed', {
    weight: 'bold',
    outlineWidth: 0.7,
    letterSpacing: 0.3,
    shadows: [{ x: 1, y: 3, color: '#65529c' }, { y: 4, blur: 3, color: '#352761aa' }],
  });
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
    const count = `${objectives[0].collected}/${objectives[0].target}`;
    const countWidth = measureTextWidth(count, 20, 0.6);
    const itemWidth = 37 + countWidth;
    const itemX = 193 - itemWidth / 2;
    image(objectives[0].kind, itemX, 151, 37, 46, { color: '#1a1746', blur: 1, x: 1, y: 2 });
    text(count, itemX + 37 + countWidth / 2, 174, 20, '#fff', 'center', null, {
      letterSpacing: 0.6,
      shadows: [{ x: 1, y: 2, color: '#262356' }, { x: -1, y: -1, color: '#d6cdf0' }],
    });
  } else {
    const objectiveItems = objectives.map((objective) => {
      const count = `${objective.collected}/${objective.target}`;
      return { objective, count, width: 36 + 1 + measureTextWidth(count, 17, 0.6) };
    });
    const contentStart = 103;
    const contentWidth = 184;
    const totalItemsWidth = objectiveItems.reduce((sum, item) => sum + item.width, 0);
    const gap = objectiveItems.length > 1 ? Math.max(3, (contentWidth - totalItemsWidth) / (objectiveItems.length - 1)) : 0;
    let itemX = contentStart;
    objectiveItems.forEach(({ objective, count, width }) => {
      const countWidth = measureTextWidth(count, 17, 0.6);
      image(objective.kind, itemX, 151, 36, 43, { color: '#1a1746', blur: 1, x: 1, y: 2 });
      text(count, itemX + 36 + 1 + countWidth / 2, 174, 17, '#fff', 'center', null, {
        letterSpacing: 0.6,
        shadows: [{ x: 1, y: 2, color: '#262356' }, { x: -1, y: -1, color: '#d6cdf0' }],
      });
      itemX += width + gap;
    });
    roundedRect(96, 146, 198, 56, 7, null, '#ffffff25', 1);
  }
  ctx.restore();
  if (state.movesLeft !== null) {
    roundedRect(297, 146, 68, 56, 7, '#35346ddd');
    text(ZH.moves, 331, 160, 10.5, '#fff', 'center');
    text(state.movesLeft, 331, 183, 24, '#fff6b2');
  }
}

function drawBoard() {
  // The web frame has a 1px outer box-shadow ring in addition to its fill.
  // A centered Canvas stroke leaves exactly that 1px visible outside.
  ctx.save();
  ctx.shadowColor = 'transparent';
  roundedRect(18, 211, 354, 354, 3, null, '#4a4884', 2);
  ctx.restore();
  ctx.save();
  ctx.shadowColor = '#272550aa';
  ctx.shadowBlur = 2;
  ctx.shadowOffsetY = 2;
  roundedRect(18, 211, 354, 354, 3, '#625f9f');
  ctx.restore();
  ctx.fillStyle = '#293255';
  ctx.fillRect(BOARD_X, BOARD_Y, BOARD_SIZE_PX, BOARD_SIZE_PX);
  const hoverCells = new Set();
  const dragPlacementValid = Boolean(drag?.moved && drag.anchor
    && canPlace(state.board, drag.piece, drag.anchor.x, drag.anchor.y));
  if (drag?.moved && drag.anchor) {
    for (const [dx, dy] of drag.piece.cells) hoverCells.add(`${drag.anchor.x + dx},${drag.anchor.y + dy}`);
  }
  for (let y = 0; y < BOARD_SIZE; y += 1) {
    for (let x = 0; x < BOARD_SIZE; x += 1) {
      const px = BOARD_X + x * CELL;
      const py = BOARD_Y + y * CELL;
      // The browser board uses :nth-child(odd), which alternates columns in
      // every row. Keep this pattern identical in the canvas port.
      const hovered = hoverCells.has(`${x},${y}`);
      ctx.fillStyle = hovered ? (dragPlacementValid ? '#465679' : '#653752')
        : x % 2 === 0 ? '#2c305c' : '#2d315e';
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
      const tileSize = CELL - 1;
      if (cell) {
        const pop = effects.find((effect) => effect.type === 'placed-pop' && effect.x === x && effect.y === y);
        if (pop) {
          const progress = Math.max(0, Math.min(1, (Date.now() - pop.start) / pop.duration));
          const eased = tilePopEase(progress);
          const scale = 0.55 + 0.45 * eased;
          ctx.save();
          ctx.translate(px + tileSize / 2, py + tileSize / 2);
          ctx.scale(scale, scale);
          drawTile(-tileSize / 2, -tileSize / 2, tileSize, cell.color, fruitType(cell), 0.45 + 0.55 * eased);
          ctx.restore();
        } else drawTile(px, py, tileSize, cell.color, fruitType(cell));
      }
    }
  }

  // The DOM board has its own 1px #333766 border inside the 4px frame. Paint
  // it after the cells, matching CSS's parent-border-over-children order.
  ctx.fillStyle = '#333766';
  ctx.fillRect(BOARD_X - 1, BOARD_Y - 1, BOARD_SIZE_PX + 2, 1);
  ctx.fillRect(BOARD_X - 1, BOARD_Y + BOARD_SIZE_PX, BOARD_SIZE_PX + 2, 1);
  ctx.fillRect(BOARD_X - 1, BOARD_Y, 1, BOARD_SIZE_PX);
  ctx.fillRect(BOARD_X + BOARD_SIZE_PX, BOARD_Y, 1, BOARD_SIZE_PX);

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
  roundedRect(20, 575, 350, 98, 2, '#2c345f', '#625f9f', 4);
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
    } else if (isDragging) drawPiece(piece, origin.x, origin.y, PIECE_CELL, 0.28);
    else drawPiece(piece, origin.x, origin.y, PIECE_CELL);
  }
  if (drag?.moved) {
    const { width, height } = pieceDimensions(drag.piece);
    const x = drag.anchor
      ? BOARD_X + drag.anchor.x * CELL
      : drag.point.x - drag.grabOffset.x;
    const y = drag.anchor
      ? BOARD_Y + drag.anchor.y * CELL
      : drag.point.y - drag.grabOffset.y;
    const liftProgress = bezierProgress((Date.now() - (drag.liftedAt ?? Date.now())) / 120, 0.18, 0.9, 0.28, 1);
    const valid = Boolean(drag.anchor && canPlace(state.board, drag.piece, drag.anchor.x, drag.anchor.y));
    const bodyScale = drag.magnetized ? 1.035 : 0.8 + 0.2 * liftProgress;
    const bodyOpacity = valid ? 0.8 + 0.16 * easeOut(liftProgress) : 0.6;
    ctx.save();
    ctx.translate(x + drag.grabOffset.x, y + drag.grabOffset.y);
    ctx.scale(bodyScale, bodyScale);
    ctx.translate(-x - drag.grabOffset.x, -y - drag.grabOffset.y);
    ctx.shadowColor = drag.magnetized ? '#fff09b' : '#13173599';
    ctx.shadowBlur = drag.magnetized ? 10 : 7;
    ctx.shadowOffsetY = drag.magnetized ? 5 : 8;
    drawPiece(drag.piece, x, y, CELL, bodyOpacity);
    ctx.restore();
  }
}

function drawFooter() {
  ctx.save();
  ctx.translate(303.5, 712);
  ctx.rotate(-Math.PI / 180);
  // Canvas gradients are fixed in the transform active at creation time.
  // Define this one in the same local space as the rotated CSS button.
  const village = ctx.createLinearGradient(0, -29, 0, 29);
  village.addColorStop(0, '#fff25a');
  village.addColorStop(0.44, '#f2d11a');
  village.addColorStop(1, '#dd9c09');
  ctx.shadowColor = '#2b2256aa';
  ctx.shadowBlur = 3;
  ctx.shadowOffsetY = 3;
  // CSS borders are painted inside the border box. Canvas strokes straddle
  // their path, so inset the path by half the stroke to keep the same bounds.
  roundedRect(-65, -27.5, 130, 55, 23.5, village, '#a56013', 3);
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  const inset = ctx.createLinearGradient(0, 19.5, 0, 27.5);
  inset.addColorStop(0, '#a7611300');
  inset.addColorStop(1, '#a76113');
  roundedRect(-62, 19.5, 124, 8, 8, inset);
  ctx.fillStyle = '#fff3a1';
  roundedRect(-61, -24.5, 122, 4, 3, '#fff3a1');
  ctx.restore();
  ctx.save();
  ctx.translate(303.5, 712);
  ctx.rotate(-Math.PI / 180);
  text(ZH.village, 0, 1, 23, '#e2d6f2', 'center', '#8f75b7', {
    outlineWidth: 1,
    shadows: [{ x: 1, y: 2, color: '#8a61a5' }, { y: 3, blur: 3, color: '#67435b' }],
  });
  ctx.restore();
  ctx.save();
  ctx.save();
  ctx.translate(303.5, 712);
  ctx.rotate(-Math.PI / 180);
  const alert = ctx.createLinearGradient(-42, -44, -42, -19);
  alert.addColorStop(0, '#f6671b');
  alert.addColorStop(1, '#d93612');
  ctx.shadowColor = '#76220e';
  ctx.shadowBlur = 2;
  roundedRect(-53.5, -43, 23, 23, 11.5, alert, '#a64b18', 2);
  ctx.restore();
  ctx.save();
  ctx.translate(303.5, 712);
  ctx.rotate(-Math.PI / 180);
  text('!', -42, -31.5, 19, '#fff', 'center', null, {
    shadows: [{ y: 1, blur: 2, color: '#76220e' }],
  });
  ctx.restore();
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
    // CSS uses a 3px border-box border and sizes the background artwork into
    // the 61x60px padding box. Keep the Canvas path inset by half its stroke so
    // the visible outer bounds match CSS, then draw the frame only inside it.
    roundedRect(x + 1.5, 761.5, 64, 63, 15.5, buttonFill,
      active ? '#ffe780' : unlocked ? '#b99548' : '#252348', 3);
    if (assets['power-up-frame']?.complete && assets['power-up-frame']?.width) {
      image('power-up-frame', x + 3, 763, 61, 60);
    }
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    roundedRect(x + 5, 764, 57, 5, 3, '#615a8d88');
    ctx.restore();
    ctx.save();
    ctx.translate(x + 33.5, 791);
    ctx.rotate(-8 * Math.PI / 180);
    if (assets[tool]?.complete && assets[tool]?.width) imageContained(tool, -21, -17, 42, 42, { color: '#100e32', blur: 2, y: 2 });
    else text(TOOL_ICON[tool], 0, 0, 34, unlocked ? '#ffe889' : '#87819e');
    ctx.restore();
    if (!unlocked) {
      if (assets.lock?.complete && assets.lock?.width) imageContained('lock', x + 26, 788, 21, 25, { color: '#18123e', blur: 2, y: 2 });
      else text('🔒', x + 36.5, 801, 20);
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
    if (drag?.moved) {
      const placement = placementAt(drag.point);
      drag.anchor = placement.anchor;
      drag.magnetized = placement.magnetized;
    }
    render(now);
    effects = effects.filter((effect) => now < effect.start + effect.duration);
    if (drag?.moved || effects.length || Date.now() < toastUntil || (modal && Date.now() - modalOpenedAt < 320)) animate();
  });
}

function queueEffect(effect, delay = 0, duration = 760) {
  // CSS animations start on the next paint after DOM insertion. The Web trace
  // shows an ~11 ms first-paint offset at the reference 60 Hz viewport.
  const queuedAt = Date.now();
  effects.push({
    ...effect,
    visibleFrom: queuedAt + delay,
    start: queuedAt + delay + 11,
    duration,
  });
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
  const fruitCells = event.fruitCells ?? (event.appleCells ?? []).map((cell) => ({ ...cell, fruit: 'apple' }));
  // The web inserts fruit before delayed cell flashes/shards, so those later
  // DOM nodes paint over the fruit. Keep the same Canvas z-order.
  for (const cell of fruitCells) queueEffect({ type: 'fruit-flight', x: cell.x, y: cell.y, fruit: cell.fruit ?? 'apple', destination: objectivePoint(cell.fruit ?? 'apple') }, 0, 720);
  if (fruitCells.length || event.apples) {
    goalBumpAt = Date.now() + 270;
    goalBumpUntil = goalBumpAt + 420;
    queueEffect({ type: 'goal-bump' }, 270, 420);
  }
  event.cells.forEach((cell, index) => {
    // The Web version creates these through setTimeout(0), then starts their
    // CSS animation on the next paint. Canvas queues directly, so include one
    // 60 Hz turn before the same per-cell stagger.
    const delay = 17 + index * 17;
    queueEffect({ type: 'clear-flash', x: cell.x, y: cell.y }, delay, 380);
    for (let i = 0; i < 7; i += 1) {
      const angle = ((cell.x * 11 + cell.y * 7 + i * 13) % 29) / 29 * Math.PI * 2;
      const distance = 23 + ((cell.x * 17 + cell.y * 13 + i * 19) % 49);
      const color = { pink: '#e42faf', blue: '#298eed', yellow: '#f5bd27', green: '#6eec4b' }[cell.color] ?? '#6eec4b';
      queueEffect({ type: 'shard', x: cell.x, y: cell.y, angle, distance, color, rotation: (i % 2 ? -1 : 1) * (95 + i * 28) }, delay, 820);
    }
    if (index % 2 === 0) queueBurst(BOARD_X + cell.x * CELL + CELL / 2, BOARD_Y + cell.y * CELL + CELL / 2, 4, index % 4 === 0 ? '#5beaff' : '#fff0b8', delay);
  });
}

function playEffects(events) {
  const placedTilesClearImmediately = events.some((event) => event.type === 'cleared' || event.type === 'rainbow');
  for (const event of events) {
    if (event.type === 'placed') {
      for (const { x, y } of event.cells) {
        // The web DOM removes newly placed tiles before the clear animation
        // starts, so it has no tile-pop there; only keep its placement burst.
        if (!placedTilesClearImmediately) queueEffect({ type: 'placed-pop', x, y }, 0, 260);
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
    if (event.type === 'shuffle') showToast(ZH.toast.shuffled);
    if (event.type === 'won') {
      for (let i = 0; i < 30; i += 1) {
        queueEffect({ type: 'spark', x: 35 + ((i * 71) % 320), y: 95 + ((i * 47) % 520), angle: -Math.PI / 2 + (i % 7) * 0.35, distance: 60 + (i % 5) * 16, color: ['#ffdf6e', '#ff79d2', '#66e9ff', '#7dff80'][i % 4] }, i * 30, 700);
      }
      setTimeout(() => { if (state.status === 'won') openModal('won'); }, 720);
    }
    if (event.type === 'lost') setTimeout(() => { if (state.status === 'lost') openModal('lost'); }, 420);
  }
  if (effects.length) animate();
}

function drawEffects(now) {
  for (const effect of effects) {
    if (now < effect.visibleFrom) continue;
    const progress = now < effect.start
      ? 0
      : Math.max(0, Math.min(1, (now - effect.start) / effect.duration));
    if (effect.type === 'spark') {
      const eased = easeOut(progress);
      const distance = effect.distance * eased;
      const x = effect.x + 0.5 + Math.cos(effect.angle) * distance;
      const y = effect.y + 0.5 + Math.sin(effect.angle) * distance;
      ctx.save();
      ctx.globalAlpha = 1 - eased;
      ctx.shadowColor = '#ffe65caa';
      ctx.shadowBlur = 9;
      ctx.fillStyle = effect.color;
      ctx.beginPath();
      ctx.arc(x, y, 4.5 * (1 - eased * 0.8), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (effect.type === 'board-glow') {
      const alpha = progress < 0.3 ? 1 : 1 - easeOut((progress - 0.3) / 0.7);
      const outerGlow = effect.early ? '#ed42e5' : '#4ba5ff';
      const midGlow = effect.early ? '#ffaaf6' : '#c4fbff';
      const innerGlow = effect.early ? '#fff0ff' : '#b8f4ff';
      const border = effect.early ? '#ffe1ff' : '#d9ffff';
      ctx.save();
      // CSS box-shadows spread beyond the 3px frame border. Approximate their
      // soft spread with translucent wide strokes plus the tighter glow pass.
      // The Web uses opaque CSS shadows with spread. Canvas paints its widened
      // source stroke as well, so tune its alpha separately from the border.
      ctx.globalAlpha = alpha * 0.55;
      ctx.strokeStyle = outerGlow;
      ctx.shadowColor = outerGlow;
      ctx.shadowBlur = 44;
      roundedRect(19.5, 212.5, 351, 351, 7, null, outerGlow, 13);
      ctx.globalAlpha = alpha * 0.75;
      ctx.strokeStyle = midGlow;
      ctx.shadowBlur = 18;
      roundedRect(19.5, 212.5, 351, 351, 7, null, midGlow, 7);
      ctx.save();
      ctx.beginPath();
      ctx.rect(BOARD_X, BOARD_Y, BOARD_SIZE_PX, BOARD_SIZE_PX);
      ctx.clip();
      ctx.globalAlpha = alpha * 0.9;
      ctx.strokeStyle = innerGlow;
      ctx.shadowColor = innerGlow;
      ctx.shadowBlur = 18;
      roundedRect(19.5, 212.5, 351, 351, 7, null, innerGlow, 3);
      ctx.restore();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = border;
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      roundedRect(19.5, 212.5, 351, 351, 7, null, border, 3);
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
        ctx.translate(centerX, y);
        ctx.scale(scaleX, 1);
        const gradient = ctx.createLinearGradient(-BOARD_SIZE_PX / 2, 0, BOARD_SIZE_PX / 2, 0);
        if (effect.fruit) {
          gradient.addColorStop(0, '#ffdc62aa');
          gradient.addColorStop(0.25, '#fff6b5');
          gradient.addColorStop(0.5, '#fff');
          gradient.addColorStop(0.75, '#fff2a3');
          gradient.addColorStop(1, '#ffcf36aa');
        } else {
          gradient.addColorStop(0, '#fff9');
          gradient.addColorStop(0.33, '#fff');
          gradient.addColorStop(0.67, '#fbe6ff');
          gradient.addColorStop(1, '#fff9');
        }
        ctx.fillStyle = gradient;
        ctx.fillRect(-BOARD_SIZE_PX / 2, -3, BOARD_SIZE_PX, 6);
      } else {
        const x = BOARD_X + effect.column * CELL + CELL / 2;
        const centerY = BOARD_Y + BOARD_SIZE_PX / 2;
        ctx.translate(x, centerY);
        ctx.scale(scaleX, 1);
        const gradient = ctx.createLinearGradient(0, -BOARD_SIZE_PX / 2, 0, BOARD_SIZE_PX / 2);
        gradient.addColorStop(0, '#fff9');
        gradient.addColorStop(1 / 3, '#fff');
        gradient.addColorStop(2 / 3, '#fbe6ff');
        gradient.addColorStop(1, '#fff9');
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
      const y = BOARD_Y + effect.y * CELL + CELL / 2 + 0.5 + (Math.sin(effect.angle) * effect.distance + 25) * eased;
      ctx.save();
      ctx.globalAlpha = 1 - eased;
      ctx.translate(x, y);
      ctx.rotate(effect.rotation * Math.PI / 180 * eased);
      ctx.scale(1 - eased * 0.65, 1 - eased * 0.65);
      ctx.fillStyle = effect.color;
      ctx.shadowColor = effect.color;
      ctx.shadowBlur = 5;
      ctx.beginPath();
      // Match clip-path: polygon(0 12%, 78% 0, 100% 63%, 38% 100%)
      // for the web's 12x11px shard, centered at the same half-pixel point.
      ctx.moveTo(-6, -4.18);
      ctx.lineTo(3.36, -5.5);
      ctx.lineTo(6, 1.43);
      ctx.lineTo(-1.44, 5.5);
      ctx.closePath();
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
      // The browser sprite is positioned at origin - (19px, 23px) with a
      // 43x50 box, so its transform origin sits 2.5x2px past the cell center.
      ctx.translate(originX + 2.5 + xOffset, originY + 2 + yOffset);
      ctx.scale(size, size);
      ctx.shadowColor = '#ffe87d';
      ctx.shadowBlur = 8;
      imageContained(effect.fruit, -21.5, -25, 43, 50);
      ctx.restore();
    } else if (effect.type === 'clear-banner') {
      let alpha = 1;
      let scale = 1;
      let y = effect.multi ? 391 : 348;
      let translateY = 0;
      if (progress < 0.15) {
        const t = easeOut(progress / 0.15);
        scale = 0.55 + 0.53 * t;
        translateY = 24 * (1 - t);
        alpha = t;
      } else if (progress > 0.68) {
        const t = easeOut((progress - 0.68) / 0.32);
        scale = 1.08 - 0.08 * t;
        translateY = -18 * t;
        alpha = 1 - t;
      }
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(195, y + translateY);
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
        text(ZH.winRibbon(Math.round((done / total) * 100)), 17, 4, 21, '#8df547', 'center', '#526222');
      } else {
        if (effect.combo > 1) {
          text(ZH.combo, -7, -27, 27, '#87ccff', 'right', '#fff', {
            outlineWidth: 1.5,
            shadows: [{ x: 2, y: 4, blur: 1, color: '#2c4d9a' }, { blur: 7, color: '#8dd9ff' }],
          });
          text(effect.combo, 34, -27, 43, '#ffae56', 'left', '#fff', {
            outlineWidth: 1.5,
            shadows: [{ x: 2, y: 4, blur: 1, color: '#a1472c' }],
          });
        }
        const praiseY = effect.combo > 1 ? 9 : -27;
        const praise = ZH.praise(effect.count >= 16);
        const textShadow = effect.count >= 16 ? '#8e284e' : '#2052a3';
        text(praise, 0, praiseY, 31, effect.count >= 16 ? '#ff615d' : '#62d8ff', 'center', '#fff', {
          outlineWidth: 1.4,
          shadows: [{ x: 2, y: 4, color: textShadow }],
        });
      }
      ctx.restore();
    }
  }
}

function drawModal(now = Date.now()) {
  if (!modal) return;

  // The web overlay uses backdrop-filter: blur(2px). Use a private snapshot
  // canvas where the WeChat runtime supports Canvas 2D filters, then retain
  // the same translucent fallback on older base libraries.
  if (modalBackdropCanvas && modalBackdropContext && 'filter' in ctx) {
    let contextSaved = false;
    try {
      modalBackdropContext.clearRect(0, 0, canvas.width, canvas.height);
      modalBackdropContext.drawImage(canvas, 0, 0, canvas.width, canvas.height);
      ctx.save();
      contextSaved = true;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.filter = `blur(${Math.max(1, 2 * pixelRatio * scale)}px)`;
      ctx.drawImage(modalBackdropCanvas, 0, 0, canvas.width, canvas.height);
      ctx.restore();
      contextSaved = false;
    } catch {
      // The overlay below remains usable on runtimes without offscreen blur.
      if (contextSaved) ctx.restore();
    }
  }

  ctx.fillStyle = '#1b1743aa';
  ctx.fillRect(0, 0, DESIGN_W, DESIGN_H);

  const layout = MODAL_LAYOUTS[modal];
  if (!layout) return;

  // Match the browser's panel-in animation: translateY(45px) scale(.75) to
  // its centered size with the same overshooting cubic-bezier curve.
  const progress = Math.max(0, Math.min(1, (now - modalOpenedAt) / 320));
  const entrance = bezierProgress(progress, 0.14, 1.45, 0.4, 1);
  const panelScale = 0.75 + 0.25 * entrance;
  const panelOffsetY = 45 * (1 - entrance);
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, entrance));
  ctx.translate(DESIGN_W / 2, DESIGN_H / 2 + panelOffsetY);
  ctx.scale(panelScale, panelScale);
  ctx.translate(-DESIGN_W / 2, -DESIGN_H / 2);

  // Mirror `linear-gradient(165deg, ...)` from .panel. CSS angles are measured
  // clockwise from the upward axis, and the gradient spans the panel's
  // projected bounds rather than the rectangle's 45-degree diagonal.
  const panelAngle = 165 * Math.PI / 180;
  const panelDx = Math.sin(panelAngle);
  const panelDy = -Math.cos(panelAngle);
  const panelHalfLength = (Math.abs(panelDx) * layout.w + Math.abs(panelDy) * layout.h) / 2;
  const panelCenterX = layout.x + layout.w / 2;
  const panelCenterY = layout.y + layout.h / 2;
  const panelGradient = ctx.createLinearGradient(
    panelCenterX - panelDx * panelHalfLength,
    panelCenterY - panelDy * panelHalfLength,
    panelCenterX + panelDx * panelHalfLength,
    panelCenterY + panelDy * panelHalfLength,
  );
  panelGradient.addColorStop(0, '#6965ac');
  panelGradient.addColorStop(0.65, '#463d83');
  panelGradient.addColorStop(1, '#35306c');
  ctx.save();
  ctx.shadowColor = '#17112b99';
  ctx.shadowBlur = 25;
  ctx.shadowOffsetY = 12;
  roundedRect(layout.x + 2.5, layout.y + 2.5, layout.w - 5, layout.h - 5, 21.5, panelGradient, '#d9bd7c', 5);
  ctx.restore();
  // The web panel has only a short top inset highlight and a 6px bottom
  // inset shade. Keep both confined to those source CSS regions.
  ctx.save();
  roundedRect(layout.x + 5, layout.y + 5, layout.w - 10, layout.h - 10, 19);
  ctx.clip();
  const topSheen = ctx.createLinearGradient(0, layout.y + 5, 0, layout.y + 17);
  topSheen.addColorStop(0, '#f5ecff77');
  topSheen.addColorStop(0.35, '#f5ecff30');
  topSheen.addColorStop(1, '#f5ecff00');
  ctx.fillStyle = topSheen;
  ctx.fillRect(layout.x + 5, layout.y + 5, layout.w - 10, 12);
  const bottomShade = ctx.createLinearGradient(0, layout.y + layout.h - 11, 0, layout.y + layout.h - 5);
  bottomShade.addColorStop(0, '#33286900');
  bottomShade.addColorStop(1, '#33286966');
  ctx.fillStyle = bottomShade;
  ctx.fillRect(layout.x + 5, layout.y + layout.h - 11, layout.w - 10, 6);
  ctx.restore();

  const title = { settings: ZH.settings, chest: ZH.chest, village: ZH.village, won: ZH.won, lost: ZH.lost }[modal];
  text(title, 195, layout.titleY, 31, '#fff7d2', 'center', '#a45c71', {
    weight: 'bold',
    outlineWidth: 1,
    shadows: [{ y: 3, blur: 1, color: '#713b7d' }],
  });
  if (modal === 'settings') {
    const settings = audioSettings();
    const settingsRows = [
      { label: ZH.music, enabled: settings.musicEnabled, y: 366 },
      { label: ZH.sounds, enabled: settings.effectsEnabled, y: 421 },
    ];
    for (const row of settingsRows) {
      roundedRect(63.5, row.y, 263, 43, 10, '#302b66aa');
      text(row.label, 75, row.y + 21.5, 18, '#f9f3ff', 'left');
      const toggleFill = ctx.createLinearGradient(0, row.y + 8, 0, row.y + 35);
      toggleFill.addColorStop(0, row.enabled ? '#64dc80' : '#a19ab8');
      toggleFill.addColorStop(1, row.enabled ? '#36b95b' : '#7d7599');
      roundedRect(258.5, row.y + 8, 58, 27, 12, toggleFill, '#e7d6fb', 2);
      text(row.enabled ? ZH.enabled : ZH.disabled, 287.5, row.y + 21.5, 12.5, '#fff');
    }
    button(layout.button.label, layout.button.x, layout.button.y, layout.button.w, layout.button.h, layout.button.action);
  } else if (modal === 'chest') {
    image('chest', 145, 340.5, 100, 85);
    text(ZH.chestProgress(state.chestProgress), 195, 450, 17, '#f9f3ff');
    text(ZH.nextTreasure, 195, 473, 17, '#f9f3ff');
    button(layout.button.label, layout.button.x, layout.button.y, layout.button.w, layout.button.h, layout.button.action);
  } else if (modal === 'village') {
    const map = ctx.createLinearGradient(0, 324.5, 0, 439.5);
    map.addColorStop(0, '#88b7cf');
    map.addColorStop(0.6, '#7ab77b');
    map.addColorStop(0.61, '#5e9956');
    map.addColorStop(1, '#5e9956');
    roundedRect(63.5, 324.5, 263, 115, 12, map);
    text('🌲', 111, 408, 55, '#ffffff');
    text('🏡', 195, 408, 55, '#ffffff');
    text('🍄', 279, 408, 55, '#ffffff');
    text(ZH.villageLine1, 195, 467, 17, '#f9f3ff');
    text(ZH.villageLine2, 195, 490, 17, '#f9f3ff');
    button(layout.button.label, layout.button.x, layout.button.y, layout.button.w, layout.button.h, layout.button.action);
  } else if (modal === 'won') {
    const collected = state.objectives.map((item) => ZH.objective(item)).join(' · ');
    const fruits = state.objectives;
    const totalWidth = fruits.length * 58 + Math.max(0, fruits.length - 1) * 12;
    fruits.forEach((item, index) => imageContained(item.kind, (DESIGN_W - totalWidth) / 2 + index * 70, 352, 58, 66));
    const copyLines = fruits.length > 1 ? [collected] : [collected, ZH.score(state.score)];
    if (copyLines.length === 1) text(copyLines[0], 195, 450, 15, '#f9f3ff');
    else {
      text(copyLines[0], 195, 439, 15, '#f9f3ff');
      text(copyLines[1], 195, 462, 18, '#fff6b2');
    }
    button(layout.button.label, layout.button.x, layout.button.y, layout.button.w, layout.button.h, layout.button.action);
  } else {
    const remaining = state.objectives.map((item) => ZH.remainingObjective(item)).join('、');
    text('还需收集：' + remaining, 195, 412.5, 17, '#f9f3ff');
    button(layout.button.label, layout.button.x, layout.button.y, layout.button.w, layout.button.h, layout.button.action);
  }
  if (layout.closeY !== undefined) drawModalClose(322, layout.closeY + 15.5);
  ctx.restore();
}

function drawModalClose(cx, cy) {
  const fill = ctx.createLinearGradient(cx, cy - 15, cx, cy + 15);
  fill.addColorStop(0, '#ef806a');
  fill.addColorStop(1, '#d95144');
  roundedRect(cx - 15.5, cy - 15.5, 31, 31, 16, fill, '#963f37', 2);
  text('×', cx, cy + 0.5, 21, '#fff', 'center', null, { family: 'Arial' });
}

function button(label, x, y, w, h, action) {
  const secondary = action === 'secondary';
  const fill = ctx.createLinearGradient(0, y, 0, y + h);
  if (secondary) {
    fill.addColorStop(0, '#a6f5ff');
    fill.addColorStop(0.55, '#40c0e6');
    fill.addColorStop(1, '#1778b5');
  } else {
    fill.addColorStop(0, '#fff78d');
    fill.addColorStop(0.55, '#ffc831');
    fill.addColorStop(1, '#e78d0f');
  }
  ctx.save();
  ctx.shadowColor = '#28184c';
  ctx.shadowBlur = 3;
  ctx.shadowOffsetY = 3;
  // CSS buttons use border-box sizing; inset the centered Canvas stroke so
  // the outer edge stays at the measured DOM bounds.
  roundedRect(x + 1.5, y + 1.5, w - 3, h - 3, 13.5, fill, secondary ? '#2c6e9a' : '#9b590e', 3);
  ctx.restore();
  // Match the two hard inset shadows from .panel-button.
  ctx.save();
  roundedRect(x + 3, y + 3, w - 6, h - 6, 12);
  ctx.clip();
  ctx.fillStyle = secondary ? '#b0ecfa' : '#fff6a8';
  ctx.fillRect(x + 3, y + 3, w - 6, 3);
  ctx.fillStyle = secondary ? '#12618f' : '#c67910';
  ctx.fillRect(x + 3, y + h - 6, w - 6, 3);
  ctx.restore();
  ctx.save();
  ctx.shadowColor = '#28184c';
  ctx.shadowBlur = 3;
  ctx.shadowOffsetY = 3;
  text(label, x + w / 2, y + h / 2 + 1, 21, secondary ? '#fff' : '#75503e', 'center', null, {
    shadows: [{ y: secondary ? 2 : 1, color: secondary ? '#205e96' : '#fff4c5' }],
  });
  ctx.restore();
}

function openModal(kind) {
  modal = kind;
  modalOpenedAt = Date.now();
  render();
  animate();
}

function pointInRect(point, rect) {
  return point.x >= rect.x && point.x <= rect.x + rect.w && point.y >= rect.y && point.y <= rect.y + rect.h;
}

function handleModal(point) {
  const layout = MODAL_LAYOUTS[modal];
  if (!layout) return;
  if (layout.closeY !== undefined && pointInRect(point, { x: 306.5, y: layout.closeY, w: 31, h: 31 })) {
    modal = null;
    modalOpenedAt = 0;
    render();
    return;
  }

  if (modal === 'settings') {
    if (point.x >= 258.5 && point.x <= 316.5 && point.y >= 374 && point.y <= 401) {
      toggleMusic();
      playSound('button');
      openModal('settings');
      return;
    }
    if (point.x >= 258.5 && point.x <= 316.5 && point.y >= 429 && point.y <= 456) {
      toggleEffects();
      playSound('button');
      openModal('settings');
      return;
    }
  }

  if (pointInRect(point, layout.button)) {
    if (modal === 'settings') restartLevel();
    else if (modal === 'won') restartLevel(true);
    else if (modal === 'lost') restartLevel();
    else {
      modal = null;
      modalOpenedAt = 0;
      render();
    }
    return;
  }

  if (!pointInRect(point, layout) && state.status === 'playing') {
    modal = null;
    modalOpenedAt = 0;
    render();
  }
}

function render(now = Date.now()) {
  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  ctx.clearRect(0, 0, windowWidth, windowHeight);
  const viewportBackground = ctx.createLinearGradient(0, 0, 0, windowHeight);
  viewportBackground.addColorStop(0, '#3c396e');
  viewportBackground.addColorStop(0.13, '#494583');
  viewportBackground.addColorStop(0.51, '#514d97');
  viewportBackground.addColorStop(0.76, '#5751a0');
  viewportBackground.addColorStop(0.94, '#49417e');
  viewportBackground.addColorStop(1, '#322b5e');
  ctx.fillStyle = viewportBackground;
  ctx.fillRect(0, 0, windowWidth, windowHeight);
  ctx.setTransform(pixelRatio * scale, 0, 0, pixelRatio * scale, pixelRatio * offsetX, pixelRatio * offsetY);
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
  drawModal(now);
}

function fit() {
  const info = wx.getSystemInfoSync();
  windowWidth = info.windowWidth;
  windowHeight = info.windowHeight;
  // A 3x or 4x backing store multiplies every clear, gradient and glow pixel
  // during a full-screen drag frame. 2x keeps text and sprites crisp while
  // avoiding the quadratic cost on high-density phones.
  pixelRatio = Math.min(MAX_PIXEL_RATIO, Math.max(1, info.pixelRatio || 1));
  scale = Math.min(windowWidth / DESIGN_W, windowHeight / DESIGN_H);
  offsetX = (windowWidth - DESIGN_W * scale) / 2;
  offsetY = (windowHeight - DESIGN_H * scale) / 2;
  canvas.width = windowWidth * pixelRatio;
  canvas.height = windowHeight * pixelRatio;
  try {
    if (!modalBackdropCanvas && typeof wx.createOffscreenCanvas === 'function') {
      modalBackdropCanvas = wx.createOffscreenCanvas({ type: '2d', width: canvas.width, height: canvas.height });
      modalBackdropContext = modalBackdropCanvas.getContext('2d');
    } else if (modalBackdropCanvas) {
      modalBackdropCanvas.width = canvas.width;
      modalBackdropCanvas.height = canvas.height;
    }
  } catch {
    modalBackdropCanvas = null;
    modalBackdropContext = null;
  }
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
    showToast(ZH.toast.invalid);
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
    showToast(ZH.toast.dropPiece);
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
  modalOpenedAt = 0;
  drag = null;
  playSound('button');
  render();
}

function handleTap(point) {
  if (point.y >= 760 && point.y < 826 && point.x >= 24 && point.x < 374) {
    const index = Math.max(0, Math.min(4, Math.floor((point.x - 26) / 70)));
    const tool = Object.keys(TOOL_UNLOCK)[index];
    const required = TOOL_UNLOCK[tool];
    if (state.level < required && !adUnlockedTools.has(tool)) {
      if (rewardedAd.isConfigured()) {
        wx.showModal({
          title: '临时解锁道具',
          content: `完整观看一段视频，可临时使用一次${ZH.toolName(tool)}。`,
          confirmText: '观看视频',
          cancelText: '暂不观看',
          success: async ({ confirm }) => {
            if (!confirm) return;
            const completed = await rewardedAd.show();
            if (!completed) {
              showToast('视频未完整播放，暂未解锁道具');
              playSound('invalid');
              return;
            }
            adUnlockedTools.add(tool);
            showToast(`${ZH.toolName(tool)}已临时解锁`);
            handleTap(point);
          },
        });
      } else {
        showToast(ZH.toast.unlock(required));
        playSound('invalid');
      }
      return;
    }
    playSound('button');
    if (tool === 'rewind') {
      const previous = history.pop();
      if (!previous) return showToast(ZH.toast.noUndo);
      clearEffects();
      state = previous;
      selectedPieceId = null;
      activeTool = null;
      render();
      return;
    }
    if (tool === 'shuffle') return applyResult(shuffleTray(state));
    activeTool = activeTool === tool ? null : tool;
    if (adUnlockedTools.has(tool)) adUnlockedTools.delete(tool);
    selectedPieceId = null;
    render();
    return;
  }
  if (point.x < 100 && point.y < 125) { openModal('settings'); return; }
  if (point.x > 230 && point.x < 290 && point.y < 108) { openModal('chest'); return; }
  if (point.x > 230 && point.y > 675 && point.y < 750) { openModal('village'); return; }
  const cell = boardCell(point);
  if (cell) {
    const index = cell.y * BOARD_SIZE + cell.x;
    if (activeTool === 'hammer') return applyResult(removeCell(state, cell.x, cell.y));
    if (activeTool === 'lighting') return applyResult(removeColor(state, cell.x, cell.y));
    if (selectedPieceId !== null) return applyResult(placePiece(state, selectedPieceId, cell.x, cell.y));
    if (state.tray.length === 1 && !state.board[index]) return applyResult(placePiece(state, state.tray[0].id, cell.x, cell.y));
    if (state.board[index]) showToast(ZH.toast.selectPiece);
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
  if (!drag.moved) drag.liftedAt = Date.now();
  drag.moved = true;
  // Touch callbacks may arrive faster than the display refresh rate. Keep the
  // newest point and coalesce hit-testing + drawing into the next frame.
  animate();
});

wx.onTouchEnd((event) => {
  const touch = event.changedTouches?.[0] ?? event.touches?.[0];
  if (drag && touch) endDrag(toGamePoint(touch));
});
wx.onTouchCancel(() => { if (drag) { drag = null; render(); } });
wx.onWindowResize?.(fit);

fit();

// Read-only bridge for deterministic Canvas-harness tests; production WeChat
// never sets this property, so the native game exposes no debug state.
if (wx.__BLOCK_CRUSH_TEST_HOOKS__) {
  wx.__BLOCK_CRUSH_TEST_HOOKS__.snapshot = () => ({
    level: state.level,
    moves: state.moves,
    score: state.score,
    chestProgress: state.chestProgress,
    board: state.board.map((cell) => cell ? { color: cell.color, fruit: cell.fruit ?? null } : null),
    tray: state.tray.map((piece) => ({ id: piece.id, cells: piece.cells })),
    drag: drag ? {
      moved: drag.moved,
      point: { ...drag.point },
      anchor: drag.anchor ? { ...drag.anchor } : null,
      magnetized: Boolean(drag.magnetized),
    } : null,
    scale,
    offsetX,
    offsetY,
    pixelRatio,
    viewport: { width: windowWidth, height: windowHeight },
  });
}
