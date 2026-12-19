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
const { COMBO_SCALE_HZ } = require('../wechat-minigame/src/audio/soundEngine');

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

        // 模拟玩家按照较优落点依次摆放 3 块，推动盘面演进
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
    // 构造只差一个 1x3 横块即可全清第 7 行的棋盘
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

    // 构造真实死局：填满棋盘只留 [0][0] 单格，托盘给 3x3 大块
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

    // 模拟中途取消激励视频：盘面和托盘必须 100% 保持原样
    ads.setMockBehavior('cancel');
    const cancelRes = await state.requestRevive(null);
    assert.strictEqual(cancelRes.revived, false);
    assert.strictEqual(state.screen, SCREENS.DEADLOCK_COUNTDOWN);
    assert.strictEqual(state.board.serialize(), beforeBoardSnapshot);
    assert.strictEqual(state.tray[0].id, beforeTrayId);
    assert.strictEqual(state.revivedThisRun, false);

    // 模拟完整观看激励视频：清理中央 4×4 (16 格) 并发放可解救援三块
    ads.setMockBehavior('complete');
    const okRes = await state.requestRevive(null);
    assert.strictEqual(okRes.revived, true);
    assert.strictEqual(okRes.clearedCount, 16);
    assert.strictEqual(state.screen, SCREENS.PLAYING);
    assert.strictEqual(state.revivedThisRun, true);
    assert.strictEqual(state.board.hasAnyLegalMove(state.tray), true);
  });

  // 8. 音频连击升调音阶校验（单调递增）
  await runTest('Combo audio scale is strictly ascending from C4 to C6', () => {
    assert.ok(COMBO_SCALE_HZ.length >= 10);
    for (let i = 1; i < COMBO_SCALE_HZ.length; i++) {
      assert.ok(COMBO_SCALE_HZ[i] > COMBO_SCALE_HZ[i - 1], 'Combo scale must strictly ascend');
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
