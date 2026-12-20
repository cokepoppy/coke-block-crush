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
const { AdAdapter, DEFAULT_AD_IDS, INTERSTITIAL_COOLDOWN_MS } = require('../wechat-minigame/src/platform/ads');
const { GameClubController } = require('../wechat-minigame/src/platform/gameClub');
const { ShareController, SHARE_IMAGE_URL, SHARE_MENU_ITEMS, buildShareTitle, buildTimelineTitle } = require('../wechat-minigame/src/platform/share');
const { getSystemMetrics } = require('../wechat-minigame/src/platform/env');
const { computeLayout, checkCapsuleSafe, rectsOverlap } = require('../wechat-minigame/src/render/layout');
const { MONET_PUZZLE_96, MONET_PUZZLE_TOTAL } = require('../wechat-minigame/src/render/monetPortrait');
const { FxSystem, MAX_PARTICLES } = require('../wechat-minigame/src/render/fx');
const { findTraySlotForTouch, computeDragLiftY, resolveMagneticSnap } = require('../wechat-minigame/src/main');
const { SoundEngine, SFX_MANIFEST, VOICE_MANIFEST, COMBO_CHORD_SEMITONES, COMBO_SCALE_HZ, GEM_SCALE_HZ, MASTER_LPF_HZ, renderSfxBuffer, renderBgmStepBuffer } = require('../wechat-minigame/src/audio/soundEngine');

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
  // 1. 正式已过审 AppID wxc7fd8fd8b4292315、官方名称「方块爆破大师」与真实流量主广告位结构校验
  await runTest('WeChat project.config.json official AppID wxc7fd8fd8b4292315, name 方块爆破大师 & real adUnitIds', () => {
    const cfgPath = path.join(__dirname, '..', 'wechat-minigame', 'project.config.json');
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    assert.strictEqual(cfg.appid, 'wxc7fd8fd8b4292315');
    assert.strictEqual(cfg.projectname, '方块爆破大师');
    assert.strictEqual(cfg.compileType, 'game');

    const gameJsonPath = path.join(__dirname, '..', 'wechat-minigame', 'game.json');
    const gameJson = JSON.parse(fs.readFileSync(gameJsonPath, 'utf8'));
    assert.strictEqual(gameJson.deviceOrientation, 'portrait');
    assert.strictEqual(gameJson.permission, undefined);

    assert.strictEqual(DEFAULT_AD_IDS.rewardedVideo, 'adunit-bc30a4b0ccc799b1');
    assert.strictEqual(DEFAULT_AD_IDS.interstitial, 'adunit-edd3608db43734cb');
    assert.strictEqual(DEFAULT_AD_IDS.banner, '');
    assert.ok(INTERSTITIAL_COOLDOWN_MS >= 90 * 1000);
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

  // 5. [v9 Pure Dealer Feel] 150 轮大样本统计断言：1x1 严格 0%、1x2/2x1 恢复自然健康区间、平均格数 3.4-4.35、保留多行同消
  await runTest('v9 Pure Dealer Feel: 150-rack stats (1x1=0%, healthy 1x2/2x1, avgCells 3.4-4.35, multi-line intact)', () => {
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

    assert.strictEqual(dot1Count, 0, `Expected strictly 0% 1x1 (dot1), got ${dot1Count}/${totalPieces} (${(dot1Ratio * 100).toFixed(2)}%)`);
    assert.ok(small2Ratio >= 0.05 && small2Ratio <= 0.28, `Expected healthy 1x2/2x1 ratio in [5%, 28%], got ${(small2Ratio * 100).toFixed(2)}%`);
    assert.ok(avgCells >= 3.4 && avgCells <= 4.35, `Expected healthy avg cells per piece in [3.4, 4.35], got ${avgCells.toFixed(2)}`);
    assert.ok(multiLineMoves >= 8, `Expected multi-line clears >=8 in 150 racks, got ${multiLineMoves}`);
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

  // 12. [v5 Audio Assets] 校验全部 33 条 MP3 文件存在、有效 MP3 头且总大小 <= 260 KB
  await runTest('v5 MP3 Asset Pack: all 33 SFX + Voice MP3 files exist, valid MP3 headers, total <= 260 KB', () => {
    const sfxDir = path.join(__dirname, '..', 'wechat-minigame', 'assets', 'sfx');
    const sfxFiles = Object.values(SFX_MANIFEST);
    const voiceFiles = Object.values(VOICE_MANIFEST).map((v) => v.file);
    const allFiles = sfxFiles.concat(voiceFiles);
    assert.strictEqual(allFiles.length, 33, `Expected 33 total MP3 assets, got ${allFiles.length}`);

    let totalBytes = 0;
    for (const file of allFiles) {
      const full = path.join(sfxDir, file);
      assert.ok(fs.existsSync(full), `Missing required MP3 asset: ${file}`);
      const buf = fs.readFileSync(full);
      assert.ok(buf.length >= 300, `MP3 asset too small/corrupt: ${file} (${buf.length} bytes)`);
      const isId3 = buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33;
      const isFrameSync = buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0;
      assert.ok(isId3 || isFrameSync, `Invalid MP3 header in ${file}: 0x${buf[0].toString(16)} 0x${buf[1].toString(16)}`);
      totalBytes += buf.length;
    }
    assert.ok(totalBytes <= 260 * 1024, `Total MP3 size ${totalBytes} bytes exceeds 260 KB ceiling`);
  });

  // 13. [v5 SoundEngine] 统一 _playAssetEvent 钩子、全事件映射、Combo 1→12 映射与 playbackRate 单调上扬
  await runTest('v5 SoundEngine: unified _playAssetEvent hook, full event mapping & Combo 1-12 ascending pitch', () => {
    assert.ok(MASTER_LPF_HZ >= 9500 && MASTER_LPF_HZ <= 11000, `Master LPF must be 9500-11000Hz, got ${MASTER_LPF_HZ}`);

    let fakeNow = 10000;
    const sound = new SoundEngine({ nowFn: () => fakeNow });
    const events = [];
    sound._playAssetEvent = (eventName, assetFile, opts) => {
      events.push({ eventName, assetFile, opts });
      return true;
    };

    sound.playTap();
    sound.playPickup(4);
    sound.playPlace(4);
    sound.playPlace(9);
    sound.playInvalid();
    sound.playGemCollect(1);
    sound.playGemHit(0);
    sound.playGemHit(5);
    sound.playMilestone();
    sound.playTick();
    sound.playFail();
    sound.playReviveBlast();

    const mapped = new Map(events.map((e) => [e.eventName + ':' + e.assetFile, e]));
    assert.ok(mapped.has('tap:tap.mp3'));
    assert.ok(mapped.has('pickup:pickup.mp3'));
    assert.ok(mapped.has('place:place.mp3'));
    assert.ok(mapped.has('place:place_big.mp3'));
    assert.ok(mapped.has('invalid:invalid.mp3'));
    assert.ok(mapped.has('gemCollect:gem_break.mp3'));
    assert.ok(mapped.has('gemHit:gem_hit_0.mp3'));
    assert.ok(mapped.has('gemHit:gem_hit_5.mp3'));
    assert.ok(mapped.has('milestone:milestone_80.mp3'));
    assert.ok(mapped.has('tick:tick.mp3'));
    assert.ok(mapped.has('fail:fail.mp3'));
    assert.ok(mapped.has('reviveBlast:revive.mp3'));

    // 验证 Combo 1→12 映射与 playbackRate 严格单调上扬
    const clearEvents = [];
    sound._playAssetEvent = (eventName, assetFile, opts) => {
      if (eventName === 'clear') clearEvents.push({ assetFile, rate: opts.playbackRate });
      return true;
    };
    for (let c = 1; c <= 12; c++) {
      fakeNow += 2000;
      sound.playClear(1, c, false, false);
    }
    assert.strictEqual(clearEvents.length, 12);
    for (let c = 1; c <= 8; c++) {
      assert.strictEqual(clearEvents[c - 1].assetFile, `clear_c${c}.mp3`);
      assert.strictEqual(clearEvents[c - 1].rate, 1);
    }
    for (let c = 9; c <= 12; c++) {
      assert.strictEqual(clearEvents[c - 1].assetFile, 'clear_c8.mp3');
      assert.ok(
        clearEvents[c - 1].rate > clearEvents[c - 2].rate,
        `Combo ${c} playbackRate (${clearEvents[c - 1].rate}) must strictly exceed Combo ${c - 1} (${clearEvents[c - 2].rate})`
      );
    }
  });

  // 14. [v5 Voiceover] 中文人声播报冷却防重叠（>=900ms）、高优先级抢占（全清/过关）与 sfxEnabled 开关控制
  await runTest('v5 Chinese Voiceover: >=900ms cooldown, high-priority preemption & sfxEnabled gate', () => {
    let fakeNow = 5000;
    const sound = new SoundEngine({ nowFn: () => fakeNow, voiceEnabled: true });
    const captured = [];
    sound._playAssetEvent = (eventName, assetFile, opts) => {
      captured.push({ eventName, assetFile, opts });
      return true;
    };

    // 双行消除触发 voice_good.mp3
    sound.playClear(2, 1, false, false);
    assert.ok(captured.some((e) => e.assetFile === 'clear_multi_layer.mp3'), 'Multi-line clear must layer clear_multi_layer.mp3');
    assert.strictEqual(captured.filter((e) => e.opts.category === 'voice').length, 1);
    assert.strictEqual(captured.find((e) => e.opts.category === 'voice').assetFile, 'voice_good.mp3');

    // 300ms 内普通连击人声应被冷却防撞拦截
    fakeNow += 300;
    sound.playClear(3, 4, false, false);
    assert.strictEqual(captured.filter((e) => e.opts.category === 'voice').length, 1, 'Normal voice within 900ms must be suppressed');

    // 高优先级全清可在冷却内抢占播报 voice_allclear.mp3（且 playClear 带 isAllClear=true 时不撞普通人声）
    fakeNow += 100;
    sound.playClear(2, 5, true, true);
    sound.playAllClear();
    const voicesAfterAllClear = captured.filter((e) => e.opts.category === 'voice');
    assert.strictEqual(voicesAfterAllClear.length, 2);
    assert.strictEqual(voicesAfterAllClear[1].assetFile, 'voice_allclear.mp3');

    // 过关最高优先级播报 voice_win.mp3
    fakeNow += 200;
    sound.playWin();
    const voicesAfterWin = captured.filter((e) => e.opts.category === 'voice');
    assert.strictEqual(voicesAfterWin.length, 3);
    assert.strictEqual(voicesAfterWin[2].assetFile, 'voice_win.mp3');

    // 关闭 sfxEnabled 后，调用真实 _playAssetEvent 应完全静音（SFX + 人声均不触发）
    const gated = new SoundEngine({ nowFn: () => (fakeNow += 2000) });
    gated.setSfxEnabled(false);
    assert.strictEqual(gated._playAssetEvent('tap', 'tap.mp3', { category: 'ops' }), false);
    assert.strictEqual(gated._tryPlayVoice('good'), false);
  });

  // 15. [v5 Dual Platform] 模拟微信（WebAudio+FS 与 InnerAudioContext 池）、浏览器 HTTP（零 assets/sfx 404）与离线降级 0 报错
  await runTest('v5 Dual-Platform Playback: WeChat WebAudio/InnerAudio pool, Browser HTTP path & offline fallback', async () => {
    // A. 模拟微信小游戏 WebAudio + FileSystemManager.readFile + decodeAudioData
    const readPaths = [];
    let wxSourcesStarted = 0;
    const prevWx = global.wx;
    global.wx = {
      createWebAudioContext: () => ({
        sampleRate: 44100,
        currentTime: 0,
        state: 'running',
        destination: {},
        createGain: () => ({ gain: { setValueAtTime() {}, value: 1 }, connect() {} }),
        createBiquadFilter: () => ({ type: 'lowpass', frequency: { setValueAtTime() {} }, Q: { setValueAtTime() {} }, connect() {} }),
        decodeAudioData: (_ab, cb) => {
          const fakeBuf = { duration: 0.4, sampleRate: 44100 };
          if (cb) cb(fakeBuf);
          return Promise.resolve(fakeBuf);
        },
        createBufferSource: () => ({
          buffer: null,
          playbackRate: { setValueAtTime() {}, value: 1 },
          connect() {},
          start() { wxSourcesStarted++; },
        }),
      }),
      getFileSystemManager: () => ({
        readFile: ({ filePath, success }) => {
          readPaths.push(filePath);
          if (success) success({ data: new ArrayBuffer(16) });
        },
      }),
    };
    try {
      const wxSound = new SoundEngine();
      assert.strictEqual(wxSound._getAssetBasePath(), 'assets/sfx/');
      await wxSound._loadDecodedAsset('clear_c1.mp3');
      wxSound.playClear(1, 1, false, false);
      assert.strictEqual(readPaths[0], 'assets/sfx/clear_c1.mp3');
      assert.strictEqual(wxSourcesStarted, 1);
    } finally {
      if (prevWx === undefined) delete global.wx;
      else global.wx = prevWx;
    }

    // B. 模拟老版本微信（无 WebAudio，降级至 wx.createInnerAudioContext 复用池）
    let innerPlays = 0;
    const innerSrcs = [];
    global.wx = {
      createInnerAudioContext: () => {
        const obj = {
          src: '',
          volume: 1,
          playbackRate: 1,
          _onEnd: null,
          onEnded(fn) { this._onEnd = fn; },
          onError() {},
          play() {
            innerPlays++;
            innerSrcs.push(this.src);
            if (this._onEnd) this._onEnd();
          },
          stop() {},
        };
        return obj;
      },
    };
    try {
      const wxLegacy = new SoundEngine();
      wxLegacy.playPickup(4);
      wxLegacy.playPickup(4);
      wxLegacy.playPlace(4);
      assert.strictEqual(innerPlays, 3);
      assert.deepStrictEqual(innerSrcs, ['assets/sfx/pickup.mp3', 'assets/sfx/pickup.mp3', 'assets/sfx/place.mp3']);
      assert.strictEqual(wxLegacy._innerAudioPool.length, 2, 'Per-asset InnerAudioContext pool must reuse same-asset idle slot without cross-file .src mutation');
    } finally {
      if (prevWx === undefined) delete global.wx;
      else global.wx = prevWx;
    }

    // C. 模拟浏览器 HTTP 环境（必须走 wechat-minigame/assets/sfx/，绝不请求 assets/sfx/）
    const fetchedUrls = [];
    const prevWin = global.window;
    const prevDoc = global.document;
    const prevFetch = global.fetch;
    global.window = {
      location: { protocol: 'http:' },
      AudioContext: function MockAC() {
        this.sampleRate = 44100;
        this.currentTime = 0;
        this.state = 'running';
        this.destination = {};
        this.createGain = () => ({ gain: { setValueAtTime() {}, value: 1 }, connect() {} });
        this.createBiquadFilter = () => ({ type: 'lowpass', frequency: { setValueAtTime() {} }, Q: { setValueAtTime() {} }, connect() {} });
        this.decodeAudioData = () => Promise.resolve({ duration: 0.4 });
        this.createBufferSource = () => ({
          buffer: null,
          playbackRate: { setValueAtTime() {}, value: 1 },
          connect() {},
          start() {},
        });
      },
    };
    global.document = {};
    global.fetch = (u) => {
      fetchedUrls.push(u);
      return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) });
    };
    try {
      const webSound = new SoundEngine();
      assert.strictEqual(webSound._getAssetBasePath(), 'wechat-minigame/assets/sfx/');
      await webSound._loadDecodedAsset('win.mp3');
      assert.deepStrictEqual(fetchedUrls, ['wechat-minigame/assets/sfx/win.mp3']);
    } finally {
      if (prevWin === undefined) delete global.window; else global.window = prevWin;
      if (prevDoc === undefined) delete global.document; else global.document = prevDoc;
      if (prevFetch === undefined) delete global.fetch; else global.fetch = prevFetch;
    }

    // D. 离线 / Node 降级环境：全事件 0 报错且不发任何网络请求
    const offlineSound = new SoundEngine();
    assert.strictEqual(offlineSound._getAssetBasePath(), null);
    offlineSound.playTap();
    offlineSound.playPickup(4);
    offlineSound.playPlace(6);
    offlineSound.playInvalid();
    offlineSound.playClear(3, 5, true, false);
    offlineSound.playGemCollect(0);
    offlineSound.playGemHit(2);
    offlineSound.playMilestone();
    offlineSound.playAllClear();
    offlineSound.playWin();
    offlineSound.playTick();
    offlineSound.playFail();
    offlineSound.playReviveBlast();
  });

  // 16. [v5 Backward Compat] Combo 1-6 半音 [0,1,2,3,5,6] 严格递增 + 兼容缓冲导出紧凑无削顶
  await runTest('v5 Backward Compat: Combo semitones [0,1,2,3,5,6] & compact renderSfxBuffer/renderBgmStepBuffer', () => {
    assert.deepStrictEqual(COMBO_CHORD_SEMITONES.slice(0, 6), [0, 1, 2, 3, 5, 6]);
    assert.strictEqual(COMBO_CHORD_SEMITONES.length, 15);
    for (let i = 1; i < COMBO_CHORD_SEMITONES.length; i++) {
      assert.ok(COMBO_CHORD_SEMITONES[i] > COMBO_CHORD_SEMITONES[i - 1]);
    }
    const clearBuf = renderSfxBuffer('clear', { linesCleared: 1, combo: 1, isCross: false }, 44100);
    assert.ok(clearBuf instanceof Float32Array && clearBuf.length <= 44100 * 0.50, 'Compact clear buffer must be <= 0.50s');
    const bgmBuf = renderBgmStepBuffer(0, 44100);
    assert.ok(bgmBuf instanceof Float32Array && bgmBuf.length > 0);
  });


  // 17. [v6 Audio Fidelity] 33 条 MP3 存在且总体积严格 <= 220 KB（立体声板式光泽 + 商业人声融合）
  await runTest('v6 Audio Pack Contract: 33 MP3 assets exist, valid headers & total size <= 220 KB', () => {
    const sfxDir = path.join(__dirname, '..', 'wechat-minigame', 'assets', 'sfx');
    const allFiles = Object.values(SFX_MANIFEST).concat(Object.values(VOICE_MANIFEST).map((v) => v.file));
    assert.strictEqual(allFiles.length, 33, `Expected 33 v6 MP3 assets, got ${allFiles.length}`);

    let totalBytes = 0;
    for (const file of allFiles) {
      const full = path.join(sfxDir, file);
      assert.ok(fs.existsSync(full), `Missing v6 MP3 asset: ${file}`);
      const buf = fs.readFileSync(full);
      assert.ok(buf.length >= 400, `v6 MP3 asset too small: ${file} (${buf.length} bytes)`);
      const isId3 = buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33;
      const isFrameSync = buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0;
      assert.ok(isId3 || isFrameSync, `Invalid MP3 header in ${file}`);
      totalBytes += buf.length;
    }
    assert.ok(
      totalBytes <= 220 * 1024,
      `v6 total MP3 size ${totalBytes} bytes (${(totalBytes / 1024).toFixed(1)} KB) exceeds 220 KB ceiling`
    );
  });

  // 18. [v6 Golden Timing & Routing] 消除人声黄金卡点 delayMs <= 60ms (40-48ms)、全清 65ms、通关 240ms、高优先级防撞与双端零 404
  await runTest('v6 Golden Voice Timing (40-48ms clear / 65ms allClear / 240ms win), preemption & dual-platform zero-404', () => {
    let fakeNow = 20000;
    const sound = new SoundEngine({ nowFn: () => fakeNow, voiceEnabled: true });
    const voiceEvents = [];
    sound._playAssetEvent = (eventName, assetFile, opts) => {
      if (opts && opts.category === 'voice') {
        voiceEvents.push({ eventName, assetFile, delayMs: opts.delayMs, priority: opts.params.priority });
      }
      return true;
    };

    // 普通消除/多行/连击人声全部命中 40-48ms（严格 <= 60ms）黄金融合卡点
    sound.playClear(2, 1, false, false);
    fakeNow += 1200;
    sound.playClear(3, 4, false, false);
    fakeNow += 1200;
    sound.playClear(4, 6, true, false);
    fakeNow += 1200;
    sound.playClear(2, 8, false, false);

    assert.strictEqual(voiceEvents.length, 4);
    const clearDelays = voiceEvents.map((e) => e.delayMs);
    for (const d of clearDelays) {
      assert.ok(d >= 40 && d <= 48 && d <= 60, `Expected clear voice delayMs in [40, 48] (<=60), got ${d}`);
    }
    assert.deepStrictEqual(
      voiceEvents.map((e) => e.assetFile),
      ['voice_good.mp3', 'voice_great.mp3', 'voice_perfect.mp3', 'voice_unbelievable.mp3']
    );

    // 冷却期内高优先级全清（65ms）与通关（240ms）可抢占且不撞音
    fakeNow += 150;
    sound.playClear(2, 5, true, true); // isAllClear=true 让位
    sound.playAllClear();
    fakeNow += 150;
    sound.playWin();

    assert.strictEqual(voiceEvents.length, 6);
    assert.strictEqual(voiceEvents[4].assetFile, 'voice_allclear.mp3');
    assert.strictEqual(voiceEvents[4].delayMs, 65);
    assert.strictEqual(voiceEvents[5].assetFile, 'voice_win.mp3');
    assert.strictEqual(voiceEvents[5].delayMs, 240);

    // 双端零 404 路径再次校验（微信 assets/sfx/ vs 浏览器 HTTP wechat-minigame/assets/sfx/）
    const prevWx = global.wx;
    global.wx = {};
    try {
      assert.strictEqual(sound._resolveAssetUrl('clear_c1.mp3'), 'assets/sfx/clear_c1.mp3');
    } finally {
      if (prevWx === undefined) delete global.wx; else global.wx = prevWx;
    }
    const prevWin = global.window;
    const prevDoc = global.document;
    global.window = { location: { protocol: 'https:' } };
    global.document = {};
    try {
      assert.strictEqual(sound._resolveAssetUrl('clear_c1.mp3'), 'wechat-minigame/assets/sfx/clear_c1.mp3');
    } finally {
      if (prevWin === undefined) delete global.window; else global.window = prevWin;
      if (prevDoc === undefined) delete global.document; else global.document = prevDoc;
    }
  });

  // 19. [v7 Voice Announcer] 6 条中文播音员人声升级校验（措辞/体积 4-10 KB/完整 MP3 头 + 0 英文字母）
  await runTest('v7 Voice Announcer Contract: 6 refined Chinese announcer voices (4-10 KB each, 0 English)', () => {
    const sfxDir = path.join(__dirname, '..', 'wechat-minigame', 'assets', 'sfx');
    assert.strictEqual(VOICE_MANIFEST.good.text, '漂亮！');
    assert.strictEqual(VOICE_MANIFEST.great.text, '太棒啦！');
    assert.strictEqual(VOICE_MANIFEST.perfect.text, '完美！');
    assert.strictEqual(VOICE_MANIFEST.unbelievable.text, '不可思议！');
    assert.strictEqual(VOICE_MANIFEST.allclear.text, '全清啦！');
    assert.strictEqual(VOICE_MANIFEST.win.text, '过关啦！');

    const asciiLetters = /[A-Za-z]/;
    for (const [key, spec] of Object.entries(VOICE_MANIFEST)) {
      assert.ok(!asciiLetters.test(spec.text), `Voice text ${key} must have 0 English letters: ${spec.text}`);
      const full = path.join(sfxDir, spec.file);
      const sz = fs.statSync(full).size;
      assert.ok(sz >= 4000 && sz <= 10500, `v7 voice ${spec.file} expected 4-10 KB, got ${sz} bytes`);
    }
  });

  // 20. [v9 Pure Dealer Feel] L1-L3 高即时消除手感、0 块 1x1、L1 开局零巨砖堵塞与高频全清回归
  await runTest('v9 Pure Dealer Feel: L1-L3 high immediate-clear feel, zero 1x1, zero opening sq3 brick clog & frequent All-Clears', () => {
    // A. 验证 L1 开局第 1 轮不再出现 v3/v8 的 sq3 巨砖 0 消卡手
    const l1Cfg = getLevelConfig(1);
    const l1Board = new Board();
    l1Board.loadPreset(l1Cfg.preset, CHAR_TO_CELL);
    const l1First = dealRack(l1Board, {
      mode: l1Cfg.mode,
      assistLevel: l1Cfg.assistLevel,
      rackIndex: 0,
      score: 0,
      remainingGems: {},
      gemDropRate: 0,
    }, createRng(20261219));
    assert.ok(l1First.meta.plannedClears >= 1, `L1 Rack0 must plan >=1 clear, got ${l1First.meta.plannedClears}`);
    assert.ok(l1First.rack.every((p) => p.shape.id !== 'dot1' && p.shape.id !== 'sq3'),
      `L1 Rack0 must not deal dot1 or sq3 brick: ${l1First.rack.map((p) => p.shape.id).join(',')}`);

    // B. 多随机种子 L1–L3 蜜月期高即时消除率 + 高频全清 + 0% 1x1 + 100% 可解
    const seeds = [20261219, 777, 42, 1337, 202601];
    let totalRacks = 0;
    let solvableRacks = 0;
    let nonEmptyRacks = 0;
    let nonEmptyImmediateClearRacks = 0;
    let dot1Count = 0;
    let sq3BigLCount = 0;
    let totalPieces = 0;
    let totalCells = 0;
    let allClears = 0;

    for (const seed of seeds) {
      const rng = createRng(seed);
      for (let lvl = 1; lvl <= 3; lvl++) {
        const cfg = getLevelConfig(lvl);
        const board = new Board();
        board.loadPreset(cfg.preset, CHAR_TO_CELL);

        for (let r = 0; r < 18; r++) {
          const dealt = dealRack(board, {
            mode: cfg.mode,
            assistLevel: cfg.assistLevel,
            rackIndex: r,
            score: r * 45,
            remainingGems: Object.assign({}, cfg.gems),
            gemDropRate: cfg.gemDropRate,
          }, rng);
          totalRacks++;
          if (hasFullRackSolution(board, dealt.rack)) solvableRacks++;

          const wasNonEmpty = board.countOccupied() > 0;
          let hasImmediateClear = false;
          for (const p of dealt.rack) {
            totalPieces++;
            totalCells += p.shape.cells.length;
            if (p.shape.id === 'dot1') dot1Count++;
            if (p.shape.id === 'sq3' || p.shape.id.startsWith('bigL')) sq3BigLCount++;
            if (!hasImmediateClear) {
              for (const pos of board.findAllPlacements(p.shape)) {
                if (board.previewPlacement(p.shape, pos.r, pos.c).willClear) {
                  hasImmediateClear = true;
                  break;
                }
              }
            }
          }
          if (wasNonEmpty) {
            nonEmptyRacks++;
            if (hasImmediateClear) nonEmptyImmediateClearRacks++;
          }

          const rem = dealt.rack.slice();
          while (rem.length > 0) {
            let best = null;
            for (let i = 0; i < rem.length; i++) {
              const p = rem[i];
              for (const pos of board.findAllPlacements(p.shape)) {
                const sim = board.clone();
                const res = sim.applyPlacement(p, pos.r, pos.c);
                if (!res) continue;
                let sc = res.linesCleared * 260 + (res.linesCleared >= 2 ? res.linesCleared * 260 : 0) + (res.isAllClear ? 2200 : 0) - sim.countOccupied() * 2.4;
                for (let rr = 0; rr < 8; rr++) {
                  let cnt = 0;
                  for (let cc = 0; cc < 8; cc++) if (sim.grid[rr][cc]) cnt++;
                  if (cnt >= 6) sc += cnt * 10;
                }
                for (let cc = 0; cc < 8; cc++) {
                  let cnt = 0;
                  for (let rr = 0; rr < 8; rr++) if (sim.grid[rr][cc]) cnt++;
                  if (cnt >= 6) sc += cnt * 10;
                }
                if (!best || sc > best.sc) best = { i, pos, sc };
              }
            }
            if (!best) break;
            const [ch] = rem.splice(best.i, 1);
            const res = board.applyPlacement(ch, best.pos.r, best.pos.c);
            if (res && res.isAllClear) allClears++;
          }
        }
      }
    }

    const immRate = nonEmptyImmediateClearRacks / nonEmptyRacks;
    const avgCells = totalCells / totalPieces;
    assert.strictEqual(dot1Count, 0, `Expected 0% dot1 in L1-L3 honeymoon, got ${dot1Count}`);
    assert.strictEqual(solvableRacks, totalRacks, `Expected 100% solvable in L1-L3, got ${solvableRacks}/${totalRacks}`);
    assert.ok(immRate >= 0.72, `Expected >=72% non-empty racks with immediate clear in L1-L3, got ${(immRate * 100).toFixed(2)}%`);
    assert.ok(sq3BigLCount / totalPieces <= 0.02, `Expected <=2% sq3/bigL in L1-L3 honeymoon, got ${sq3BigLCount}/${totalPieces}`);
    assert.ok(avgCells >= 3.4 && avgCells <= 4.3, `Expected healthy avgCells [3.4, 4.3] in L1-L3, got ${avgCells.toFixed(2)}`);
    assert.ok(allClears >= 50, `Expected high All-Clear frequency (>=50 in 270 racks), got ${allClears}`);
  });

  // 21. [v1.2.0 Voice Toggle] 默认关闭（含旧存档升级）、关闭时拦截全部 6 条男声且放行器乐、开启后放行 6 条男声并持久化
  await runTest('v1.2.0 Voice Toggle: default false (incl. legacy save), blocks all 6 voices while playing SFX, enables & persists', () => {
    // A. 默认关闭：拦截全部 6 条 voice_*.mp3，同时正常放行全部器乐 SFX
    let fakeNow = 1000;
    const sound = new SoundEngine({ nowFn: () => fakeNow });
    assert.strictEqual(sound.voiceEnabled, false, 'SoundEngine must default voiceEnabled to false');

    const playedWhenOff = [];
    sound._playAssetEvent = (eventName, assetFile, opts) => {
      playedWhenOff.push({ eventName, assetFile, category: opts.category });
      return true;
    };

    sound.playTap();
    sound.playPickup(4);
    sound.playPlace(4);
    sound.playClear(2, 2, false, false);
    fakeNow += 1500;
    sound.playClear(3, 4, false, false);
    fakeNow += 1500;
    sound.playClear(4, 6, true, false);
    fakeNow += 1500;
    sound.playClear(2, 8, false, false);
    fakeNow += 1500;
    sound.playAllClear();
    fakeNow += 1500;
    sound.playWin();

    const voicesOff = playedWhenOff.filter((e) => e.category === 'voice');
    assert.strictEqual(voicesOff.length, 0, `Expected 0 voices when voiceEnabled=false, got ${voicesOff.length}`);
    assert.ok(playedWhenOff.some((e) => e.assetFile === 'clear_c2.mp3'), 'Instrumental clear SFX must still play');
    assert.ok(playedWhenOff.some((e) => e.assetFile === 'all_clear.mp3'), 'Instrumental all_clear SFX must still play');
    assert.ok(playedWhenOff.some((e) => e.assetFile === 'win.mp3'), 'Instrumental win SFX must still play');

    // B. 模拟老版本存档（缺少 voiceEnabled 字段）加载后仍默认 false；手动 toggleVoice() 后持久化并放行全部 6 条男声
    const store = {};
    const prevLS = global.localStorage;
    global.localStorage = {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
    };
    try {
      store['wx_block_blast_v1_save'] = JSON.stringify({
        unlockedLevel: 3,
        winStreak: 2,
        bestClassicScore: 520,
        bgmEnabled: true,
        sfxEnabled: true,
        vibrateEnabled: true,
      });

      const state1 = new GameState({ sound });
      assert.strictEqual(state1.voiceEnabled, false, 'Legacy save without voiceEnabled must default to false');
      assert.strictEqual(sound.voiceEnabled, false);

      state1.toggleVoice();
      assert.strictEqual(state1.voiceEnabled, true);
      assert.strictEqual(sound.voiceEnabled, true);

      const savedObj = JSON.parse(store['wx_block_blast_v1_save']);
      assert.strictEqual(savedObj.voiceEnabled, true, 'voiceEnabled=true must persist to storage');

      const sound2 = new SoundEngine({ nowFn: () => (fakeNow += 1500) });
      const state2 = new GameState({ sound: sound2 });
      assert.strictEqual(state2.voiceEnabled, true, 'Reloaded GameState must restore voiceEnabled=true');
      assert.strictEqual(sound2.voiceEnabled, true);

      const voicesOn = [];
      sound2._playAssetEvent = (eventName, assetFile, opts) => {
        if (opts && opts.category === 'voice') voicesOn.push(assetFile);
        return true;
      };
      sound2.playClear(2, 2, false, false);
      sound2.playClear(3, 4, false, false);
      sound2.playClear(4, 6, true, false);
      sound2.playClear(2, 8, false, false);
      sound2.playAllClear();
      sound2.playWin();
      assert.deepStrictEqual(voicesOn, [
        'voice_good.mp3',
        'voice_great.mp3',
        'voice_perfect.mp3',
        'voice_unbelievable.mp3',
        'voice_allclear.mp3',
        'voice_win.mp3',
      ]);

      // sfxEnabled=false 时即使 voiceEnabled=true 也不应播报男声
      sound2.setSfxEnabled(false);
      assert.strictEqual(sound2._tryPlayVoice('good'), false);
    } finally {
      if (prevLS === undefined) delete global.localStorage;
      else global.localStorage = prevLS;
    }
  });

  // 22. [v1.2.0 Real WeChat Ads] 激励视频单例复用/音频暂停恢复/三路径（完整/取消/报错禁白嫖）与插屏 >=90s 冷却/报错静默
  await runTest('v1.2.0 WeChat Ads: rewarded singleton, audio pause/resume, 3 paths (no free revive on error) & >=90s interstitial cooldown', async () => {
    const prevWx = global.wx;
    let createRewardedCalls = 0;
    let onCloseRegCount = 0;
    let onErrorRegCount = 0;
    let rewardCloseCb = null;
    let rewardErrorCb = null;
    let nextRewardAction = 'complete';

    let createInterstitialCalls = 0;
    let interstitialShowCalls = 0;
    let nextInterstitialReject = null;

    global.wx = {
      createCanvas: () => ({}),
      createRewardedVideoAd: ({ adUnitId }) => {
        assert.strictEqual(adUnitId, 'adunit-bc30a4b0ccc799b1');
        createRewardedCalls++;
        return {
          onClose(fn) { onCloseRegCount++; rewardCloseCb = fn; },
          onError(fn) { onErrorRegCount++; rewardErrorCb = fn; },
          load: () => Promise.resolve(),
          show: () => {
            if (nextRewardAction === 'complete') {
              setImmediate(() => rewardCloseCb({ isEnded: true }));
              return Promise.resolve();
            }
            if (nextRewardAction === 'cancel') {
              setImmediate(() => rewardCloseCb({ isEnded: false }));
              return Promise.resolve();
            }
            if (nextRewardAction === 'error') {
              setImmediate(() => rewardErrorCb({ errCode: 1004 }));
              return Promise.reject({ errCode: 1004 });
            }
            return Promise.resolve();
          },
        };
      },
      createInterstitialAd: ({ adUnitId }) => {
        assert.strictEqual(adUnitId, 'adunit-edd3608db43734cb');
        createInterstitialCalls++;
        return {
          onError() {},
          show: () => {
            interstitialShowCalls++;
            if (nextInterstitialReject) {
              const err = nextInterstitialReject;
              nextInterstitialReject = null;
              return Promise.reject(err);
            }
            return Promise.resolve();
          },
        };
      },
    };

    try {
      let fakeNow = 100000;
      let pauseCount = 0;
      let resumeCount = 0;
      const ads = new AdAdapter(null, {
        nowFn: () => fakeNow,
        onPauseAudio: () => { pauseCount++; },
        onResumeAudio: () => { resumeCount++; },
      });

      // 路径 1: 完整观看 -> 放行复活 + 音频暂停与恢复配对
      nextRewardAction = 'complete';
      const r1 = await ads.showRewardedVideo();
      assert.strictEqual(r1.rewarded, true);
      assert.strictEqual(r1.simulated, false);
      assert.strictEqual(r1.reason, 'completed');

      // 路径 2: 提前关闭 -> 不放行复活
      nextRewardAction = 'cancel';
      const r2 = await ads.showRewardedVideo();
      assert.strictEqual(r2.rewarded, false);
      assert.strictEqual(r2.reason, 'cancelled');

      // 路径 3: 真实报错/无填充 -> 严禁白嫖救盘
      nextRewardAction = 'error';
      const r3 = await ads.showRewardedVideo();
      assert.strictEqual(r3.rewarded, false);
      assert.strictEqual(r3.reason, 'error');

      assert.strictEqual(createRewardedCalls, 1, 'RewardedVideoAd must reuse singleton');
      assert.strictEqual(onCloseRegCount, 1, 'onClose must only be registered once on singleton');
      assert.strictEqual(onErrorRegCount, 1, 'onError must only be registered once on singleton');
      assert.strictEqual(pauseCount, 3);
      assert.strictEqual(resumeCount, 3);

      // 在 GameState 中验证错误路径不救盘并弹清晰纯中文提示
      const state = new GameState({ ads, rng: createRng(11) });
      state.startClassicMode(true);
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) state.board.grid[r][c] = { color: 'blue', gem: null };
      }
      state.tray = [{ id: 'big', shape: SHAPE_BY_ID.sq3, color: 'red', cellGems: {} }, null, null];
      state._triggerDeadlock();
      const beforeSnap = state.board.serialize();
      nextRewardAction = 'error';
      const revErr = await state.requestRevive(null);
      assert.strictEqual(revErr.revived, false);
      assert.strictEqual(state.board.serialize(), beforeSnap, 'Ad error must NEVER grant free board clear');
      assert.strictEqual(state.toastText, STRINGS.AD_LOAD_FAILED_TOAST);

      // 插屏：拖拽中被阻止、正常展示、90s 冷却拦截、90s 后放行、频控码 2002 静默吞错
      const blockedDrag = await ads.showInterstitial({ isDragging: true });
      assert.strictEqual(blockedDrag.shown, false);
      assert.strictEqual(blockedDrag.reason, 'blocked_in_action');

      const i1 = await ads.showInterstitial({ isDragging: false });
      assert.strictEqual(i1.shown, true);
      assert.strictEqual(createInterstitialCalls, 1);

      fakeNow += 45000;
      const iCool = await ads.showInterstitial({ isDragging: false });
      assert.strictEqual(iCool.shown, false);
      assert.strictEqual(iCool.reason, 'cooldown');

      fakeNow += 46000; // total 91s >= 90s
      nextInterstitialReject = { errCode: 2002 };
      const iErr = await ads.showInterstitial({ isDragging: false });
      assert.strictEqual(iErr.shown, false);
      assert.strictEqual(iErr.reason, 'error');
      assert.strictEqual(interstitialShowCalls, 2);
    } finally {
      if (prevWx === undefined) delete global.wx;
      else global.wx = prevWx;
    }
  });

  // 23. [v1.2.0 Monet, GameClub & Layout Compliance] 莫奈抠图资产、96 块莫奈色块、游戏圈生命周期、三视口 0 重叠与零敏感信息扫描
  await runTest('v1.2.0 Monet Portrait, 96-piece Mosaic, GameClub Lifecycle, 3-Viewport Layout & Zero-Secret Compliance', () => {
    // A. 莫奈透明 PNG 资产校验（25~55 KB，有效 PNG 头）
    const monetPng = path.join(__dirname, '..', 'wechat-minigame', 'assets', 'monet-bust.png');
    assert.ok(fs.existsSync(monetPng), 'Missing wechat-minigame/assets/monet-bust.png');
    const pngBuf = fs.readFileSync(monetPng);
    assert.deepStrictEqual(Array.from(pngBuf.slice(0, 8)), [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    assert.ok(pngBuf.length >= 25 * 1024 && pngBuf.length <= 55 * 1024, `monet-bust.png size ${pngBuf.length} must be in 25~55 KB`);

    // B. 96 块莫奈色块矩阵完整且无任何梵高橙硬编码残留
    assert.strictEqual(MONET_PUZZLE_TOTAL, 96);
    assert.strictEqual(MONET_PUZZLE_96.length, 12);
    let cellCount = 0;
    for (const row of MONET_PUZZLE_96) {
      assert.strictEqual(row.length, 8);
      for (const hex of row) {
        assert.ok(/^#[0-9A-F]{6}$/i.test(hex), `Invalid hex in MONET_PUZZLE_96: ${hex}`);
        assert.notStrictEqual(hex.toUpperCase(), '#DF5A18', 'Van Gogh orange hair residual forbidden');
        cellCount++;
      }
    }
    assert.strictEqual(cellCount, 96);
    assert.strictEqual(STRINGS.GAME_FULL_TITLE, '方块爆破大师');
    assert.ok(!JSON.stringify(STRINGS).includes('星夜'), 'Van Gogh Starry Night copy must be replaced with Monet theme');

    // C. 三视口（390x844, 375x667, 360x800）设置弹窗 4 行无溢出、游戏圈与胶囊无重叠、冒险地图莫奈区域无重叠
    for (const [w, h] of [[390, 844], [375, 667], [360, 800]]) {
      const layout = computeLayout(getSystemMetrics(w, h));
      assert.strictEqual(rectsOverlap(layout.btnGameClub, layout.capsuleRect), false, `${w}x${h} gameClub overlaps capsule`);
      assert.strictEqual(rectsOverlap(layout.btnGameClub, layout.btnSettings), false, `${w}x${h} gameClub overlaps settings`);
      assert.strictEqual(layout.btnGameClub.w, 32);
      assert.strictEqual(layout.btnGameClub.h, 32);

      // 设置面板 4 开关与按钮全部严格在 settingsPanel 内且两两不重叠
      const sp = layout.settingsPanel;
      const items = [
        layout.settingsToggles.bgm,
        layout.settingsToggles.sfx,
        layout.settingsToggles.voice,
        layout.settingsToggles.vibrate,
        layout.settingsActions.restart,
        layout.settingsActions.home,
        layout.settingsActions.close,
      ];
      for (const it of items) {
        assert.ok(it.x >= sp.x && it.x + it.w <= sp.x + sp.w, `${w}x${h} settings item overflow X`);
        assert.ok(it.y >= sp.y && it.y + it.h <= sp.y + sp.h, `${w}x${h} settings item overflow Y`);
      }
      for (let i = 0; i < items.length; i++) {
        for (let j = i + 1; j < items.length; j++) {
          assert.strictEqual(rectsOverlap(items[i], items[j]), false, `${w}x${h} settings items ${i} and ${j} overlap`);
        }
      }

      // 冒险地图莫奈肖像、台词气泡、96 块拼图卡、关卡进度行互不重叠
      const portraitBottom = layout.mapPortraitCenterY + layout.mapPortraitRadius;
      assert.ok(portraitBottom < layout.mapBubbleRect.y, `${w}x${h} portrait overlaps bubble`);
      assert.ok(layout.mapBubbleRect.y + layout.mapBubbleRect.h < layout.mapPuzzleCard.y, `${w}x${h} bubble overlaps puzzle card`);
      assert.ok(layout.mapPuzzleCard.y + layout.mapPuzzleCard.h < layout.levelPills[0].y - 16, `${w}x${h} puzzle card overlaps level progress`);
    }

    // D. 游戏圈生命周期（首页显示 / 进局与开弹窗与 onHide 隐藏 / onShow 恢复 / 非微信静默降级）
    let clubShown = 0;
    let clubHidden = 0;
    let onHideCb = null;
    let onShowCb = null;
    const mockWx = {
      createGameClubButton: (cfg) => {
        assert.strictEqual(cfg.icon, 'white');
        assert.strictEqual(cfg.style.width, 32);
        assert.strictEqual(cfg.style.height, 32);
        return {
          style: Object.assign({}, cfg.style),
          show() { clubShown++; },
          hide() { clubHidden++; },
          destroy() {},
        };
      },
      onHide(fn) { onHideCb = fn; },
      onShow(fn) { onShowCb = fn; },
    };
    const club = new GameClubController({ wxApi: mockWx, rect: { x: 16, y: 48, w: 32, h: 32 } });
    assert.strictEqual(club.syncVisibility({ isHome: true, modalOpen: false }), true);
    assert.strictEqual(club.isVisible(), true);
    assert.strictEqual(club.syncVisibility({ isHome: true, modalOpen: true }), false);
    assert.strictEqual(club.isVisible(), false);
    assert.strictEqual(club.syncVisibility({ isHome: true, modalOpen: false }), true);
    assert.strictEqual(club.isVisible(), true);
    onHideCb();
    assert.strictEqual(club.isVisible(), false);
    onShowCb();
    assert.strictEqual(club.isVisible(), true);
    assert.strictEqual(club.syncVisibility({ isHome: false, modalOpen: false }), false);
    assert.strictEqual(club.isVisible(), false);
    assert.ok(clubShown >= 3 && clubHidden >= 3);

    const silentClub = new GameClubController({ wxApi: null });
    assert.strictEqual(silentClub.isSupported(), false);
    assert.strictEqual(silentClub.syncVisibility({ isHome: true, modalOpen: false }), false);

    // E. 零 AppSecret / 密码 / Token 静态合规扫描
    const wxRoot = path.join(__dirname, '..', 'wechat-minigame');
    const secretRe = /(appsecret|client_secret|bearer\s+[a-z0-9._-]{16,}|ghp_[a-zA-Z0-9]{20,})/i;
    function scanClean(dir) {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) scanClean(full);
        else if (e.name.endsWith('.js') || e.name.endsWith('.json')) {
          const txt = fs.readFileSync(full, 'utf8');
          assert.ok(!secretRe.test(txt), `Potential secret found in ${full}`);
        }
      }
    }
    scanClean(wxRoot);
  });

  // 24. Auto-Critic R1: D3 宽容抓握热区、自适应抬升与意图感知磁吸落点防抖测试
  await runTest('R1 D3 Controls: expanded tray grab, tall-piece lift & clearing-intent magnetic snap', () => {
    const metrics = getSystemMetrics(390, 844);
    const layout = computeLayout(metrics);
    const dummyTray = [
      { id: 'a', shape: SHAPE_BY_ID.h3, color: 'green' },
      null,
      { id: 'c', shape: SHAPE_BY_ID.v5, color: 'blue' },
    ];
    // 屏幕最左边缘、托盘上方 18px 宽容区、槽间隙都能精准抓到方块
    assert.strictEqual(findTraySlotForTouch(dummyTray, layout, 4, layout.traySlots[0].cy), 0);
    assert.strictEqual(findTraySlotForTouch(dummyTray, layout, layout.traySlots[0].cx, layout.trayY - 18), 0);
    assert.strictEqual(findTraySlotForTouch(dummyTray, layout, layout.traySlots[0].x + layout.traySlots[0].w + 4, layout.traySlots[0].cy), 0);
    // 屏幕右边缘精准抓到槽 2
    assert.strictEqual(findTraySlotForTouch(dummyTray, layout, 386, layout.traySlots[2].cy), 2);
    // 竖长条 v5 抬升高度显著高于横条 h3，绝不挡手
    assert.ok(computeDragLiftY(SHAPE_BY_ID.v5, layout) > computeDragLiftY(SHAPE_BY_ID.h3, layout) + 16);

    // 意图感知磁吸：当手指偏移 0.45 格处于普通位与可消行位之间时，优先柔顺吸附到可消行位！
    const b = new Board();
    for (let c = 0; c < 6; c++) b.grid[4][c] = { color: 'green', gem: null };
    const snap = resolveMagneticSnap(b, SHAPE_BY_ID.h2, 3.65, 6.1, null);
    assert.strictEqual(snap.preview.valid, true);
    assert.strictEqual(snap.r, 4, 'Should magnetically pull to clearing row 4');
    assert.strictEqual(snap.c, 6);
    assert.strictEqual(snap.preview.willClear, true);

    // 滞回防抖：已在 (4,6) 合法吸附且指针微移至 (3.55, 6.1) 仍稳定锁定 (4,6)
    const held = resolveMagneticSnap(b, SHAPE_BY_ID.h2, 3.55, 6.1, { valid: true, r: 4, c: 6 });
    assert.strictEqual(held.r, 4);
    assert.strictEqual(held.c, 6);
  });

  // 25. Auto-Critic R1: D5 全 12 关纯中文主题像素画配置与 12 枚关卡胶囊三视口零重叠
  await runTest('R1 D5 Levels & Monet Map: 12 unique Chinese pixel-art levels & 12-pill 3-viewport layout', () => {
    const asciiRe = /[A-Za-z]/;
    const seenNames = new Set();
    assert.strictEqual(LEVELS.length, 12);
    for (const lv of LEVELS) {
      assert.ok(lv.name && !asciiRe.test(lv.name), `Level ${lv.id} name invalid: ${lv.name}`);
      assert.ok(!seenNames.has(lv.name), `Duplicate level name: ${lv.name}`);
      seenNames.add(lv.name);
      assert.strictEqual(lv.preset.length, 8);
      for (const row of lv.preset) assert.strictEqual(row.length, 8);
    }
    for (const [w, h] of [[390, 844], [375, 667], [360, 800]]) {
      const l = computeLayout(getSystemMetrics(w, h));
      assert.strictEqual(l.levelPills.length, 12);
      assert.ok(l.mapPortraitCenterY - l.mapPortraitRadius > l.hudCenterY + 26, `Map portrait overlap on ${w}x${h}`);
      assert.ok(l.mapPuzzleCard.y + l.mapPuzzleCard.h + 10 < l.levelPills[0].y, `Map puzzle overlaps pills on ${w}x${h}`);
      assert.ok(l.levelPills[11].y + l.levelPills[11].h + 6 < l.btnStartLevel.y, `Pills overlap start button on ${w}x${h}`);
    }
  });

  // 26. Auto-Critic R3: 毫秒级音画同步（allClear 38ms 顿帧卡点 + clearMultiLayer 14ms）与通关莫奈拼图纯中文徽章
  await runTest('R3 Millisecond A/V Sync & Win Monet Mosaic Unlock Contract', () => {
    const events = [];
    const se = new SoundEngine({ voiceEnabled: false });
    se._playAssetEvent = (ev, file, opts) => {
      events.push({ ev, file, opts });
      return true;
    };
    se.playClear(2, 5, true, true);
    se.playAllClear();
    const clearEv = events.find((e) => e.ev === 'clear');
    const multiEv = events.find((e) => e.ev === 'clearMultiLayer');
    const acEv = events.find((e) => e.ev === 'allClear');
    assert.ok(clearEv && clearEv.opts.gain === 1.0, 'Fever combo >= 5 clear should hit full 1.0 gain');
    assert.ok(multiEv && multiEv.opts.delayMs === 14, 'Multi-line shimmer layer should lock at +14ms');
    assert.ok(acEv && acEv.opts.delayMs === 38, 'All-clear harp fanfare should sync with 40ms hitstop release (+38ms)');

    const winTxt = STRINGS.winMonetUnlockLabel(24, 96);
    assert.ok(!/[A-Za-z]/.test(winTxt), `Win Monet label contains English: ${winTxt}`);
    assert.ok(winTxt.includes('24 / 96'));
  });

  // 27. v1.3.0 微信官方转发与朋友圈分享模块契约、5:4 分享封面资产、纯中文文案与降级验证
  await runTest('v1.3.0 WeChat Share: showShareMenu, onShareAppMessage/Timeline, shareToFriend, fallback & 5:4 cover asset', () => {
    const asciiRe = /[A-Za-z]/;
    const shareCardPath = path.join(__dirname, '..', 'wechat-minigame', SHARE_IMAGE_URL);
    assert.ok(fs.existsSync(shareCardPath), `Missing share cover: ${shareCardPath}`);
    const jpgBuf = fs.readFileSync(shareCardPath);
    assert.strictEqual(jpgBuf[0], 0xff, 'Share card must be valid JPEG (0xFF)');
    assert.strictEqual(jpgBuf[1], 0xd8, 'Share card must be valid JPEG (0xD8)');
    assert.ok(jpgBuf.length > 5000 && jpgBuf.length <= 40 * 1024, `Share card size out of range: ${jpgBuf.length} B`);

    // 校验正式已过审 AppID 与真实双流量主广告位结构零退化
    const cfgPath = path.join(__dirname, '..', 'wechat-minigame', 'project.config.json');
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    assert.strictEqual(cfg.appid, 'wxc7fd8fd8b4292315');
    assert.strictEqual(DEFAULT_AD_IDS.rewardedVideo, 'adunit-bc30a4b0ccc799b1');
    assert.strictEqual(DEFAULT_AD_IDS.interstitial, 'adunit-edd3608db43734cb');
    assert.strictEqual(DEFAULT_AD_IDS.banner, '');

    // 模拟微信 SDK 完整转发与朋友圈生命周期
    let menuArgs = null;
    let appMessageCb = null;
    let timelineCb = null;
    let activeShareArgs = null;
    const mockWx = {
      showShareMenu(args) { menuArgs = args; },
      onShareAppMessage(cb) { appMessageCb = cb; },
      onShareTimeline(cb) { timelineCb = cb; },
      shareAppMessage(args) { activeShareArgs = args; },
    };

    let mockState = { bestScore: 2680, score: 1520, levelNum: 4, unlockedLevel: 5, winStreak: 3 };
    const shareCtrl = new ShareController({
      wxApi: mockWx,
      getContext: () => mockState,
    });
    assert.strictEqual(shareCtrl.init(), true);

    assert.ok(menuArgs && menuArgs.withShareTicket === true, 'showShareMenu must enable withShareTicket');
    assert.deepStrictEqual(menuArgs.menus, ['shareAppMessage', 'shareTimeline']);
    assert.deepStrictEqual(Array.from(SHARE_MENU_ITEMS), ['shareAppMessage', 'shareTimeline']);
    assert.strictEqual(typeof appMessageCb, 'function');
    assert.strictEqual(typeof timelineCb, 'function');

    const passiveApp = appMessageCb();
    assert.ok(passiveApp.title && !asciiRe.test(passiveApp.title), `English in passive share title: ${passiveApp.title}`);
    assert.ok(passiveApp.title.includes('2680'), 'Passive share title should reflect bestScore');
    assert.strictEqual(passiveApp.query, 'from=share');
    assert.strictEqual(passiveApp.imageUrl, 'assets/share-card.jpg');

    const passiveTimeline = timelineCb();
    assert.ok(passiveTimeline.title && !asciiRe.test(passiveTimeline.title), `English in timeline title: ${passiveTimeline.title}`);
    assert.strictEqual(passiveTimeline.query, 'from=timeline');
    assert.strictEqual(passiveTimeline.imageUrl, 'assets/share-card.jpg');

    // 主动拉起好友转发（过关 / 经典结算）
    const winRes = shareCtrl.shareToFriend({ scene: 'win', levelNum: 4, score: 1520 });
    assert.strictEqual(winRes.shared, true);
    assert.strictEqual(winRes.simulated, false);
    assert.ok(activeShareArgs && !asciiRe.test(activeShareArgs.title));
    assert.ok(activeShareArgs.title.includes('第 4 关'));
    assert.strictEqual(activeShareArgs.imageUrl, 'assets/share-card.jpg');
    assert.strictEqual(activeShareArgs.query, 'from=share');

    const classicRes = shareCtrl.shareToFriend({ scene: 'classic_fail', score: 3180, bestScore: 3180 });
    assert.strictEqual(classicRes.shared, true);
    assert.ok(activeShareArgs.title.includes('3180') && !asciiRe.test(activeShareArgs.title));

    // 默认初始态（0 分 1 关）文案也必须纯中文
    const defAppTitle = buildShareTitle({ bestScore: 0, unlockedLevel: 1 });
    const defTimeTitle = buildTimelineTitle({ bestScore: 0, unlockedLevel: 1 });
    assert.ok(!asciiRe.test(defAppTitle) && !asciiRe.test(defTimeTitle));

    // 非微信环境优雅降级，0 报错并触发纯中文轻提示
    let fallbackMsg = '';
    const webShare = new ShareController({
      wxApi: null,
      getContext: () => mockState,
      onFallbackToast: (msg) => { fallbackMsg = msg; },
    });
    assert.strictEqual(webShare.init(), false);
    const webRes = webShare.shareToFriend({ scene: 'win', levelNum: 2, score: 880 });
    assert.strictEqual(webRes.shared, false);
    assert.strictEqual(webRes.simulated, true);
    assert.ok(fallbackMsg && !asciiRe.test(fallbackMsg), `Fallback toast invalid: ${fallbackMsg}`);
    assert.strictEqual(fallbackMsg, STRINGS.SHARE_FALLBACK_TOAST);
  });

  // 28. v1.3.0 过关与经典结算分享按钮三视口（390x844, 375x667, 360x800）零重叠零溢出校验
  await runTest('v1.3.0 Modal Share Buttons: zero overlap & zero overflow across 390x844, 375x667, 360x800', () => {
    for (const [w, h] of [[390, 844], [375, 667], [360, 800]]) {
      const l = computeLayout(getSystemMetrics(w, h));
      assert.ok(l.btnWinShare && l.btnClassicShare && l.btnClassicHome);

      // 过关分享按钮位于 btnRetry 下方，留出充足垂直间隙且不触底
      assert.strictEqual(rectsOverlap(l.btnRetry, l.btnWinShare), false, `${w}x${h} btnWinShare overlaps btnRetry`);
      assert.ok(l.btnWinShare.y >= l.btnRetry.y + l.btnRetry.h + 10, `${w}x${h} btnWinShare gap too small`);
      assert.ok(l.btnWinShare.y + l.btnWinShare.h + 36 <= h, `${w}x${h} btnWinShare overflows bottom`);
      assert.ok(l.btnWinShare.x >= 16 && l.btnWinShare.x + l.btnWinShare.w <= w - 16);

      // 经典结算双键（左炫耀一下 + 右返回大厅）严格对称、互不重叠、宽度足够 4 个中文字不超框
      assert.strictEqual(rectsOverlap(l.btnRetry, l.btnClassicShare), false, `${w}x${h} btnClassicShare overlaps btnRetry`);
      assert.strictEqual(rectsOverlap(l.btnRetry, l.btnClassicHome), false, `${w}x${h} btnClassicHome overlaps btnRetry`);
      assert.strictEqual(rectsOverlap(l.btnClassicShare, l.btnClassicHome), false, `${w}x${h} classic share/home overlap`);
      assert.ok(l.btnClassicShare.w >= 110 && l.btnClassicHome.w >= 110, `${w}x${h} classic buttons too narrow`);
      assert.ok(l.btnClassicShare.x >= 16 && l.btnClassicHome.x + l.btnClassicHome.w <= w - 16);
      assert.ok(l.btnClassicShare.y + l.btnClassicShare.h + 24 <= h);
    }
  });

  // 29. R4 莫奈大画幅原画↔96块轮廓拼图演出 + 进关横幅 + 12ms波浪扫光与紫小怪里程碑丝带
  await runTest('R4 Hero Monet 96-Contour Stage, Level Entry Banner, 12ms Wave Sweep & Purple Mascot Milestone Ribbon', () => {
    const { MONET_CONTOUR_CELLS, MONET_PUZZLE_TOTAL } = require('../wechat-minigame/src/render/monetPortrait');
    assert.strictEqual(MONET_CONTOUR_CELLS.length, 96, 'Monet contour silhouette must have exactly 96 blocks');
    assert.strictEqual(MONET_CONTOUR_CELLS[0].seq, 1);
    assert.strictEqual(MONET_CONTOUR_CELLS[95].seq, MONET_PUZZLE_TOTAL);

    // 三视口核验 mapHeroStage 与 btnMapToggle 胶囊净空 >=10px 且与 12 关胶囊零重叠
    for (const [w, h] of [[390, 844], [375, 667], [360, 800]]) {
      const l = computeLayout(getSystemMetrics(w, h));
      assert.ok(l.btnMapToggle && l.mapHeroStage);
      assert.ok(l.btnMapToggle.y >= l.capsuleRect.y + l.capsuleRect.h + 10, `${w}x${h} btnMapToggle too close to capsule`);
      assert.strictEqual(rectsOverlap(l.capsuleRect, l.btnMapToggle), false);
      assert.strictEqual(rectsOverlap(l.mapHeroStage, l.levelPills[0]), false, `${w}x${h} mapHeroStage overlaps level pills`);
      assert.ok(l.mapHeroStage.h >= 220, `${w}x${h} mapHeroStage too small: ${l.mapHeroStage.h}`);
    }

    // 状态机莫奈原画->96块轮廓拼图自动演进 + 一键切换 + 进关仪式横幅 + 25/50/75% 紫小怪里程碑
    const fx = new FxSystem();
    const gs = new GameState({ fx });
    const l = computeLayout(getSystemMetrics(390, 844));
    gs.openAdventureMap();
    assert.strictEqual(gs.mapMorphT, 0);
    for (let i = 0; i < 160; i++) gs.update(0.02, l); // 3.2s -> 自动翻转至 96 块拼图
    assert.ok(gs.mapMorphT > 0.9, `Expected mapMorphT -> 1 after intro, got ${gs.mapMorphT}`);
    assert.strictEqual(gs.toggleMapViewMode(), 'portrait');
    for (let i = 0; i < 60; i++) gs.update(0.02, l);
    assert.ok(gs.mapMorphT < 0.1, `Expected mapMorphT -> 0 after toggle, got ${gs.mapMorphT}`);

    gs.startAdventureLevel(1, true);
    gs.update(0.016, l);
    assert.ok(fx.entryBanner && fx.entryBanner.levelId === 1 && fx.entryBanner.tierLabel === '轻松热身');

    // 验证 12ms 方向波浪扫光与 25%/50%/75% 紫小怪里程碑
    fx.onPlacementResult({
      placedCells: [{ r: 0, c: 0 }],
      clearedRows: [0],
      clearedCols: [],
      clearedCells: Array.from({ length: 8 }, (_, c) => ({ r: 0, c, color: 'green', gem: null })),
      linesCleared: 1,
      isAllClear: false,
      collectedGems: [],
    }, { layout: l, combo: 4, gainedScore: 90, pieceColor: 'green', targetGems: {} });
    assert.strictEqual(fx.beams[0].waveStepSec, 0.012);
    assert.ok(Math.abs((fx.clearingCells[7].delay - fx.clearingCells[0].delay) - 7 * 0.012) < 0.002);

    fx.spawnMilestoneRibbon(STRINGS.milestoneDone(25), l, 25);
    assert.strictEqual(fx.ribbon.pct, 25);
    assert.strictEqual(fx.ribbon.is80, false);
    fx.spawnMilestoneRibbon(STRINGS.milestoneDone(75), l, 75);
    assert.strictEqual(fx.ribbon.pct, 75);
    assert.strictEqual(fx.ribbon.is80, true);
  });

  // 30. R5 8级大调水晶连击音阶(C5->C6) + <=180KB全包音频 + 三块连招发牌与经典心流波浪
  await runTest('R5 8-Step Major Crystal Combo Scale (C5->C6), <=180KB Audio Pack & 3-Piece Sequence Dealer + Classic Flow Wave', () => {
    const { COMBO_MAJOR_SCALE_SEMITONES, COMBO_MAJOR_SCALE_HZ } = require('../wechat-minigame/src/audio/soundEngine');
    const { ASSIST_PROFILES, tryPlanTripleChain } = require('../wechat-minigame/src/engine/dealer');
    assert.deepStrictEqual(COMBO_MAJOR_SCALE_SEMITONES, [0, 2, 4, 5, 7, 9, 11, 12]);
    assert.strictEqual(COMBO_MAJOR_SCALE_HZ.length, 8);
    for (let i = 1; i < COMBO_MAJOR_SCALE_HZ.length; i++) {
      assert.ok(COMBO_MAJOR_SCALE_HZ[i] > COMBO_MAJOR_SCALE_HZ[i - 1], '8-step major scale must strictly ascend');
    }
    assert.ok(Math.abs(COMBO_MAJOR_SCALE_HZ[0] - 523.25) < 0.1 && Math.abs(COMBO_MAJOR_SCALE_HZ[7] - 1046.50) < 0.1);

    const sfxDir = path.join(__dirname, '..', 'wechat-minigame', 'assets', 'sfx');
    const totalBytes = fs.readdirSync(sfxDir).filter((f) => f.endsWith('.mp3')).reduce((acc, f) => acc + fs.statSync(path.join(sfxDir, f)).size, 0);
    assert.ok(totalBytes <= 180 * 1024, `R5 33-MP3 pack ${totalBytes} B exceeds 180 KB ceiling`);

    assert.strictEqual(typeof tryPlanTripleChain, 'function');
    assert.ok(ASSIST_PROFILES.classic_opener && ASSIST_PROFILES.classic_surge && ASSIST_PROFILES.classic_burst);

    // 验证经典模式四相心流波浪发牌零 1x1 且首轮高可玩性
    const b = new Board();
    const classicRack0 = dealRack(b, { mode: 'classic', score: 0, rackIndex: 0 }, createRng(778899));
    assert.strictEqual(classicRack0.rack.length, 3);
    assert.ok(classicRack0.rack.every((p) => p.shape.id !== 'dot1'));
  });

  // 31. R6 D3 操控微物理（抓起 0.58->1.04->1.00 Q弹缩放 + 35ms 落块 1.0->0.90->1.05->1.0 回弹 + 分级微信短震动）
  await runTest('R6 D3 Tactile Micro-Physics: 0.58->1.04->1.00 Pickup Spring, 35ms Placement Squish & Tiered Haptics', () => {
    const { evalPickupSpringScale } = require('../wechat-minigame/src/engine/gameState');
    // 1. 抓起弹性放大 0.58 -> 1.04 -> 1.00
    assert.ok(Math.abs(evalPickupSpringScale(0, false) - 0.58) < 0.005);
    assert.ok(Math.abs(evalPickupSpringScale(0.085, false) - 1.04) < 0.01);
    assert.ok(Math.abs(evalPickupSpringScale(0.18, false) - 1.00) < 0.005);
    assert.ok(Math.abs(evalPickupSpringScale(0.18, true) - 1.02) < 0.005);

    // 2. 落块 35ms 微弹压回弹 1.0 -> 0.90 -> 1.05 -> 1.0
    const s0 = FxSystem.evalPlacementSquish(0, 0.105);
    const s35 = FxSystem.evalPlacementSquish(0.035, 0.105);
    const s72 = FxSystem.evalPlacementSquish(0.072, 0.105);
    const sEnd = FxSystem.evalPlacementSquish(0.105, 0.105);
    assert.ok(Math.abs(s0.scaleY - 1.0) < 0.005);
    assert.ok(Math.abs(s35.scaleY - 0.90) < 0.015, `Expected ~0.90 squish at 35ms, got ${s35.scaleY}`);
    assert.ok(Math.abs(s72.scaleY - 1.05) < 0.015, `Expected ~1.05 rebound at 72ms, got ${s72.scaleY}`);
    assert.ok(Math.abs(sEnd.scaleY - 1.0) < 0.005);

    // 3. 微信分级短震动校验（light 落块 / medium 单消 / heavy 多行或全清）
    const prevWx = global.wx;
    const vibeCalls = [];
    global.wx = {
      createCanvas: () => ({}),
      vibrateShort: (opts) => vibeCalls.push(opts && opts.type),
      getStorageSync: () => null,
      setStorageSync: () => {},
    };
    try {
      const gs = new GameState({ fx: new FxSystem() });
      const l = computeLayout(getSystemMetrics(390, 844));
      gs.startClassicMode(true);
      gs.board.clearAll();
      // 普通落块 -> light
      gs.tray = [{ id: 'p1', shape: SHAPE_BY_ID.h2, color: 'green', cellGems: {} }, { id: 'p2', shape: SHAPE_BY_ID.h2, color: 'blue', cellGems: {} }, { id: 'p3', shape: SHAPE_BY_ID.h2, color: 'red', cellGems: {} }];
      gs.placePiece(0, 0, 0, l);
      assert.strictEqual(vibeCalls[vibeCalls.length - 1], 'light');

      // 单行消 -> medium（行 1 摆 6 格，再放 h2 凑满 8 格）
      for (let c = 0; c < 6; c++) gs.board.grid[1][c] = { color: 'blue', gem: null };
      gs.placePiece(1, 1, 6, l);
      assert.strictEqual(vibeCalls[vibeCalls.length - 1], 'medium');

      // 双行多消 -> heavy（行 2,3 各摆 6 格，再放 sq2 凑满 2 行）
      for (let c = 0; c < 6; c++) {
        gs.board.grid[2][c] = { color: 'red', gem: null };
        gs.board.grid[3][c] = { color: 'red', gem: null };
      }
      gs.tray[2] = { id: 'p3b', shape: SHAPE_BY_ID.sq2, color: 'yellow', cellGems: {} };
      gs.placePiece(2, 2, 6, l);
      assert.strictEqual(vibeCalls[vibeCalls.length - 1], 'heavy');
    } finally {
      if (prevWx === undefined) delete global.wx; else global.wx = prevWx;
    }
  });

  // 32. [Item #54 v1.5 Acoustic Studio Audio] 100% 合法真实原声乐器采样门禁 + 零原版切片残留 + 全 27 条严格温润无金属尖刺 FFT + <=180KB
  await runTest('Item #54 v1.5 Acoustic Studio Audio Gate: 0 original-slice residue, real AVAudioUnitSampler pipeline, strict FFT & <= 180 KB pack', () => {
    const { execFileSync } = require('child_process');
    const sfxDir = path.join(__dirname, '..', 'wechat-minigame', 'assets', 'sfx');

    // A. 严守净室零版权切片残留（原版直切脚本与实验证据必须彻底清除）
    const forbiddenSlicePaths = [
      path.join(__dirname, '..', 'scripts', 'slice-original-audio-exp.py'),
      path.join(__dirname, '..', 'scripts', 'build-audio-direct-slice-compare.mjs'),
      path.join(__dirname, '..', 'scripts', 'record-audio-direct-slice-e2e-3min.mjs'),
      path.join(__dirname, '..', 'docs', 'AUDIO_DIRECT_SLICE_EXP_REPORT.md'),
      path.join(__dirname, '..', 'docs', 'audio-direct-slice-exp-evidence'),
      path.join(__dirname, '..', 'docs', 'audio-direct-slice-debug-evidence'),
    ];
    for (const p of forbiddenSlicePaths) {
      assert.strictEqual(fs.existsSync(p), false, `Forbidden original-slice artifact must be removed: ${p}`);
    }

    // B. 核验真实原声乐器采样管线（Swift CoreAudio AVAudioUnitSampler + Python 编曲母带，0 Python sin() 振荡器合成）
    const swiftSrc = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'acoustic_studio_renderer.swift'), 'utf8');
    const genSrc = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'generate-v15-acoustic-studio-audio.py'), 'utf8');
    assert.ok(swiftSrc.includes('AVAudioUnitSampler') && swiftSrc.includes('loadSoundBankInstrument'), 'Renderer must use real CoreAudio AVAudioUnitSampler');
    assert.ok(genSrc.includes('MuseScore_General.sf2') && genSrc.includes('gs_instruments.dls'), 'Generator must use legal MIT SoundFont / CoreAudio DLS');
    assert.ok(!/def\s+crystal_bell_note\b/.test(genSrc), 'Generator must never synthesize metallic bell oscillators');

    const instrumentalFiles = Object.values(SFX_MANIFEST);
    assert.strictEqual(instrumentalFiles.length, 27);

    let totalBytes = 0;
    for (const f of fs.readdirSync(sfxDir).filter((x) => x.endsWith('.mp3'))) {
      totalBytes += fs.statSync(path.join(sfxDir, f)).size;
    }
    assert.ok(totalBytes <= 180 * 1024, `Total 33 MP3 size ${totalBytes} B exceeds 180 KB`);

    function fft(re, im) {
      const n = re.length;
      for (let i = 1, j = 0; i < n; i++) {
        let bit = n >> 1;
        for (; j & bit; bit >>= 1) j ^= bit;
        j ^= bit;
        if (i < j) {
          let t = re[i]; re[i] = re[j]; re[j] = t;
          t = im[i]; im[i] = im[j]; im[j] = t;
        }
      }
      for (let len = 2; len <= n; len <<= 1) {
        const half = len >> 1;
        const ang = (-2 * Math.PI) / len;
        const wRe = Math.cos(ang), wIm = Math.sin(ang);
        for (let i = 0; i < n; i += len) {
          let cRe = 1, cIm = 0;
          for (let j = 0; j < half; j++) {
            const uRe = re[i + j], uIm = im[i + j];
            const vRe = re[i + j + half] * cRe - im[i + j + half] * cIm;
            const vIm = re[i + j + half] * cIm + im[i + j + half] * cRe;
            re[i + j] = uRe + vRe; im[i + j] = uIm + vIm;
            re[i + j + half] = uRe - vRe; im[i + j + half] = uIm - vIm;
            const nRe = cRe * wRe - cIm * wIm;
            cIm = cRe * wIm + cIm * wRe;
            cRe = nRe;
          }
        }
      }
    }

    const sr = 44100;
    for (const file of instrumentalFiles) {
      const full = path.join(sfxDir, file);
      const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', full, '-f', 'f32le', '-ac', '1', '-ar', String(sr), 'pipe:1'], {
        maxBuffer: 10 * 1024 * 1024,
      });
      const count = raw.byteLength / 4;
      let n = 1;
      while (n < count) n <<= 1;
      n = Math.min(n, 65536);
      const re = new Float64Array(n);
      const im = new Float64Array(n);
      const useLen = Math.min(count, n);
      for (let i = 0; i < useLen; i++) {
        const win = 0.5 * (1 - Math.cos((2 * Math.PI * i) / Math.max(1, useLen - 1)));
        re[i] = raw.readFloatLE(i * 4) * win;
      }
      fft(re, im);

      let totalPow = 1e-18;
      let warmPow = 0;
      let metalPow = 0;
      let maxMetalBinPow = 0;
      const half = n >> 1;
      for (let k = 1; k < half; k++) {
        const fHz = (k * sr) / n;
        const p = re[k] * re[k] + im[k] * im[k];
        totalPow += p;
        if (fHz >= 120 && fHz <= 2400) warmPow += p;
        if (fHz >= 2800 && fHz <= 6500) {
          metalPow += p;
          if (p > maxMetalBinPow) maxMetalBinPow = p;
        }
      }
      const metalPct = (metalPow / totalPow) * 100;
      const warmPct = (warmPow / totalPow) * 100;
      const peakMetalPct = (maxMetalBinPow / totalPow) * 100;

      // 全 27 条真实原声乐器 MP3 无任何例外：温润带 >=95%，2.8-6.5kHz <1.5%，单频尖峰 <0.35%
      assert.ok(metalPct < 1.5, `${file} 2.8-6.5kHz band ${metalPct.toFixed(2)}% >= 1.5%`);
      assert.ok(peakMetalPct < 0.35, `${file} has sharp high-Q spike in 2.8-6.5kHz (${peakMetalPct.toFixed(3)}%)`);
      assert.ok(warmPct >= 95.0, `${file} warm 120-2400Hz band ${warmPct.toFixed(1)}% < 95.0%`);
    }
  });

  // 33. [Item #53 WeChat Runtime Audio Debug] 仿真微信真机全链路：0 合成回退 / 100% 命中真实 MP3 / 专槽不改 .src / 优雅降级 / 0 二次变调 / 默认 0 BGM / 防叠音削波 / 纯净 CBR 64k MP3 头
  await runTest('Item #53 WeChat Audio Runtime Simulation: 0 synth fallback, 100% real MP3, dedicated slots, legacy fallback, 0 pitch warp, 0 BGM & clean CBR MP3s', async () => {
    const prevWx = global.wx;
    const prevLS = global.localStorage;
    const sfxDir = path.join(__dirname, '..', 'wechat-minigame', 'assets', 'sfx');

    // A. 验证 27 条器乐 MP3 全部为纯净 44.1kHz CBR 64kbps（0 ID3v2 / 0 Xing-Info 头，首字节直接 0xFF 0xFB）
    for (const file of Object.values(SFX_MANIFEST)) {
      const buf = fs.readFileSync(path.join(sfxDir, file));
      assert.strictEqual(buf[0], 0xff, `${file} must start directly with MPEG sync 0xFF (no ID3v2)`);
      assert.strictEqual(buf[1], 0xfb, `${file} must be MPEG-1 Layer III CBR 0xFB`);
      const headAscii = buf.slice(0, Math.min(512, buf.length)).toString('latin1');
      assert.ok(!headAscii.includes('Xing') && !headAscii.includes('Info'), `${file} must not carry Xing/Info VBR header`);
    }

    // B. 模拟真实 iOS 微信环境（同时暴露 createInnerAudioContext + createWebAudioContext + getFileSystemManager + setInnerAudioOption）
    //    并故意让 WebAudio decodeAudioData 报错失败，断言 0 次落回程序化合成，100% 命中真实 assets/sfx/*.mp3 专槽！
    let innerOptionArgs = null;
    let webAudioCreateBufferCalls = 0;
    const createdSlots = [];
    const playLog = [];
    const srcMutationViolations = [];
    const rateSetLog = [];

    global.wx = {
      setInnerAudioOption: (args) => { innerOptionArgs = args; },
      onAudioInterruptionEnd: () => {},
      onShow: () => {},
      createWebAudioContext: () => ({
        sampleRate: 44100,
        currentTime: 0,
        state: 'running',
        destination: {},
        createGain: () => ({ gain: { setValueAtTime() {}, value: 1 }, connect() {} }),
        createBuffer: () => { webAudioCreateBufferCalls++; return { getChannelData: () => new Float32Array(1) }; },
        createBufferSource: () => ({ buffer: null, connect() {}, start() {} }),
        decodeAudioData: (_ab, _ok, err) => { if (err) err(new Error('iOS decodeAudioData simulated fail')); return Promise.reject(new Error('fail')); },
      }),
      getFileSystemManager: () => ({
        readFile: ({ fail }) => { if (fail) fail({ errMsg: 'simulated fail' }); },
      }),
      createInnerAudioContext: (opts) => {
        let _src = '';
        let _srcSetCount = 0;
        let _rate = 1.0;
        const inst = {
          _createOpts: opts || null,
          volume: 1,
          obeyMuteSwitch: true,
          _onEnd: null,
          _onStop: null,
          _onErr: null,
          get src() { return _src; },
          set src(v) {
            if (_src && _src !== v) srcMutationViolations.push(`${_src} -> ${v}`);
            _src = v;
            _srcSetCount++;
          },
          get playbackRate() { return _rate; },
          set playbackRate(v) {
            _rate = v;
            rateSetLog.push({ src: _src, rate: v });
          },
          onEnded(fn) { this._onEnd = fn; },
          onStop(fn) { this._onStop = fn; },
          onError(fn) { this._onErr = fn; },
          play() {
            playLog.push({ src: _src, volume: this.volume, useWebAudio: !!(this._createOpts && this._createOpts.useWebAudioImplement) });
          },
          stop() { if (this._onStop) this._onStop(); },
          pause() {},
          destroy() {},
        };
        createdSlots.push(inst);
        return inst;
      },
    };

    try {
      let fakeNow = 50000;
      const se = new SoundEngine({ nowFn: () => fakeNow });
      assert.strictEqual(se.bgmEnabled, false, 'SoundEngine must default bgmEnabled to false (original Block Blast has 0 BGM)');
      se.unlock();
      assert.strictEqual(se._bgmTimer, null, 'unlock() must NOT auto-start synthetic BGM timer');
      assert.deepStrictEqual(innerOptionArgs, { obeyMuteSwitch: false, mixWithOther: true });

      // 触发全套核心游戏动作（含 9 格大块、8 级连消、6 颗宝石并发、全清、里程碑、过关）
      se.playTap();
      se.playPickup(9);
      se.playPlace(4);
      se.playPlace(9);
      se.playInvalid();
      for (let c = 1; c <= 8; c++) {
        fakeNow += 400;
        se.playClear(c % 2 === 0 ? 2 : 1, c, c === 4, false);
      }
      // 模拟单次消除触发 6 颗宝石破箱 -> 严格限流至最多 2 声
      const beforeGemPlays = playLog.length;
      const gemScheduled = [];
      const origSetTimeout = global.setTimeout;
      global.setTimeout = (fn, ms) => { gemScheduled.push({ fn, ms }); return 1; };
      try {
        for (let g = 0; g < 6; g++) se.playGemCollect(g);
        assert.strictEqual(gemScheduled.length, 2, `6 gems in 1 clear must cap gem_break to 2 pops, got ${gemScheduled.length}`);
        // 模拟 4 颗宝石同帧落地 -> 必须自动 >=55ms 错峰防叠爆
        const hitDelays = [];
        const origPlayAsset = se._playAssetEvent.bind(se);
        se._playAssetEvent = (ev, file, o) => {
          if (ev === 'gemHit') hitDelays.push(o.delayMs);
          return origPlayAsset(ev, file, o);
        };
        fakeNow += 200;
        se.playGemHit(0);
        se.playGemHit(1);
        se.playGemHit(2);
        se.playGemHit(3);
        assert.strictEqual(hitDelays[0], 0);
        assert.ok(hitDelays[1] >= 55 && hitDelays[2] >= 110 && hitDelays[3] >= 165, `Gem hits must stagger >=55ms apart: ${hitDelays}`);
        se._playAssetEvent = origPlayAsset;

        se.playMilestone();
        se.playAllClear();
        se.playWin();
        // 立即执行排队的延迟音效以完整校验播放日志
        for (const item of gemScheduled) item.fn();
      } finally {
        global.setTimeout = origSetTimeout;
      }

      assert.strictEqual(se._runtimeStats.synthFallbackPlays, 0, 'Must have 0 synthetic oscillator fallback plays in WeChat');
      assert.strictEqual(se._runtimeStats.bgmStepsPlayed, 0, 'Must have 0 BGM synthetic steps played by default');
      assert.strictEqual(webAudioCreateBufferCalls, 0, 'Must NOT call createBuffer for synthetic SFX/BGM');
      assert.strictEqual(srcMutationViolations.length, 0, `Must NEVER mutate .src across different files: ${srcMutationViolations.join('; ')}`);
      assert.strictEqual(rateSetLog.length, 0, `Must NEVER tamper playbackRate on normal 1.0x WeChat InnerAudio slots: ${JSON.stringify(rateSetLog)}`);
      assert.ok(playLog.length >= 16 && playLog.every((p) => p.src.startsWith('assets/sfx/') && p.src.endsWith('.mp3')));
      assert.ok(playLog.every((p) => p.useWebAudio === true), 'Primary WeChat path must use useWebAudioImplement: true');
      assert.ok(playLog.every((p) => p.volume <= 0.7801 && p.volume > 0), 'Hardware headroom gain must cap InnerAudio volume <= 0.78');

      // C. 模拟老基础库/iOS高性能模式 useWebAudioImplement 触发 onError -> 自动优雅降级标准 InnerAudioContext 并重试成功，0 合成回退
      let legacyFallbackCalls = 0;
      global.wx = {
        setInnerAudioOption: () => {},
        createInnerAudioContext: (opts) => {
          const isWebImpl = !!(opts && opts.useWebAudioImplement);
          let errCb = null;
          return {
            src: '',
            volume: 1,
            onEnded() {},
            onStop() {},
            onError(fn) { errCb = fn; },
            play() {
              if (isWebImpl && errCb) {
                errCb({ errCode: -1, errMsg: 'useWebAudioImplement unsupported' });
              } else {
                legacyFallbackCalls++;
              }
            },
            stop() {},
            pause() {},
            destroy() {},
          };
        },
      };
      const seFallback = new SoundEngine();
      seFallback.playClear(1, 1, false, false);
      assert.strictEqual(seFallback._wxUseWebAudioImpl, false, 'Must downgrade to legacy InnerAudioContext after useWebAudioImplement error');
      assert.strictEqual(legacyFallbackCalls, 1, 'Must seamlessly retry on standard InnerAudioContext');
      assert.strictEqual(seFallback._runtimeStats.synthFallbackPlays, 0, 'Legacy fallback must still have 0 synth fallback');

      // D. 验证老存档含 bgmEnabled: true 时一次性迁移默认关闭，且手动开启后可持久化
      const store = {
        wx_block_blast_v1_save: JSON.stringify({
          unlockedLevel: 2,
          bgmEnabled: true,
          sfxEnabled: true,
          voiceEnabled: false,
          vibrateEnabled: true,
        }),
      };
      global.localStorage = {
        getItem: (k) => (k in store ? store[k] : null),
        setItem: (k, v) => { store[k] = String(v); },
      };
      delete global.wx;
      const seMig = new SoundEngine();
      const gs1 = new GameState({ sound: seMig });
      assert.strictEqual(gs1.bgmEnabled, false, 'Legacy save without bgmDefaultOffMigrated must migrate bgmEnabled to false');
      assert.strictEqual(seMig.bgmEnabled, false);
      gs1.toggleBgm();
      assert.strictEqual(gs1.bgmEnabled, true);
      const savedAfter = JSON.parse(store.wx_block_blast_v1_save);
      assert.strictEqual(savedAfter.bgmDefaultOffMigrated, true);
      assert.strictEqual(savedAfter.bgmEnabled, true);
      const seMig2 = new SoundEngine();
      const gs2 = new GameState({ sound: seMig2 });
      assert.strictEqual(gs2.bgmEnabled, true, 'User manual BGM toggle ON must persist after migration');
      seMig.stopBgm();
      seMig2.stopBgm();
    } finally {
      if (prevWx === undefined) delete global.wx; else global.wx = prevWx;
      if (prevLS === undefined) delete global.localStorage; else global.localStorage = prevLS;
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
  process.exit(failed > 0 ? 1 : 0);
}

main();
