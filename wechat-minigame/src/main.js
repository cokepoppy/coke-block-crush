'use strict';

const { getSystemMetrics, createMainCanvas, bindPointerEvents } = require('./platform/env');
const { AdAdapter } = require('./platform/ads');
const { GameClubController } = require('./platform/gameClub');
const { SoundEngine } = require('./audio/soundEngine');
const { GameState, SCREENS } = require('./engine/gameState');
const { computeLayout, hitTest } = require('./render/layout');
const { FxSystem } = require('./render/fx');
const { Renderer } = require('./render/renderer');
const { ensureMonetImage } = require('./render/monetPortrait');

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

    const snapC = Math.round((topLeftX - boardRect.x) / cellSize);
    const snapR = Math.round((topLeftY - boardRect.y) / cellSize);

    drag.snapR = snapR;
    drag.snapC = snapC;

    // 贴心吸附：若精确格略偏 1 格且周围 1 格内存在合法落点则温和磁吸
    let preview = state.board.previewPlacement(shape, snapR, snapC);
    if (!preview.valid) {
      const exactC = (topLeftX - boardRect.x) / cellSize;
      const exactR = (topLeftY - boardRect.y) / cellSize;
      let bestDist = 0.72;
      let bestPos = null;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const nr = snapR + dr;
          const nc = snapC + dc;
          if (state.board.canPlace(shape, nr, nc)) {
            const dist = Math.hypot(nr - exactR, nc - exactC);
            if (dist < bestDist) {
              bestDist = dist;
              bestPos = { r: nr, c: nc };
            }
          }
        }
      }
      if (bestPos) {
        drag.snapR = bestPos.r;
        drag.snapC = bestPos.c;
        preview = state.board.previewPlacement(shape, bestPos.r, bestPos.c);
      }
    }
    drag.preview = preview;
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
      } else if (hitTest(layout.btnSecondary, x, y) || hitTest(layout.btnBack, x, y)) {
        state.pressedBtn = 'btnSecondary';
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

      // 托盘拾取拖拽（触发原槽位青白方框涟漪 + 平滑缩放抬升）
      for (let i = 0; i < 3; i++) {
        const piece = state.tray[i];
        if (!piece) continue;
        const slot = layout.traySlots[i];
        if (hitTest(slot, x, y)) {
          sound.playPickup(piece && piece.shape ? piece.shape.cells.length : 4);
          fx.spawnPickupRipple(slot.cx, slot.cy, piece.color);
          state.drag.active = true;
          state.drag.slotIndex = i;
          state.drag.piece = piece;
          state.drag.liftY = Math.max(66, layout.cellSize * 1.85);
          state.drag.visualX = slot.cx;
          state.drag.visualY = slot.cy;
          state.drag.scale = 0.62;
          updateDragPreview(x, y);
          return;
        }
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
};
