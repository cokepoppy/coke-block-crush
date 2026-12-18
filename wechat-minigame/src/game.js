import {
  GEM_STYLES,
  GRID_SIZE,
  PALETTE,
  advanceActivePlayTime,
  advanceToNextLevel,
  applyRescue,
  canPlaceOnBoard,
  createInitialState,
  findInteractiveHint,
  getBoardOccupancy,
  getCollectProgress,
  getPreviewClears,
  hasAnyPlacement,
  placePiece,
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
} from './layout.js';
import { ZH } from '../../src/locale-zh.js';

const INK = '#1e1b4b';
const FONT_UI = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif';
const PROGRESS_KEY = 'block-blast-standalone.progress.v1';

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
    if (!raw) return { bestScore: 0, highestLevel: 1, currentLevel: 1 };
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return {
      bestScore: Math.max(0, Number(parsed?.bestScore) || 0),
      highestLevel: Math.max(1, Number(parsed?.highestLevel) || 1),
      currentLevel: Math.max(1, Number(parsed?.currentLevel) || 1),
    };
  } catch {
    return { bestScore: 0, highestLevel: 1, currentLevel: 1 };
  }
}

function saveProgress(next) {
  try {
    wx.setStorageSync?.(PROGRESS_KEY, JSON.stringify({
      bestScore: Math.max(0, Number(next.bestScore) || 0),
      highestLevel: Math.max(1, Number(next.highestLevel) || 1),
      currentLevel: Math.max(1, Number(next.currentLevel) || 1),
    }));
  } catch {}
}

const initialSaved = loadProgress();
let state = createInitialState(1, {
  bestScore: initialSaved.bestScore,
  highestLevel: initialSaved.highestLevel,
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
  borderWidth = 2.6,
  shadowY = 4,
  text = '',
  textColor = INK,
  font = fontSpec('900', 15),
  disabled = false,
  badgeText = '',
} = {}) {
  ctx.save();
  if (shadowY > 0) {
    roundRectPath(x, y + shadowY, w, h, radius);
    ctx.fillStyle = borderColor;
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

  ctx.save();
  roundRectPath(x + 2, y + 2, w - 4, h * 0.44, Math.max(4, radius - 2));
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fill();
  ctx.restore();

  roundRectPath(x, y, w, h, radius);
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = borderWidth;
  ctx.stroke();

  if (text) {
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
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

function drawBevelBlock(x, y, size, colorIdx, alpha = 1, greyed = false) {
  const pal = PALETTE[((colorIdx % PALETTE.length) + PALETTE.length) % PALETTE.length];
  const b = Math.max(3, size * 0.14);
  ctx.save();
  ctx.globalAlpha = alpha;

  const base = greyed ? '#64748b' : pal.base;
  const top = greyed ? '#94a3b8' : pal.top;
  const left = greyed ? '#7c8ca3' : pal.left;
  const right = greyed ? '#475569' : pal.right;
  const bottom = greyed ? '#334155' : pal.bottom;

  roundRectPath(x, y, size, size, 4);
  ctx.fillStyle = base;
  ctx.fill();

  ctx.fillStyle = top;
  ctx.beginPath();
  ctx.moveTo(x + 1, y + 1);
  ctx.lineTo(x + size - 1, y + 1);
  ctx.lineTo(x + size - b, y + b);
  ctx.lineTo(x + b, y + b);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = left;
  ctx.beginPath();
  ctx.moveTo(x + 1, y + 1);
  ctx.lineTo(x + b, y + b);
  ctx.lineTo(x + b, y + size - b);
  ctx.lineTo(x + 1, y + size - 1);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = right;
  ctx.beginPath();
  ctx.moveTo(x + size - 1, y + 1);
  ctx.lineTo(x + size - 1, y + size - 1);
  ctx.lineTo(x + size - b, y + size - b);
  ctx.lineTo(x + size - b, y + b);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = bottom;
  ctx.beginPath();
  ctx.moveTo(x + 1, y + size - 1);
  ctx.lineTo(x + b, y + size - b);
  ctx.lineTo(x + size - b, y + size - b);
  ctx.lineTo(x + size - 1, y + size - 1);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.fillRect(x + b, y + b, size - b * 2, Math.max(2, b * 0.45));
  ctx.restore();
}

function drawGemIcon(cx, cy, size, gemType, alpha = 1) {
  const style = GEM_STYLES[gemType];
  if (!style) return;
  const r = size * 0.5;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy);
  ctx.lineWidth = Math.max(1.4, size * 0.09);
  ctx.strokeStyle = style.dark;
  ctx.fillStyle = style.fill;

  ctx.beginPath();
  if (gemType === 'diamond' || gemType === 'emerald') {
    ctx.moveTo(0, -r);
    ctx.lineTo(r * 0.86, -r * 0.12);
    ctx.lineTo(0, r);
    ctx.lineTo(-r * 0.86, -r * 0.12);
  } else if (gemType === 'pentagon') {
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
    ctx.moveTo(-r * 0.55, -r * 0.92);
    ctx.lineTo(r * 0.55, -r * 0.92);
    ctx.lineTo(r * 0.95, -r * 0.25);
    ctx.lineTo(0, r);
    ctx.lineTo(-r * 0.95, -r * 0.25);
  } else {
    // spike / crystal
    ctx.moveTo(0, -r);
    ctx.lineTo(r * 0.72, -r * 0.28);
    ctx.lineTo(r * 0.52, r * 0.85);
    ctx.lineTo(0, r);
    ctx.lineTo(-r * 0.52, r * 0.85);
    ctx.lineTo(-r * 0.72, -r * 0.28);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Inner specular facet
  ctx.beginPath();
  ctx.arc(-r * 0.2, -r * 0.24, Math.max(1.5, r * 0.26), 0, Math.PI * 2);
  ctx.fillStyle = style.light;
  ctx.globalAlpha = alpha * 0.85;
  ctx.fill();
  ctx.restore();
}

function cellToPixel(r, c) {
  return {
    x: LAYOUT.boardX + LAYOUT.boardPad + c * (LAYOUT.cellSize + LAYOUT.cellGap),
    y: LAYOUT.boardY + LAYOUT.boardPad + r * (LAYOUT.cellSize + LAYOUT.cellGap),
  };
}

// ==================== VFX Helpers ====================
function spawnTileShatter(r, c, colorIdx) {
  const { x, y } = cellToPixel(r, c);
  const pal = PALETTE[((colorIdx % PALETTE.length) + PALETTE.length) % PALETTE.length];
  const cx = x + LAYOUT.cellSize / 2;
  const cy = y + LAYOUT.cellSize / 2;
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

function showToast(msg, durationMs = 2000) {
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
  confetti = [];
  shockRings = [];
  floatingTexts = [];
  clearBeams = [];
  placePops = [];
  shakeMag = 0;
  gameOverWave = 0;
}

// ==================== RAF Loop & Lifecycle ====================
function requestFrame(cb) {
  if (typeof requestAnimationFrame === 'function') return requestAnimationFrame(cb);
  if (typeof wx.requestAnimationFrame === 'function') return wx.requestAnimationFrame(cb);
  return setTimeout(() => cb(Date.now()), 16);
}

function needsAnimation(now) {
  if (appHidden) return false;
  if (dragging) return true;
  if (displayScore < state.score) return true;
  if (state.status === 'lost' && gameOverWave < GRID_SIZE + 2) return true;
  if (state.tray.some((p) => p && p.spawnT < 1)) return true;
  if (particles.length || confetti.length || shockRings.length || floatingTexts.length || clearBeams.length || placePops.length) return true;
  if (shakeMag > 0.2) return true;
  if (toast && now < toastUntil) return true;
  if (modal === 'won') return true;
  if (modal === 'sim_ad' && simAdState) return true;
  if (modal && now - modalOpenedAt < 380) return true;
  if (state.combo >= 2 && state.status === 'playing' && !modal) return true;
  if (state.status === 'playing' && !modal) return true; // tracks activePlayMs smoothly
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
  if (!appHidden && !modal && state.status === 'playing') {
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

  canvas.width = Math.round(windowWidth * pixelRatio);
  canvas.height = Math.round(windowHeight * pixelRatio);
  render(Date.now());
}

function syncGameClubVisibility() {
  gameClub.syncVisibility({ modalOpen: Boolean(modal), appHidden });
}

function toLogicalPoint(touch) {
  const cx = touch.clientX ?? touch.x ?? touch.pageX ?? 0;
  const cy = touch.clientY ?? touch.y ?? touch.pageY ?? 0;
  return {
    x: (cx - offsetX) / scale,
    y: (cy - offsetY) / scale,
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
          y: 315,
          text: ZH.combo(ev.combo),
          t: 0,
          dur: 1.05,
        });
      }
      if (ev.lines >= 2) {
        floatingTexts.push({
          kind: 'praise',
          x: DESIGN_W / 2,
          y: 265,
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
      saveProgress({
        bestScore: state.bestScore,
        highestLevel: state.highestLevel,
        currentLevel: state.level + 1,
      });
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
      saveProgress({
        bestScore: state.bestScore,
        highestLevel: state.highestLevel,
        currentLevel: state.level,
      });
      clearTimers();
      deadTimer = setTimeout(() => {
        if (state.status === 'lost') openModal('lost');
      }, 650);
    }
  }
  saveProgress({
    bestScore: state.bestScore,
    highestLevel: state.highestLevel,
    currentLevel: state.level,
  });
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

function doRestartCurrentLevel() {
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
  state = restartLevel(state);
  displayScore = state.score;
  playClick();
  showToast(ZH.toast.restarted, 1500);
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
  displayScore = state.score;
  saveProgress({
    bestScore: state.bestScore,
    highestLevel: state.highestLevel,
    currentLevel: state.level,
  });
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
  spawnBurst(DESIGN_W / 2, 360, 34);
  floatingTexts.push({
    kind: 'praise',
    x: DESIGN_W / 2,
    y: 310,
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

  // Current adUnitId is blank -> open explicitly labeled simulated rewarded ad overlay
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
  const step = LAYOUT.cellSize + LAYOUT.cellGap;
  const pieceW = piece.cols * step - LAYOUT.cellGap;
  const pieceH = piece.rows * step - LAYOUT.cellGap;
  const topLeftX = x - pieceW / 2;
  const topLeftY = y - liftY - pieceH / 2;
  const snapC = Math.round((topLeftX - (LAYOUT.boardX + LAYOUT.boardPad)) / step);
  const snapR = Math.round((topLeftY - (LAYOUT.boardY + LAYOUT.boardPad)) / step);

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

// ==================== Rendering ====================
function render(now = Date.now()) {
  buttonRects = {};

  // 1. Fill full viewport background (zero black bars on any aspect ratio)
  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  ctx.clearRect(0, 0, windowWidth, windowHeight);
  const fullBg = ctx.createLinearGradient(0, 0, 0, windowHeight);
  fullBg.addColorStop(0, '#3C5CE0');
  fullBg.addColorStop(0.56, '#324DC6');
  fullBg.addColorStop(1, '#273EA6');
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

  // Subtle constellation lines
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(32, 80); ctx.lineTo(100, 60); ctx.lineTo(86, 130); ctx.closePath();
  ctx.moveTo(300, 68); ctx.lineTo(366, 98); ctx.lineTo(332, 152);
  ctx.stroke();
  ctx.restore();

  // 3. Top Standalone HUD (strictly below WeChat capsule safe area, zero hall/coin/ticket)
  const settingsBtn = LAYOUT.hudRectsLogical.settings;
  const soundBtn = LAYOUT.hudRectsLogical.sound;
  const bestPill = LAYOUT.hudRectsLogical.bestPill;
  const targetPill = LAYOUT.hudRectsLogical.targetPill;
  buttonRects.settings = settingsBtn;
  buttonRects.sound = soundBtn;

  draw3DButton(settingsBtn.x, settingsBtn.y, settingsBtn.w, settingsBtn.h, {
    radius: 11,
    topColor: '#e0e7ff',
    botColor: '#93c5fd',
    borderWidth: 2.2,
    shadowY: 3,
    text: '⚙',
    textColor: INK,
    font: fontSpec('900', 16),
  });

  const audioCfg = audioSettings();
  const soundOn = audioCfg.musicEnabled || audioCfg.effectsEnabled;
  draw3DButton(soundBtn.x, soundBtn.y, soundBtn.w, soundBtn.h, {
    radius: 11,
    topColor: soundOn ? '#bbf7d0' : '#e2e8f0',
    botColor: soundOn ? '#4ade80' : '#94a3b8',
    borderWidth: 2.2,
    shadowY: 3,
    text: soundOn ? '🔊' : '🔇',
    textColor: INK,
    font: fontSpec('900', 14),
  });

  // Best score pill
  roundRectPath(bestPill.x, bestPill.y, bestPill.w, bestPill.h, 16);
  ctx.fillStyle = 'rgba(15, 25, 65, 0.48)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.font = fontSpec('900', 13.5);
  ctx.fillStyle = '#FFD740';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`🏆 ${ZH.bestScore(state.bestScore)}`, bestPill.x + bestPill.w / 2, bestPill.y + bestPill.h / 2);

  // Target pill (score vs collect)
  const collectProg = getCollectProgress(state);
  roundRectPath(targetPill.x, targetPill.y, targetPill.w, targetPill.h, 16);
  ctx.fillStyle = 'rgba(255, 199, 20, 0.24)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.fillStyle = '#FFE98A';
  ctx.font = fontSpec('900', 12.5);
  ctx.textAlign = 'center';
  const targetPillText = state.goalType === 'collect'
    ? `${ZH.level(state.level)} · ${ZH.collectTarget(collectProg.remainingTotal)}`
    : `${ZH.level(state.level)} · ${ZH.target(state.levelTarget)}`;
  ctx.fillText(targetPillText, targetPill.x + targetPill.w / 2, targetPill.y + targetPill.h / 2);

  // Center big score + combo aura
  const scoreY = LAYOUT.scoreY;
  if (state.combo >= 2) {
    ctx.save();
    const pulseS = 0.96 + Math.sin(now * 0.006) * 0.06;
    ctx.translate(DESIGN_W / 2, scoreY);
    ctx.scale(pulseS, pulseS);
    const hg = ctx.createRadialGradient(0, 0, 6, 0, 0, 44);
    hg.addColorStop(0, 'rgba(255, 158, 240, 0.85)');
    hg.addColorStop(0.65, 'rgba(240, 56, 200, 0.55)');
    hg.addColorStop(1, 'rgba(176, 28, 232, 0)');
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.arc(0, 0, 44, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  drawOutlinedText(String(displayScore), DESIGN_W / 2, scoreY, {
    font: fontSpec('900', 42),
    fill: '#ffffff',
    stroke: 'rgba(18, 30, 82, 0.68)',
    lineWidth: 5,
  });

  // Goal progress bar (score bar or gem collection chips)
  const barY = LAYOUT.barY;
  roundRectPath(26, barY, DESIGN_W - 52, 24, 12);
  ctx.fillStyle = 'rgba(14, 23, 58, 0.52)';
  ctx.fill();
  ctx.fillStyle = '#FFE47A';
  ctx.font = fontSpec('800', 11);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(ZH.level(state.level), 38, barY + 12);

  if (state.goalType === 'collect' && collectProg.items.length > 0) {
    const items = collectProg.items;
    const areaX = 94;
    const areaW = DESIGN_W - 132;
    const slotW = areaW / items.length;
    items.forEach((it, idx) => {
      const cx = areaX + slotW * idx + slotW * 0.5;
      drawGemIcon(cx - 20, barY + 12, 15, it.gemType, 1);
      ctx.font = fontSpec('900', 11.5);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = it.done ? '#4ade80' : '#ffffff';
      ctx.fillText(it.done ? '✓' : `${it.collected}/${it.target}`, cx - 9, barY + 12.5);
    });
  } else {
    const trackX = 96;
    const trackW = DESIGN_W - 196;
    roundRectPath(trackX, barY + 8, trackW, 8, 4);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fill();
    const pct = Math.min(1, state.levelScore / Math.max(1, state.levelTarget));
    if (pct > 0) {
      const fg = ctx.createLinearGradient(trackX, 0, trackX + trackW, 0);
      fg.addColorStop(0, '#FFD740');
      fg.addColorStop(1, '#FF7A1A');
      roundRectPath(trackX, barY + 8, Math.max(8, trackW * pct), 8, 4);
      ctx.fillStyle = fg;
      ctx.fill();
    }
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'right';
    ctx.fillText(ZH.levelProgress(state.levelScore, state.levelTarget), DESIGN_W - 38, barY + 12);
  }

  // Danger banner (only on true deadlock)
  if (dangerBanner && !modal) {
    roundRectPath(22, barY + 26, DESIGN_W - 44, 24, 12);
    ctx.fillStyle = 'rgba(225, 29, 72, 0.92)';
    ctx.fill();
    ctx.strokeStyle = '#fecdd3';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = fontSpec('900', 11.5);
    ctx.textAlign = 'center';
    ctx.fillText(dangerBanner, DESIGN_W / 2, barY + 38);
  }

  // 4. 8x8 Board
  const { boardX, boardY, boardSize, boardPad, cellSize, cellGap } = LAYOUT;
  roundRectPath(boardX - 4, boardY - 4, boardSize + 8, boardSize + 8, 16);
  ctx.fillStyle = '#141D40';
  ctx.fill();
  ctx.strokeStyle = 'rgba(92, 128, 232, 0.48)';
  ctx.lineWidth = 2;
  ctx.stroke();

  roundRectPath(boardX, boardY, boardSize, boardSize, 12);
  ctx.fillStyle = '#111836';
  ctx.fill();

  const previewRowSet = new Set(dragging && dragging.valid ? dragging.previewRows : []);
  const previewColSet = new Set(dragging && dragging.valid ? dragging.previewCols : []);
  const previewColor = dragging && dragging.valid ? dragging.piece.color : -1;
  const pulse = 0.5 + 0.5 * Math.sin(now * 0.012);

  for (let r = 0; r < GRID_SIZE; r += 1) {
    for (let c = 0; c < GRID_SIZE; c += 1) {
      const x = boardX + boardPad + c * (cellSize + cellGap);
      const y = boardY + boardPad + r * (cellSize + cellGap);
      roundRectPath(x, y, cellSize, cellSize, 4);
      ctx.fillStyle = '#1C2750';
      ctx.fill();

      const val = state.board[r][c];
      if (val !== -1) {
        const inPreview = previewRowSet.has(r) || previewColSet.has(c);
        const pop = placePops.find((p) => p.r === r && p.c === c);
        const greyed = state.status === 'lost' && (GRID_SIZE - 1 - r) < gameOverWave;
        ctx.save();
        if (pop) {
          const s = 1 + Math.sin(pop.t * Math.PI) * 0.13;
          ctx.translate(x + cellSize / 2, y + cellSize / 2);
          ctx.scale(s, s);
          ctx.translate(-(x + cellSize / 2), -(y + cellSize / 2));
        }
        drawBevelBlock(x, y, cellSize, inPreview && previewColor >= 0 ? previewColor : val, 1, greyed);
        const cellGem = state.gemGrid?.[r]?.[c];
        if (cellGem) {
          drawGemIcon(x + cellSize / 2, y + cellSize / 2, cellSize * 0.56, cellGem, greyed ? 0.55 : 1);
        }
        if (inPreview && !greyed) {
          ctx.strokeStyle = `rgba(255,255,255,${0.45 + pulse * 0.45})`;
          ctx.lineWidth = 2.2;
          ctx.strokeRect(x + 1.5, y + 1.5, cellSize - 3, cellSize - 3);
        }
        ctx.restore();
      }
    }
  }

  // Ghost preview
  if (dragging && dragging.valid) {
    const pal = PALETTE[dragging.piece.color % PALETTE.length];
    for (const [dr, dc] of dragging.piece.cells) {
      const { x, y } = cellToPixel(dragging.snapR + dr, dragging.snapC + dc);
      drawBevelBlock(x, y, cellSize, dragging.piece.color, 0.42);
      ctx.strokeStyle = pal.top;
      ctx.lineWidth = 2;
      roundRectPath(x + 1, y + 1, cellSize - 2, cellSize - 2, 4);
      ctx.stroke();
    }
  }

  // Clear beams
  const innerSpan = GRID_SIZE * cellSize + (GRID_SIZE - 1) * cellGap;
  for (const b of clearBeams) {
    const pal = PALETTE[b.color % PALETTE.length];
    const alpha = Math.max(0, 1 - b.t);
    ctx.save();
    ctx.globalAlpha = alpha * 0.88;
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = pal.base;
    ctx.shadowBlur = 16;
    if (b.type === 'row') {
      const y = boardY + boardPad + b.idx * (cellSize + cellGap);
      const hh = cellSize * (1 - b.t * 0.65);
      ctx.fillRect(boardX + boardPad, y + (cellSize - hh) / 2, innerSpan, hh);
    } else {
      const x = boardX + boardPad + b.idx * (cellSize + cellGap);
      const ww = cellSize * (1 - b.t * 0.65);
      ctx.fillRect(x + (cellSize - ww) / 2, boardY + boardPad, ww, innerSpan);
    }
    ctx.restore();
  }

  // 5. Tray (3 piece slots)
  const maxSlotW = LAYOUT.maxSlotW;
  const maxSlotH = LAYOUT.maxSlotH;
  for (let i = 0; i < 3; i += 1) {
    const piece = state.tray[i];
    if (!piece || (dragging && dragging.trayIdx === i)) continue;
    const sc = LAYOUT.slotCenters[i];
    const cell = Math.min(cellSize * 0.56, maxSlotW / piece.cols, maxSlotH / piece.rows);
    const gap = 1.5;
    const pw = piece.cols * (cell + gap) - gap;
    const ph = piece.rows * (cell + gap) - gap;
    const t = Math.max(0, piece.spawnT);
    const ease = 1 - Math.pow(1 - t, 3);
    const placeable = hasAnyPlacement(state.board, piece);
    const alpha = (placeable ? 1 : 0.42) * Math.min(1, ease * 1.4);

    ctx.save();
    ctx.translate(sc.x, sc.y + (1 - ease) * 28);
    ctx.scale(0.75 + 0.25 * ease, 0.75 + 0.25 * ease);
    const ox = -pw / 2;
    const oy = -ph / 2;
    for (let k = 0; k < piece.cells.length; k += 1) {
      const [dr, dc] = piece.cells[k];
      const bx = ox + dc * (cell + gap);
      const by = oy + dr * (cell + gap);
      drawBevelBlock(bx, by, cell, piece.color, alpha);
      const pg = piece.cellGems?.[k];
      if (pg) drawGemIcon(bx + cell / 2, by + cell / 2, cell * 0.58, pg, alpha);
    }
    if (!placeable) {
      ctx.strokeStyle = 'rgba(251, 113, 133, 0.95)';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([5, 3]);
      roundRectPath(ox - 6, oy - 6, pw + 12, ph + 12, 8);
      ctx.stroke();
      ctx.setLineDash([]);

      roundRectPath(-28, -11, 56, 22, 11);
      ctx.fillStyle = '#e11d48';
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = fontSpec('900', 10.5);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`✖ ${ZH.unplaceableBadge}`, 0, 0.5);
    }
    ctx.restore();
  }

  // Bottom standalone restart button (zero coin/ticket/hall clutter)
  if (!modal) {
    buttonRects.restart = LAYOUT.restartBtn;
    draw3DButton(LAYOUT.restartBtn.x, LAYOUT.restartBtn.y, LAYOUT.restartBtn.w, LAYOUT.restartBtn.h, {
      radius: 13,
      topColor: '#dbeafe',
      botColor: '#93c5fd',
      borderWidth: 2.2,
      shadowY: 3,
      text: ZH.restartLevel,
      textColor: INK,
      font: fontSpec('900', 13.5),
    });
  }

  // Dragging piece (lifted above finger)
  if (dragging) {
    const { piece, x, y, offsetY: liftY } = dragging;
    const cell = cellSize * 1.02;
    const pw = piece.cols * (cell + cellGap) - cellGap;
    const ph = piece.rows * (cell + cellGap) - cellGap;
    const ox = x - pw / 2;
    const oy = y - liftY - ph / 2;
    for (let k = 0; k < piece.cells.length; k += 1) {
      const [dr, dc] = piece.cells[k];
      const bx = ox + dc * (cell + cellGap);
      const by = oy + dr * (cell + cellGap);
      drawBevelBlock(bx, by, cell, piece.color, 0.96);
      const pg = piece.cellGems?.[k];
      if (pg) drawGemIcon(bx + cell / 2, by + cell / 2, cell * 0.56, pg, 0.96);
    }
  }

  // Shockwave rings
  for (const r of shockRings) {
    const ease = 1 - Math.pow(1 - r.t, 3);
    ctx.save();
    ctx.globalAlpha = Math.max(0, (1 - r.t) * 0.8);
    ctx.strokeStyle = r.color;
    ctx.lineWidth = r.lineWidth * (1 - r.t * 0.6);
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.maxR * ease, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Shards & sparks
  for (const p of particles) {
    const alpha = Math.max(0, 1 - p.life / p.maxLife);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(p.x, p.y);
    if (p.kind === 'shard') {
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
    } else {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(0, 0, p.size * (0.5 + 0.5 * alpha), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Floating texts
  for (const ft of floatingTexts) {
    const p = ft.t / ft.dur;
    const popScale = p < 0.16 ? 0.55 + (p / 0.16) * 0.62 : 1;
    const alpha = p > 0.72 ? Math.max(0, 1 - (p - 0.72) / 0.28) : 1;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(ft.x, ft.y - p * 38);
    ctx.scale(popScale, popScale);
    if (ft.kind === 'combo') {
      drawOutlinedText(ft.text, 0, 0, {
        font: fontSpec('900', 30),
        fill: '#FFE869',
        stroke: '#1B2D78',
        lineWidth: 6,
      });
    } else if (ft.kind === 'praise') {
      drawOutlinedText(ft.text, 0, 0, {
        font: fontSpec('900', 32),
        fill: '#FFD740',
        stroke: '#1B2D78',
        lineWidth: 6,
      });
    } else {
      drawOutlinedText(ft.text, 0, 0, {
        font: fontSpec('900', 22),
        fill: ft.color,
        stroke: '#101A44',
        lineWidth: 4.5,
      });
    }
    ctx.restore();
  }

  // 6. Modals
  if (modal) renderModal(now);

  // 7. Toast
  if (toast && now < toastUntil) {
    const tw = Math.min(350, Math.max(190, toast.length * 14 + 34));
    const tx = (DESIGN_W - tw) / 2;
    const ty = modal ? Math.max(hudY + 40, 104) : Math.max(LAYOUT.trayY + 4, LAYOUT.restartBtn.y - 44);
    roundRectPath(tx, ty, tw, 34, 17);
    ctx.fillStyle = 'rgba(17, 24, 54, 0.94)';
    ctx.fill();
    ctx.strokeStyle = '#93c5fd';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = fontSpec('800', 13);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(toast, DESIGN_W / 2, ty + 17);
  }
}

function renderModal(now) {
  if (modal === 'lost') {
    // See-Through Rescue Sheet: translucent top scrim so player inspects live board & unplaceable tray
    const scrim = ctx.createLinearGradient(0, 0, 0, DESIGN_H);
    scrim.addColorStop(0, 'rgba(12, 18, 46, 0.16)');
    scrim.addColorStop(0.55, 'rgba(12, 18, 46, 0.28)');
    scrim.addColorStop(1, 'rgba(12, 18, 46, 0.78)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, DESIGN_W, DESIGN_H);

    const cardY = Math.min(470, Math.max(LAYOUT.boardY + 120, LAYOUT.usableBottomLogical - 320 - 8));
    const card = { x: 20, y: cardY, w: 350, h: 320 };
    const grad = ctx.createLinearGradient(card.x, card.y, card.x, card.y + card.h);
    grad.addColorStop(0, '#2e3a8c');
    grad.addColorStop(1, '#181e54');
    roundRectPath(card.x, card.y, card.w, card.h, 22);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = '#fde047';
    ctx.stroke();

    drawOutlinedText(ZH.deadlockTitle, DESIGN_W / 2, card.y + 34, {
      font: fontSpec('900', 26),
      fill: '#fef08a',
      stroke: INK,
      lineWidth: 5,
    });

    const report = state.deadlockReport;
    const reason = report?.reasonText || ZH.dangerBanner(1);
    const reasonLines = wrapLines(reason, 304, fontSpec('700', 13.5)).slice(0, 2);
    ctx.fillStyle = '#fecdd3';
    ctx.font = fontSpec('700', 13.5);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    reasonLines.forEach((line, idx) => {
      ctx.fillText(line, DESIGN_W / 2, card.y + 72 + idx * 20);
    });

    const collectProg = getCollectProgress(state);
    const gap = Math.max(1, state.levelTarget - state.levelScore);
    const gapText = state.goalType === 'collect'
      ? ZH.deadlockCollectGap(state.level, collectProg.totalCollected, collectProg.totalTarget, collectProg.remainingTotal)
      : ZH.deadlockGap(state.level, state.levelScore, state.levelTarget, gap);
    ctx.fillStyle = '#e0e7ff';
    ctx.font = fontSpec('800', 13);
    ctx.fillText(gapText, DESIGN_W / 2, card.y + 118);

    const descLines = wrapLines(ZH.rescueDesc, 304, fontSpec('700', 12.5)).slice(0, 2);
    ctx.fillStyle = '#fde68a';
    ctx.font = fontSpec('700', 12.5);
    descLines.forEach((line, idx) => {
      ctx.fillText(line, DESIGN_W / 2, card.y + 148 + idx * 18);
    });

    const isRealAd = rewardedAd.isConfigured();
    const rescueBtn = { x: 40, y: card.y + 190, w: 310, h: 52 };
    const retryBtn = { x: 40, y: card.y + 254, w: 310, h: 46 };
    buttonRects.rescueAd = rescueBtn;
    buttonRects.retryLevel = retryBtn;

    draw3DButton(rescueBtn.x, rescueBtn.y, rescueBtn.w, rescueBtn.h, {
      radius: 15,
      topColor: '#fef08a',
      botColor: '#f59e0b',
      text: isRealAd ? ZH.rescueAdReal : ZH.rescueAdSimulated,
      textColor: INK,
      font: fontSpec('900', 16),
      badgeText: isRealAd ? '' : ZH.rescueSimBadge,
    });

    draw3DButton(retryBtn.x, retryBtn.y, retryBtn.w, retryBtn.h, {
      radius: 14,
      topColor: '#e0f2fe',
      botColor: '#7dd3fc',
      text: ZH.retryLevel,
      textColor: INK,
      font: fontSpec('900', 15),
    });
    return;
  }

  // Standard scrim for settings / won / sim_ad
  ctx.fillStyle = 'rgba(13, 18, 48, 0.72)';
  ctx.fillRect(0, 0, DESIGN_W, DESIGN_H);

  if (modal === 'sim_ad' && simAdState) {
    const card = { x: 24, y: 210, w: 342, h: 370 };
    roundRectPath(card.x, card.y, card.w, card.h, 22);
    ctx.fillStyle = '#111836';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#38bdf8';
    ctx.stroke();

    // Explicit simulated badge
    roundRectPath(card.x + 22, card.y + 20, card.w - 44, 30, 15);
    ctx.fillStyle = '#b45309';
    ctx.fill();
    ctx.fillStyle = '#fef3c7';
    ctx.font = fontSpec('900', 13);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(ZH.simAdTitle, DESIGN_W / 2, card.y + 35);

    const noticeLines = wrapLines(ZH.simAdNotice, 290, fontSpec('700', 13));
    ctx.fillStyle = '#cbd5e1';
    ctx.font = fontSpec('700', 13);
    noticeLines.forEach((line, idx) => {
      ctx.fillText(line, DESIGN_W / 2, card.y + 78 + idx * 20);
    });

    const elapsed = Math.max(0, now - simAdState.startedAt);
    const ratio = Math.min(1, elapsed / simAdState.durationMs);
    const remainSec = Math.max(0, Math.ceil((simAdState.durationMs - elapsed) / 1000));

    // Progress bar
    const barX = card.x + 32;
    const barW = card.w - 64;
    const barY = card.y + 150;
    roundRectPath(barX, barY, barW, 18, 9);
    ctx.fillStyle = '#1e293b';
    ctx.fill();
    roundRectPath(barX, barY, Math.max(14, barW * ratio), 18, 9);
    ctx.fillStyle = simAdState.ready ? '#22c55e' : '#f59e0b';
    ctx.fill();

    ctx.fillStyle = '#f8fafc';
    ctx.font = fontSpec('800', 14);
    ctx.fillText(
      simAdState.ready ? ZH.simAdReady : ZH.simAdCountdown(remainSec),
      DESIGN_W / 2,
      barY + 42,
    );

    const completeBtn = { x: card.x + 26, y: card.y + 228, w: card.w - 52, h: 52 };
    const cancelBtn = { x: card.x + 26, y: card.y + 294, w: card.w - 52, h: 46 };
    buttonRects.simAdComplete = completeBtn;
    buttonRects.simAdCancel = cancelBtn;

    draw3DButton(completeBtn.x, completeBtn.y, completeBtn.w, completeBtn.h, {
      radius: 14,
      topColor: '#86efac',
      botColor: '#22c55e',
      text: simAdState.ready ? ZH.simAdComplete : ZH.simAdWait(remainSec),
      textColor: INK,
      font: fontSpec('900', 15),
      disabled: !simAdState.ready,
    });

    draw3DButton(cancelBtn.x, cancelBtn.y, cancelBtn.w, cancelBtn.h, {
      radius: 14,
      topColor: '#fecdd3',
      botColor: '#fb7185',
      text: ZH.simAdCancel,
      textColor: INK,
      font: fontSpec('900', 14),
    });
    return;
  }

  if (modal === 'settings') {
    const card = { x: 34, y: 246, w: 322, h: 310 };
    const grad = ctx.createLinearGradient(card.x, card.y, card.x, card.y + card.h);
    grad.addColorStop(0, '#3b4aa8');
    grad.addColorStop(1, '#1e2560');
    roundRectPath(card.x, card.y, card.w, card.h, 22);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#93c5fd';
    ctx.stroke();

    drawOutlinedText(ZH.settings, DESIGN_W / 2, card.y + 38, {
      font: fontSpec('900', 25),
      fill: '#fef08a',
      stroke: INK,
      lineWidth: 4.5,
    });

    const closeBtn = { x: card.x + card.w - 44, y: card.y + 14, w: 30, h: 30 };
    buttonRects.modalClose = closeBtn;
    draw3DButton(closeBtn.x, closeBtn.y, closeBtn.w, closeBtn.h, {
      radius: 15,
      topColor: '#fda4af',
      botColor: '#e11d48',
      shadowY: 2,
      text: '×',
      textColor: '#ffffff',
      font: fontSpec('900', 18),
    });

    const cfg = audioSettings();
    const rows = [
      { key: 'toggleMusic', label: ZH.music, enabled: cfg.musicEnabled, y: card.y + 82 },
      { key: 'toggleEffects', label: ZH.sounds, enabled: cfg.effectsEnabled, y: card.y + 140 },
    ];
    for (const row of rows) {
      roundRectPath(card.x + 22, row.y, card.w - 44, 46, 12);
      ctx.fillStyle = 'rgba(15, 23, 54, 0.55)';
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = fontSpec('800', 16);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(row.label, card.x + 38, row.y + 23);

      const toggleBtn = { x: card.x + card.w - 102, y: row.y + 8, w: 68, h: 30 };
      buttonRects[row.key] = toggleBtn;
      draw3DButton(toggleBtn.x, toggleBtn.y, toggleBtn.w, toggleBtn.h, {
        radius: 12,
        topColor: row.enabled ? '#86efac' : '#cbd5e1',
        botColor: row.enabled ? '#22c55e' : '#94a3b8',
        shadowY: 2,
        text: row.enabled ? ZH.enabled : ZH.disabled,
        textColor: INK,
        font: fontSpec('900', 13),
      });
    }

    const restartBtn = { x: card.x + 26, y: card.y + 216, w: card.w - 52, h: 52 };
    buttonRects.settingsRestart = restartBtn;
    draw3DButton(restartBtn.x, restartBtn.y, restartBtn.w, restartBtn.h, {
      radius: 14,
      topColor: '#fef08a',
      botColor: '#f59e0b',
      text: ZH.restartLevel,
      textColor: INK,
      font: fontSpec('900', 16),
    });
    return;
  }

  if (modal === 'won') {
    const elapsed = Math.max(0, now - modalOpenedAt);
    const card = { x: 24, y: 196, w: 342, h: 394 };
    const cx = DESIGN_W / 2;
    const cy = card.y + card.h / 2;

    // Rotating golden celebration sunburst behind card
    ctx.save();
    ctx.translate(cx, card.y + 70);
    ctx.rotate(elapsed * 0.00055);
    const rayCount = 12;
    for (let i = 0; i < rayCount; i += 1) {
      const a0 = (Math.PI * 2 * i) / rayCount;
      const a1 = a0 + Math.PI / rayCount * 0.55;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 210, a0, a1);
      ctx.closePath();
      ctx.fillStyle = i % 2 === 0 ? 'rgba(253, 224, 71, 0.14)' : 'rgba(147, 197, 253, 0.09)';
      ctx.fill();
    }
    ctx.restore();

    // Spring-bounce modal entrance (0.74 -> 1.05 -> 1.0 over 340ms)
    let popScale = 1;
    if (elapsed < 220) {
      const p = elapsed / 220;
      const easeOut = 1 - Math.pow(1 - p, 3);
      popScale = 0.74 + easeOut * 0.31;
    } else if (elapsed < 360) {
      const p = (elapsed - 220) / 140;
      popScale = 1.05 - p * 0.05;
    }

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(popScale, popScale);
    ctx.translate(-cx, -cy);

    const grad = ctx.createLinearGradient(card.x, card.y, card.x, card.y + card.h);
    grad.addColorStop(0, '#3b4aa8');
    grad.addColorStop(0.55, '#293482');
    grad.addColorStop(1, '#181e54');
    roundRectPath(card.x, card.y, card.w, card.h, 24);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = '#fde047';
    ctx.stroke();

    // Inner subtle highlight rim
    roundRectPath(card.x + 5, card.y + 5, card.w - 10, card.h - 10, 19);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(254, 240, 138, 0.28)';
    ctx.stroke();

    // Animated 3-star reveal arc
    const starPositions = [
      { x: cx - 58, y: card.y + 46, r: 21, delay: 180 },
      { x: cx, y: card.y + 34, r: 26, delay: 340 },
      { x: cx + 58, y: card.y + 46, r: 21, delay: 500 },
    ];
    for (let i = 0; i < starPositions.length; i += 1) {
      const sp = starPositions[i];
      const earned = i < winStarsEarned;
      // Base star socket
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
        } else {
          sScale = 1 + Math.sin((elapsed - sp.delay) * 0.005 + i) * 0.04;
        }
        ctx.save();
        ctx.translate(sp.x, sp.y);
        ctx.scale(sScale, sScale);
        drawStarShape(0, 0, sp.r, sp.r * 0.48);
        const sg = ctx.createLinearGradient(0, -sp.r, 0, sp.r);
        sg.addColorStop(0, '#fef08a');
        sg.addColorStop(0.55, '#facc15');
        sg.addColorStop(1, '#f59e0b');
        ctx.fillStyle = sg;
        ctx.fill();
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = INK;
        ctx.stroke();
        ctx.restore();
      }
    }

    drawOutlinedText(ZH.levelClear(state.level), cx, card.y + 92, {
      font: fontSpec('900', 28),
      fill: '#fef08a',
      stroke: INK,
      lineWidth: 5,
    });

    // Goal achieved pill (kept strictly inside card)
    const winCollectProg = getCollectProgress(state);
    const goalBadgeText = state.goalType === 'collect'
      ? `${state.levelTitle || ZH.level(state.level)} · ${ZH.collectAchieved(winCollectProg.totalTarget)}`
      : `${state.levelTitle || ZH.level(state.level)} · ${ZH.goalAchieved(state.levelTarget)}`;
    roundRectPath(card.x + 28, card.y + 114, card.w - 56, 26, 13);
    ctx.fillStyle = 'rgba(34, 197, 94, 0.24)';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#86efac';
    ctx.stroke();
    ctx.fillStyle = '#dcfce7';
    ctx.font = fontSpec('800', 12.5);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(goalBadgeText, cx, card.y + 127);

    // Animated score count-up reveal
    const scoreProgress = Math.min(1, elapsed / 650);
    const scoreEase = 1 - Math.pow(1 - scoreProgress, 3);
    const shownScore = Math.round(state.score * scoreEase);
    drawOutlinedText(ZH.score(shownScore), cx, card.y + 170, {
      font: fontSpec('900', 25),
      fill: '#ffffff',
      stroke: INK,
      lineWidth: 4.5,
    });

    const summaryText = ZH.statsSummary(state.levelScore, state.totalLines, state.maxCombo);
    const summaryLines = wrapLines(summaryText, card.w - 44, fontSpec('800', 13)).slice(0, 2);
    ctx.fillStyle = '#e0e7ff';
    ctx.font = fontSpec('800', 13);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    summaryLines.forEach((line, idx) => {
      ctx.fillText(line, cx, card.y + 204 + idx * 18);
    });

    ctx.fillStyle = '#fde68a';
    ctx.font = fontSpec('800', 13.5);
    ctx.fillText(`🏆 ${ZH.bestScore(state.bestScore)}`, cx, card.y + 236);

    const nextBtn = { x: card.x + 26, y: card.y + 262, w: card.w - 52, h: 54 };
    const replayBtn = { x: card.x + 26, y: card.y + 328, w: card.w - 52, h: 46 };
    buttonRects.nextLevel = nextBtn;
    buttonRects.replayLevel = replayBtn;

    draw3DButton(nextBtn.x, nextBtn.y, nextBtn.w, nextBtn.h, {
      radius: 15,
      topColor: '#86efac',
      botColor: '#22c55e',
      text: ZH.nextLevel(state.level + 1),
      textColor: INK,
      font: fontSpec('900', 17),
    });

    draw3DButton(replayBtn.x, replayBtn.y, replayBtn.w, replayBtn.h, {
      radius: 14,
      topColor: '#dbeafe',
      botColor: '#93c5fd',
      text: ZH.replayLevel,
      textColor: INK,
      font: fontSpec('900', 15),
    });

    ctx.restore();

    // Celebratory confetti ribbons rendered over the celebration card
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
      doRestartCurrentLevel();
      return;
    }
    return;
  }

  if (modal === 'won') {
    if (hitRect(pt, buttonRects.nextLevel)) {
      doAdvanceNextLevel();
      return;
    }
    if (hitRect(pt, buttonRects.replayLevel)) {
      doRestartCurrentLevel();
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
      doRestartCurrentLevel();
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

  if (hitRect(pt, buttonRects.settings)) {
    playClick();
    openModal('settings');
    return;
  }
  if (hitRect(pt, buttonRects.sound)) {
    const cfg = audioSettings();
    const targetOn = !(cfg.musicEnabled || cfg.effectsEnabled);
    if (cfg.musicEnabled !== targetOn) toggleMusic();
    if (cfg.effectsEnabled !== targetOn) toggleEffects();
    playClick();
    showToast(targetOn ? ZH.toast.musicOn : ZH.toast.musicOff, 1300);
    render(Date.now());
    return;
  }
  if (hitRect(pt, buttonRects.restart)) {
    doRestartCurrentLevel();
    return;
  }

  if (state.status !== 'playing' || dragging) return;
  if (pt.y < LAYOUT.trayY - 22 || pt.y > LAYOUT.trayY + LAYOUT.trayH + 22) return;

  let bestIdx = -1;
  let bestDist = Infinity;
  for (let i = 0; i < 3; i += 1) {
    if (!state.tray[i]) continue;
    const sc = LAYOUT.slotCenters[i];
    const d = Math.hypot(pt.x - sc.x, pt.y - sc.y);
    if (d < bestDist && d < 72) {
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

// ==================== Test Hooks (read-only telemetry + coordinate helper) ====================
if (wx.__BLOCK_CRUSH_TEST_HOOKS__) {
  wx.__BLOCK_CRUSH_TEST_HOOKS__.snapshot = () => {
    const hint = findInteractiveHint(state);
    let interactiveHint = null;
    if (hint) {
      const step = LAYOUT.cellSize + LAYOUT.cellGap;
      const pw = hint.piece.cols * step - LAYOUT.cellGap;
      const ph = hint.piece.rows * step - LAYOUT.cellGap;
      interactiveHint = {
        trayIdx: hint.trayIdx,
        r: hint.r,
        c: hint.c,
        clears: hint.clears,
        fromX: LAYOUT.slotCenters[hint.trayIdx].x,
        fromY: LAYOUT.slotCenters[hint.trayIdx].y,
        toX: LAYOUT.boardX + LAYOUT.boardPad + hint.c * step + pw / 2,
        toY: LAYOUT.boardY + LAYOUT.boardPad + hint.r * step + ph / 2 + 48,
      };
    }
    return {
      level: state.level,
      levelTitle: state.levelTitle,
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
      highestLevel: state.highestLevel,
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
      activeVfx: particles.length + clearBeams.length + floatingTexts.length + shockRings.length,
      board: state.board.map((row) => row.slice()),
      tray: state.tray.map((p, idx) =>
        p ? { idx, id: p.id, label: p.label, rows: p.rows, cols: p.cols, cells: p.cells, placeable: hasAnyPlacement(state.board, p) } : null
      ),
      drag: dragging ? {
        moved: true,
        trayIdx: dragging.trayIdx,
        valid: dragging.valid,
        snapR: dragging.snapR,
        snapC: dragging.snapC,
      } : null,
      interactiveHint,
      buttonRects: { ...buttonRects },
      layout: {
        boardX: LAYOUT.boardX,
        boardY: LAYOUT.boardY,
        boardSize: LAYOUT.boardSize,
        boardPad: LAYOUT.boardPad,
        cellSize: LAYOUT.cellSize,
        cellGap: LAYOUT.cellGap,
        trayY: LAYOUT.trayY,
        trayH: LAYOUT.trayH,
        slotCenters: LAYOUT.slotCenters.map((s) => ({ ...s })),
        restartBtn: { ...LAYOUT.restartBtn },
        hudY: LAYOUT.hudY,
        scoreY: LAYOUT.scoreY,
        barY: LAYOUT.barY,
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
      restartOverlapsBanner: LAYOUT.restartOverlapsBanner,
      scale,
      offsetX,
      offsetY,
      pixelRatio,
      viewport: { width: windowWidth, height: windowHeight },
    };
  };
}
