'use strict';

const { getSystemMetrics, createMainCanvas, bindPointerEvents, vibrateShort } = require('./platform/env');
const { AdAdapter } = require('./platform/ads');
const { GameClubController } = require('./platform/gameClub');
const { initWeChatShare } = require('./platform/share');
const { SoundEngine } = require('./audio/soundEngine');
const { GameState, SCREENS } = require('./engine/gameState');
const { computeLayout, hitTest } = require('./render/layout');
const { FxSystem } = require('./render/fx');
const { Renderer } = require('./render/renderer');
const { ensureMonetImage } = require('./render/monetPortrait');

/**
 * 底部 3 块宽容触控抓握器（D3 单手大拇指零漏抓）：
 * - 覆盖全屏宽度的底部托盘带（含左右边缘、槽间隙与托盘上方 26px 宽容区）；
 * - 若手指落在空槽或槽缝，自动无缝吸附至距离最近的可用方块（<= slotW * 0.85），彻底消除误空点！
 */
function findTraySlotForTouch(tray, layout, x, y) {
  if (!tray || !layout || !layout.traySlots) return -1;
  const dock = layout.trayDockRect || {
    x: 0,
    y: Math.max(0, layout.trayY - 26),
    w: layout.width,
    h: layout.height - Math.max(0, layout.trayY - 26),
  };
  if (y < dock.y || y > dock.y + dock.h || x < 0 || x > layout.width) {
    return -1;
  }

  // 1. 优先命中带有宽容外扩（左右各 +10px、上下全覆 dock）的对应槽位
  for (let i = 0; i < 3; i++) {
    if (!tray[i]) continue;
    const slot = layout.traySlots[i];
    const leftBound = i === 0 ? 0 : slot.x - 6;
    const rightBound = i === 2 ? layout.width : slot.x + slot.w + 6;
    if (x >= leftBound && x <= rightBound) {
      return i;
    }
  }

  // 2. 若落点在已用空槽或边缘缝隙，向相邻有块槽柔顺兜底（半径 <= slotW * 0.88）
  const slotW = layout.traySlots[0] ? layout.traySlots[0].w : 110;
  let bestIdx = -1;
  let bestDist = slotW * 0.88;
  for (let i = 0; i < 3; i++) {
    if (!tray[i]) continue;
    const slot = layout.traySlots[i];
    const dx = Math.abs(x - slot.cx);
    if (dx < bestDist) {
      bestDist = dx;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/**
 * 动态指尖抬升偏置：随方块高度自适应微抬，确保 4-5 格竖条也不会被大拇指挡住底部落点！
 */
function computeDragLiftY(shape, layout) {
  const cellSize = (layout && layout.cellSize) || 44;
  const rows = (shape && shape.rows) || 2;
  const baseLift = Math.max(68, cellSize * 1.82);
  const tallBonus = Math.max(0, rows - 2) * cellSize * 0.24;
  return Math.min(cellSize * 2.65, baseLift + tallBonus);
}

/**
 * 意图感知智能磁吸落点解析器（D3 防「差 3 像素弹回」+ 消行意图吸附 + 边界防抖滞回）：
 * - 在半径 1.08 格（棋盘边界内最多搜索 [-2..+2]）内评估全部合法落点；
 * - 距离接近时对「可消行（尤其多行/十字/全清）」合法位施加温柔磁吸偏好，让手指滑过可消槽位时一吸即合；
 * - 对上一帧已锁定的合法格施加微小滞回保护（-0.10 格），彻底消除 0.50 边界抖动。
 */
function resolveMagneticSnap(board, shape, exactR, exactC, prevSnap) {
  const snapR = Math.round(exactR);
  const snapC = Math.round(exactC);
  const maxDist = 1.08;

  let best = null;
  let bestCost = Infinity;

  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      const nr = snapR + dr;
      const nc = snapC + dc;
      const dist = Math.hypot(nr - exactR, nc - exactC);
      if (dist > maxDist) continue;
      if (!board.canPlace(shape, nr, nc)) continue;

      const preview = board.previewPlacement(shape, nr, nc);
      const lines = preview.clearRows.length + preview.clearCols.length;
      const isCross = preview.clearRows.length > 0 && preview.clearCols.length > 0;

      let cost = dist;
      // 消行意图磁吸：当手指已在 0.88 格内靠近可消落点，优先顺滑吸合到可消位！
      if (lines > 0 && dist <= 0.88) {
        const clearPull = (lines >= 2 || isCross) ? 0.30 : 0.22;
        cost -= clearPull;
      }
      // 滞回防抖：保持已吸附合法格在 0.78 格内稳定不跳动
      if (prevSnap && prevSnap.valid && prevSnap.r === nr && prevSnap.c === nc && dist <= 0.78) {
        cost -= 0.10;
      }

      if (cost < bestCost) {
        bestCost = cost;
        best = { r: nr, c: nc, preview, dist };
      }
    }
  }

  if (best) {
    return best;
  }
  return {
    r: snapR,
    c: snapC,
    preview: { valid: false, cells: [], clearRows: [], clearCols: [], willClear: false },
    dist: Infinity,
  };
}

function startGame(options) {
  const opts = options || {};
  const canvas = createMainCanvas(opts.canvas);
  const ctx = canvas ? canvas.getContext('2d') : null;

  const sound = new SoundEngine();
  const ads = new AdAdapter(opts.adUnitIds, {
    onPauseAudio: () => sound.pauseForAd(),
    onResumeAudio: () => sound.resumeAfterAd(),
  });
  const fx = new FxSystem({
    onGemHit: (_gem, orderIdx) => {
      sound.playGemHit(orderIdx);
    },
  });
  const state = new GameState({ sound, ads, fx });
  const renderer = new Renderer();

  // 启动即点亮微信右上角转发/朋友圈菜单并注册动态纯中文分享回调
  const share = initWeChatShare({
    getContext: () => ({
      bestScore: Math.max(state.bestClassicScore || 0, state.score || 0),
      score: state.score || 0,
      levelNum: state.currentLevelNum || 1,
      unlockedLevel: state.unlockedLevel || 1,
      winStreak: state.winStreak || 0,
    }),
    onFallbackToast: (msg) => state.showToast(msg),
  });

  // 预加载莫奈 2D 矢量半身像纹理，避免进入冒险地图时闪烁
  ensureMonetImage();

  let metrics = getSystemMetrics(opts.width, opts.height);
  let layout = computeLayout(metrics);
  const gameClub = new GameClubController({
    icon: 'white',
    rect: layout.btnGameClub,
  });

  function syncGameClub() {
    gameClub.updatePosition(layout.btnGameClub);
    gameClub.syncVisibility({
      isHome: state.screen === SCREENS.HOME,
      modalOpen: !!state.settingsOpen || !!state.adPending,
    });
  }

  function resize(customW, customH) {
    metrics = getSystemMetrics(customW, customH);
    layout = computeLayout(metrics);
    if (canvas) {
      canvas.width = Math.round(metrics.width * metrics.dpr);
      canvas.height = Math.round(metrics.height * metrics.dpr);
      if (canvas.style) {
        canvas.style.width = `${metrics.width}px`;
        canvas.style.height = `${metrics.height}px`;
      }
      if (ctx) {
        ctx.setTransform(metrics.dpr, 0, 0, metrics.dpr, 0, 0);
      }
    }
    syncGameClub();
  }

  resize(opts.width, opts.height);

  function updateDragPreview(x, y) {
    const drag = state.drag;
    if (!drag.active || !drag.piece) return;
    drag.pointerX = x;
    drag.pointerY = y;

    const { boardRect, cellSize } = layout;
    const shape = drag.piece.shape;
    const pieceCenterX = x;
    const pieceCenterY = y - drag.liftY;
    const topLeftX = pieceCenterX - (shape.cols * cellSize) / 2;
    const topLeftY = pieceCenterY - (shape.rows * cellSize) / 2;

    const exactC = (topLeftX - boardRect.x) / cellSize;
    const exactR = (topLeftY - boardRect.y) / cellSize;

    const prevSnap = drag.preview && drag.preview.valid
      ? { valid: true, r: drag.snapR, c: drag.snapC, willClear: !!drag.preview.willClear }
      : null;

    const resolved = resolveMagneticSnap(state.board, shape, exactR, exactC, prevSnap);
    const enteredClearLock = resolved.preview && resolved.preview.valid && resolved.preview.willClear &&
      (!prevSnap || !prevSnap.willClear || prevSnap.r !== resolved.r || prevSnap.c !== resolved.c);
    if (enteredClearLock) {
      drag.snapLockPulse = 1.0;
      const nowMs = Date.now();
      if (state.vibrateEnabled && nowMs - (drag._lastLockVibeAt || 0) >= 85) {
        drag._lastLockVibeAt = nowMs;
        vibrateShort('light');
      }
    }

    drag.snapR = resolved.r;
    drag.snapC = resolved.c;
    drag.preview = resolved.preview;

    // 同步记录吸附目标中心点，供 gameState.update 做柔和视觉磁吸牵引（手感跟手如原版 iOS）
    if (resolved.preview && resolved.preview.valid) {
      drag.snapTargetX = boardRect.x + (resolved.c + shape.cols / 2) * cellSize;
      drag.snapTargetY = boardRect.y + (resolved.r + shape.rows / 2) * cellSize;
    } else {
      drag.snapTargetX = null;
      drag.snapTargetY = null;
    }
  }

  function handleDown(x, y) {
    sound.unlock();
    state.pressedBtn = null;

    // 设置弹窗优先拦截点击
    if (state.settingsOpen) {
      if (hitTest(layout.settingsToggles.bgm, x, y)) {
        sound.playTap();
        state.toggleBgm();
      } else if (hitTest(layout.settingsToggles.sfx, x, y)) {
        state.toggleSfx();
        sound.playTap();
      } else if (hitTest(layout.settingsToggles.voice, x, y)) {
        sound.playTap();
        state.toggleVoice();
      } else if (hitTest(layout.settingsToggles.vibrate, x, y)) {
        sound.playTap();
        state.toggleVibrate();
      } else if (hitTest(layout.settingsActions.restart, x, y)) {
        state.pressedBtn = 'settingsRestart';
        sound.playTap();
        if (state.screen === SCREENS.HOME) {
          state.closeSettings();
        } else {
          state.restartCurrentRun();
        }
      } else if (hitTest(layout.settingsActions.home, x, y)) {
        state.pressedBtn = 'settingsHome';
        sound.playTap();
        state.goHome();
      } else if (hitTest(layout.settingsActions.close, x, y) || !hitTest(layout.settingsPanel, x, y)) {
        state.pressedBtn = 'settingsClose';
        sound.playTap();
        state.closeSettings();
      }
      return;
    }

    if (state.screen === SCREENS.HOME) {
      if (hitTest(layout.btnAdventure, x, y)) {
        state.pressedBtn = 'btnAdventure';
        sound.playTap();
        state.openAdventureMap();
      } else if (hitTest(layout.btnClassic, x, y)) {
        state.pressedBtn = 'btnClassic';
        sound.playTap();
        state.startClassicMode(false);
      } else if (hitTest(layout.btnSettings, x, y)) {
        sound.playTap();
        state.openSettings();
      }
      return;
    }

    if (state.screen === SCREENS.ADVENTURE_MAP) {
      if (hitTest(layout.btnBack, x, y)) {
        sound.playTap();
        state.goHome();
        return;
      }
      if (hitTest(layout.btnMapToggle, x, y) || hitTest(layout.mapHeroStage, x, y)) {
        sound.playTap();
        state.toggleMapViewMode();
        return;
      }
      if (hitTest(layout.btnStartLevel, x, y)) {
        state.pressedBtn = 'btnStartLevel';
        sound.playTap();
        state.startAdventureLevel(state.currentLevelNum, false);
        return;
      }
      for (const pill of layout.levelPills) {
        if (hitTest(pill, x, y) && pill.level <= state.unlockedLevel) {
          sound.playTap();
          state.selectAdventureLevel(pill.level);
          return;
        }
      }
      return;
    }

    if (state.screen === SCREENS.DEADLOCK_COUNTDOWN) {
      if (hitTest(layout.btnRevive, x, y)) {
        state.pressedBtn = 'btnRevive';
        sound.playTap();
        state.requestRevive(layout);
      } else if (hitTest(layout.btnSkip, x, y)) {
        sound.playTap();
        state.skipDeadlockCountdown();
      }
      return;
    }

    if (state.screen === SCREENS.FAIL) {
      if (hitTest(layout.btnRetry, x, y)) {
        state.pressedBtn = 'btnRetry';
        sound.playTap();
        state.restartCurrentRun();
      } else if (state.playMode === 'classic' && hitTest(layout.btnClassicShare, x, y)) {
        state.pressedBtn = 'btnClassicShare';
        sound.playTap();
        share.shareToFriend({
          scene: 'classic_fail',
          score: state.score,
          bestScore: Math.max(state.bestClassicScore || 0, state.score || 0),
        });
      } else if (
        (state.playMode === 'classic' && hitTest(layout.btnClassicHome, x, y)) ||
        (state.playMode !== 'classic' && hitTest(layout.btnSecondary, x, y)) ||
        hitTest(layout.btnBack, x, y)
      ) {
        state.pressedBtn = state.playMode === 'classic' ? 'btnClassicHome' : 'btnSecondary';
        sound.playTap();
        state.goHome();
      }
      return;
    }

    if (state.screen === SCREENS.WIN) {
      if (hitTest(layout.btnRetry, x, y)) {
        state.pressedBtn = 'btnRetry';
        sound.playTap();
        state.startAdventureLevel(state.currentLevelNum + 1, false);
      } else if (hitTest(layout.btnWinShare, x, y)) {
        state.pressedBtn = 'btnWinShare';
        sound.playTap();
        share.shareToFriend({
          scene: 'win',
          levelNum: state.currentLevelNum,
          score: state.score,
          bestScore: Math.max(state.bestClassicScore || 0, state.score || 0),
          unlockedLevel: state.unlockedLevel,
          winStreak: state.winStreak,
        });
      } else if (hitTest(layout.btnBack, x, y)) {
        sound.playTap();
        state.openAdventureMap();
      }
      return;
    }

    if (state.screen === SCREENS.PLAYING) {
      if (hitTest(layout.btnBack, x, y)) {
        sound.playTap();
        if (state.playMode === 'adventure') state.openAdventureMap();
        else state.goHome();
        return;
      }
      if (hitTest(layout.btnSettings, x, y)) {
        sound.playTap();
        state.openSettings();
        return;
      }

      // 托盘宽容拾取拖拽（大拇指偏移/边缘/缝隙零漏抓 + 自适应高度抬升 + 轻触震动 + 青白方框涟漪）
      const pickedIdx = findTraySlotForTouch(state.tray, layout, x, y);
      if (pickedIdx >= 0 && state.tray[pickedIdx]) {
        const piece = state.tray[pickedIdx];
        const slot = layout.traySlots[pickedIdx];
        sound.playPickup(piece && piece.shape ? piece.shape.cells.length : 4);
        if (state.vibrateEnabled) vibrateShort('light');
        fx.spawnPickupRipple(slot.cx, slot.cy, piece.color);
        state.drag.active = true;
        state.drag.slotIndex = pickedIdx;
        state.drag.piece = piece;
        state.drag.liftY = computeDragLiftY(piece.shape, layout);
        state.drag.visualX = slot.cx;
        state.drag.visualY = slot.cy;
        state.drag.scale = 0.58;
        state.drag.pickupTimer = 0;
        state.drag.elevation = 0;
        state.drag.snapTargetX = null;
        state.drag.snapTargetY = null;
        updateDragPreview(x, y);
        return;
      }
    }
  }

  function handleMove(x, y) {
    if (state.drag.active) {
      updateDragPreview(x, y);
    }
  }

  function handleUp(x, y) {
    state.pressedBtn = null;
    if (!state.drag.active) return;
    if (x !== null && y !== null) {
      updateDragPreview(x, y);
    }
    const { slotIndex, preview, snapR, snapC, piece, visualX, visualY } = state.drag;
    if (preview && preview.valid) {
      state.placePiece(slotIndex, snapR, snapC, layout);
    } else {
      sound.playInvalid();
      // 平滑弹性回弹归位到原托盘槽，绝不瞬间闪回
      const slot = layout.traySlots[slotIndex];
      if (piece && slot) {
        const miniCell = Math.max(15, Math.floor(layout.cellSize * 0.50));
        fx.spawnReturnAnim(
          piece,
          slotIndex,
          visualX || x,
          visualY || (y - state.drag.liftY),
          slot.cx,
          slot.cy,
          layout.cellSize,
          miniCell
        );
      }
      state.drag.active = false;
      state.drag.piece = null;
      state.drag.slotIndex = -1;
      state.drag.preview = null;
    }
  }

  bindPointerEvents(canvas, {
    onDown: handleDown,
    onMove: handleMove,
    onUp: handleUp,
  });

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('resize', () => resize());
  }

  let lastTs = Date.now();
  const raf = typeof requestAnimationFrame === 'function'
    ? requestAnimationFrame
    : (cb) => setTimeout(() => cb(Date.now()), 16);

  let lastClubScreen = null;
  let lastClubModal = null;

  function loop() {
    const now = Date.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
    lastTs = now;
    state.update(dt, layout);
    const modalOpen = !!state.settingsOpen || !!state.adPending;
    if (state.screen !== lastClubScreen || modalOpen !== lastClubModal) {
      lastClubScreen = state.screen;
      lastClubModal = modalOpen;
      syncGameClub();
    }
    if (ctx) {
      renderer.render(ctx, state, layout, dt);
    }
    raf(loop);
  }

  raf(loop);

  const api = {
    state,
    getLayout: () => layout,
    getMetrics: () => metrics,
    resize,
    sound,
    ads,
    gameClub,
    share,
    fx,
    clickAt: (x, y) => {
      handleDown(x, y);
      handleUp(x, y);
      syncGameClub();
    },
    renderOnce: () => {
      syncGameClub();
      if (ctx) renderer.render(ctx, state, layout, 0.016);
    },
  };

  if (typeof window !== 'undefined') {
    window.__GAME__ = api;
  }
  return api;
}

module.exports = {
  startGame,
  findTraySlotForTouch,
  computeDragLiftY,
  resolveMagneticSnap,
};
