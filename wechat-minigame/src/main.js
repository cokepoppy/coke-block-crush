'use strict';

const { getSystemMetrics, createMainCanvas, bindPointerEvents } = require('./platform/env');
const { AdAdapter } = require('./platform/ads');
const { SoundEngine } = require('./audio/soundEngine');
const { GameState, SCREENS } = require('./engine/gameState');
const { computeLayout, hitTest } = require('./render/layout');
const { FxSystem } = require('./render/fx');
const { Renderer } = require('./render/renderer');

function startGame(options) {
  const opts = options || {};
  const canvas = createMainCanvas(opts.canvas);
  const ctx = canvas ? canvas.getContext('2d') : null;

  const sound = new SoundEngine();
  const ads = new AdAdapter(opts.adUnitIds);
  const fx = new FxSystem();
  const state = new GameState({ sound, ads, fx });
  const renderer = new Renderer();

  let metrics = getSystemMetrics(opts.width, opts.height);
  let layout = computeLayout(metrics);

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

    // 设置弹窗优先拦截点击
    if (state.settingsOpen) {
      if (hitTest(layout.settingsToggles.bgm, x, y)) {
        sound.playTap();
        state.toggleBgm();
      } else if (hitTest(layout.settingsToggles.sfx, x, y)) {
        state.toggleSfx();
        sound.playTap();
      } else if (hitTest(layout.settingsToggles.vibrate, x, y)) {
        sound.playTap();
        state.toggleVibrate();
      } else if (hitTest(layout.settingsActions.restart, x, y)) {
        sound.playTap();
        if (state.screen === SCREENS.HOME) {
          state.settingsOpen = false;
        } else {
          state.restartCurrentRun();
        }
      } else if (hitTest(layout.settingsActions.home, x, y)) {
        sound.playTap();
        state.goHome();
      } else if (hitTest(layout.settingsActions.close, x, y) || !hitTest(layout.settingsPanel, x, y)) {
        sound.playTap();
        state.settingsOpen = false;
      }
      return;
    }

    if (state.screen === SCREENS.HOME) {
      if (hitTest(layout.btnAdventure, x, y)) {
        sound.playTap();
        state.openAdventureMap();
      } else if (hitTest(layout.btnClassic, x, y)) {
        sound.playTap();
        state.startClassicMode(false);
      } else if (hitTest(layout.btnSettings, x, y)) {
        sound.playTap();
        state.settingsOpen = true;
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
        sound.playTap();
        state.restartCurrentRun();
      } else if (hitTest(layout.btnSecondary, x, y) || hitTest(layout.btnBack, x, y)) {
        sound.playTap();
        state.goHome();
      }
      return;
    }

    if (state.screen === SCREENS.WIN) {
      if (hitTest(layout.btnRetry, x, y)) {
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
        state.settingsOpen = true;
        return;
      }

      // 托盘拾取拖拽
      for (let i = 0; i < 3; i++) {
        const piece = state.tray[i];
        if (!piece) continue;
        if (hitTest(layout.traySlots[i], x, y)) {
          sound.playPickup();
          state.drag.active = true;
          state.drag.slotIndex = i;
          state.drag.piece = piece;
          state.drag.liftY = Math.max(66, layout.cellSize * 1.85);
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
    if (!state.drag.active) return;
    if (x !== null && y !== null) {
      updateDragPreview(x, y);
    }
    const { slotIndex, preview, snapR, snapC } = state.drag;
    if (preview && preview.valid) {
      state.placePiece(slotIndex, snapR, snapC, layout);
    } else {
      sound.playInvalid();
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

  function loop() {
    const now = Date.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
    lastTs = now;
    state.update(dt);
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
    fx,
    clickAt: (x, y) => {
      handleDown(x, y);
      handleUp(x, y);
    },
    renderOnce: () => {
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
