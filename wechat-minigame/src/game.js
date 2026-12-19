import {
  ADVENTURE_MAP_CELLS,
  ADVENTURE_MAP_ROWS,
  ADVENTURE_TOTAL_LEVELS,
  GEM_STYLES,
  GRID_SIZE,
  PALETTE,
  advanceActivePlayTime,
  advanceToNextLevel,
  applyRescue,
  canPlaceOnBoard,
  createClassicState,
  createInitialState,
  findInteractiveHint,
  getBoardOccupancy,
  getCollectProgress,
  getPreviewClears,
  hasAnyPlacement,
  placePiece,
  restartClassic,
  restartLevel,
} from '../../src/engine.js';
import {
  attemptAutoStartMusic,
  audioSettings,
  getAudioAudit,
  getAudioLog,
  playBlast,
  playClear,
  playClick,
  playFail,
  playHover,
  playPlace,
  playRevive,
  playWarn,
  playWin,
  setAdAudioPaused,
  setAudioPaused,
  toggleEffects,
  toggleMusic,
  unlockAudio,
} from './audio.js';
import {
  BANNER_AD_INTERVAL_SEC,
  BANNER_AD_UNIT_ID,
  INTERSTITIAL_AD_UNIT_ID,
  INTERSTITIAL_LEVEL_CADENCE,
  INTERSTITIAL_MIN_COOLDOWN_MS,
  INTERSTITIAL_START_LEVEL,
  REWARDED_VIDEO_AD_UNIT_ID,
} from './ad-config.js';
import {
  createBannerAdPlayer,
  createInterstitialAdPlayer,
  createRewardedAdPlayer,
} from './ads.js';
import { createGameClubController } from './game-club.js';
import {
  DESIGN_H,
  DESIGN_W,
  computeWeChatLayout,
  readWeChatViewportMetrics,
  rectsOverlap,
} from './layout.js';
import { ZH } from '../../src/locale-zh.js';

const INK = '#19224D';
const FONT_UI = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif';
const PROGRESS_KEY = 'block-blast-ios-store.progress.v1';
const LOADING_DURATION_MS = 800;
const BUILD_WATERMARK = 'v1.9.131_109_B';

const CLASSIC_THEMES = Object.freeze([
  {
    id: 'cobalt',
    name: ZH.themeNames[0],
    bgTop: '#38529E',
    bgMid: '#3E5BA8',
    bgBot: '#344C93',
    boardFrame: '#556EB8',
    boardBg: '#1D254D',
    cellBg: '#232C5C',
    cellStroke: '#182046',
  },
  {
    id: 'emerald',
    name: ZH.themeNames[1],
    bgTop: '#1A535C',
    bgMid: '#216A73',
    bgBot: '#15444C',
    boardFrame: '#388D96',
    boardBg: '#102B31',
    cellBg: '#153840',
    cellStroke: '#0C2126',
  },
  {
    id: 'amber_night',
    name: ZH.themeNames[2],
    bgTop: '#56346B',
    bgMid: '#683E7D',
    bgBot: '#462958',
    boardFrame: '#8E5CA8',
    boardBg: '#29173A',
    cellBg: '#331D48',
    cellStroke: '#1F102E',
  },
]);

let LAYOUT = computeWeChatLayout();

const canvas = wx.createCanvas();
const ctx = canvas.getContext('2d');
const rewardedAd = createRewardedAdPlayer(wx, REWARDED_VIDEO_AD_UNIT_ID);
const interstitialAd = createInterstitialAdPlayer(wx, INTERSTITIAL_AD_UNIT_ID, {
  startLevel: INTERSTITIAL_START_LEVEL,
  cadence: INTERSTITIAL_LEVEL_CADENCE,
  minCooldownMs: INTERSTITIAL_MIN_COOLDOWN_MS,
});
let bannerHeightPx = 0;
const bannerAd = createBannerAdPlayer(wx, BANNER_AD_UNIT_ID, {
  adIntervals: BANNER_AD_INTERVAL_SEC,
  onResize: ({ height }) => {
    const nextH = Number.isFinite(height) && height > 0 ? height : 0;
    if (nextH !== bannerHeightPx) {
      bannerHeightPx = nextH;
      resize();
    }
  },
});
const gameClub = createGameClubController(wx, {
  icon: 'white',
  rect: LAYOUT.gameClubRectClient,
});
const interstitialOffers = [];

let customFont = '';
try {
  customFont = wx.loadFont?.('assets/CokeRoundX.ttf') || '';
} catch {}

function fontSpec(weight, size) {
  return customFont ? `${weight} ${size}px "${customFont}", ${FONT_UI}` : `${weight} ${size}px ${FONT_UI}`;
}

function loadProgress() {
  try {
    const raw = wx.getStorageSync?.(PROGRESS_KEY);
    if (!raw) {
      return { bestScore: 0, classicBestScore: 0, highestLevel: 1, currentLevel: 1, classicThemeIdx: 0 };
    }
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return {
      bestScore: Math.max(0, Number(parsed?.bestScore) || 0),
      classicBestScore: Math.max(0, Number(parsed?.classicBestScore) || 0),
      highestLevel: Math.max(1, Math.min(ADVENTURE_TOTAL_LEVELS, Number(parsed?.highestLevel) || 1)),
      currentLevel: Math.max(1, Math.min(ADVENTURE_TOTAL_LEVELS, Number(parsed?.currentLevel) || 1)),
      classicThemeIdx: Math.max(0, Math.min(CLASSIC_THEMES.length - 1, Number(parsed?.classicThemeIdx) || 0)),
    };
  } catch {
    return { bestScore: 0, classicBestScore: 0, highestLevel: 1, currentLevel: 1, classicThemeIdx: 0 };
  }
}

function saveProgress(next) {
  try {
    wx.setStorageSync?.(PROGRESS_KEY, JSON.stringify({
      bestScore: Math.max(0, Number(next.bestScore) || 0),
      classicBestScore: Math.max(0, Number(next.classicBestScore) || 0),
      highestLevel: Math.max(1, Math.min(ADVENTURE_TOTAL_LEVELS, Number(next.highestLevel) || 1)),
      currentLevel: Math.max(1, Math.min(ADVENTURE_TOTAL_LEVELS, Number(next.currentLevel) || 1)),
      classicThemeIdx: Math.max(0, Math.min(CLASSIC_THEMES.length - 1, Number(next.classicThemeIdx) || 0)),
    }));
  } catch {}
}

const initialSaved = loadProgress();
let progress = { ...initialSaved };

// 5-screen native state machine: 'loading' | 'home' | 'map' | 'adventure' | 'classic'
let screen = 'loading';
const loadingStartedAt = Date.now();
let selectedMapLevel = Math.min(progress.highestLevel, Math.max(1, progress.currentLevel));

let state = createInitialState(selectedMapLevel, {
  bestScore: progress.bestScore,
  highestLevel: progress.highestLevel,
});

let displayScore = state.score;
let dragging = null;
let modal = null; // null | 'settings' | 'won' | 'lost' | 'sim_ad'
let modalOpenedAt = 0;
let deadTimer = null;
let winTimer = null;
let simAdState = null; // { startedAt, durationMs, ready }
let adActionLock = false;
let toast = '';
let toastUntil = 0;
let dangerBanner = '';

let particles = [];
let flyingGems = [];
let confetti = [];
let shockRings = [];
let winStarsEarned = 3;
let floatingTexts = [];
let clearBeams = [];
let placePops = [];
let shakeMag = 0;
let gameOverWave = 0;
let animEvents = 0;

let windowWidth = LAYOUT.windowWidth;
let windowHeight = LAYOUT.windowHeight;
let pixelRatio = LAYOUT.pixelRatio;
let scale = LAYOUT.scale;
let offsetX = LAYOUT.offsetX;
let offsetY = LAYOUT.offsetY;
let hudY = LAYOUT.hudY;

let frameHandle = null;
let lastFrameTs = 0;
let appHidden = false;
let buttonRects = {};
let gemGoalCenters = {};
let activeTopRectsLogical = {};

// Compute gameplay board & tray geometry cleanly below LAYOUT.hudY with NO bottom restart button,
// matching Screenshot 5 (Adventure) & Screenshot 6 (Classic) proportions on all viewports.
function computePlayGeometry() {
  const topBarY = LAYOUT.hudY;
  const topBarH = 38;
  const goalAreaTop = topBarY + topBarH + 4;
  const goalAreaH = 74;
  const boardMinTop = goalAreaTop + goalAreaH + 8;

  const usableBottom = LAYOUT.usableBottomLogical;
  const defaultBoardSize = 358;
  const minBoardSize = 296;
  const defaultGapBoardTray = 26;
  const defaultTrayH = 132;
  const defaultBottomPad = 24;

  let boardY = Math.max(182, boardMinTop);
  let boardSize = defaultBoardSize;
  let gapBoardTray = defaultGapBoardTray;
  let trayH = defaultTrayH;

  const needed = defaultBoardSize + defaultGapBoardTray + defaultTrayH + defaultBottomPad;
  const availFromPref = usableBottom - boardY;
  if (availFromPref < needed) {
    boardY = boardMinTop;
    const avail = usableBottom - boardY;
    const deficit = needed - avail;
    if (deficit > 0) {
      trayH = Math.max(96, defaultTrayH - Math.ceil(deficit * 0.45));
      gapBoardTray = Math.max(12, defaultGapBoardTray - Math.ceil(deficit * 0.25));
      const rem = avail - gapBoardTray - trayH - 12;
      boardSize = Math.max(minBoardSize, Math.min(defaultBoardSize, Math.floor(rem)));
    }
  }

  const boardPad = boardSize < 330 ? 7 : 8;
  const cellGap = 2;
  const cellSize = (boardSize - boardPad * 2 - 7 * cellGap) / 8;
  const boardX = (DESIGN_W - boardSize) / 2;
  const trayY = boardY + boardSize + gapBoardTray;
  const slotCenterY = trayY + trayH / 2;
  const maxSlotH = Math.max(88, trayH - 12);
  const slotCenters = [
    { x: 78, y: slotCenterY },
    { x: 195, y: slotCenterY },
    { x: 312, y: slotCenterY },
  ];

  return {
    topBarY,
    topBarH,
    goalAreaTop,
    goalAreaH,
    boardX,
    boardY,
    boardSize,
    boardPad,
    cellSize,
    cellGap,
    trayY,
    trayH,
    maxSlotW: 102,
    maxSlotH,
    slotCenters,
  };
}

let PLAY = computePlayGeometry();

// ==================== Drawing Primitives ====================
function roundRectPath(x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawOutlinedText(value, x, y, {
  font = fontSpec('900', 16),
  fill = '#ffffff',
  stroke = INK,
  lineWidth = 4,
  align = 'center',
  baseline = 'middle',
} = {}) {
  ctx.save();
  ctx.font = font;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  if (lineWidth > 0) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.strokeText(String(value), x, y);
  }
  ctx.fillStyle = fill;
  ctx.fillText(String(value), x, y);
  ctx.restore();
}

function draw3DButton(x, y, w, h, {
  radius = 14,
  topColor = '#fef08a',
  botColor = '#f59e0b',
  borderColor = INK,
  borderWidth = 2.4,
  shadowY = 4,
  shadowColor = null,
  text = '',
  textColor = '#ffffff',
  textShadow = 'rgba(0,0,0,0.28)',
  font = fontSpec('900', 16),
  disabled = false,
  badgeText = '',
} = {}) {
  ctx.save();
  if (shadowY > 0) {
    roundRectPath(x, y + shadowY, w, h, radius);
    ctx.fillStyle = shadowColor || borderColor;
    ctx.fill();
  }
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  if (disabled) {
    grad.addColorStop(0, '#cbd5e1');
    grad.addColorStop(1, '#94a3b8');
  } else {
    grad.addColorStop(0, topColor);
    grad.addColorStop(1, botColor);
  }
  roundRectPath(x, y, w, h, radius);
  ctx.fillStyle = grad;
  ctx.fill();

  // Top gloss sheen
  ctx.save();
  roundRectPath(x + 2, y + 2, w - 4, h * 0.42, Math.max(4, radius - 2));
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fill();
  ctx.restore();

  if (borderWidth > 0) {
    roundRectPath(x, y, w, h, radius);
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = borderWidth;
    ctx.stroke();
  }

  if (text) {
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (textShadow && !disabled) {
      ctx.fillStyle = textShadow;
      ctx.fillText(String(text), x + w / 2, y + h / 2 + 2);
    }
    ctx.fillStyle = disabled ? '#475569' : textColor;
    ctx.fillText(String(text), x + w / 2, y + h / 2 + 0.5);
  }

  if (badgeText) {
    const str = String(badgeText);
    const bw = Math.max(34, str.length * 11 + 12);
    const bh = 18;
    const bx = x + w - bw - 4;
    const by = y - 7;
    roundRectPath(bx, by, bw, bh, bh / 2);
    ctx.fillStyle = '#1e1b4b';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#fde047';
    ctx.stroke();
    ctx.font = fontSpec('900', 10);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fef08a';
    ctx.fillText(str, bx + bw / 2, by + bh / 2 + 0.3);
  }
  ctx.restore();
}

function wrapLines(text, maxWidth, font) {
  ctx.save();
  ctx.font = font;
  const chars = [...String(text)];
  const lines = [];
  let line = '';
  for (const ch of chars) {
    const next = line + ch;
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line);
      line = ch;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  ctx.restore();
  return lines;
}

// ==================== High-Craft Vector Icons & Materials ====================
function drawCrownIcon(cx, cy, size, tilt = 0) {
  ctx.save();
  ctx.translate(cx, cy);
  if (tilt) ctx.rotate(tilt);
  const w = size;
  const h = size * 0.72;

  // 3D golden crown body
  const grad = ctx.createLinearGradient(0, -h * 0.6, 0, h * 0.5);
  grad.addColorStop(0, '#FFF176');
  grad.addColorStop(0.5, '#FFD018');
  grad.addColorStop(1, '#E68A00');

  ctx.beginPath();
  ctx.moveTo(-w * 0.42, h * 0.44);
  ctx.lineTo(-w * 0.52, -h * 0.25);
  ctx.lineTo(-w * 0.2, h * 0.05);
  ctx.lineTo(0, -h * 0.52);
  ctx.lineTo(w * 0.2, h * 0.05);
  ctx.lineTo(w * 0.52, -h * 0.25);
  ctx.lineTo(w * 0.42, h * 0.44);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = Math.max(1.2, size * 0.055);
  ctx.strokeStyle = '#B86200';
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Bottom golden band
  roundRectPath(-w * 0.43, h * 0.34, w * 0.86, h * 0.16, h * 0.08);
  ctx.fillStyle = '#F59E0B';
  ctx.fill();
  ctx.stroke();

  // 3 pearl tips
  const pearls = [
    [-w * 0.52, -h * 0.28],
    [0, -h * 0.56],
    [w * 0.52, -h * 0.28],
  ];
  for (const [px, py] of pearls) {
    ctx.beginPath();
    ctx.arc(px, py, size * 0.095, 0, Math.PI * 2);
    ctx.fillStyle = '#FFF59D';
    ctx.fill();
    ctx.lineWidth = Math.max(1, size * 0.04);
    ctx.strokeStyle = '#C97A00';
    ctx.stroke();
  }
  ctx.restore();
}

// 1:1 3D Multicolor Crown BLOCK BLAST Logo (Screenshots 2 & 3)
function drawBlockBlastLogo(cx, cy, logoScale = 1) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(logoScale, logoScale);

  const letters = [
    { ch: 'B', x: -102, y: 2, rot: -0.07, top: '#FFCA28', mid: '#FF981A', bot: '#F56E00', extrude: '#C84B00' },
    { ch: 'L', x: -54, y: -4, rot: 0.05, top: '#63D5FF', mid: '#26A9FF', bot: '#127BFF', extrude: '#0B4EB8' },
    { ch: 'O', x: -4, y: 2, rot: -0.02, top: '#FF6B6B', mid: '#F23838', bot: '#D11919', extrude: '#8E0D15' },
    { ch: 'C', x: 50, y: 0, rot: 0.05, top: '#FFF176', mid: '#FFD426', bot: '#F5A600', extrude: '#B86E00' },
    { ch: 'K', x: 100, y: 2, rot: 0.08, top: '#E19BFF', mid: '#BE5CFF', bot: '#9534E6', extrude: '#5E18A3' },
  ];

  // Draw golden 3-prong crown perched tilted on top of 'O'
  drawCrownIcon(6, -42, 46, 0.22);

  // Draw each glossy 3D letter
  for (const lt of letters) {
    ctx.save();
    ctx.translate(lt.x, lt.y);
    ctx.rotate(lt.rot);
    ctx.font = fontSpec('900', 74);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';

    // Soft drop shadow
    ctx.fillStyle = 'rgba(10, 26, 94, 0.34)';
    ctx.fillText(lt.ch, 2, 11);

    // 3D depth extrusion layers
    ctx.fillStyle = lt.extrude;
    for (let d = 7; d >= 1; d -= 1) {
      ctx.fillText(lt.ch, 0, d);
    }

    // Main vibrant gradient face
    const g = ctx.createLinearGradient(0, -34, 0, 32);
    g.addColorStop(0, lt.top);
    g.addColorStop(0.55, lt.mid);
    g.addColorStop(1, lt.bot);
    ctx.fillStyle = g;
    ctx.fillText(lt.ch, 0, 0);

    // Crisp gloss highlight stroke on top edge
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(-6, -20, 12, 5, -0.25, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.34)';
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  // Slanted bright cyan 3D BLAST
  ctx.save();
  ctx.translate(2, 49);
  ctx.transform(1, 0, -0.14, 1, 0, 0);
  ctx.font = fontSpec('900', 46);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';

  // Extrusion
  ctx.fillStyle = '#0B49A8';
  for (let d = 6; d >= 1; d -= 1) {
    ctx.fillText('BLAST', 0, d);
  }
  const blastGrad = ctx.createLinearGradient(0, -22, 0, 20);
  blastGrad.addColorStop(0, '#6CEEFF');
  blastGrad.addColorStop(0.55, '#25C8FF');
  blastGrad.addColorStop(1, '#1099F5');
  ctx.fillStyle = blastGrad;
  ctx.fillText('BLAST', 0, 0);
  ctx.restore();

  // ADVENTURE MASTER subtitle
  ctx.save();
  ctx.translate(0, 82);
  ctx.font = fontSpec('900', 13.5);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(10, 35, 115, 0.45)';
  ctx.fillText('ADVENTURE MASTER', 0, 1.5);
  ctx.fillStyle = '#5DC2FF';
  ctx.fillText('ADVENTURE MASTER', 0, 0);
  ctx.restore();

  ctx.restore();
}

function drawBackChevron(cx, cy, size = 18, color = '#C9DCFF') {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = 'rgba(15, 25, 65, 0.35)';
  ctx.lineWidth = 4.6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(size * 0.25, -size * 0.55 + 1.5);
  ctx.lineTo(-size * 0.32, 1.5);
  ctx.lineTo(size * 0.25, size * 0.55 + 1.5);
  ctx.stroke();

  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(size * 0.25, -size * 0.55);
  ctx.lineTo(-size * 0.32, 0);
  ctx.lineTo(size * 0.25, size * 0.55);
  ctx.stroke();
  ctx.restore();
}

function drawGearIcon(cx, cy, radius = 12, color = '#C9DCFF') {
  ctx.save();
  ctx.translate(cx, cy);
  const teeth = 8;
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < teeth * 2; i += 1) {
    const r = i % 2 === 0 ? radius : radius * 0.72;
    const a = (i * Math.PI) / teeth;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();

  // Inner hole
  ctx.globalCompositeOperation = 'source-over';
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.38, 0, Math.PI * 2);
  ctx.fillStyle = screen === 'classic' ? CLASSIC_THEMES[progress.classicThemeIdx].bgTop : '#39539E';
  ctx.fill();
  ctx.restore();
}

function drawThemeGalleryIcon(cx, cy, size = 24) {
  ctx.save();
  ctx.translate(cx, cy);
  const w = size * 1.15;
  const h = size * 0.9;

  // Soft outer glow matching Screenshot 6
  ctx.shadowColor = 'rgba(180, 215, 255, 0.55)';
  ctx.shadowBlur = 8;
  roundRectPath(-w / 2, -h / 2, w, h, 5);
  ctx.fillStyle = '#D9E8FF';
  ctx.fill();
  ctx.shadowBlur = 0;

  // Mountain & sun cutout
  ctx.fillStyle = '#38529E';
  ctx.beginPath();
  ctx.moveTo(-w * 0.38, h * 0.34);
  ctx.lineTo(-w * 0.1, -h * 0.08);
  ctx.lineTo(w * 0.08, h * 0.14);
  ctx.lineTo(w * 0.22, -h * 0.02);
  ctx.lineTo(w * 0.4, h * 0.34);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.arc(-w * 0.22, -h * 0.18, size * 0.1, 0, Math.PI * 2);
  ctx.fill();

  // Tiny purple Beta pill on top-right (Screenshot 6 detail)
  roundRectPath(w * 0.02, -h * 0.72, 24, 12, 6);
  ctx.fillStyle = '#C048F0';
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = fontSpec('900', 8);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('主题', w * 0.02 + 12, -h * 0.72 + 6.5);
  ctx.restore();
}

function drawClockIcon(cx, cy, r = 13) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.55);
  ctx.lineTo(0, 0);
  ctx.lineTo(r * 0.45, r * 0.25);
  ctx.stroke();
  ctx.restore();
}

function drawInfinityIcon(cx, cy, w = 30) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const r = w * 0.26;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(-r * 0.5, -r * 1.4, -r * 2.1, -r * 1.1, -r * 1.85, 0);
  ctx.bezierCurveTo(-r * 1.6, r * 1.1, -r * 0.5, r * 1.2, 0, 0);
  ctx.bezierCurveTo(r * 0.5, -r * 1.2, r * 1.6, -r * 1.1, r * 1.85, 0);
  ctx.bezierCurveTo(r * 2.1, r * 1.1, r * 0.5, r * 1.4, 0, 0);
  ctx.stroke();
  ctx.restore();
}

function drawTrophySilhouette(cx, cy, size = 56) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = '#1D2954';

  // Cup bowl
  ctx.beginPath();
  ctx.moveTo(-size * 0.46, -size * 0.44);
  ctx.lineTo(size * 0.46, -size * 0.44);
  ctx.quadraticCurveTo(size * 0.42, size * 0.14, 0, size * 0.22);
  ctx.quadraticCurveTo(-size * 0.42, size * 0.14, -size * 0.46, -size * 0.44);
  ctx.closePath();
  ctx.fill();

  // Top rim
  roundRectPath(-size * 0.52, -size * 0.5, size * 1.04, size * 0.12, 4);
  ctx.fill();

  // Handles
  ctx.strokeStyle = '#1D2954';
  ctx.lineWidth = size * 0.085;
  ctx.beginPath();
  ctx.arc(-size * 0.44, -size * 0.22, size * 0.2, Math.PI * 0.45, Math.PI * 1.45);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(size * 0.44, -size * 0.22, size * 0.2, -Math.PI * 0.45, Math.PI * 0.55);
  ctx.stroke();

  // Stem & base
  ctx.fillRect(-size * 0.1, size * 0.16, size * 0.2, size * 0.22);
  roundRectPath(-size * 0.3, size * 0.34, size * 0.6, size * 0.11, 3);
  ctx.fill();
  roundRectPath(-size * 0.4, size * 0.42, size * 0.8, size * 0.12, 3);
  ctx.fill();

  // Inner star cutout
  drawStarShape(0, -size * 0.16, size * 0.15, size * 0.07, 5);
  ctx.fillStyle = '#334684';
  ctx.fill();
  ctx.restore();
}

function drawBevelBlock(x, y, size, colorIdx, alpha = 1, greyed = false) {
  const pal = PALETTE[((colorIdx % PALETTE.length) + PALETTE.length) % PALETTE.length];
  const b = Math.max(3, size * 0.155);
  ctx.save();
  ctx.globalAlpha = alpha;

  const base = greyed ? '#64748b' : pal.base;
  const top = greyed ? '#94a3b8' : pal.top;
  const left = greyed ? '#7c8ca3' : pal.left;
  const right = greyed ? '#475569' : pal.right;
  const bottom = greyed ? '#334155' : pal.bottom;

  roundRectPath(x, y, size, size, Math.max(2, size * 0.09));
  ctx.fillStyle = base;
  ctx.fill();

  // Top bevel
  ctx.fillStyle = top;
  ctx.beginPath();
  ctx.moveTo(x + 0.8, y + 0.8);
  ctx.lineTo(x + size - 0.8, y + 0.8);
  ctx.lineTo(x + size - b, y + b);
  ctx.lineTo(x + b, y + b);
  ctx.closePath();
  ctx.fill();

  // Left bevel
  ctx.fillStyle = left;
  ctx.beginPath();
  ctx.moveTo(x + 0.8, y + 0.8);
  ctx.lineTo(x + b, y + b);
  ctx.lineTo(x + b, y + size - b);
  ctx.lineTo(x + 0.8, y + size - 0.8);
  ctx.closePath();
  ctx.fill();

  // Right bevel
  ctx.fillStyle = right;
  ctx.beginPath();
  ctx.moveTo(x + size - 0.8, y + 0.8);
  ctx.lineTo(x + size - 0.8, y + size - 0.8);
  ctx.lineTo(x + size - b, y + size - b);
  ctx.lineTo(x + size - b, y + b);
  ctx.closePath();
  ctx.fill();

  // Bottom bevel
  ctx.fillStyle = bottom;
  ctx.beginPath();
  ctx.moveTo(x + 0.8, y + size - 0.8);
  ctx.lineTo(x + b, y + size - b);
  ctx.lineTo(x + size - b, y + size - b);
  ctx.lineTo(x + size - 0.8, y + size - 0.8);
  ctx.closePath();
  ctx.fill();

  // Glossy inner face specular line
  ctx.fillStyle = 'rgba(255,255,255,0.26)';
  ctx.fillRect(x + b, y + b, size - b * 2, Math.max(1.8, b * 0.42));
  ctx.restore();
}

// 1:1 Wooden Sand-Gold Gem Crate (Screenshot 5)
function drawWoodenGemCrate(x, y, size, gemType, alpha = 1, greyed = false) {
  const b = Math.max(2.6, size * 0.14);
  ctx.save();
  ctx.globalAlpha = alpha;

  const face = greyed ? '#8a7f70' : '#D5B075';
  const top = greyed ? '#b0a594' : '#F2D8A7';
  const left = greyed ? '#9d9282' : '#E3C086';
  const right = greyed ? '#685f53' : '#A98148';
  const bottom = greyed ? '#524b41' : '#855E2E';

  roundRectPath(x, y, size, size, Math.max(2, size * 0.08));
  ctx.fillStyle = face;
  ctx.fill();

  // Outer wood bevels
  ctx.fillStyle = top;
  ctx.beginPath();
  ctx.moveTo(x + 0.6, y + 0.6);
  ctx.lineTo(x + size - 0.6, y + 0.6);
  ctx.lineTo(x + size - b, y + b);
  ctx.lineTo(x + b, y + b);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = left;
  ctx.beginPath();
  ctx.moveTo(x + 0.6, y + 0.6);
  ctx.lineTo(x + b, y + b);
  ctx.lineTo(x + b, y + size - b);
  ctx.lineTo(x + 0.6, y + size - 0.6);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = right;
  ctx.beginPath();
  ctx.moveTo(x + size - 0.6, y + 0.6);
  ctx.lineTo(x + size - 0.6, y + size - 0.6);
  ctx.lineTo(x + size - b, y + size - b);
  ctx.lineTo(x + size - b, y + b);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = bottom;
  ctx.beginPath();
  ctx.moveTo(x + 0.6, y + size - 0.6);
  ctx.lineTo(x + b, y + size - b);
  ctx.lineTo(x + size - b, y + size - b);
  ctx.lineTo(x + size - 0.6, y + size - 0.6);
  ctx.closePath();
  ctx.fill();

  // Subtle horizontal wood-grain texture inside inner panel
  const innerX = x + b;
  const innerY = y + b;
  const innerS = size - b * 2;
  ctx.fillStyle = greyed ? 'rgba(0,0,0,0.08)' : 'rgba(122, 82, 32, 0.14)';
  ctx.fillRect(innerX, innerY + innerS * 0.26, innerS, 1);
  ctx.fillRect(innerX, innerY + innerS * 0.56, innerS, 1);
  ctx.fillRect(innerX, innerY + innerS * 0.82, innerS, 1);

  // Recessed inner crate border
  ctx.strokeStyle = greyed ? 'rgba(0,0,0,0.22)' : 'rgba(116, 77, 30, 0.38)';
  ctx.lineWidth = Math.max(0.8, size * 0.03);
  ctx.strokeRect(innerX, innerY, innerS, innerS);

  // Embedded glossy faceted gem centered on crate
  if (gemType) {
    drawGemIcon(x + size / 2, y + size / 2, size * 0.64, gemType, alpha);
  }
  ctx.restore();
}

// High-gloss multi-faceted gem icons (matching Screenshot 5 Blue Diamond & Orange Pentagon + others)
function drawGemIcon(cx, cy, size, gemType, alpha = 1) {
  const style = GEM_STYLES[gemType];
  if (!style) return;
  const r = size * 0.5;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy);
  ctx.lineWidth = Math.max(1.3, size * 0.075);
  ctx.strokeStyle = style.dark;
  ctx.lineJoin = 'round';

  // Soft drop shadow
  ctx.shadowColor = 'rgba(0, 0, 0, 0.28)';
  ctx.shadowBlur = Math.max(2, size * 0.12);
  ctx.shadowOffsetY = Math.max(1, size * 0.06);

  const grad = ctx.createLinearGradient(-r * 0.5, -r, r * 0.5, r);
  grad.addColorStop(0, style.light);
  grad.addColorStop(0.45, style.fill);
  grad.addColorStop(1, style.dark);
  ctx.fillStyle = grad;

  ctx.beginPath();
  if (gemType === 'diamond' || gemType === 'emerald') {
    // Crisp 4-point faceted rhombus diamond (Screenshot 5 blue diamond)
    ctx.moveTo(0, -r);
    ctx.lineTo(r * 0.92, 0);
    ctx.lineTo(0, r);
    ctx.lineTo(-r * 0.92, 0);
  } else if (gemType === 'pentagon') {
    // Crisp 5-sided warm orange pentagon gem (Screenshot 5 orange pentagon)
    for (let i = 0; i < 5; i += 1) {
      const a = (i * Math.PI * 2) / 5 - Math.PI / 2;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
  } else if (gemType === 'star') {
    for (let i = 0; i < 10; i += 1) {
      const rad = i % 2 === 0 ? r : r * 0.46;
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      const px = Math.cos(a) * rad;
      const py = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
  } else if (gemType === 'ruby') {
    ctx.moveTo(-r * 0.56, -r * 0.92);
    ctx.lineTo(r * 0.56, -r * 0.92);
    ctx.lineTo(r * 0.96, -r * 0.24);
    ctx.lineTo(0, r);
    ctx.lineTo(-r * 0.96, -r * 0.24);
  } else {
    // spike / amethyst crystal
    ctx.moveTo(0, -r);
    ctx.lineTo(r * 0.74, -r * 0.28);
    ctx.lineTo(r * 0.54, r * 0.84);
    ctx.lineTo(0, r);
    ctx.lineTo(-r * 0.54, r * 0.84);
    ctx.lineTo(-r * 0.74, -r * 0.28);
  }
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.stroke();

  // Inner faceted crown highlight
  ctx.beginPath();
  if (gemType === 'diamond' || gemType === 'emerald') {
    ctx.moveTo(0, -r * 0.56);
    ctx.lineTo(r * 0.5, 0);
    ctx.lineTo(0, r * 0.52);
    ctx.lineTo(-r * 0.5, 0);
  } else if (gemType === 'pentagon') {
    for (let i = 0; i < 5; i += 1) {
      const a = (i * Math.PI * 2) / 5 - Math.PI / 2;
      const px = Math.cos(a) * r * 0.56;
      const py = Math.sin(a) * r * 0.56;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
  } else {
    ctx.arc(-r * 0.14, -r * 0.18, r * 0.34, 0, Math.PI * 2);
  }
  ctx.closePath();
  ctx.fillStyle = style.light;
  ctx.globalAlpha = alpha * 0.45;
  ctx.fill();

  // Specular glint top-left
  ctx.beginPath();
  ctx.ellipse(-r * 0.2, -r * 0.28, Math.max(1.4, r * 0.24), Math.max(1, r * 0.13), -0.5, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.globalAlpha = alpha * 0.78;
  ctx.fill();
  ctx.restore();
}

function cellToPixel(r, c) {
  return {
    x: PLAY.boardX + PLAY.boardPad + c * (PLAY.cellSize + PLAY.cellGap),
    y: PLAY.boardY + PLAY.boardPad + r * (PLAY.cellSize + PLAY.cellGap),
  };
}

// ==================== VFX Helpers ====================
function spawnTileShatter(r, c, colorIdx) {
  const { x, y } = cellToPixel(r, c);
  const pal = PALETTE[((colorIdx % PALETTE.length) + PALETTE.length) % PALETTE.length];
  const cx = x + PLAY.cellSize / 2;
  const cy = y + PLAY.cellSize / 2;
  for (let i = 0; i < 6; i += 1) {
    const a = (Math.PI * 2 * i) / 6 + (r * 0.37 + c * 0.51);
    const spd = 95 + ((i * 43 + r * 29 + c * 17) % 190);
    particles.push({
      kind: i % 2 === 0 ? 'shard' : 'spark',
      x: cx + ((i % 3) - 1) * 6,
      y: cy + ((i % 2) - 0.5) * 8,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd - 85,
      size: i % 2 === 0 ? 6 + (i % 4) * 1.5 : 3.5 + (i % 3),
      color: i === 0 ? '#ffffff' : (i % 2 === 0 ? pal.base : pal.top),
      rot: i * 0.7,
      vrot: (i % 2 === 0 ? 1 : -1) * (6 + i),
      life: 0,
      maxLife: 0.48 + (i % 3) * 0.1,
    });
  }
  animEvents += 1;
}

function spawnFlyingGem(r, c, gemType) {
  const { x, y } = cellToPixel(r, c);
  const target = gemGoalCenters[gemType] || { x: DESIGN_W / 2, y: PLAY.goalAreaTop + 26 };
  const startX = x + PLAY.cellSize / 2;
  const startY = y + PLAY.cellSize / 2;
  const ctrlX = (startX + target.x) / 2 + (startX < DESIGN_W / 2 ? -36 : 36);
  const ctrlY = Math.min(startY, target.y) - 48;
  flyingGems.push({
    gemType,
    startX,
    startY,
    ctrlX,
    ctrlY,
    endX: target.x,
    endY: target.y,
    t: 0,
    dur: 0.52,
  });
  animEvents += 1;
}

function spawnBurst(x, y, count = 20, colors = ['#fef08a', '#facc15', '#f59e0b', '#ffffff']) {
  shockRings.push({ x, y, maxR: 68, color: colors[0], lineWidth: 4, t: 0 });
  for (let i = 0; i < count; i += 1) {
    const a = (Math.PI * 2 * i) / count + 0.17;
    const spd = 100 + ((i * 53) % 210);
    particles.push({
      kind: 'spark',
      x,
      y,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd - 60,
      size: 4 + (i % 4),
      color: colors[i % colors.length],
      rot: 0,
      vrot: 0,
      life: 0,
      maxLife: 0.45 + (i % 3) * 0.12,
    });
  }
  animEvents += 1;
}

function spawnWinConfetti(count = 46) {
  const paletteColors = PALETTE.map((c) => c.base).concat(['#fef08a', '#ffffff']);
  for (let i = 0; i < count; i += 1) {
    const angle = -Math.PI / 2 + ((i / count) - 0.5) * 1.9;
    const speed = 150 + ((i * 67) % 210);
    confetti.push({
      x: DESIGN_W / 2 + (((i * 29) % 140) - 70),
      y: 250 + (((i * 19) % 40) - 20),
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 60,
      w: 7 + (i % 4) * 2,
      h: 4 + (i % 3) * 1.5,
      color: paletteColors[i % paletteColors.length],
      rot: i * 0.65,
      vrot: (i % 2 === 0 ? 1 : -1) * (4.5 + (i % 5)),
      swayPhase: i * 0.8,
      life: 0,
      maxLife: 1.9 + (i % 5) * 0.25,
    });
  }
  animEvents += 2;
}

function drawStarShape(cx, cy, outerR, innerR, points = 5) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i += 1) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / points - Math.PI / 2;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function showToast(msg, durationMs = 1900) {
  toast = String(msg);
  toastUntil = Date.now() + durationMs;
  scheduleLoop();
}

function clearTimers() {
  if (deadTimer) { clearTimeout(deadTimer); deadTimer = null; }
  if (winTimer) { clearTimeout(winTimer); winTimer = null; }
}

function clearEffects() {
  particles = [];
  flyingGems = [];
  confetti = [];
  shockRings = [];
  floatingTexts = [];
  clearBeams = [];
  placePops = [];
  shakeMag = 0;
  gameOverWave = 0;
}

// ==================== Screen Navigation ====================
function syncGameClubVisibility() {
  // Game Club button ONLY visible on Home screen when no modal is open and app is foreground
  gameClub.syncVisibility({ modalOpen: Boolean(modal) || screen !== 'home', appHidden });
}

function persistProgress() {
  if (state.mode === 'classic') {
    progress.classicBestScore = Math.max(progress.classicBestScore, state.bestScore, state.score);
  } else {
    progress.bestScore = Math.max(progress.bestScore, state.bestScore);
    progress.highestLevel = Math.max(progress.highestLevel, state.highestLevel);
    progress.currentLevel = state.level;
  }
  saveProgress(progress);
}

function goToScreen(nextScreen) {
  clearTimers();
  clearEffects();
  dragging = null;
  dangerBanner = '';
  simAdState = null;
  modal = null;
  setAudioPaused(false);
  setAdAudioPaused(false);
  screen = nextScreen;
  if (nextScreen === 'map') {
    selectedMapLevel = Math.max(1, Math.min(progress.highestLevel, selectedMapLevel || progress.highestLevel));
  }
  syncGameClubVisibility();
  scheduleLoop();
  render(Date.now());
}

function startAdventureLevel(level) {
  const safeLevel = Math.max(1, Math.min(ADVENTURE_TOTAL_LEVELS, Math.floor(Number(level) || 1)));
  selectedMapLevel = safeLevel;
  clearTimers();
  clearEffects();
  dragging = null;
  dangerBanner = '';
  simAdState = null;
  modal = null;
  setAudioPaused(false);
  setAdAudioPaused(false);
  state = createInitialState(safeLevel, {
    bestScore: progress.bestScore,
    highestLevel: progress.highestLevel,
  });
  displayScore = state.score;
  screen = 'adventure';
  persistProgress();
  syncGameClubVisibility();
  scheduleLoop();
  render(Date.now());
}

function startClassicGame() {
  clearTimers();
  clearEffects();
  dragging = null;
  dangerBanner = '';
  simAdState = null;
  modal = null;
  setAudioPaused(false);
  setAdAudioPaused(false);
  state = createClassicState({
    bestScore: progress.classicBestScore,
    highestLevel: progress.highestLevel,
  });
  displayScore = state.score;
  screen = 'classic';
  persistProgress();
  syncGameClubVisibility();
  scheduleLoop();
  render(Date.now());
}

// ==================== RAF Loop & Lifecycle ====================
function requestFrame(cb) {
  if (typeof requestAnimationFrame === 'function') return requestAnimationFrame(cb);
  if (typeof wx.requestAnimationFrame === 'function') return wx.requestAnimationFrame(cb);
  return setTimeout(() => cb(Date.now()), 16);
}

function needsAnimation(now) {
  if (appHidden) return false;
  if (screen === 'loading' || screen === 'map') return true;
  if (dragging) return true;
  if (displayScore < state.score) return true;
  if (state.status === 'lost' && gameOverWave < GRID_SIZE + 2) return true;
  if ((screen === 'adventure' || screen === 'classic') && state.tray.some((p) => p && p.spawnT < 1)) return true;
  if (particles.length || flyingGems.length || confetti.length || shockRings.length || floatingTexts.length || clearBeams.length || placePops.length) return true;
  if (shakeMag > 0.2) return true;
  if (toast && now < toastUntil) return true;
  if (modal === 'won') return true;
  if (modal === 'sim_ad' && simAdState) return true;
  if (modal && now - modalOpenedAt < 380) return true;
  if ((screen === 'adventure' || screen === 'classic') && state.status === 'playing' && !modal) return true;
  return false;
}

function scheduleLoop() {
  if (frameHandle !== null || appHidden) return;
  frameHandle = requestFrame(onFrame);
}

function onFrame() {
  frameHandle = null;
  const now = Date.now();
  const dt = lastFrameTs ? Math.min(0.05, Math.max(0.004, (now - lastFrameTs) / 1000)) : 0.016;
  lastFrameTs = now;

  update(dt, now);
  render(now);

  if (needsAnimation(now)) {
    scheduleLoop();
  } else {
    lastFrameTs = 0;
  }
}

function update(dt, now) {
  // Auto-transition from fast loading screen to Home Hall after ~0.8s
  if (screen === 'loading' && now - loadingStartedAt >= LOADING_DURATION_MS) {
    goToScreen('home');
    return;
  }

  if (!appHidden && !modal && (screen === 'adventure' || screen === 'classic') && state.status === 'playing') {
    state = advanceActivePlayTime(state, dt * 1000);
  }
  if (displayScore < state.score) {
    const diff = state.score - displayScore;
    displayScore += Math.max(1, Math.ceil(diff * Math.min(1, dt * 16)));
    if (displayScore > state.score) displayScore = state.score;
  } else if (displayScore > state.score) {
    displayScore = state.score;
  }

  if (state.status === 'lost' && gameOverWave < GRID_SIZE + 2) {
    gameOverWave += dt * 11;
  }
  for (const p of state.tray) {
    if (p && p.spawnT < 1) p.spawnT = Math.min(1, p.spawnT + dt * 5.2);
  }
  if (shakeMag > 0.2) shakeMag *= Math.pow(0.84, dt * 60);
  else shakeMag = 0;

  placePops = placePops.filter((p) => { p.t += dt * 7.5; return p.t < 1; });
  clearBeams = clearBeams.filter((b) => { b.t += dt * 3.1; return b.t < 1; });
  shockRings = shockRings.filter((r) => { r.t += dt * 3.2; return r.t < 1; });
  flyingGems = flyingGems.filter((fg) => {
    fg.t += dt / fg.dur;
    if (fg.t >= 1) {
      spawnBurst(fg.endX, fg.endY, 8, ['#ffffff', GEM_STYLES[fg.gemType]?.fill || '#38bdf8']);
      return false;
    }
    return true;
  });
  particles = particles.filter((p) => {
    p.life += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.kind === 'shard') {
      p.vy += 640 * dt;
      p.rot += p.vrot * dt;
    }
    return p.life < p.maxLife;
  });
  confetti = confetti.filter((c) => {
    c.life += dt;
    c.x += (c.vx + Math.sin(c.life * 6 + c.swayPhase) * 28) * dt;
    c.y += c.vy * dt;
    c.vy += 320 * dt;
    c.vx *= Math.pow(0.985, dt * 60);
    c.rot += c.vrot * dt;
    return c.life < c.maxLife;
  });
  floatingTexts = floatingTexts.filter((ft) => { ft.t += dt; return ft.t < ft.dur; });

  if (modal === 'sim_ad' && simAdState) {
    const elapsed = now - simAdState.startedAt;
    simAdState.ready = elapsed >= simAdState.durationMs;
  }
}

// ==================== Layout & Safe Area ====================
function resize() {
  const metrics = readWeChatViewportMetrics(wx);
  LAYOUT = computeWeChatLayout({
    ...metrics,
    bannerHeightPx,
  });
  PLAY = computePlayGeometry();
  windowWidth = LAYOUT.windowWidth;
  windowHeight = LAYOUT.windowHeight;
  pixelRatio = LAYOUT.pixelRatio;
  scale = LAYOUT.scale;
  offsetX = LAYOUT.offsetX;
  offsetY = LAYOUT.offsetY;
  hudY = LAYOUT.hudY;

  bannerAd.updateLayout({
    windowWidth,
    windowHeight,
    safeBottomInset: LAYOUT.safeBottomInsetPx,
  });
  gameClub.updatePosition(LAYOUT.gameClubRectClient);
  syncGameClubVisibility();

  canvas.width = Math.round(windowWidth * pixelRatio);
  canvas.height = Math.round(windowHeight * pixelRatio);
  render(Date.now());
}

function toLogicalPoint(touch) {
  const cx = touch.clientX ?? touch.x ?? touch.pageX ?? 0;
  const cy = touch.clientY ?? touch.y ?? touch.pageY ?? 0;
  return {
    x: (cx - offsetX) / scale,
    y: (cy - offsetY) / scale,
  };
}

function toClientRect(r) {
  return {
    left: offsetX + r.x * scale,
    top: offsetY + r.y * scale,
    right: offsetX + (r.x + r.w) * scale,
    bottom: offsetY + (r.y + r.h) * scale,
    width: r.w * scale,
    height: r.h * scale,
  };
}

function hitRect(pt, rect) {
  return Boolean(rect && pt.x >= rect.x && pt.x <= rect.x + rect.w && pt.y >= rect.y && pt.y <= rect.y + rect.h);
}

// ==================== Gameplay Actions ====================
function handlePlacementEvents(events) {
  const hasWon = events.some((e) => e.type === 'won');
  for (const ev of events) {
    if (ev.type === 'placed') {
      playPlace();
      for (const cell of ev.cells) {
        placePops.push({ r: cell.r, c: cell.c, t: 0 });
      }
      const centerPx = cellToPixel(ev.centerR, ev.centerC);
      const hasClear = events.some((e) => e.type === 'cleared');
      if (!hasClear) {
        floatingTexts.push({
          kind: 'score',
          x: centerPx.x + 20,
          y: centerPx.y,
          text: `+${ev.gained}`,
          color: '#ffffff',
          t: 0,
          dur: 0.65,
        });
      }
      animEvents += 1;
    } else if (ev.type === 'cleared') {
      for (const r of ev.rows) clearBeams.push({ type: 'row', idx: r, color: ev.pieceColor, t: 0 });
      for (const c of ev.cols) clearBeams.push({ type: 'col', idx: c, color: ev.pieceColor, t: 0 });
      for (const cell of ev.cells) spawnTileShatter(cell.r, cell.c, cell.color);
      if (Array.isArray(ev.collectedGems)) {
        for (const cg of ev.collectedGems) {
          spawnFlyingGem(cg.r, cg.c, cg.gem);
        }
      }
      if (!hasWon) playClear(ev.lines, ev.combo);
      shakeMag = Math.max(shakeMag, ev.lines >= 2 ? 7 : 4);
      const centerPx = cellToPixel(ev.centerR, ev.centerC);
      spawnBurst(centerPx.x + 20, centerPx.y + 20, ev.lines >= 2 ? 26 : 16);
      floatingTexts.push({
        kind: 'score',
        x: centerPx.x + 20,
        y: centerPx.y,
        text: `+${ev.gained}`,
        color: '#fde047',
        t: 0,
        dur: 0.95,
      });
      if (ev.combo >= 2) {
        floatingTexts.push({
          kind: 'combo',
          x: DESIGN_W / 2,
          y: PLAY.boardY + 115,
          text: ZH.combo(ev.combo),
          t: 0,
          dur: 1.05,
        });
      }
      if (ev.lines >= 2) {
        floatingTexts.push({
          kind: 'praise',
          x: DESIGN_W / 2,
          y: PLAY.boardY + 68,
          text: ev.lines >= 3 ? ZH.praiseTriple : ZH.praiseDouble,
          t: 0,
          dur: 1.05,
        });
      }
      animEvents += 3;
    } else if (ev.type === 'won') {
      playWin();
      winStarsEarned = state.reviveCount === 0 && (state.maxCombo >= 2 || state.level === 1) ? 3 : 2;
      spawnBurst(DESIGN_W / 2, 250, 32);
      spawnWinConfetti(48);
      floatingTexts.push({
        kind: 'praise',
        x: DESIGN_W / 2,
        y: 245,
        text: ZH.levelClear(ev.level),
        t: 0,
        dur: 1.25,
      });
      selectedMapLevel = Math.min(ADVENTURE_TOTAL_LEVELS, state.level + 1);
      persistProgress();
      clearTimers();
      winTimer = setTimeout(() => {
        if (state.status === 'won') {
          spawnWinConfetti(42);
          openModal('won');
        }
      }, 650);
    } else if (ev.type === 'lost') {
      playFail();
      gameOverWave = 0;
      dangerBanner = ZH.dangerBanner(ev.deadlockReport?.remaining?.length || 1);
      persistProgress();
      clearTimers();
      deadTimer = setTimeout(() => {
        if (state.status === 'lost') openModal('lost');
      }, 650);
    }
  }
  persistProgress();
}

function openModal(kind) {
  modal = kind;
  modalOpenedAt = Date.now();
  if (kind === 'settings') setAudioPaused(true);
  if (kind === 'sim_ad') bannerAd.hide();
  syncGameClubVisibility();
  scheduleLoop();
  render(Date.now());
}

function closeModal() {
  const prev = modal;
  modal = null;
  modalOpenedAt = 0;
  if (prev === 'settings') setAudioPaused(false);
  if (!appHidden) bannerAd.show();
  syncGameClubVisibility();
  scheduleLoop();
  render(Date.now());
}

function doRestartCurrentRun() {
  clearTimers();
  clearEffects();
  dragging = null;
  dangerBanner = '';
  simAdState = null;
  modal = null;
  setAudioPaused(false);
  setAdAudioPaused(false);
  if (!appHidden) bannerAd.show();
  syncGameClubVisibility();
  state = state.mode === 'classic' ? restartClassic(state) : restartLevel(state);
  displayScore = state.score;
  persistProgress();
  playClick();
  showToast(state.mode === 'classic' ? ZH.toast.classicRestarted : ZH.toast.restarted, 1500);
  render(Date.now());
}

async function doAdvanceNextLevel() {
  if (adActionLock) return;
  const clearedLevel = state.level;
  const now = Date.now();
  const eligible = interstitialAd.shouldOfferAfterLevel(clearedLevel, now);
  const configured = interstitialAd.isConfigured();
  let shown = false;

  if (eligible && configured) {
    adActionLock = true;
    setAdAudioPaused(true);
    try {
      shown = await interstitialAd.showBetweenLevels(clearedLevel, now);
    } catch {
      shown = false;
    } finally {
      setAdAudioPaused(false);
      adActionLock = false;
    }
  }
  interstitialOffers.push({ clearedLevel, eligible, configured, shown, ts: now });

  clearTimers();
  clearEffects();
  dragging = null;
  dangerBanner = '';
  simAdState = null;
  modal = null;
  setAudioPaused(false);
  setAdAudioPaused(false);
  if (!appHidden) bannerAd.show();
  syncGameClubVisibility();
  state = advanceToNextLevel(state);
  selectedMapLevel = state.level;
  displayScore = state.score;
  persistProgress();
  playClick();
  scheduleLoop();
  render(Date.now());
}

function executeRescueSuccess() {
  const res = applyRescue(state);
  if (res.state === state) return;
  state = res.state;
  modal = null;
  simAdState = null;
  syncGameClubVisibility();
  dangerBanner = '';
  gameOverWave = 0;
  const rescuedEv = res.events.find((e) => e.type === 'rescued');
  if (rescuedEv) {
    for (const cell of rescuedEv.clearedCells) {
      spawnTileShatter(cell.r, cell.c, cell.color);
    }
  }
  shakeMag = 9;
  playBlast();
  playRevive();
  spawnBurst(DESIGN_W / 2, PLAY.boardY + PLAY.boardSize / 2, 34);
  floatingTexts.push({
    kind: 'praise',
    x: DESIGN_W / 2,
    y: PLAY.boardY + 95,
    text: ZH.rescueSuccessBanner,
    t: 0,
    dur: 1.25,
  });
  showToast(ZH.rescueSuccessToast, 2200);
  scheduleLoop();
  render(Date.now());
}

async function triggerVoluntaryRescueAd() {
  if (adActionLock || state.status !== 'lost') return;
  playClick();

  if (rewardedAd.isConfigured()) {
    adActionLock = true;
    setAdAudioPaused(true);
    try {
      const completed = await rewardedAd.show();
      setAdAudioPaused(false);
      adActionLock = false;
      if (completed) {
        executeRescueSuccess();
      } else {
        playWarn();
        showToast(ZH.rescueCancelToast, 2200);
      }
    } catch {
      setAdAudioPaused(false);
      adActionLock = false;
      playWarn();
      showToast(ZH.rescueCancelToast, 2200);
    }
    return;
  }

  setAdAudioPaused(true);
  simAdState = {
    startedAt: Date.now(),
    durationMs: 2500,
    ready: false,
  };
  openModal('sim_ad');
}

function finishSimulatedAd(completed) {
  setAdAudioPaused(false);
  simAdState = null;
  if (!appHidden) bannerAd.show();
  if (completed) {
    executeRescueSuccess();
  } else {
    modal = 'lost';
    modalOpenedAt = Date.now();
    syncGameClubVisibility();
    playWarn();
    showToast(ZH.rescueCancelToast, 2200);
    scheduleLoop();
    render(Date.now());
  }
}

// ==================== Drag & Snap ====================
function updateDragSnap() {
  if (!dragging) return;
  const { piece, x, y, offsetY: liftY } = dragging;
  const step = PLAY.cellSize + PLAY.cellGap;
  const pieceW = piece.cols * step - PLAY.cellGap;
  const pieceH = piece.rows * step - PLAY.cellGap;
  const topLeftX = x - pieceW / 2;
  const topLeftY = y - liftY - pieceH / 2;
  const snapC = Math.round((topLeftX - (PLAY.boardX + PLAY.boardPad)) / step);
  const snapR = Math.round((topLeftY - (PLAY.boardY + PLAY.boardPad)) / step);

  if (
    snapR >= -1 && snapR <= GRID_SIZE && snapC >= -1 && snapC <= GRID_SIZE
    && canPlaceOnBoard(state.board, piece, snapR, snapC)
  ) {
    if (!dragging.valid || dragging.snapR !== snapR || dragging.snapC !== snapC) {
      playHover();
    }
    dragging.snapR = snapR;
    dragging.snapC = snapC;
    dragging.valid = true;
    const prev = getPreviewClears(state.board, piece, snapR, snapC);
    dragging.previewRows = prev.rows;
    dragging.previewCols = prev.cols;
  } else {
    dragging.snapR = -1;
    dragging.snapC = -1;
    dragging.valid = false;
    dragging.previewRows = [];
    dragging.previewCols = [];
  }
}

// ==================== Screen 0: Fast Brand Loading (Screenshot 2) ====================
function renderLoadingScreen(now) {
  const logoY = Math.max(LAYOUT.hudY + 125, 224);
  drawBlockBlastLogo(DESIGN_W / 2, logoY, 1.08);

  // Floating tilted yellow 4-cell L-block loader (Screenshot 2)
  const bob = Math.sin(now * 0.0055) * 6;
  const tilt = -0.14 + Math.sin(now * 0.003) * 0.04;
  ctx.save();
  ctx.translate(DESIGN_W / 2, 504 + bob);
  ctx.rotate(tilt);
  const cell = 21;
  const gap = 2;
  const cells = [[0, 0], [0, 1], [0, 2], [1, 0]];
  const ox = -(3 * cell + 2 * gap) / 2;
  const oy = -(2 * cell + gap) / 2;

  // Soft shadow underneath loader
  ctx.fillStyle = 'rgba(8, 35, 110, 0.28)';
  for (const [dr, dc] of cells) {
    roundRectPath(ox + dc * (cell + gap) + 2, oy + dr * (cell + gap) + 4, cell, cell, 3);
    ctx.fill();
  }
  for (const [dr, dc] of cells) {
    drawBevelBlock(ox + dc * (cell + gap), oy + dr * (cell + gap), cell, 2, 1, false);
  }
  ctx.restore();
}

// ==================== Screen 1: Dual-Mode Home Hall (Screenshot 3) ====================
function renderHomeScreen() {
  const logoY = Math.max(LAYOUT.hudY + 128, 224);
  drawBlockBlastLogo(DESIGN_W / 2, logoY, 1.08);
  activeTopRectsLogical.homeLogo = { x: 40, y: logoY - 76, w: 310, h: 165 };

  // Stacked dual buttons matching Screenshot 3 exact placement & proportions
  const btnW = 236;
  const btnH = 56;
  const btnX = (DESIGN_W - btnW) / 2;
  const advY = Math.min(528, LAYOUT.usableBottomLogical - 180);
  const clsY = advY + 104;

  // 1. Warm Orange 3D Adventure Button + diagonal red ribbon '6d19h'
  const advRect = { x: btnX, y: advY, w: btnW, h: btnH };
  buttonRects.homeAdventure = advRect;
  draw3DButton(advRect.x, advRect.y, advRect.w, advRect.h, {
    radius: 13,
    topColor: '#FFB81C',
    botColor: '#F38B00',
    borderColor: '#D67100',
    borderWidth: 1.6,
    shadowY: 5,
    shadowColor: '#B55B00',
    text: '',
  });
  drawClockIcon(advRect.x + 50, advRect.y + btnH / 2, 13.5);
  drawOutlinedText(ZH.adventureMode, advRect.x + btnW * 0.56, advRect.y + btnH / 2 + 1, {
    font: fontSpec('900', 22),
    fill: '#ffffff',
    stroke: '#BA6200',
    lineWidth: 2.5,
  });

  // Diagonal folded red ribbon on top-left corner ('6d19h')
  ctx.save();
  // Ribbon fold underside
  ctx.fillStyle = '#8F0C12';
  ctx.beginPath();
  ctx.moveTo(advRect.x - 4, advRect.y + 42);
  ctx.lineTo(advRect.x, advRect.y + 46);
  ctx.lineTo(advRect.x, advRect.y + 38);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(advRect.x + 42, advRect.y - 4);
  ctx.lineTo(advRect.x + 46, advRect.y);
  ctx.lineTo(advRect.x + 38, advRect.y);
  ctx.closePath();
  ctx.fill();

  // Main diagonal red ribbon band
  const ribGrad = ctx.createLinearGradient(advRect.x - 4, advRect.y + 42, advRect.x + 42, advRect.y - 4);
  ribGrad.addColorStop(0, '#D41219');
  ribGrad.addColorStop(0.5, '#F0222A');
  ribGrad.addColorStop(1, '#C40E16');
  ctx.fillStyle = ribGrad;
  ctx.beginPath();
  ctx.moveTo(advRect.x - 4, advRect.y + 22);
  ctx.lineTo(advRect.x + 22, advRect.y - 4);
  ctx.lineTo(advRect.x + 45, advRect.y - 4);
  ctx.lineTo(advRect.x - 4, advRect.y + 45);
  ctx.closePath();
  ctx.fill();

  // Tilted '6d19h' text on ribbon
  ctx.translate(advRect.x + 15, advRect.y + 15);
  ctx.rotate(-Math.PI / 4);
  ctx.font = fontSpec('900', 11.5);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('6d19h', 0, 0.5);
  ctx.restore();

  // 2. Emerald-Teal 3D Classic Button + top-right chestnut/gold crown crest badge
  const clsRect = { x: btnX, y: clsY, w: btnW, h: btnH };
  buttonRects.homeClassic = clsRect;
  draw3DButton(clsRect.x, clsRect.y, clsRect.w, clsRect.h, {
    radius: 13,
    topColor: '#22D9A5',
    botColor: '#0FB285',
    borderColor: '#0A916B',
    borderWidth: 1.6,
    shadowY: 5,
    shadowColor: '#077858',
    text: '',
  });
  drawInfinityIcon(clsRect.x + 50, clsRect.y + btnH / 2, 30);
  drawOutlinedText(ZH.classicMode, clsRect.x + btnW * 0.56, clsRect.y + btnH / 2 + 1, {
    font: fontSpec('900', 22),
    fill: '#ffffff',
    stroke: '#087A5A',
    lineWidth: 2.5,
  });

  // Perched chestnut-brown + gold-trimmed best score crest badge
  const badgeW = 114;
  const badgeH = 29;
  const badgeX = clsRect.x + btnW - badgeW + 6;
  const badgeY = clsRect.y - 20;
  ctx.save();
  roundRectPath(badgeX, badgeY + 2, badgeW, badgeH, 10);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
  ctx.fill();

  const crestGrad = ctx.createLinearGradient(badgeX, badgeY, badgeX, badgeY + badgeH);
  crestGrad.addColorStop(0, '#9E5A1A');
  crestGrad.addColorStop(1, '#6E390B');
  roundRectPath(badgeX, badgeY, badgeW, badgeH, 10);
  ctx.fillStyle = crestGrad;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#FCE07A';
  ctx.stroke();

  drawCrownIcon(badgeX + 24, badgeY + badgeH / 2, 18, 0);
  ctx.font = fontSpec('900', 14.5);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FFE499';
  ctx.fillText(String(progress.classicBestScore), badgeX + 74, badgeY + badgeH / 2 + 1);
  ctx.restore();
}

// ==================== Screen 2: 96-Level Adventure Jigsaw Map (Screenshot 4) ====================
function renderMapScreen(now) {
  const headerTop = 0;
  const headerH = LAYOUT.hudY + 46;

  // Slate-blue top bar (Screenshot 4)
  ctx.fillStyle = '#4D67B8';
  ctx.fillRect(-40, headerTop, DESIGN_W + 80, headerH);
  ctx.fillStyle = 'rgba(20, 32, 76, 0.35)';
  ctx.fillRect(-40, headerH, DESIGN_W + 80, 3);

  // Back chevron + Title strictly at y >= LAYOUT.hudY (0 capsule overlap)
  const backRect = { x: 12, y: LAYOUT.hudY, w: 42, h: 38 };
  const titleRect = { x: 110, y: LAYOUT.hudY, w: 170, h: 38 };
  buttonRects.mapBack = backRect;
  activeTopRectsLogical.mapBack = backRect;
  activeTopRectsLogical.mapTitle = titleRect;

  drawBackChevron(backRect.x + 18, backRect.y + backRect.h / 2, 18, '#D7E5FF');
  drawOutlinedText(ZH.adventureMode, DESIGN_W / 2, titleRect.y + titleRect.h / 2 + 1, {
    font: fontSpec('900', 22),
    fill: '#ffffff',
    stroke: '#2E4388',
    lineWidth: 2.5,
  });

  // Bottom slate-blue footer bar + vibrant green 3D "第 N 关" button
  const footerH = 82;
  const footerTop = LAYOUT.usableBottomLogical - footerH + 8;
  ctx.fillStyle = '#4D67B8';
  ctx.fillRect(-40, footerTop, DESIGN_W + 80, DESIGN_H - footerTop + 60);
  ctx.fillStyle = 'rgba(130, 160, 240, 0.25)';
  ctx.fillRect(-40, footerTop, DESIGN_W + 80, 2);

  const startBtn = { x: 78, y: footerTop + 14, w: 234, h: 54 };
  buttonRects.mapStart = startBtn;
  draw3DButton(startBtn.x, startBtn.y, startBtn.w, startBtn.h, {
    radius: 12,
    topColor: '#50EB1E',
    botColor: '#25BA0C',
    borderColor: '#1E9608',
    borderWidth: 1.6,
    shadowY: 4,
    shadowColor: '#167505',
    text: ZH.level(selectedMapLevel),
    textColor: '#ffffff',
    font: fontSpec('900', 24),
  });

  // Middle body: Trophy silhouette + caption + exact 13-row 96-cell irregular jigsaw grid
  const bodyTop = headerH + 6;
  const bodyAvailH = footerTop - bodyTop - 10;
  const compact = bodyAvailH < 535;
  const trophySize = compact ? 42 : 54;
  const trophyY = bodyTop + (compact ? 30 : 42);
  drawTrophySilhouette(DESIGN_W / 2, trophyY, trophySize);

  const captionY = trophyY + (compact ? 34 : 44);
  ctx.fillStyle = '#D4E1FF';
  ctx.font = fontSpec('800', compact ? 12.5 : 13.5);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(ZH.mapTrophyHint, DESIGN_W / 2, captionY);

  // Compute exact 11-col × 13-row jigsaw tile dimensions to fit cleanly
  const gridTop = captionY + (compact ? 16 : 22);
  const gridMaxH = footerTop - gridTop - 14;
  const tileSize = Math.min(32.5, Math.floor((DESIGN_W - 28) / 11), Math.floor(gridMaxH / 13));
  const gridW = tileSize * 11;
  const gridH = tileSize * 13;
  const gridX = (DESIGN_W - gridW) / 2;
  const gridY = gridTop + Math.max(0, (gridMaxH - gridH) / 2);

  buttonRects.mapTiles = {};
  let selectedTileCenter = null;

  for (const cell of ADVENTURE_MAP_CELLS) {
    const tx = gridX + cell.col * tileSize;
    // Row 0 is bottom (1..11), Row 12 is top (94..96)
    const ty = gridY + (12 - cell.row) * tileSize;
    buttonRects.mapTiles[cell.level] = { x: tx, y: ty, w: tileSize, h: tileSize };

    const isCompleted = cell.level < progress.highestLevel;
    const isSelected = cell.level === selectedMapLevel;
    const isUnlocked = cell.level <= progress.highestLevel;

    if (isSelected) {
      selectedTileCenter = { x: tx + tileSize / 2, y: ty };
      // Glowing golden-yellow highlighted tile with crisp white border (Screenshot 4 tile 3)
      const g = ctx.createLinearGradient(tx, ty, tx, ty + tileSize);
      g.addColorStop(0, '#FFF066');
      g.addColorStop(1, '#F5B512');
      ctx.fillStyle = g;
      ctx.fillRect(tx + 0.5, ty + 0.5, tileSize - 1, tileSize - 1);
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = '#ffffff';
      ctx.strokeRect(tx + 1.2, ty + 1.2, tileSize - 2.4, tileSize - 2.4);

      ctx.fillStyle = '#9A4A00';
      ctx.font = fontSpec('900', Math.max(11, tileSize * 0.44));
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(cell.level), tx + tileSize / 2, ty + tileSize / 2 + 1);
    } else if (isCompleted) {
      // Glossy icy-cyan 3D bevel tile (Screenshot 4 tiles 1 & 2)
      const b = Math.max(2.5, tileSize * 0.14);
      ctx.fillStyle = '#48CEFA';
      ctx.fillRect(tx + 0.5, ty + 0.5, tileSize - 1, tileSize - 1);
      ctx.fillStyle = '#9BF0FF';
      ctx.beginPath();
      ctx.moveTo(tx + 0.5, ty + 0.5);
      ctx.lineTo(tx + tileSize - 0.5, ty + 0.5);
      ctx.lineTo(tx + tileSize - b, ty + b);
      ctx.lineTo(tx + b, ty + b);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#1997CF';
      ctx.beginPath();
      ctx.moveTo(tx + 0.5, ty + tileSize - 0.5);
      ctx.lineTo(tx + b, ty + tileSize - b);
      ctx.lineTo(tx + tileSize - b, ty + tileSize - b);
      ctx.lineTo(tx + tileSize - 0.5, ty + tileSize - 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#1E4A7D';
      ctx.lineWidth = 1;
      ctx.strokeRect(tx + 0.5, ty + 0.5, tileSize - 1, tileSize - 1);
    } else if (isUnlocked) {
      ctx.fillStyle = '#384F96';
      ctx.fillRect(tx + 0.5, ty + 0.5, tileSize - 1, tileSize - 1);
      ctx.strokeStyle = '#86A8F7';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(tx + 1, ty + 1, tileSize - 2, tileSize - 2);
      ctx.fillStyle = '#E0ECFF';
      ctx.font = fontSpec('800', Math.max(10, tileSize * 0.4));
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(cell.level), tx + tileSize / 2, ty + tileSize / 2 + 0.5);
    } else {
      // Muted deep-navy locked cell (Screenshot 4)
      ctx.fillStyle = '#28376B';
      ctx.fillRect(tx + 0.5, ty + 0.5, tileSize - 1, tileSize - 1);
      ctx.strokeStyle = '#1D2852';
      ctx.lineWidth = 1;
      ctx.strokeRect(tx + 0.5, ty + 0.5, tileSize - 1, tileSize - 1);
      ctx.fillStyle = '#5B74B3';
      ctx.font = fontSpec('800', Math.max(10, tileSize * 0.39));
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(cell.level), tx + tileSize / 2, ty + tileSize / 2 + 0.5);
    }
  }

  // Animated floating 3D golden diamond hovering above the selected frontier tile (Screenshot 4!)
  if (selectedTileCenter) {
    const bob = Math.sin(now * 0.006) * 3;
    const dx = selectedTileCenter.x;
    const dy = selectedTileCenter.y - 4 + bob;
    ctx.save();
    ctx.translate(dx, dy);
    ctx.rotate(-0.18);
    const dr = tileSize * 0.44;
    ctx.shadowColor = 'rgba(255, 224, 70, 0.65)';
    ctx.shadowBlur = 8;
    const dg = ctx.createLinearGradient(-dr, -dr, dr, dr);
    dg.addColorStop(0, '#FFF9C4');
    dg.addColorStop(0.5, '#FFD83B');
    dg.addColorStop(1, '#F59E0B');
    ctx.beginPath();
    ctx.moveTo(0, -dr * 0.88);
    ctx.lineTo(dr * 0.96, 0);
    ctx.lineTo(0, dr * 0.88);
    ctx.lineTo(-dr * 0.96, 0);
    ctx.closePath();
    ctx.fillStyle = dg;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#B45309';
    ctx.stroke();

    // Specular facet
    ctx.beginPath();
    ctx.moveTo(0, -dr * 0.62);
    ctx.lineTo(dr * 0.52, -dr * 0.05);
    ctx.lineTo(0, 0);
    ctx.lineTo(-dr * 0.52, -dr * 0.05);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.fill();
    ctx.restore();
  }
}

// ==================== Screen 3 & 4: Adventure & Classic Gameplay (Screenshots 5 & 6) ====================
function renderPlayScreen(now) {
  const isClassic = screen === 'classic';
  const theme = isClassic ? CLASSIC_THEMES[progress.classicThemeIdx] : CLASSIC_THEMES[0];

  // Subtle top watermark strictly in safe center-top (never overlapping capsule)
  ctx.save();
  ctx.fillStyle = 'rgba(15, 28, 80, 0.24)';
  ctx.font = fontSpec('700', 10);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(BUILD_WATERMARK, DESIGN_W / 2, Math.max(12, LAYOUT.hudY - 10));
  ctx.restore();

  // Minimal Top Bar (strictly at y >= LAYOUT.hudY, 0 capsule overlap)
  const settingsBtn = { x: DESIGN_W - 52, y: PLAY.topBarY, w: 38, h: 38 };
  buttonRects.settings = settingsBtn;
  activeTopRectsLogical.settings = settingsBtn;
  drawGearIcon(settingsBtn.x + settingsBtn.w / 2, settingsBtn.y + settingsBtn.h / 2, 13.5, '#C9DCFF');

  if (isClassic) {
    // Top-left: Golden crown + golden-orange classicBestScore (Screenshot 6)
    const bestRect = { x: 16, y: PLAY.topBarY, w: 120, h: 38 };
    activeTopRectsLogical.classicBest = bestRect;
    drawCrownIcon(bestRect.x + 18, bestRect.y + bestRect.h / 2, 24, 0);
    drawOutlinedText(String(Math.max(progress.classicBestScore, state.bestScore)), bestRect.x + 40, bestRect.y + bestRect.h / 2 + 1, {
      font: fontSpec('900', 22),
      fill: '#F7A928',
      stroke: 'rgba(15, 22, 60, 0.35)',
      lineWidth: 2,
      align: 'left',
    });

    // Top-right (left of gear): Theme switcher icon (Screenshot 6)
    const themeBtn = { x: DESIGN_W - 102, y: PLAY.topBarY, w: 42, h: 38 };
    buttonRects.themeToggle = themeBtn;
    activeTopRectsLogical.themeToggle = themeBtn;
    drawThemeGalleryIcon(themeBtn.x + themeBtn.w / 2, themeBtn.y + themeBtn.h / 2 + 2, 22);

    // Huge crisp bold white centered current score (Screenshot 6)
    const scoreCenterY = PLAY.goalAreaTop + PLAY.goalAreaH * 0.48;
    drawOutlinedText(String(displayScore), DESIGN_W / 2, scoreCenterY, {
      font: fontSpec('900', 50),
      fill: '#ffffff',
      stroke: 'rgba(15, 22, 60, 0.32)',
      lineWidth: 3.5,
    });
  } else {
    // Adventure top-left: '<' back to 96-map (Screenshot 5)
    const backBtn = { x: 14, y: PLAY.topBarY, w: 40, h: 38 };
    buttonRects.backToMap = backBtn;
    activeTopRectsLogical.backToMap = backBtn;
    drawBackChevron(backBtn.x + 16, backBtn.y + backBtn.h / 2, 18, '#C9DCFF');

    // Centered ONLY core level objective (Screenshot 5)
    gemGoalCenters = {};
    if (state.goalType === 'collect') {
      const prog = getCollectProgress(state);
      const count = prog.items.length;
      const spacing = count === 1 ? 0 : (count === 2 ? 78 : 68);
      const startX = DESIGN_W / 2 - ((count - 1) * spacing) / 2;
      const gemY = PLAY.goalAreaTop + 22;
      const numY = gemY + 34;

      prog.items.forEach((item, idx) => {
        const gx = startX + idx * spacing;
        gemGoalCenters[item.gemType] = { x: gx, y: gemY };
        drawGemIcon(gx, gemY, 36, item.gemType, item.done ? 0.55 : 1);
        if (item.done) {
          drawOutlinedText('✓', gx, numY, {
            font: fontSpec('900', 22),
            fill: '#4ADE80',
            stroke: INK,
            lineWidth: 3,
          });
        } else {
          drawOutlinedText(String(item.remaining), gx, numY, {
            font: fontSpec('900', 23),
            fill: '#ffffff',
            stroke: 'rgba(15, 22, 60, 0.4)',
            lineWidth: 2.5,
          });
        }
      });
    } else {
      // Score-target Adventure level: clean big score + crisp progress bar
      const scoreY = PLAY.goalAreaTop + 22;
      drawOutlinedText(`${state.levelScore} / ${state.levelTarget}`, DESIGN_W / 2, scoreY, {
        font: fontSpec('900', 28),
        fill: '#ffffff',
        stroke: 'rgba(15, 22, 60, 0.4)',
        lineWidth: 3,
      });
      const barW = 216;
      const barH = 14;
      const barX = (DESIGN_W - barW) / 2;
      const barY = scoreY + 26;
      roundRectPath(barX, barY, barW, barH, 7);
      ctx.fillStyle = 'rgba(15, 25, 65, 0.5)';
      ctx.fill();
      const ratio = Math.min(1, state.levelScore / Math.max(1, state.levelTarget));
      if (ratio > 0) {
        roundRectPath(barX + 1.5, barY + 1.5, Math.max(10, (barW - 3) * ratio), barH - 3, 5.5);
        const bg = ctx.createLinearGradient(barX, barY, barX + barW, barY);
        bg.addColorStop(0, '#FDE047');
        bg.addColorStop(1, '#4ADE80');
        ctx.fillStyle = bg;
        ctx.fill();
      }
      roundRectPath(barX, barY, barW, barH, 7);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(200, 220, 255, 0.45)';
      ctx.stroke();
    }
  }

  // Danger banner when deadlock detected
  if (dangerBanner && !modal) {
    const bannerY = PLAY.boardY - 22;
    roundRectPath(34, bannerY, DESIGN_W - 68, 20, 10);
    ctx.fillStyle = 'rgba(190, 18, 60, 0.92)';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = fontSpec('800', 11);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(dangerBanner, DESIGN_W / 2, bannerY + 10);
  }

  // Recessed 8x8 Dark-Navy Board (1:1 Screenshots 5 & 6)
  ctx.save();
  roundRectPath(PLAY.boardX - 2, PLAY.boardY - 2, PLAY.boardSize + 4, PLAY.boardSize + 4, 10);
  ctx.fillStyle = theme.boardFrame;
  ctx.fill();

  roundRectPath(PLAY.boardX, PLAY.boardY, PLAY.boardSize, PLAY.boardSize, 8);
  ctx.fillStyle = theme.boardBg;
  ctx.fill();
  ctx.restore();

  // Empty recessed cells
  for (let r = 0; r < GRID_SIZE; r += 1) {
    for (let c = 0; c < GRID_SIZE; c += 1) {
      const { x, y } = cellToPixel(r, c);
      roundRectPath(x, y, PLAY.cellSize, PLAY.cellSize, 3);
      ctx.fillStyle = theme.cellBg;
      ctx.fill();
      ctx.strokeStyle = theme.cellStroke;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  // Drag snap ghost & line-clear preview highlight
  if (dragging && dragging.valid) {
    const pColor = PALETTE[dragging.piece.color % PALETTE.length];
    if (dragging.previewRows.length || dragging.previewCols.length) {
      ctx.save();
      ctx.fillStyle = pColor.base;
      ctx.globalAlpha = 0.28 + Math.sin(now * 0.015) * 0.08;
      for (const r of dragging.previewRows) {
        const p = cellToPixel(r, 0);
        ctx.fillRect(p.x, p.y, PLAY.boardSize - PLAY.boardPad * 2, PLAY.cellSize);
      }
      for (const c of dragging.previewCols) {
        const p = cellToPixel(0, c);
        ctx.fillRect(p.x, p.y, PLAY.cellSize, PLAY.boardSize - PLAY.boardPad * 2);
      }
      ctx.restore();
    }
    for (let i = 0; i < dragging.piece.cells.length; i += 1) {
      const [dr, dc] = dragging.piece.cells[i];
      const { x, y } = cellToPixel(dragging.snapR + dr, dragging.snapC + dc);
      const gem = dragging.piece.cellGems?.[i] || null;
      if (gem) {
        drawWoodenGemCrate(x, y, PLAY.cellSize, gem, 0.48, false);
      } else {
        drawBevelBlock(x, y, PLAY.cellSize, dragging.piece.cellColors?.[i] ?? dragging.piece.color, 0.45, false);
      }
    }
  }

  // Board blocks & Wooden Sand-Gold Gem Crates
  const popMap = new Map();
  for (const p of placePops) popMap.set(`${p.r},${p.c}`, p.t);

  for (let r = 0; r < GRID_SIZE; r += 1) {
    for (let c = 0; c < GRID_SIZE; c += 1) {
      const colIdx = state.board[r][c];
      if (colIdx === -1) continue;
      const { x, y } = cellToPixel(r, c);
      const greyed = state.status === 'lost' && r >= GRID_SIZE - Math.floor(gameOverWave);
      const popT = popMap.get(`${r},${c}`);
      const s = popT !== undefined ? (1 + Math.sin(popT * Math.PI) * 0.12) : 1;
      const gemType = state.gemGrid?.[r]?.[c] || null;
      ctx.save();
      if (s !== 1) {
        ctx.translate(x + PLAY.cellSize / 2, y + PLAY.cellSize / 2);
        ctx.scale(s, s);
        if (gemType) {
          drawWoodenGemCrate(-PLAY.cellSize / 2, -PLAY.cellSize / 2, PLAY.cellSize, gemType, 1, greyed);
        } else {
          drawBevelBlock(-PLAY.cellSize / 2, -PLAY.cellSize / 2, PLAY.cellSize, colIdx, 1, greyed);
        }
      } else if (gemType) {
        drawWoodenGemCrate(x, y, PLAY.cellSize, gemType, 1, greyed);
      } else {
        drawBevelBlock(x, y, PLAY.cellSize, colIdx, 1, greyed);
      }
      ctx.restore();
    }
  }

  // Clear beams
  for (const b of clearBeams) {
    const alpha = Math.max(0, 1 - b.t);
    ctx.save();
    ctx.globalAlpha = alpha * 0.85;
    ctx.fillStyle = '#ffffff';
    if (b.type === 'row') {
      const p = cellToPixel(b.idx, 0);
      ctx.fillRect(p.x, p.y, PLAY.boardSize - PLAY.boardPad * 2, PLAY.cellSize);
    } else {
      const p = cellToPixel(0, b.idx);
      ctx.fillRect(p.x, p.y, PLAY.cellSize, PLAY.boardSize - PLAY.boardPad * 2);
    }
    ctx.restore();
  }

  // 3-Piece Tray (Mixed-material pieces supported, NO bottom restart button!)
  for (let i = 0; i < 3; i += 1) {
    const piece = state.tray[i];
    if (!piece) continue;
    if (dragging && dragging.trayIdx === i) continue;
    const sc = PLAY.slotCenters[i];
    const placeable = hasAnyPlacement(state.board, piece);
    const spawn = Math.max(0, Math.min(1, piece.spawnT));
    const ease = 1 - Math.pow(1 - spawn, 3);
    const baseScale = Math.min(
      PLAY.maxSlotW / (piece.cols * 28),
      PLAY.maxSlotH / (piece.rows * 28),
      1,
    );
    const cell = Math.max(16, Math.min(22, 22 * baseScale));
    const gap = 1.5;
    const pw = piece.cols * cell + (piece.cols - 1) * gap;
    const ph = piece.rows * cell + (piece.rows - 1) * gap;

    ctx.save();
    ctx.translate(sc.x, sc.y + (1 - ease) * 18);
    ctx.scale(0.6 + 0.4 * ease, 0.6 + 0.4 * ease);

    // Subtle piece drop shadow
    ctx.fillStyle = 'rgba(10, 18, 52, 0.25)';
    for (const [dr, dc] of piece.cells) {
      const bx = -pw / 2 + dc * (cell + gap);
      const by = -ph / 2 + dr * (cell + gap);
      roundRectPath(bx + 1.5, by + 3, cell, cell, 2.5);
      ctx.fill();
    }

    for (let k = 0; k < piece.cells.length; k += 1) {
      const [dr, dc] = piece.cells[k];
      const bx = -pw / 2 + dc * (cell + gap);
      const by = -ph / 2 + dr * (cell + gap);
      const gem = piece.cellGems?.[k] || null;
      if (gem) {
        drawWoodenGemCrate(bx, by, cell, gem, placeable ? 1 : 0.45, !placeable);
      } else {
        drawBevelBlock(bx, by, cell, piece.cellColors?.[k] ?? piece.color, placeable ? 1 : 0.45, !placeable);
      }
    }

    if (!placeable && state.status === 'playing') {
      roundRectPath(-24, ph / 2 + 5, 48, 17, 8.5);
      ctx.fillStyle = 'rgba(225, 29, 72, 0.9)';
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = fontSpec('800', 10);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ZH.unplaceableBadge, 0, ph / 2 + 13.5);
    }
    ctx.restore();
  }

  // Active dragging piece (lifted above finger at full board scale)
  if (dragging) {
    const piece = dragging.piece;
    const step = PLAY.cellSize + PLAY.cellGap;
    const pw = piece.cols * step - PLAY.cellGap;
    const ph = piece.rows * step - PLAY.cellGap;
    const ox = dragging.x - pw / 2;
    const oy = dragging.y - dragging.offsetY - ph / 2;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.42)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 8;
    for (let k = 0; k < piece.cells.length; k += 1) {
      const [dr, dc] = piece.cells[k];
      const bx = ox + dc * step;
      const by = oy + dr * step;
      const gem = piece.cellGems?.[k] || null;
      if (gem) {
        drawWoodenGemCrate(bx, by, PLAY.cellSize, gem, 0.96, false);
      } else {
        drawBevelBlock(bx, by, PLAY.cellSize, piece.cellColors?.[k] ?? piece.color, 0.96, false);
      }
    }
    ctx.restore();
  }

  // Shock rings, particles, flying gems, floating texts
  for (const r of shockRings) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - r.t);
    ctx.strokeStyle = r.color;
    ctx.lineWidth = r.lineWidth * (1 - r.t * 0.6);
    ctx.beginPath();
    ctx.arc(r.x, r.y, 12 + r.t * r.maxR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  for (const p of particles) {
    const alpha = Math.max(0, 1 - p.life / p.maxLife);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.fillStyle = p.color;
    if (p.kind === 'shard') {
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, p.size * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Flying gem arc particles into top goal counters
  for (const fg of flyingGems) {
    const t = Math.min(1, fg.t);
    const inv = 1 - t;
    const gx = inv * inv * fg.startX + 2 * inv * t * fg.ctrlX + t * t * fg.endX;
    const gy = inv * inv * fg.startY + 2 * inv * t * fg.ctrlY + t * t * fg.endY;
    const gSize = 26 + Math.sin(t * Math.PI) * 10;
    drawGemIcon(gx, gy, gSize, fg.gemType, 1);
  }

  for (const ft of floatingTexts) {
    const p = ft.t / ft.dur;
    const alpha = p < 0.7 ? 1 : Math.max(0, 1 - (p - 0.7) / 0.3);
    const rise = p * 42;
    ctx.save();
    ctx.globalAlpha = alpha;
    if (ft.kind === 'combo') {
      drawOutlinedText(ft.text, ft.x, ft.y - rise, {
        font: fontSpec('900', 26),
        fill: '#fde047',
        stroke: INK,
        lineWidth: 5,
      });
    } else if (ft.kind === 'praise') {
      drawOutlinedText(ft.text, ft.x, ft.y - rise, {
        font: fontSpec('900', 30),
        fill: '#ffffff',
        stroke: '#7c3aed',
        lineWidth: 5.5,
      });
    } else {
      drawOutlinedText(ft.text, ft.x, ft.y - rise, {
        font: fontSpec('900', 22),
        fill: ft.color || '#ffffff',
        stroke: INK,
        lineWidth: 4,
      });
    }
    ctx.restore();
  }
}

// ==================== Modals ====================
function renderModal(now) {
  if (!modal) return;
  const elapsed = Math.max(0, now - modalOpenedAt);
  const pop = Math.min(1, elapsed / 220);
  const scaleModal = 0.88 + (1 - Math.pow(1 - pop, 3)) * 0.12;

  ctx.save();
  ctx.fillStyle = 'rgba(10, 15, 42, 0.74)';
  ctx.fillRect(-40, -40, DESIGN_W + 80, DESIGN_H + 80);

  const cx = DESIGN_W / 2;

  if (modal === 'settings') {
    const isAdv = screen === 'adventure';
    const cardH = isAdv ? 388 : 336;
    const card = { x: 34, y: (DESIGN_H - cardH) / 2, w: DESIGN_W - 68, h: cardH };
    ctx.translate(cx, card.y + card.h / 2);
    ctx.scale(scaleModal, scaleModal);
    ctx.translate(-cx, -(card.y + card.h / 2));

    const cg = ctx.createLinearGradient(card.x, card.y, card.x, card.y + card.h);
    cg.addColorStop(0, '#3C58B0');
    cg.addColorStop(1, '#263B82');
    roundRectPath(card.x, card.y, card.w, card.h, 22);
    ctx.fillStyle = cg;
    ctx.fill();
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = '#93B4FF';
    ctx.stroke();

    drawOutlinedText(ZH.settings, cx, card.y + 34, { font: fontSpec('900', 24), fill: '#ffffff', stroke: INK, lineWidth: 4 });

    const audioCfg = audioSettings();
    const rowX = card.x + 24;
    const rowW = card.w - 48;
    const rowH = 44;

    const musicBtn = { x: rowX, y: card.y + 68, w: rowW, h: rowH };
    const sfxBtn = { x: rowX, y: card.y + 122, w: rowW, h: rowH };
    const restartBtn = { x: rowX, y: card.y + 178, w: rowW, h: rowH };
    buttonRects.toggleMusic = musicBtn;
    buttonRects.toggleEffects = sfxBtn;
    buttonRects.settingsRestart = restartBtn;

    draw3DButton(musicBtn.x, musicBtn.y, musicBtn.w, musicBtn.h, {
      radius: 13,
      topColor: audioCfg.musicEnabled ? '#4ADE80' : '#CBD5E1',
      botColor: audioCfg.musicEnabled ? '#16A34A' : '#94A3B8',
      borderColor: INK,
      text: `${ZH.music}：${audioCfg.musicEnabled ? ZH.enabled : ZH.disabled}`,
      textColor: audioCfg.musicEnabled ? '#ffffff' : '#1E293B',
      font: fontSpec('900', 15),
    });

    draw3DButton(sfxBtn.x, sfxBtn.y, sfxBtn.w, sfxBtn.h, {
      radius: 13,
      topColor: audioCfg.effectsEnabled ? '#4ADE80' : '#CBD5E1',
      botColor: audioCfg.effectsEnabled ? '#16A34A' : '#94A3B8',
      borderColor: INK,
      text: `${ZH.sounds}：${audioCfg.effectsEnabled ? ZH.enabled : ZH.disabled}`,
      textColor: audioCfg.effectsEnabled ? '#ffffff' : '#1E293B',
      font: fontSpec('900', 15),
    });

    draw3DButton(restartBtn.x, restartBtn.y, restartBtn.w, restartBtn.h, {
      radius: 13,
      topColor: '#FFB81C',
      botColor: '#F38B00',
      borderColor: INK,
      text: isAdv ? ZH.restartLevel : ZH.classicRestart,
      textColor: '#ffffff',
      font: fontSpec('900', 15),
    });

    let nextY = card.y + 232;
    if (isAdv) {
      const mapBtn = { x: rowX, y: nextY, w: rowW, h: rowH };
      buttonRects.settingsMap = mapBtn;
      draw3DButton(mapBtn.x, mapBtn.y, mapBtn.w, mapBtn.h, {
        radius: 13,
        topColor: '#60A5FA',
        botColor: '#2563EB',
        borderColor: INK,
        text: ZH.backToMap,
        textColor: '#ffffff',
        font: fontSpec('900', 15),
      });
      nextY += 54;
    }

    const homeBtn = { x: rowX, y: nextY, w: (rowW - 10) / 2, h: rowH };
    const closeBtn = { x: rowX + (rowW + 10) / 2, y: nextY, w: (rowW - 10) / 2, h: rowH };
    buttonRects.settingsHome = homeBtn;
    buttonRects.modalClose = closeBtn;

    draw3DButton(homeBtn.x, homeBtn.y, homeBtn.w, homeBtn.h, {
      radius: 13,
      topColor: '#94A3B8',
      botColor: '#64748B',
      borderColor: INK,
      text: ZH.backToHome,
      textColor: '#ffffff',
      font: fontSpec('900', 14.5),
    });

    draw3DButton(closeBtn.x, closeBtn.y, closeBtn.w, closeBtn.h, {
      radius: 13,
      topColor: '#50EB1E',
      botColor: '#25BA0C',
      borderColor: INK,
      text: ZH.keepPlaying,
      textColor: '#ffffff',
      font: fontSpec('900', 14.5),
    });
  } else if (modal === 'lost') {
    const card = { x: 28, y: 186, w: DESIGN_W - 56, h: 438 };
    ctx.translate(cx, card.y + card.h / 2);
    ctx.scale(scaleModal, scaleModal);
    ctx.translate(-cx, -(card.y + card.h / 2));

    const cg = ctx.createLinearGradient(card.x, card.y, card.x, card.y + card.h);
    cg.addColorStop(0, '#3C58B0');
    cg.addColorStop(1, '#223474');
    roundRectPath(card.x, card.y, card.w, card.h, 22);
    ctx.fillStyle = cg;
    ctx.fill();
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = '#FDA4AF';
    ctx.stroke();

    drawOutlinedText(ZH.deadlockTitle, cx, card.y + 38, { font: fontSpec('900', 26), fill: '#FECDD3', stroke: INK, lineWidth: 4.5 });

    const reasonText = state.deadlockReport?.reasonText || ZH.dangerBanner(1);
    const reasonLines = wrapLines(reasonText, card.w - 44, fontSpec('700', 13));
    ctx.fillStyle = '#E0E7FF';
    ctx.font = fontSpec('700', 13);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    reasonLines.slice(0, 3).forEach((ln, idx) => {
      ctx.fillText(ln, cx, card.y + 78 + idx * 18);
    });

    let gapText = '';
    if (state.mode === 'classic') {
      gapText = ZH.classicDeadlockGap(state.score, Math.max(progress.classicBestScore, state.bestScore));
    } else if (state.goalType === 'collect') {
      const cp = getCollectProgress(state);
      gapText = ZH.deadlockCollectGap(state.level, cp.totalCollected, cp.totalTarget, cp.remainingTotal);
    } else {
      const gap = Math.max(0, state.levelTarget - state.levelScore);
      gapText = ZH.deadlockGap(state.level, state.levelScore, state.levelTarget, gap);
    }
    ctx.fillStyle = '#FDE68A';
    ctx.font = fontSpec('800', 13.5);
    ctx.fillText(gapText, cx, card.y + 144);

    // Rescue description box
    roundRectPath(card.x + 22, card.y + 166, card.w - 44, 52, 12);
    ctx.fillStyle = 'rgba(15, 25, 65, 0.45)';
    ctx.fill();
    const descLines = wrapLines(ZH.rescueDesc, card.w - 64, fontSpec('700', 12.5));
    ctx.fillStyle = '#BAE6FD';
    ctx.font = fontSpec('700', 12.5);
    descLines.slice(0, 2).forEach((ln, idx) => {
      ctx.fillText(ln, cx, card.y + 184 + idx * 17);
    });

    const rescueBtn = { x: card.x + 24, y: card.y + 236, w: card.w - 48, h: 52 };
    const retryBtn = { x: card.x + 24, y: card.y + 302, w: card.w - 48, h: 48 };
    const homeBtn = { x: card.x + 24, y: card.y + 362, w: card.w - 48, h: 44 };
    buttonRects.rescueAd = rescueBtn;
    buttonRects.retryLevel = retryBtn;
    buttonRects.lostHome = homeBtn;

    const realAd = rewardedAd.isConfigured();
    draw3DButton(rescueBtn.x, rescueBtn.y, rescueBtn.w, rescueBtn.h, {
      radius: 14,
      topColor: '#50EB1E',
      botColor: '#25BA0C',
      borderColor: INK,
      text: realAd ? ZH.rescueAdReal : ZH.rescueAdSimulated,
      textColor: '#ffffff',
      font: fontSpec('900', 16),
      badgeText: realAd ? '' : ZH.rescueSimBadge,
    });

    draw3DButton(retryBtn.x, retryBtn.y, retryBtn.w, retryBtn.h, {
      radius: 14,
      topColor: '#FFB81C',
      botColor: '#F38B00',
      borderColor: INK,
      text: state.mode === 'classic' ? ZH.classicRestart : ZH.retryLevel,
      textColor: '#ffffff',
      font: fontSpec('900', 15.5),
    });

    draw3DButton(homeBtn.x, homeBtn.y, homeBtn.w, homeBtn.h, {
      radius: 13,
      topColor: '#94A3B8',
      botColor: '#64748B',
      borderColor: INK,
      text: ZH.backToHome,
      textColor: '#ffffff',
      font: fontSpec('900', 14.5),
    });
  } else if (modal === 'sim_ad' && simAdState) {
    const card = { x: 26, y: 215, w: DESIGN_W - 52, h: 356 };
    const cg = ctx.createLinearGradient(card.x, card.y, card.x, card.y + card.h);
    cg.addColorStop(0, '#1E293B');
    cg.addColorStop(1, '#0F172A');
    roundRectPath(card.x, card.y, card.w, card.h, 20);
    ctx.fillStyle = cg;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#FACC15';
    ctx.stroke();

    drawOutlinedText(ZH.simAdTitle, cx, card.y + 40, { font: fontSpec('900', 20), fill: '#FEF08A', stroke: '#0F172A', lineWidth: 3 });

    const noticeLines = wrapLines(ZH.simAdNotice, card.w - 44, fontSpec('700', 12.5));
    ctx.fillStyle = '#CBD5E1';
    ctx.font = fontSpec('700', 12.5);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    noticeLines.slice(0, 2).forEach((ln, idx) => {
      ctx.fillText(ln, cx, card.y + 82 + idx * 18);
    });

    const elapsedAd = now - simAdState.startedAt;
    const remainSec = Math.max(0, Math.ceil((simAdState.durationMs - elapsedAd) / 1000));
    const ratio = Math.min(1, elapsedAd / simAdState.durationMs);

    roundRectPath(card.x + 28, card.y + 132, card.w - 56, 14, 7);
    ctx.fillStyle = '#334155';
    ctx.fill();
    if (ratio > 0) {
      roundRectPath(card.x + 28, card.y + 132, Math.max(12, (card.w - 56) * ratio), 14, 7);
      ctx.fillStyle = simAdState.ready ? '#4ADE80' : '#FACC15';
      ctx.fill();
    }

    ctx.fillStyle = simAdState.ready ? '#86EFAC' : '#FEF08A';
    ctx.font = fontSpec('800', 14);
    ctx.fillText(simAdState.ready ? ZH.simAdReady : ZH.simAdCountdown(remainSec), cx, card.y + 170);

    const completeBtn = { x: card.x + 24, y: card.y + 206, w: card.w - 48, h: 52 };
    const cancelBtn = { x: card.x + 24, y: card.y + 272, w: card.w - 48, h: 48 };
    buttonRects.simAdComplete = completeBtn;
    buttonRects.simAdCancel = cancelBtn;

    draw3DButton(completeBtn.x, completeBtn.y, completeBtn.w, completeBtn.h, {
      radius: 14,
      topColor: '#50EB1E',
      botColor: '#25BA0C',
      borderColor: '#0F172A',
      text: simAdState.ready ? ZH.simAdComplete : ZH.simAdWait(remainSec),
      textColor: '#ffffff',
      font: fontSpec('900', 15),
      disabled: !simAdState.ready,
    });

    draw3DButton(cancelBtn.x, cancelBtn.y, cancelBtn.w, cancelBtn.h, {
      radius: 14,
      topColor: '#F87171',
      botColor: '#DC2626',
      borderColor: '#0F172A',
      text: ZH.simAdCancel,
      textColor: '#ffffff',
      font: fontSpec('900', 15),
    });
  } else if (modal === 'won') {
    const card = { x: 26, y: 174, w: DESIGN_W - 52, h: 438 };
    ctx.translate(cx, card.y + card.h / 2);
    ctx.scale(scaleModal, scaleModal);
    ctx.translate(-cx, -(card.y + card.h / 2));

    const cardGrad = ctx.createLinearGradient(card.x, card.y, card.x, card.y + card.h);
    cardGrad.addColorStop(0, '#3C58B0');
    cardGrad.addColorStop(1, '#23367A');
    roundRectPath(card.x, card.y, card.w, card.h, 24);
    ctx.fillStyle = cardGrad;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#FACC15';
    ctx.stroke();

    // Animated 3-star reveal arc
    const starPositions = [
      { x: cx - 58, y: card.y + 46, r: 21, delay: 160 },
      { x: cx, y: card.y + 34, r: 26, delay: 300 },
      { x: cx + 58, y: card.y + 46, r: 21, delay: 440 },
    ];
    for (let i = 0; i < starPositions.length; i += 1) {
      const sp = starPositions[i];
      const earned = i < winStarsEarned;
      ctx.save();
      drawStarShape(sp.x, sp.y, sp.r, sp.r * 0.48);
      ctx.fillStyle = 'rgba(15, 23, 54, 0.55)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.stroke();
      ctx.restore();

      if (earned && elapsed >= sp.delay) {
        const dtStar = elapsed - sp.delay;
        let sScale = 1;
        if (dtStar < 180) {
          const p = dtStar / 180;
          sScale = 0.25 + (1 - Math.pow(1 - p, 3)) * 1.03;
        } else if (dtStar < 300) {
          const p = (dtStar - 180) / 120;
          sScale = 1.28 - p * 0.28;
        }
        ctx.save();
        ctx.translate(sp.x, sp.y);
        ctx.scale(sScale, sScale);
        drawStarShape(0, 0, sp.r, sp.r * 0.48);
        const sg = ctx.createLinearGradient(0, -sp.r, 0, sp.r);
        sg.addColorStop(0, '#FEF08A');
        sg.addColorStop(0.55, '#FACC15');
        sg.addColorStop(1, '#F59E0B');
        ctx.fillStyle = sg;
        ctx.fill();
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = INK;
        ctx.stroke();
        ctx.restore();
      }
    }

    drawOutlinedText(ZH.levelClear(state.level), cx, card.y + 94, {
      font: fontSpec('900', 28),
      fill: '#FEF08A',
      stroke: INK,
      lineWidth: 5,
    });

    const winCollectProg = getCollectProgress(state);
    const goalBadgeText = state.goalType === 'collect'
      ? `${state.levelTitle || ZH.level(state.level)} · ${ZH.collectAchieved(winCollectProg.totalTarget)}`
      : `${state.levelTitle || ZH.level(state.level)} · ${ZH.goalAchieved(state.levelTarget)}`;
    roundRectPath(card.x + 24, card.y + 118, card.w - 48, 26, 13);
    ctx.fillStyle = 'rgba(34, 197, 94, 0.24)';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#86EFAC';
    ctx.stroke();
    ctx.fillStyle = '#DCFCE7';
    ctx.font = fontSpec('800', 12.5);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(goalBadgeText, cx, card.y + 131);

    const scoreProgress = Math.min(1, elapsed / 600);
    const shownScore = Math.round(state.score * (1 - Math.pow(1 - scoreProgress, 3)));
    drawOutlinedText(ZH.score(shownScore), cx, card.y + 174, {
      font: fontSpec('900', 25),
      fill: '#ffffff',
      stroke: INK,
      lineWidth: 4.5,
    });

    const summaryText = ZH.statsSummary(state.levelScore, state.totalLines, state.maxCombo);
    ctx.fillStyle = '#E0E7FF';
    ctx.font = fontSpec('800', 13);
    ctx.fillText(summaryText, cx, card.y + 208);

    const nextBtn = { x: card.x + 24, y: card.y + 246, w: card.w - 48, h: 54 };
    const mapBtn = { x: card.x + 24, y: card.y + 312, w: card.w - 48, h: 46 };
    const replayBtn = { x: card.x + 24, y: card.y + 370, w: card.w - 48, h: 44 };
    buttonRects.nextLevel = nextBtn;
    buttonRects.wonMap = mapBtn;
    buttonRects.replayLevel = replayBtn;

    draw3DButton(nextBtn.x, nextBtn.y, nextBtn.w, nextBtn.h, {
      radius: 15,
      topColor: '#50EB1E',
      botColor: '#25BA0C',
      borderColor: INK,
      text: ZH.nextLevel(Math.min(ADVENTURE_TOTAL_LEVELS, state.level + 1)),
      textColor: '#ffffff',
      font: fontSpec('900', 17),
    });

    draw3DButton(mapBtn.x, mapBtn.y, mapBtn.w, mapBtn.h, {
      radius: 14,
      topColor: '#60A5FA',
      botColor: '#2563EB',
      borderColor: INK,
      text: ZH.backToMap,
      textColor: '#ffffff',
      font: fontSpec('900', 15),
    });

    draw3DButton(replayBtn.x, replayBtn.y, replayBtn.w, replayBtn.h, {
      radius: 14,
      topColor: '#FFB81C',
      botColor: '#F38B00',
      borderColor: INK,
      text: ZH.replayLevel,
      textColor: '#ffffff',
      font: fontSpec('900', 14.5),
    });

    for (const c of confetti) {
      const alpha = Math.max(0, 1 - Math.max(0, c.life - c.maxLife * 0.65) / (c.maxLife * 0.35));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.fillStyle = c.color;
      ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
      ctx.restore();
    }
  }

  ctx.restore();
}

// ==================== Main Render ====================
function render(now = Date.now()) {
  buttonRects = {};
  activeTopRectsLogical = {};

  // 1. Fill full viewport background (zero black bars on any aspect ratio)
  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  ctx.clearRect(0, 0, windowWidth, windowHeight);

  const fullBg = ctx.createLinearGradient(0, 0, 0, windowHeight);
  if (screen === 'loading' || screen === 'home') {
    fullBg.addColorStop(0, '#1238B2');
    fullBg.addColorStop(0.55, '#1259C8');
    fullBg.addColorStop(1, '#0E7BD9');
  } else if (screen === 'map') {
    fullBg.addColorStop(0, '#3A4F94');
    fullBg.addColorStop(1, '#314483');
  } else {
    const theme = screen === 'classic' ? CLASSIC_THEMES[progress.classicThemeIdx] : CLASSIC_THEMES[0];
    fullBg.addColorStop(0, theme.bgTop);
    fullBg.addColorStop(0.55, theme.bgMid);
    fullBg.addColorStop(1, theme.bgBot);
  }
  ctx.fillStyle = fullBg;
  ctx.fillRect(0, 0, windowWidth, windowHeight);

  // 2. Transform into logical 390x844 stage (+ screen shake)
  const sx = shakeMag > 0.2 ? (Math.sin(now * 0.09) * shakeMag) : 0;
  const sy = shakeMag > 0.2 ? (Math.cos(now * 0.11) * shakeMag) : 0;
  ctx.setTransform(
    pixelRatio * scale,
    0,
    0,
    pixelRatio * scale,
    pixelRatio * (offsetX + sx * scale),
    pixelRatio * (offsetY + sy * scale),
  );

  if (screen === 'loading') {
    renderLoadingScreen(now);
  } else if (screen === 'home') {
    renderHomeScreen(now);
  } else if (screen === 'map') {
    renderMapScreen(now);
  } else {
    renderPlayScreen(now);
  }

  if (modal) {
    renderModal(now);
  }

  // Toast overlay
  if (toast && now < toastUntil) {
    const tw = Math.min(DESIGN_W - 40, Math.max(150, toast.length * 14 + 34));
    const tx = (DESIGN_W - tw) / 2;
    const ty = LAYOUT.usableBottomLogical - 54;
    roundRectPath(tx, ty, tw, 34, 17);
    ctx.fillStyle = 'rgba(15, 23, 56, 0.9)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(147, 197, 253, 0.5)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = fontSpec('800', 13);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(toast, DESIGN_W / 2, ty + 17);
  }
}

// ==================== Touch Handling ====================
function handleModalTap(pt) {
  if (modal === 'settings') {
    if (hitRect(pt, buttonRects.modalClose)) {
      playClick();
      closeModal();
      return;
    }
    if (hitRect(pt, buttonRects.toggleMusic)) {
      const on = toggleMusic();
      playClick();
      showToast(on ? ZH.toast.musicOn : ZH.toast.musicOff, 1400);
      render(Date.now());
      return;
    }
    if (hitRect(pt, buttonRects.toggleEffects)) {
      const on = toggleEffects();
      playClick();
      showToast(on ? ZH.toast.sfxOn : ZH.toast.sfxOff, 1400);
      render(Date.now());
      return;
    }
    if (hitRect(pt, buttonRects.settingsRestart)) {
      doRestartCurrentRun();
      return;
    }
    if (hitRect(pt, buttonRects.settingsMap)) {
      playClick();
      goToScreen('map');
      return;
    }
    if (hitRect(pt, buttonRects.settingsHome)) {
      playClick();
      goToScreen('home');
      return;
    }
    return;
  }

  if (modal === 'won') {
    if (hitRect(pt, buttonRects.nextLevel)) {
      doAdvanceNextLevel();
      return;
    }
    if (hitRect(pt, buttonRects.wonMap)) {
      playClick();
      goToScreen('map');
      return;
    }
    if (hitRect(pt, buttonRects.replayLevel)) {
      doRestartCurrentRun();
      return;
    }
    return;
  }

  if (modal === 'lost') {
    if (hitRect(pt, buttonRects.rescueAd)) {
      triggerVoluntaryRescueAd();
      return;
    }
    if (hitRect(pt, buttonRects.retryLevel)) {
      doRestartCurrentRun();
      return;
    }
    if (hitRect(pt, buttonRects.lostHome)) {
      playClick();
      goToScreen('home');
      return;
    }
    return;
  }

  if (modal === 'sim_ad' && simAdState) {
    if (hitRect(pt, buttonRects.simAdCancel)) {
      finishSimulatedAd(false);
      return;
    }
    if (simAdState.ready && hitRect(pt, buttonRects.simAdComplete)) {
      finishSimulatedAd(true);
    }
  }
}

wx.onTouchStart?.((event) => {
  const touch = event?.changedTouches?.[0] ?? event?.touches?.[0];
  if (!touch) return;
  unlockAudio();
  const pt = toLogicalPoint(touch);

  if (modal) {
    handleModalTap(pt);
    return;
  }

  if (screen === 'loading') {
    playClick();
    goToScreen('home');
    return;
  }

  if (screen === 'home') {
    if (hitRect(pt, buttonRects.homeAdventure)) {
      playClick();
      goToScreen('map');
      return;
    }
    if (hitRect(pt, buttonRects.homeClassic)) {
      playClick();
      startClassicGame();
      return;
    }
    return;
  }

  if (screen === 'map') {
    if (hitRect(pt, buttonRects.mapBack)) {
      playClick();
      goToScreen('home');
      return;
    }
    if (hitRect(pt, buttonRects.mapStart)) {
      playClick();
      startAdventureLevel(selectedMapLevel);
      return;
    }
    if (buttonRects.mapTiles) {
      for (const [lvlStr, rect] of Object.entries(buttonRects.mapTiles)) {
        if (hitRect(pt, rect)) {
          const lvl = Number(lvlStr);
          if (lvl <= progress.highestLevel) {
            selectedMapLevel = lvl;
            playClick();
            render(Date.now());
          } else {
            playWarn();
            showToast(ZH.mapLockedToast, 1400);
          }
          return;
        }
      }
    }
    return;
  }

  // Gameplay screens ('adventure' | 'classic')
  if (hitRect(pt, buttonRects.settings)) {
    playClick();
    openModal('settings');
    return;
  }
  if (screen === 'adventure' && hitRect(pt, buttonRects.backToMap)) {
    playClick();
    goToScreen('map');
    return;
  }
  if (screen === 'classic' && hitRect(pt, buttonRects.themeToggle)) {
    progress.classicThemeIdx = (progress.classicThemeIdx + 1) % CLASSIC_THEMES.length;
    saveProgress(progress);
    playClick();
    showToast(ZH.themeSwitched(CLASSIC_THEMES[progress.classicThemeIdx].name), 1300);
    render(Date.now());
    return;
  }

  if (state.status !== 'playing' || dragging) return;
  if (pt.y < PLAY.trayY - 24 || pt.y > PLAY.trayY + PLAY.trayH + 24) return;

  let bestIdx = -1;
  let bestDist = Infinity;
  for (let i = 0; i < 3; i += 1) {
    if (!state.tray[i]) continue;
    const sc = PLAY.slotCenters[i];
    const d = Math.hypot(pt.x - sc.x, pt.y - sc.y);
    if (d < bestDist && d < 74) {
      bestDist = d;
      bestIdx = i;
    }
  }
  if (bestIdx === -1) return;

  const piece = state.tray[bestIdx];
  if (!hasAnyPlacement(state.board, piece)) {
    playWarn();
    showToast(ZH.toast.unplaceablePiece, 1600);
    return;
  }

  dragging = {
    trayIdx: bestIdx,
    piece,
    x: pt.x,
    y: pt.y,
    offsetY: 48,
    snapR: -1,
    snapC: -1,
    valid: false,
    previewRows: [],
    previewCols: [],
  };
  playClick();
  updateDragSnap();
  scheduleLoop();
});

wx.onTouchMove?.((event) => {
  unlockAudio();
  if (!dragging) return;
  const touch = event?.changedTouches?.[0] ?? event?.touches?.[0];
  if (!touch) return;
  const pt = toLogicalPoint(touch);
  dragging.x = pt.x;
  dragging.y = pt.y;
  updateDragSnap();
  scheduleLoop();
});

wx.onTouchEnd?.(() => {
  unlockAudio();
  if (!dragging) return;
  const current = dragging;
  dragging = null;
  if (current.valid) {
    const res = placePiece(state, current.trayIdx, current.snapR, current.snapC);
    state = res.state;
    handlePlacementEvents(res.events);
  } else {
    playWarn();
    showToast(ZH.toast.invalidDrop, 1200);
  }
  scheduleLoop();
  render(Date.now());
});

wx.onTouchCancel?.(() => {
  if (dragging) {
    dragging = null;
    render(Date.now());
  }
});

wx.onHide?.(() => {
  appHidden = true;
  bannerAd.hide();
  syncGameClubVisibility();
  if (frameHandle !== null) {
    if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frameHandle);
    else if (typeof wx.cancelAnimationFrame === 'function') wx.cancelAnimationFrame(frameHandle);
    else clearTimeout(frameHandle);
    frameHandle = null;
  }
});

wx.onShow?.(() => {
  appHidden = false;
  lastFrameTs = Date.now();
  if (modal !== 'sim_ad') bannerAd.show();
  syncGameClubVisibility();
  scheduleLoop();
});

wx.onWindowResize?.(resize);
resize();
bannerAd.show();
syncGameClubVisibility();
attemptAutoStartMusic();
scheduleLoop();

// ==================== Debug & E2E Telemetry ====================
function buildSnapshot() {
  const hint = (screen === 'adventure' || screen === 'classic') ? findInteractiveHint(state) : null;
  let interactiveHint = null;
  if (hint) {
    const step = PLAY.cellSize + PLAY.cellGap;
    const pw = hint.piece.cols * step - PLAY.cellGap;
    const ph = hint.piece.rows * step - PLAY.cellGap;
    interactiveHint = {
      trayIdx: hint.trayIdx,
      r: hint.r,
      c: hint.c,
      clears: hint.clears,
      fromX: PLAY.slotCenters[hint.trayIdx].x,
      fromY: PLAY.slotCenters[hint.trayIdx].y,
      toX: PLAY.boardX + PLAY.boardPad + hint.c * step + pw / 2,
      toY: PLAY.boardY + PLAY.boardPad + hint.r * step + ph / 2 + 48,
    };
  }

  const activeTopRectsClient = {};
  for (const [k, r] of Object.entries(activeTopRectsLogical)) {
    activeTopRectsClient[k] = toClientRect(r);
  }
  const activeTopOverlapsCapsule = Object.values(activeTopRectsClient).some((r) => rectsOverlap(r, LAYOUT.menuRectClient));

  return {
    screen,
    mode: state.mode,
    level: state.level,
    levelTitle: state.levelTitle,
    selectedMapLevel,
    mapTotalLevels: ADVENTURE_TOTAL_LEVELS,
    mapRowCount: ADVENTURE_MAP_ROWS.length,
    classicTheme: CLASSIC_THEMES[progress.classicThemeIdx].name,
    classicThemeIdx: progress.classicThemeIdx,
    classicBestScore: progress.classicBestScore,
    goalType: state.goalType,
    evidenceStatus: state.evidenceStatus,
    evidenceRef: state.evidenceRef,
    collectProgress: getCollectProgress(state),
    traySizeHistogram: { ...state.traySizeHistogram },
    interstitialConfigured: interstitialAd.isConfigured(),
    interstitialOffers: interstitialOffers.slice(),
    bannerConfigured: bannerAd.isConfigured(),
    bannerVisible: bannerAd.isVisible(),
    bannerHeightPx,
    gameClub: {
      supported: gameClub.isSupported(),
      visible: gameClub.isVisible(),
      rect: gameClub.getRect(),
    },
    winStarsEarned,
    confettiActive: confetti.length,
    score: state.score,
    displayScore,
    levelScore: state.levelScore,
    levelTarget: state.levelTarget,
    bestScore: state.bestScore,
    highestLevel: progress.highestLevel,
    moves: state.moves,
    levelValidMoves: state.levelValidMoves,
    activePlayMs: Math.round(state.activePlayMs),
    wavesDealt: state.wavesDealt,
    combo: state.combo,
    maxCombo: state.maxCombo,
    totalLines: state.totalLines,
    occupancy: Math.round(getBoardOccupancy(state.board) * 100),
    status: state.status,
    isGameOver: state.status === 'lost',
    reviveCount: state.reviveCount,
    deadlockReport: state.deadlockReport,
    modal,
    simAdState: simAdState ? { ...simAdState } : null,
    adConfigured: rewardedAd.isConfigured(),
    audio: getAudioAudit(),
    audioLog: getAudioLog(),
    animEvents,
    activeVfx: particles.length + flyingGems.length + clearBeams.length + floatingTexts.length + shockRings.length,
    board: state.board.map((row) => row.slice()),
    gemGrid: state.gemGrid.map((row) => row.slice()),
    tray: state.tray.map((p, idx) =>
      p
        ? {
            idx,
            id: p.id,
            label: p.label,
            color: p.color,
            rows: p.rows,
            cols: p.cols,
            cells: p.cells,
            cellGems: p.cellGems,
            placeable: hasAnyPlacement(state.board, p),
          }
        : null,
    ),
    drag: dragging
      ? {
          moved: true,
          trayIdx: dragging.trayIdx,
          valid: dragging.valid,
          snapR: dragging.snapR,
          snapC: dragging.snapC,
        }
      : null,
    interactiveHint,
    buttonRects: { ...buttonRects },
    activeTopRectsClient,
    activeTopOverlapsCapsule,
    layout: {
      boardX: PLAY.boardX,
      boardY: PLAY.boardY,
      boardSize: PLAY.boardSize,
      boardPad: PLAY.boardPad,
      cellSize: PLAY.cellSize,
      cellGap: PLAY.cellGap,
      trayY: PLAY.trayY,
      trayH: PLAY.trayH,
      slotCenters: PLAY.slotCenters.map((s) => ({ ...s })),
      hudY: LAYOUT.hudY,
      usableBottomLogical: LAYOUT.usableBottomLogical,
    },
    hudRectsLogical: LAYOUT.hudRectsLogical,
    hudRectsClient: LAYOUT.hudRectsClient,
    menuRectClient: LAYOUT.menuRectClient,
    gameClubRectClient: LAYOUT.gameClubRectClient,
    bannerRectClient: LAYOUT.bannerRectClient,
    hudOverlapsCapsule: LAYOUT.hudOverlapsCapsule,
    gameClubOverlapsCapsule: LAYOUT.gameClubOverlapsCapsule,
    gameClubOverlapsHud: LAYOUT.gameClubOverlapsHud,
    scale,
    offsetX,
    offsetY,
    pixelRatio,
    viewport: { width: windowWidth, height: windowHeight },
  };
}

if (wx.__BLOCK_CRUSH_TEST_HOOKS__) {
  wx.__BLOCK_CRUSH_TEST_HOOKS__.snapshot = buildSnapshot;
}

if (typeof globalThis !== 'undefined') {
  globalThis.__GAME_DEBUG__ = {
    getState: buildSnapshot,
  };
}
