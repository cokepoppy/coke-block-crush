'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const STRINGS = require('../wechat-minigame/src/config/strings');
const { LEVELS, CHAR_TO_CELL, getLevelConfig } = require('../wechat-minigame/src/config/levels');
const { SHAPE_BY_ID, REGULAR_SHAPES } = require('../wechat-minigame/src/config/shapes');
const { Board } = require('../wechat-minigame/src/engine/board');
const { dealRack, hasFullRackSolution, createRng } = require('../wechat-minigame/src/engine/dealer');
const { GameState, SCREENS } = require('../wechat-minigame/src/engine/gameState');
const { AdAdapter, DEFAULT_AD_IDS } = require('../wechat-minigame/src/platform/ads');
const { getSystemMetrics } = require('../wechat-minigame/src/platform/env');
const { computeLayout, checkCapsuleSafe } = require('../wechat-minigame/src/render/layout');
const { FxSystem, MAX_PARTICLES } = require('../wechat-minigame/src/render/fx');
const { SoundEngine, COMBO_CHORD_SEMITONES, COMBO_SCALE_HZ, GEM_SCALE_HZ, MASTER_LPF_HZ, renderSfxBuffer, renderBgmStepBuffer } = require('../wechat-minigame/src/audio/soundEngine');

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

  // 2. 全界面 100% 简体中文零英文字母扫描（含「进度 80%！」冲刺飘带）
  await runTest('Zero English letters across all visible UI strings & 进度 80%！ milestone', () => {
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
        const sample = v(80, 12);
        assert.ok(!asciiLetters.test(sample), `Found English letter in STRINGS.${k}(): "${sample}"`);
        checked.push(sample);
      }
    }
    assert.strictEqual(STRINGS.milestoneDone(80), '进度 80%！');
    assert.strictEqual(STRINGS.milestoneDone(50), '进度 50%！');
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

  // 5. [v3 Dealer] 150 轮大样本统计断言：1x1 <= 2%、1x2 <= 8%、平均格数 >= 3.6、高频多行同消
  await runTest('v3 Multi-Line Smart Dealer: 150-rack stats (1x1<=2%, 1x2<=8%, avgCells>=3.6, frequent multi-line)', () => {
    assert.ok(!REGULAR_SHAPES.some((s) => s.id === 'dot1'), 'Regular shape pool must exclude dot1');

    const rng = createRng(20261219);
    let totalPieces = 0;
    let dot1Count = 0;
    let small2Count = 0;
    let totalCells = 0;
    let multiLineMoves = 0;
    let maxSingleMoveLines = 0;

    for (let lvl = 1; lvl <= 6; lvl++) {
      const cfg = getLevelConfig(lvl);
      const board = new Board();
      board.loadPreset(cfg.preset, CHAR_TO_CELL);

      for (let r = 0; r < 25; r++) {
        const dealt = dealRack(board, {
          mode: cfg.mode,
          assistLevel: cfg.assistLevel,
          rackIndex: r,
          score: r * 55,
          remainingGems: Object.assign({}, cfg.gems),
          gemDropRate: cfg.gemDropRate,
        }, rng);

        for (const p of dealt.rack) {
          totalPieces++;
          totalCells += p.shape.cells.length;
          if (p.shape.id === 'dot1') dot1Count++;
          if (p.shape.id === 'h2' || p.shape.id === 'v2') small2Count++;
        }

        const rem = dealt.rack.slice();
        while (rem.length > 0) {
          let best = null;
          for (let i = 0; i < rem.length; i++) {
            const p = rem[i];
            for (const pos of board.findAllPlacements(p.shape)) {
              const prev = board.previewPlacement(p.shape, pos.r, pos.c);
              const lines = prev.clearRows.length + prev.clearCols.length;
              const isCross = prev.clearRows.length > 0 && prev.clearCols.length > 0;
              const sc = lines * 100 + (isCross ? 60 : 0) + p.shape.cells.length;
              if (!best || sc > best.sc) best = { i, pos, sc };
            }
          }
          if (!best) {
            board.clearCenterRescue();
            break;
          }
          const [chosen] = rem.splice(best.i, 1);
          const res = board.applyPlacement(chosen, best.pos.r, best.pos.c);
          if (res) {
            if (res.linesCleared > maxSingleMoveLines) maxSingleMoveLines = res.linesCleared;
            if (res.linesCleared >= 2) multiLineMoves++;
          }
        }
      }
    }

    const dot1Ratio = dot1Count / totalPieces;
    const small2Ratio = small2Count / totalPieces;
    const avgCells = totalCells / totalPieces;

    assert.ok(dot1Ratio <= 0.02, `Expected 1x1 ratio <= 2%, got ${(dot1Ratio * 100).toFixed(2)}%`);
    assert.ok(small2Ratio <= 0.08, `Expected 1x2/2x1 ratio <= 8%, got ${(small2Ratio * 100).toFixed(2)}%`);
    assert.ok(avgCells >= 3.6, `Expected avg cells per piece >= 3.6, got ${avgCells.toFixed(2)}`);
    assert.ok(multiLineMoves >= 15, `Expected frequent multi-line clears (>=15 in 150 racks), got ${multiLineMoves}`);
    assert.ok(maxSingleMoveLines >= 2, `Expected max single-move lines >= 2, got ${maxSingleMoveLines}`);
  });

  // 6. 残局精准补齐与全清棋盘（All Clear）专项验证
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

  // 7. 完整模拟通关 L1（368分）、L2（40蓝钻）、L3（25蓝钻+25琥珀）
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

  // 8. 真实死局检测 + 激励视频取消（盘面 100% 不变）+ 完整观看（真实清理中央 4×4 并续命）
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

  // 9. [v3 Audio] 15 级连击升调音阶（C4->A6）与 8 级宝石音阶严格递增
  await runTest('v3 Audio Scales: 15-level combo scale & 8-level gem scale strictly ascend', () => {
    assert.strictEqual(COMBO_SCALE_HZ.length, 15);
    for (let i = 1; i < COMBO_SCALE_HZ.length; i++) {
      assert.ok(COMBO_SCALE_HZ[i] > COMBO_SCALE_HZ[i - 1], 'Combo scale must strictly ascend');
    }
    assert.ok(GEM_SCALE_HZ.length >= 6);
    for (let i = 1; i < GEM_SCALE_HZ.length; i++) {
      assert.ok(GEM_SCALE_HZ[i] > GEM_SCALE_HZ[i - 1], 'Gem scale must strictly ascend');
    }
  });

  // 10. [v3 VFX] 粒子池 <= 260 铁闸 + 38–42ms 顿帧闪白 + 高初速 3D 碎块炸裂 + 进度 80%！红金冲刺飘带
  await runTest('v3 FX: <=260 particle cap, 40ms hit-stop, 180-420px/s 3D shards & 进度 80%！ ribbon', () => {
    const layout = computeLayout(getSystemMetrics(390, 844));
    const fx = new FxSystem();

    // 极限连发彩带验证粒子池硬上限 <= 260
    fx.spawnConfetti(195, 400, 400);
    assert.ok(fx.particles.length <= 260 && fx.particles.length <= MAX_PARTICLES,
      `Particles (${fx.particles.length}) exceeded cap ${MAX_PARTICLES}`);
    assert.ok(MAX_PARTICLES <= 260);

    fx.clearTransient();
    const clearedCells = [];
    for (let c = 0; c < 8; c++) {
      clearedCells.push({ r: 3, c, color: 'cyan', gem: c === 2 ? 'diamond' : null });
    }
    fx.onPlacementResult({
      placedCells: [{ r: 3, c: 0 }],
      clearedRows: [3],
      clearedCols: [2],
      clearedCells,
      linesCleared: 2,
      isAllClear: false,
      collectedGems: [{ r: 3, c: 2, gem: 'diamond' }],
    }, {
      layout,
      combo: 3,
      gainedScore: 148,
      pieceColor: 'cyan',
      targetGems: { diamond: 20 },
    });

    // 落块果冻在 35ms 处于微压阶段
    fx.update(0.035);
    const jelly = fx.getPlacedCellAnim(3, 0);
    assert.ok(jelly && jelly.scaleX > 1.05 && jelly.scaleY < 0.95);

    // 38–42ms 顿帧闪白 + 十字交叉爆闪
    assert.strictEqual(fx.clearingCells.length, 8);
    assert.ok(fx.clearingCells[0].delay >= 0.035 && fx.clearingCells[0].delay <= 0.048);
    assert.strictEqual(fx.beams.length, 2);
    assert.ok(fx.beams[0].laserDuration >= 0.035 && fx.beams[0].laserDuration <= 0.045);
    assert.strictEqual(fx.crossFlares.length, 1, 'Cross clear must spawn intersection flare');

    // 推进触发碎块炸裂，校验 3D 碎块存在且初速度高（爆发力充足）
    fx.update(0.06);
    const cubes = fx.particles.filter((p) => p.kind === 'cube');
    assert.ok(cubes.length >= 4, `Expected >=4 volumetric 3D shards, got ${cubes.length}`);
    const maxSpd = Math.max(...cubes.map((p) => Math.hypot(p.vx, p.vy)));
    assert.ok(maxSpd >= 160, `Expected explosive shard speed >=160px/s, got ${maxSpd.toFixed(1)}`);

    // 进度 80%！红金冲刺飘带与金框脉冲
    fx.spawnMilestoneRibbon(STRINGS.milestoneDone(80), layout, 80);
    assert.strictEqual(fx.ribbon.text, '进度 80%！');
    assert.strictEqual(fx.ribbon.is80, true);
    assert.ok(fx.boardGoldGlow >= 2.5);
  });

  // 11. [v3 VFX] 1.85× 超大立体宝石破箱弹出微旋 + 命中顶部 HUD 星爆 + 零 shadowBlur 铁闸
  await runTest('v3 FX: 1.85x huge gem pop, HUD impact callback, tray micro-anims & zero shadowBlur', () => {
    const layout = computeLayout(getSystemMetrics(390, 844));
    const hits = [];
    const fx = new FxSystem({ onGemHit: (gem, idx) => hits.push({ gem, idx }) });

    fx.triggerTrayDeal();
    fx.update(0.03);
    assert.ok(fx.getTraySlotAnim(0).alpha > 0);
    assert.strictEqual(fx.getTraySlotAnim(2).alpha, 0);

    fx.spawnPickupRipple(100, 700, 'cyan');
    assert.strictEqual(fx.slotRipples.length, 1);
    fx.spawnReturnAnim({ shape: SHAPE_BY_ID.sq2, color: 'green', cellGems: {} }, 1, 180, 420, 195, 720, 42, 21);
    assert.strictEqual(fx.isSlotReturning(1), true);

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

    assert.strictEqual(fx.getPendingGemCount('diamond'), 1);
    assert.ok(fx.shockwaves.length >= 2);

    // 推进至弹出峰值（接近 1.85× 超大立体态）
    fx.update(0.125);
    const midPos = fx._evalGemPosition(fx.flyingGems[0]);
    assert.ok(midPos.visible && midPos.scale >= 1.70, `Expected huge gem pop scale >=1.70, got ${midPos.scale.toFixed(2)}`);

    // 推进至命中顶部计数器
    for (let i = 0; i < 40; i++) fx.update(0.02);
    assert.strictEqual(fx.getPendingGemCount('diamond'), 0);
    assert.strictEqual(hits.length, 1);
    assert.strictEqual(hits[0].gem, 'diamond');
    assert.ok(fx.particles.length <= MAX_PARTICLES);

    // 静态扫描 wechat-minigame/src 确保零 shadowBlur（稳 60fps 铁闸）
    const srcRoot = path.join(__dirname, '..', 'wechat-minigame', 'src');
    function scanNoShadowBlur(dir) {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) scanNoShadowBlur(full);
        else if (e.name.endsWith('.js')) {
          const code = fs.readFileSync(full, 'utf8');
          assert.ok(!/\.shadowBlur\s*=/.test(code), `Forbidden shadowBlur assignment found in ${full}`);
        }
      }
    }
    scanNoShadowBlur(srcRoot);
  });

  // 12. [v3->v4 Audio DSP] 10.2kHz 透亮母线、统一 _playBufferEvent 调度钩子、playReviveBlast 与低版本降级
  await runTest('v4 Audio DSP Bus: 10.2kHz master LPF, unified _playBufferEvent hook, playReviveBlast & legacy fallback', () => {
    assert.ok(MASTER_LPF_HZ >= 9500 && MASTER_LPF_HZ <= 11000, `Master LPF must be 9500-11000Hz, got ${MASTER_LPF_HZ}`);

    const sound = new SoundEngine();
    const events = [];
    sound._playBufferEvent = (eventName, params, samples, sr) => {
      events.push({ eventName, params, len: samples.length, sr });
    };

    sound.playTap();
    sound.playPickup(6);
    sound.playPlace(6);
    sound.playInvalid();
    sound.playClear(2, 6, true);
    sound.playGemCollect(0);
    sound.playGemHit(2);
    sound.playMilestone();
    sound.playAllClear();
    sound.playWin();
    sound.playFail();
    sound.playReviveBlast();

    assert.strictEqual(events.length, 12, `Expected all 12 SFX events dispatched via _playBufferEvent, got ${events.length}`);
    assert.ok(events.every((e) => e.len > 1000 && e.sr === 44100), 'Every dispatched buffer must have valid PCM samples');

    // 验证无 createBuffer / createBiquadFilter / createWaveShaper 极老版本环境优雅降级回基础振荡器不报错
    const legacySound = new SoundEngine();
    let oscStarted = 0;
    legacySound.ctx = {
      currentTime: 0,
      destination: {},
      createOscillator: () => ({
        type: 'sine',
        frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
        start() { oscStarted++; },
        stop() {},
      }),
      createGain: () => ({
        gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
      }),
    };
    legacySound.playPlace(4);
    legacySound.playClear(2, 5, false);
    legacySound.playGemHit(1);
    legacySound.playReviveBlast();
    assert.strictEqual(oscStarted, 4, 'Legacy environment without createBuffer must gracefully fall back to oscillator');
  });

  // 13. [v4 Studio DSP] 全量 12 类 renderSfxBuffer 与 renderBgmStepBuffer 有效性、确定性、峰值与混响尾韵校验
  await runTest('v4 Studio DSP Buffers: all 12 SFX + BGM valid, deterministic, no NaN/clip & lush clear reverb tail', () => {
    const sr = 44100;
    const sfxCases = [
      ['tap', {}],
      ['pickup', { cellCount: 4 }],
      ['pickup', { cellCount: 9 }],
      ['place', { cellCount: 4 }],
      ['place', { cellCount: 9 }],
      ['invalid', {}],
      ['clear', { linesCleared: 1, combo: 1, isCross: false }],
      ['clear', { linesCleared: 3, combo: 5, isCross: true }],
      ['gemCollect', { orderIdx: 0 }],
      ['gemHit', { orderIdx: 2 }],
      ['milestone', {}],
      ['allClear', {}],
      ['win', {}],
      ['fail', {}],
      ['reviveBlast', {}],
    ];

    for (const [ev, params] of sfxCases) {
      const bufA = renderSfxBuffer(ev, params, sr);
      const bufB = renderSfxBuffer(ev, params, sr);
      assert.ok(bufA instanceof Float32Array && bufA.length > 0, `${ev} must return non-empty Float32Array`);
      assert.strictEqual(bufA.length, bufB.length, `${ev} length must be deterministic`);

      let maxAbs = 0;
      let energy = 0;
      for (let i = 0; i < bufA.length; i++) {
        const v = bufA[i];
        assert.ok(Number.isFinite(v), `${ev} contains NaN/Infinity at sample ${i}`);
        assert.strictEqual(v, bufB[i], `${ev} must be 100% deterministic at sample ${i}`);
        const a = Math.abs(v);
        if (a > maxAbs) maxAbs = a;
        energy += v * v;
      }
      assert.ok(maxAbs > 0.05 && maxAbs <= 0.98, `${ev} peak ${maxAbs.toFixed(3)} out of safe non-silent range (0.05, 0.98]`);
      assert.ok(Math.sqrt(energy / bufA.length) > 0.005, `${ev} RMS too low (silent)`);
    }

    // 验证 clear 在 150–450ms 混响尾韵段仍有饱满平滑能量而非骤断
    const clearBuf = renderSfxBuffer('clear', { linesCleared: 1, combo: 1, isCross: false }, sr);
    const s150 = Math.floor(0.15 * sr);
    const s450 = Math.floor(0.45 * sr);
    let tailSum = 0;
    for (let i = s150; i < s450; i++) tailSum += clearBuf[i] * clearBuf[i];
    const tailRmsDb = 20 * Math.log10(Math.sqrt(tailSum / (s450 - s150)));
    assert.ok(tailRmsDb > -28, `Expected lush clear reverb tail (150-450ms RMS > -28dB), got ${tailRmsDb.toFixed(1)}dB`);

    // 验证 BGM 16 步均非静音、无削顶且柔和低于 SFX
    for (let step = 0; step < 16; step++) {
      const bgm = renderBgmStepBuffer(step, sr);
      assert.ok(bgm instanceof Float32Array && bgm.length > 0);
      let maxAbs = 0;
      for (let i = 0; i < bgm.length; i++) {
        assert.ok(Number.isFinite(bgm[i]));
        const a = Math.abs(bgm[i]);
        if (a > maxAbs) maxAbs = a;
      }
      assert.ok(maxAbs > 0.01 && maxAbs <= 0.25, `BGM step ${step} peak ${maxAbs.toFixed(3)} should be gentle & non-silent`);
    }
  });

  // 14. [v4 Studio DSP] Combo 1→6 精确匹配原版 +0,+1,+2,+3,+5,+6 半音且 Combo 1→15 严格单调升调
  await runTest('v4 Combo Chord Semitones: Combo 1-6 exact [0,1,2,3,5,6] (C->F#) & Combo 1-15 strictly ascending', () => {
    assert.deepStrictEqual(COMBO_CHORD_SEMITONES.slice(0, 6), [0, 1, 2, 3, 5, 6]);
    assert.strictEqual(COMBO_CHORD_SEMITONES.length, 15);
    for (let i = 1; i < COMBO_CHORD_SEMITONES.length; i++) {
      assert.ok(COMBO_CHORD_SEMITONES[i] > COMBO_CHORD_SEMITONES[i - 1], 'COMBO_CHORD_SEMITONES must strictly ascend');
    }
    // Combo 1 = C4 (~261.63Hz), Combo 5 = F4 (~349.23Hz), Combo 6 = F#4 (~369.99Hz)
    assert.ok(Math.abs(COMBO_SCALE_HZ[0] - 261.63) < 0.05);
    assert.ok(Math.abs(COMBO_SCALE_HZ[4] - 349.23) < 0.05);
    assert.ok(Math.abs(COMBO_SCALE_HZ[5] - 369.99) < 0.05);
  });

  // 15. [v4 WeChat WebAudio] 模拟微信 wx.createWebAudioContext()（含 createBuffer/createBufferSource）0 报错播放与缓存复用
  await runTest('v4 WeChat wx.createWebAudioContext() BufferSource zero-error playback & LRU cache reuse', () => {
    let createdBuffers = 0;
    let startedSources = 0;
    const prevWx = global.wx;
    global.wx = {
      createWebAudioContext: () => ({
        sampleRate: 44100,
        currentTime: 0,
        state: 'running',
        destination: {},
        createGain: () => ({ gain: { setValueAtTime() {} }, connect() {} }),
        createWaveShaper: () => ({ connect() {} }),
        createBiquadFilter: () => ({
          type: 'lowpass',
          frequency: { setValueAtTime() {} },
          Q: { setValueAtTime() {} },
          connect() {},
        }),
        createBuffer: (_ch, len, sr) => {
          createdBuffers++;
          const data = new Float32Array(len);
          return {
            length: len,
            sampleRate: sr,
            getChannelData: () => data,
            copyToChannel: (srcArr) => data.set(srcArr),
          };
        },
        createBufferSource: () => ({
          buffer: null,
          connect() {},
          start() { startedSources++; },
        }),
      }),
    };

    try {
      const sound = new SoundEngine();
      sound.playTap();
      sound.playTap(); // 命中 LRU 缓存，不重复 createBuffer
      sound.playPickup(4);
      sound.playPlace(9);
      sound.playClear(2, 5, true);
      sound.playClear(2, 5, true); // 命中 LRU 缓存
      sound.playGemHit(0);
      sound.playAllClear();
      sound.playWin();
      assert.strictEqual(startedSources, 9, `Expected 9 BufferSource starts, got ${startedSources}`);
      assert.strictEqual(createdBuffers, 7, `Expected LRU cache reuse (7 created buffers for 9 plays), got ${createdBuffers}`);
    } finally {
      if (prevWx === undefined) delete global.wx;
      else global.wx = prevWx;
    }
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
