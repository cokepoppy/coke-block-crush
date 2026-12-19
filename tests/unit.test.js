'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const STRINGS = require('../wechat-minigame/src/config/strings');
const { LEVELS, CHAR_TO_CELL, getLevelConfig } = require('../wechat-minigame/src/config/levels');
const { SHAPE_BY_ID } = require('../wechat-minigame/src/config/shapes');
const { Board } = require('../wechat-minigame/src/engine/board');
const { dealRack, hasFullRackSolution, createRng } = require('../wechat-minigame/src/engine/dealer');
const { GameState, SCREENS } = require('../wechat-minigame/src/engine/gameState');
const { AdAdapter, DEFAULT_AD_IDS } = require('../wechat-minigame/src/platform/ads');
const { getSystemMetrics } = require('../wechat-minigame/src/platform/env');
const { computeLayout, checkCapsuleSafe } = require('../wechat-minigame/src/render/layout');
const { FxSystem, MAX_PARTICLES } = require('../wechat-minigame/src/render/fx');
const { SoundEngine, COMBO_SCALE_HZ, GEM_SCALE_HZ } = require('../wechat-minigame/src/audio/soundEngine');

const results = [];

function runTest(name, fn) {
  try {
    const ret = fn();
    if (ret && typeof ret.then === 'function') {
      return ret.then(
        () => results.push({ name, ok: true }),
        (err) => results.push({ name, ok: false, err })
      );
    }
    results.push({ name, ok: true });
    return Promise.resolve();
  } catch (err) {
    results.push({ name, ok: false, err });
    return Promise.resolve();
  }
}

async function main() {
  // 1. 微信小游戏测试 AppID 与空置广告 ID 硬底线校验
  await runTest('WeChat project.config.json preserves exact AppID wx91b93b31d0145e09', () => {
    const cfgPath = path.join(__dirname, '..', 'wechat-minigame', 'project.config.json');
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    assert.strictEqual(cfg.appid, 'wx91b93b31d0145e09');
    assert.strictEqual(cfg.compileType, 'game');
    assert.strictEqual(DEFAULT_AD_IDS.rewardedVideo, '');
    assert.strictEqual(DEFAULT_AD_IDS.interstitial, '');
    assert.strictEqual(DEFAULT_AD_IDS.banner, '');
  });

  // 2. 全界面 100% 简体中文零英文字母扫描
  await runTest('Zero English letters across all visible UI strings & dynamic labels', () => {
    const asciiLetters = /[A-Za-z]/;
    const checked = [];
    for (const [k, v] of Object.entries(STRINGS)) {
      if (typeof v === 'string') {
        assert.ok(!asciiLetters.test(v), `Found English letter in STRINGS.${k}: "${v}"`);
        checked.push(v);
      } else if (Array.isArray(v)) {
        for (const item of v) {
          assert.ok(!asciiLetters.test(item), `Found English letter in STRINGS.${k}: "${item}"`);
          checked.push(item);
        }
      } else if (typeof v === 'function') {
        const sample = v(3, 12);
        assert.ok(!asciiLetters.test(sample), `Found English letter in STRINGS.${k}(): "${sample}"`);
        checked.push(sample);
      }
    }
    assert.ok(checked.length >= 30, 'Should scan all UI string entries');
  });

  // 3. 微信右上角胶囊安全区三视口零遮挡校验（390x844, 375x667, 360x800）
  await runTest('WeChat capsule safe-area 0-overlap across 390x844, 375x667, 360x800', () => {
    const viewports = [
      [390, 844],
      [375, 667],
      [360, 800],
    ];
    for (const [w, h] of viewports) {
      const metrics = getSystemMetrics(w, h);
      const layout = computeLayout(metrics);
      const res = checkCapsuleSafe(layout);
      assert.strictEqual(
        res.safe,
        true,
        `Viewport ${w}x${h} has capsule overlap: ${res.violations.join(', ')}`
      );
      assert.ok(layout.btnBack.y >= layout.capsuleRect.y + layout.capsuleRect.h + 8);
      assert.ok(layout.btnSettings.y >= layout.capsuleRect.y + layout.capsuleRect.h + 8);
      assert.ok(layout.boardRect.w >= 240 && layout.boardRect.y + layout.boardRect.h <= layout.trayY);
    }
  });

  // 4. 棋盘感知智能发牌算法：蜜月期（L1-L3）100% 可解且高连消/高全清率验证
  await runTest('Board-Aware Smart Dealer: L1-L3 honeymoon 100% solvable & high combo/all-clear rate', () => {
    const rng = createRng(20261219);
    let totalRacks = 0;
    let solvableRacks = 0;
    let comboClearRacks = 0;
    let allClearOpportunities = 0;

    for (let lvlNum = 1; lvlNum <= 3; lvlNum++) {
      const cfg = getLevelConfig(lvlNum);
      const board = new Board();
      board.loadPreset(cfg.preset, CHAR_TO_CELL);

      for (let r = 0; r < 18; r++) {
        const dealt = dealRack(board, {
          mode: cfg.mode,
          assistLevel: cfg.assistLevel,
          rackIndex: r,
          score: r * 40,
          remainingGems: Object.assign({}, cfg.gems),
          gemDropRate: cfg.gemDropRate,
        }, rng);
        totalRacks++;
        if (hasFullRackSolution(board, dealt.rack)) {
          solvableRacks++;
        }
        if (dealt.meta.plannedClears >= 1) {
          comboClearRacks++;
        }
        if (dealt.meta.plannedAllClear) {
          allClearOpportunities++;
        }

        for (const piece of dealt.rack) {
          const placements = board.findAllPlacements(piece.shape);
          if (placements.length === 0) break;
          placements.sort((a, b) => {
            const pa = board.previewPlacement(piece.shape, a.r, a.c);
            const pb = board.previewPlacement(piece.shape, b.r, b.c);
            return (pb.clearRows.length + pb.clearCols.length) - (pa.clearRows.length + pa.clearCols.length);
          });
          board.applyPlacement(piece, placements[0].r, placements[0].c);
        }
      }
    }

    const solvableRate = solvableRacks / totalRacks;
    const clearRate = comboClearRacks / totalRacks;
    assert.strictEqual(solvableRate, 1.0, `Expected 100% solvable racks in L1-L3, got ${solvableRate}`);
    assert.ok(clearRate >= 0.70, `Expected >=70% planned clear racks in L1-L3, got ${(clearRate * 100).toFixed(1)}%`);
    assert.ok(allClearOpportunities >= 1, `Expected >=1 all-clear setup in L1-L3 simulation, got ${allClearOpportunities}`);
  });

  // 5. 残局精准补齐与全清棋盘（All Clear）专项验证
  await runTest('Board-Aware Dealer detects 1-piece ALL CLEAR opportunity immediately', () => {
    const board = new Board();
    for (let c = 0; c < 5; c++) {
      board.grid[7][c] = { color: 'green', gem: null };
    }
    const rng = createRng(42);
    const dealt = dealRack(board, {
      mode: 'score',
      assistLevel: 'honeymoon',
      rackIndex: 2,
      score: 120,
    }, rng);

    const hasExactAllClearPiece = dealt.rack.some((p) => {
      const placements = board.findAllPlacements(p.shape);
      return placements.some((pos) => {
        const sim = board.clone();
        const res = sim.applyPlacement(p, pos.r, pos.c);
        return res && res.isAllClear;
      });
    });
    assert.strictEqual(hasExactAllClearPiece, true, 'Dealer must issue an exact All-Clear piece when 1x3 completes the whole board');
  });

  // 6. 完整模拟通关 L1（368分）、L2（40蓝钻）、L3（25蓝钻+25琥珀）
  await runTest('Simulated greedy player smoothly clears L1, L2, and L3 with combos', () => {
    const rng = createRng(777);
    for (const lvlNum of [1, 2, 3]) {
      const state = new GameState({ rng });
      state.startAdventureLevel(lvlNum, true);
      let steps = 0;
      while (state.screen === SCREENS.PLAYING && steps < 180) {
        let bestMove = null;
        for (let i = 0; i < 3; i++) {
          const piece = state.tray[i];
          if (!piece) continue;
          const placements = state.board.findAllPlacements(piece.shape);
          for (const pos of placements) {
            const prev = state.board.previewPlacement(piece.shape, pos.r, pos.c);
            const score = (prev.clearRows.length + prev.clearCols.length) * 100 + piece.shape.cells.length;
            if (!bestMove || score > bestMove.score) {
              bestMove = { slot: i, r: pos.r, c: pos.c, score };
            }
          }
        }
        assert.ok(bestMove, `Level ${lvlNum} hit unexpected deadlock at step ${steps}`);
        state.placePiece(bestMove.slot, bestMove.r, bestMove.c, null);
        steps++;
      }
      assert.strictEqual(state.screen, SCREENS.WIN, `Level ${lvlNum} should reach WIN state (ended in ${state.screen})`);
      assert.ok(state.maxCombo >= 2, `Level ${lvlNum} should achieve combos >= 2, got ${state.maxCombo}`);
    }
  });

  // 7. 真实死局检测 + 激励视频取消（盘面 100% 不变）+ 完整观看（真实清理中央 4×4 并续命）
  await runTest('Deadlock & Revive: cancelled ad keeps board 100% identical; completed ad rescues board', async () => {
    const ads = new AdAdapter();
    const state = new GameState({ ads, rng: createRng(99) });
    state.startClassicMode(true);

    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        state.board.grid[r][c] = { color: 'blue', gem: null };
      }
    }
    state.board.grid[0][0] = null;
    state.tray = [
      { id: 'big1', shape: SHAPE_BY_ID.sq3, color: 'red', cellGems: {} },
      null,
      null,
    ];
    assert.strictEqual(state.board.hasAnyLegalMove(state.tray), false);
    state._triggerDeadlock();
    assert.strictEqual(state.screen, SCREENS.DEADLOCK_COUNTDOWN);

    const beforeBoardSnapshot = state.board.serialize();
    const beforeTrayId = state.tray[0].id;

    ads.setMockBehavior('cancel');
    const cancelRes = await state.requestRevive(null);
    assert.strictEqual(cancelRes.revived, false);
    assert.strictEqual(state.screen, SCREENS.DEADLOCK_COUNTDOWN);
    assert.strictEqual(state.board.serialize(), beforeBoardSnapshot);
    assert.strictEqual(state.tray[0].id, beforeTrayId);
    assert.strictEqual(state.revivedThisRun, false);

    ads.setMockBehavior('complete');
    const okRes = await state.requestRevive(null);
    assert.strictEqual(okRes.revived, true);
    assert.strictEqual(okRes.clearedCount, 16);
    assert.strictEqual(state.screen, SCREENS.PLAYING);
    assert.strictEqual(state.revivedThisRun, true);
    assert.strictEqual(state.board.hasAnyLegalMove(state.tray), true);
  });

  // 8. 音频连击升调音阶与宝石音阶校验（单调递增）
  await runTest('Combo & Gem audio scales are strictly ascending pentatonic scales', () => {
    assert.strictEqual(COMBO_SCALE_HZ.length, 12);
    for (let i = 1; i < COMBO_SCALE_HZ.length; i++) {
      assert.ok(COMBO_SCALE_HZ[i] > COMBO_SCALE_HZ[i - 1], 'Combo scale must strictly ascend');
    }
    assert.ok(GEM_SCALE_HZ.length >= 6);
    for (let i = 1; i < GEM_SCALE_HZ.length; i++) {
      assert.ok(GEM_SCALE_HZ[i] > GEM_SCALE_HZ[i - 1], 'Gem scale must strictly ascend');
    }
  });

  // 9. [v2 VFX] 粒子池 220 上限铁闸 + 落块 110ms 果冻形变 + 波浪级联爆裂残影
  await runTest('v2 FX: 220 particle cap, 110ms placement jelly, and distance-staggered wave clear', () => {
    const layout = computeLayout(getSystemMetrics(390, 844));
    const fx = new FxSystem();

    // 极限连发彩带验证粒子池硬上限 <= 220
    fx.spawnConfetti(195, 400, 400);
    assert.ok(fx.particles.length <= MAX_PARTICLES, `Particles (${fx.particles.length}) exceeded cap ${MAX_PARTICLES}`);
    assert.strictEqual(MAX_PARTICLES, 220);

    fx.clearTransient();
    const clearedCells = [];
    for (let c = 0; c < 8; c++) {
      clearedCells.push({ r: 3, c, color: 'cyan', gem: c === 2 ? 'diamond' : null });
    }
    fx.onPlacementResult({
      placedCells: [{ r: 3, c: 0 }],
      clearedRows: [3],
      clearedCols: [],
      clearedCells,
      linesCleared: 1,
      isAllClear: false,
      collectedGems: [{ r: 3, c: 2, gem: 'diamond' }],
    }, {
      layout,
      combo: 2,
      gainedScore: 42,
      pieceColor: 'cyan',
      targetGems: { diamond: 20 },
    });

    // 落块果冻在 35ms 处于微压阶段（scaleX > 1.05, scaleY < 0.95）
    fx.update(0.035);
    const jelly = fx.getPlacedCellAnim(3, 0);
    assert.ok(jelly, 'Placed cell should have active 110ms jelly animation');
    assert.ok(jelly.scaleX > 1.05 && jelly.scaleY < 0.95, `Unexpected squash curve: ${JSON.stringify(jelly)}`);

    // 波浪消除按距离递增延迟，不会在第 0ms 瞬间蒸发
    assert.strictEqual(fx.clearingCells.length, 8);
    assert.ok(fx.clearingCells[0].delay >= 0.030, 'Wave clear should include >=30ms hit-stop');
    assert.ok(fx.clearingCells[7].delay > fx.clearingCells[0].delay, 'Farther cells must clear later in wave');
    assert.strictEqual(fx.beams.length, 1);
    assert.ok(fx.beams[0].laserDuration >= 0.025 && fx.beams[0].laserDuration <= 0.040);
  });

  // 10. [v2 VFX] 宝石三阶贝塞尔飞行 + 命中瞬间 HUD 星爆与计数更新 + 托盘错峰弹入/涟漪/回弹
  await runTest('v2 FX: Gem cubic Bezier flight updates HUD on impact & tray micro-animations', () => {
    const layout = computeLayout(getSystemMetrics(390, 844));
    const hits = [];
    const fx = new FxSystem({ onGemHit: (gem, idx) => hits.push({ gem, idx }) });

    // 底部 3 块错峰 60ms 弹入
    fx.triggerTrayDeal();
    fx.update(0.03);
    assert.ok(fx.getTraySlotAnim(0).alpha > 0, 'Slot 0 should begin entering immediately');
    assert.strictEqual(fx.getTraySlotAnim(2).alpha, 0, 'Slot 2 should be staggered by 120ms');

    // 拾起涟漪与回弹归位
    fx.spawnPickupRipple(100, 700, 'cyan');
    assert.strictEqual(fx.slotRipples.length, 1);
    fx.spawnReturnAnim({ shape: SHAPE_BY_ID.sq2, color: 'green', cellGems: {} }, 1, 180, 420, 195, 720, 42, 21);
    assert.strictEqual(fx.isSlotReturning(1), true);

    // 宝石弧线飞行 -> 命中触发星爆与 onGemHit
    fx.onPlacementResult({
      placedCells: [{ r: 4, c: 4 }],
      clearedRows: [4],
      clearedCols: [],
      clearedCells: [{ r: 4, c: 4, color: 'blue', gem: 'diamond' }],
      linesCleared: 1,
      isAllClear: true,
      collectedGems: [{ r: 4, c: 4, gem: 'diamond' }],
    }, {
      layout,
      combo: 3,
      gainedScore: 340,
      pieceColor: 'blue',
      targetGems: { diamond: 10 },
    });

    assert.strictEqual(fx.getPendingGemCount('diamond'), 1, 'Pending gem count must hold HUD value until impact');
    assert.ok(fx.shockwaves.length >= 2, 'All Clear should spawn shockwave rings');

    // 推进至弹出阶段（放大 ~1.5x）
    fx.update(0.09);
    const midPos = fx._evalGemPosition(fx.flyingGems[0]);
    assert.ok(midPos.visible && midPos.scale >= 1.2, `Gem should enlarge during pop phase, got scale=${midPos.scale}`);

    // 推进至命中顶部计数器
    for (let i = 0; i < 40; i++) fx.update(0.02);
    assert.strictEqual(fx.getPendingGemCount('diamond'), 0, 'Pending gem count must decrement on impact');
    assert.strictEqual(hits.length, 1, 'onGemHit callback must fire on impact');
    assert.strictEqual(hits[0].gem, 'diamond');
    assert.ok(fx.particles.length <= MAX_PARTICLES);
  });

  // 11. [v2 Audio DSP] 验证滤波扫频气浪、可观测发声钩子与无 BiquadFilter 环境优雅降级
  await runTest('v2 Audio DSP: observable _playTone/_playNoise hooks, filters & graceful fallback', () => {
    const sound = new SoundEngine();
    const toneCalls = [];
    const noiseCalls = [];
    sound._playTone = (freq, duration, opts) => toneCalls.push({ freq, duration, opts: opts || {} });
    sound._playNoise = (duration, opts) => noiseCalls.push({ duration, opts: opts || {} });

    sound.playPickup();
    sound.playPlace();
    sound.playClear(2, 4);
    sound.playGemHit(2);
    sound.playAllClear();
    sound.playWin();

    assert.ok(toneCalls.length >= 16, `Expected rich layered tones, got ${toneCalls.length}`);
    assert.ok(noiseCalls.length >= 2, `Expected filtered noise swoosh calls, got ${noiseCalls.length}`);
    assert.strictEqual(noiseCalls[0].opts.filterType, 'bandpass');
    assert.ok(noiseCalls[0].opts.filterFreqEnd > noiseCalls[0].opts.filterFreq, 'Clear swoosh should sweep upward');

    // 验证低版本无 createBiquadFilter 时不报错
    const legacySound = new SoundEngine();
    legacySound.ctx = {
      currentTime: 0,
      destination: {},
      createOscillator: () => ({
        type: 'sine',
        frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
        start() {},
        stop() {},
      }),
      createGain: () => ({
        gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
      }),
    };
    legacySound.playPlace();
    legacySound.playClear(2, 3);
    legacySound.playGemHit(1);
  });

  // 打印结果摘要
  let failed = 0;
  for (const r of results) {
    if (r.ok) {
      console.log(`  [PASS] ${r.name}`);
    } else {
      failed++;
      console.error(`  [FAIL] ${r.name}\n         ${r.err.stack || r.err.message}`);
    }
  }
  console.log(`\nUnit Test Summary: ${results.length - failed}/${results.length} passed.`);
  if (failed > 0) process.exit(1);
}

main();
